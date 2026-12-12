"""Entrypoint pipeline prediksi & statistik jam posting DJAJAN."""

import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import psycopg2
from dotenv import load_dotenv

from posting_time_stats import SUPPORTED_CHANNELS, posting_time_stats
from predict_trend_db import predict_menu_trend

DEFAULT_DATA_DAYS = 30
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
SUPABASE_CA_PATH = Path(__file__).resolve().parent.parent / "backend" / "certs" / "prod-ca-2021.crt"


def get_database_url() -> str | None:
    """Ambil URL database: utamakan FORECAST_DB_URL (GitHub Actions), lalu DATABASE_URL (lokal)."""
    return os.environ.get("FORECAST_DB_URL") or os.environ.get("DATABASE_URL")


def parse_bool_env(name: str, default: bool = False) -> bool:
    """Baca flag boolean dari environment variable."""
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "y"}


def parse_data_days() -> int:
    """Baca jumlah hari histori dari env DATA_DAYS (default 30)."""
    raw = os.environ.get("DATA_DAYS")
    if not raw:
        return DEFAULT_DATA_DAYS
    days = int(raw)
    if days <= 0:
        raise ValueError("DATA_DAYS harus lebih besar dari 0")
    return days


def is_local_database(database_url: str) -> bool:
    """Cek apakah host database berada di mesin lokal."""
    hostname = urlparse(database_url).hostname or ""
    return hostname.lower() in LOCAL_HOSTS


def build_connect_kwargs(database_url: str, ca_path: Path = SUPABASE_CA_PATH) -> dict:
    """Susun parameter koneksi psycopg2, termasuk TLS terverifikasi untuk Supabase."""
    kwargs: dict = {"connect_timeout": 10}
    if is_local_database(database_url):
        return kwargs

    query = parse_qs(urlparse(database_url).query)
    if "sslmode" in query:
        return kwargs

    if ca_path.is_file():
        kwargs["sslmode"] = "verify-full"
        kwargs["sslrootcert"] = str(ca_path)
    else:
        kwargs["sslmode"] = "require"
    return kwargs


def count_available_days(cur, data_days: int, use_synthetic: bool) -> int:
    """Hitung jumlah hari kalender Asia/Jakarta yang memiliki event wa_click pada kanal target."""
    cur.execute(
        """
        SELECT COUNT(DISTINCT (created_at AT TIME ZONE 'Asia/Jakarta')::date)::int
        FROM events
        WHERE (%s OR is_synthetic = false)
          AND event_type = 'wa_click'
          AND LOWER(TRIM(utm_source)) IN %s
          AND created_at >= NOW() - (%s * INTERVAL '1 day');
        """,
        (use_synthetic, SUPPORTED_CHANNELS, data_days),
    )
    row = cur.fetchone()
    return int(row[0]) if row and row[0] is not None else 0


def run_pipeline(conn, data_days: int, use_synthetic: bool) -> str:
    """Jalankan satu siklus pipeline dan kembalikan status akhir forecast_runs."""
    run_id = None

    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO forecast_runs (status, used_synthetic)
                    VALUES ('running', %s)
                    RETURNING run_id;
                    """,
                    (use_synthetic,),
                )
                run_id = cur.fetchone()[0]
                print(f"Memulai pipeline dengan run_id: {run_id}")

        with conn:
            with conn.cursor() as cur:
                actual_days = count_available_days(cur, data_days, use_synthetic)
                rows_jam = posting_time_stats(
                    cur,
                    run_id,
                    data_days=data_days,
                    use_synthetic=use_synthetic,
                )
                print(
                    f"Selesai hitung jam tersibuk: {rows_jam} baris disimpan "
                    f"(data {actual_days} hari dari jendela {data_days} hari)."
                )

                menu_result = predict_menu_trend(
                    cur,
                    run_id,
                    data_days=data_days,
                    use_synthetic=use_synthetic,
                )
                rows_menu = menu_result["rows"]
                pooled_wape = menu_result["pooled_wape_fraction"]
                pooled_text = (
                    f"{pooled_wape:.4f}" if pooled_wape is not None else "NULL"
                )

                print(
                    f"Selesai hitung prediksi tren menu: {rows_menu} baris disimpan "
                    f"(WAPE gabungan {pooled_text})."
                )

                if (
                    actual_days == 0
                    or rows_jam == 0
                    or rows_menu == 0
                    or menu_result["insufficient_data"]
                ):
                    status = "insufficient_data"
                else:
                    status = "success"

                note = (
                    f"posting_time_stats: {rows_jam} baris dari {actual_days} hari data; "
                    f"menu_forecast: {rows_menu} baris; WAPE gabungan {pooled_text}."
                )

                cur.execute(
                    """
                    UPDATE forecast_runs
                    SET status = %s,
                        finished_at = NOW(),
                        data_days = %s,
                        note = %s
                    WHERE run_id = %s;
                    """,
                    (status, actual_days, note, run_id),
                )
                print(f"Pipeline selesai dengan status '{status}'.")
                return status

    except Exception as exc:
        print(f"Pipeline gagal: {exc}", file=sys.stderr)
        if run_id and not conn.closed:
            try:
                conn.rollback()
                with conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            UPDATE forecast_runs
                            SET status = 'failed',
                                finished_at = NOW(),
                                note = %s
                            WHERE run_id = %s;
                            """,
                            (str(exc)[:500], run_id),
                        )
            except Exception as update_exc:
                print(
                    f"Gagal mencatat status failed ke forecast_runs: {update_exc}",
                    file=sys.stderr,
                )
        raise


def main() -> None:
    load_dotenv()
    database_url = get_database_url()
    if not database_url:
        print(
            "Error: FORECAST_DB_URL maupun DATABASE_URL tidak ditemukan.",
            file=sys.stderr,
        )
        sys.exit(1)

    try:
        data_days = parse_data_days()
        use_synthetic = parse_bool_env("USE_SYNTHETIC", default=False)
    except ValueError as exc:
        print(f"Konfigurasi env tidak valid: {exc}", file=sys.stderr)
        sys.exit(1)

    conn = None
    try:
        connect_kwargs = build_connect_kwargs(database_url)
        conn = psycopg2.connect(database_url, **connect_kwargs)
        run_pipeline(conn, data_days=data_days, use_synthetic=use_synthetic)
    except Exception:
        sys.exit(1)
    finally:
        if conn is not None and not conn.closed:
            conn.close()


if __name__ == "__main__":
    main()
