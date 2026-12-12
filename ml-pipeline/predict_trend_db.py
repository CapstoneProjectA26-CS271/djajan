#!/usr/bin/env python3
"""Prediksi tren menu v1 — fungsi untuk dipanggil main.py dengan run_id yang sama.

Aturan (docs/AI_SPEC.md, PR #16, sudah di-merge ke main):

- Event: menu_view saja, tanggal WIB. Bila USE_SYNTHETIC=1 hanya data sintetis, bila 0 hanya data asli.
- Jendela data: data_days hari terakhir dari tanggal data terakhir yang ada, bukan dari hari ini.
- Metode: Holt damped, holdout 7 hari terakhir, latih hari sebelumnya.
- forecast_runs.wape: WAPE gabungan semua menu, pecahan (0.25 = 25%).
- menu_forecast.wape: WAPE per menu, pecahan, NULL bila total klik holdout = 0.
- display_mode: 'number' hanya bila WAPE per menu <= 0.25 DAN total klik
  aktual holdout >= 10; selain itu 'rank'. Backend yang menyembunyikan angka.
- predicted_clicks: selalu diisi, dipakai untuk ranking.
- trend_score: (prediksi 7 hari - klik 7 hari terakhir) / klik 7 hari terakhir,
  NULL bila klik 7 hari terakhir = 0 atau data kurang dari 7 hari.
- Menu baru (data < 14 hari atau tanpa event): tidak crash. WAPE NULL,
  display_mode 'rank', trend_score NULL, prediksi = rata-rata harian yang ada
  (0 bila tidak ada data sama sekali). Aturan isi angka untuk menu baru ini
  hanya untuk v1 agar tidak crash; bila memicu, konfirmasi ke ketua.

Fungsi ini TIDAK membuat forecast_runs sendiri. main.py yang membuat
satu forecast_runs dan memanggil predict_menu_trend() dengan run_id
yang sama; fungsi ini hanya menulis menu_forecast dan memperbarui
kolom wape pada run tersebut.

Penggunaan baca saja:
    python predict_trend_db.py --dry-run --days 60 --use-synthetic
"""

from __future__ import annotations

import argparse
import itertools
import os
import warnings

import numpy as np
import pandas as pd
import psycopg2
from dotenv import load_dotenv
from statsmodels.tsa.holtwinters import Holt

TIMEZONE = "Asia/Jakarta"
TARGET_EVENT = "menu_view"
FORECAST_DAYS = 7
WAPE_LIMIT = 0.25

ALPHAS = np.round(np.arange(0.05, 0.951, 0.05), 2)
BETAS = np.round(np.arange(0.05, 0.951, 0.05), 2)
DAMPING_FACTORS = np.round(np.arange(0.80, 0.981, 0.02), 2)


def _build_daily(menus: pd.DataFrame, event_rows) -> pd.DataFrame:
    """Bangun tabel harian dari baris (date_wib, menu_id, clicks). Tanpa database."""
    menu_ids = [str(x) for x in menus["id"]]
    if not event_rows:
        return pd.DataFrame(columns=menu_ids, dtype=float)
    counts = pd.DataFrame(event_rows, columns=["date_wib", "menu_id", "clicks"])
    counts["date_wib"] = pd.to_datetime(counts["date_wib"])
    counts["menu_id"] = counts["menu_id"].astype(str)
    daily = (
        counts.pivot_table(
            index="date_wib", columns="menu_id", values="clicks", aggfunc="sum", fill_value=0
        )
        .reindex(
            index=pd.date_range(
                counts["date_wib"].min(), counts["date_wib"].max(), freq="D"
            ),
            columns=menu_ids,
            fill_value=0,
        )
        .astype(float)
    )
    daily.index.name = "date_wib"
    return daily


def load_daily_from_cursor(cur, data_days: int, use_synthetic: bool) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Baca menu aktif dan hitungan menu_view harian lewat cursor psycopg2 yang sama."""
    if data_days <= 0:
        raise ValueError("data_days harus lebih besar dari 0")
    cur.execute(
        "SELECT id, slug, name FROM menus "
        "WHERE deleted_at IS NULL AND is_available ORDER BY slug"
    )
    menus = pd.DataFrame(cur.fetchall(), columns=["id", "slug", "name"])
    if menus.empty:
        raise ValueError("Tidak ada menu aktif di tabel menus.")
    cur.execute(
        """
        SELECT (created_at AT TIME ZONE 'Asia/Jakarta')::date AS date_wib,
            menu_id, COUNT(*)::int AS clicks
        FROM events
        WHERE is_synthetic = %s
        AND event_type = 'menu_view'
        AND menu_id IS NOT NULL
        AND created_at < (date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta')
        GROUP BY 1, 2
        ORDER BY 1, 2
        """,
        (use_synthetic,),
    )
    daily, menus = _build_daily(menus, cur.fetchall()), menus
    if len(daily) > data_days:
        daily = daily.iloc[-data_days:]
    return daily, menus


def fit_holt_damped(y: pd.Series):
    best_sse = float("inf")
    best_fit = None
    best_params = None
    for alpha, beta, phi in itertools.product(ALPHAS, BETAS, DAMPING_FACTORS):
        try:
            fit = Holt(
                y.astype(float), damped_trend=True, initialization_method="estimated"
            ).fit(
                smoothing_level=float(alpha),
                smoothing_trend=float(beta),
                damping_trend=float(phi),
                optimized=False,
            )
            fitted = np.asarray(fit.fittedvalues, dtype=float)
            observed = y.to_numpy(dtype=float)
            sse = float(np.square(observed[1:] - fitted[1:]).sum())
            if np.isfinite(sse) and sse < best_sse:
                best_sse = sse
                best_fit = fit
                best_params = {
                    "alpha": float(alpha),
                    "beta": float(beta),
                    "phi": float(phi),
                    "training_sse": best_sse,
                }
        except (ValueError, FloatingPointError, np.linalg.LinAlgError):
            continue
    if best_fit is None or best_params is None:
        raise RuntimeError("Parameter Holt yang valid tidak berhasil ditemukan.")
    return best_fit, best_params


def evaluate_and_forecast(daily: pd.DataFrame, menus: pd.DataFrame) -> dict:
    """Hitung holdout + prediksi 7 hari. Tidak menyentuh database."""
    menu_info = {str(row["id"]): {"slug": row["slug"], "name": row["name"]} for _, row in menus.iterrows()}
    data_days = int(len(daily))
    insufficient = data_days < 2 * FORECAST_DAYS

    per_menu = {}
    future_predictions = pd.DataFrame(
        index=pd.date_range(daily.index[-1] + pd.Timedelta(days=1), periods=FORECAST_DAYS, freq="D"),
        columns=daily.columns,
        dtype=float,
    )
    total_abs = 0.0
    total_actual = 0.0

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for menu_id in daily.columns:
            series = daily[menu_id]
            mean_value = float(series.mean()) if len(series) else 0.0
            last_7_total = float(series.iloc[-FORECAST_DAYS:].sum()) if len(series) >= FORECAST_DAYS else float(series.sum())

            if insufficient or float(series.sum()) == 0:
                future_predictions[menu_id] = mean_value
                per_menu[menu_id] = {
                    "menu_id": menu_id,
                    "slug": menu_info[menu_id]["slug"],
                    "menu_name": menu_info[menu_id]["name"],
                    "actual_total_holdout": None,
                    "wape_fraction": None,
                    "mae": None,
                    "display_mode": "rank",
                    "trend_score": None,
                    "future_total": round(float(mean_value * FORECAST_DAYS), 2),
                    "insufficient_data": True,
                }
                continue

            train = series.iloc[:-FORECAST_DAYS]
            holdout = series.iloc[-FORECAST_DAYS:]
            try:
                fit, _ = fit_holt_damped(train)
                holdout_pred = np.maximum(np.asarray(fit.forecast(FORECAST_DAYS), dtype=float), 0.0)
                fit_all, _ = fit_holt_damped(series)
                future_pred = np.maximum(np.asarray(fit_all.forecast(FORECAST_DAYS), dtype=float), 0.0)
            except RuntimeError:
                holdout_pred = np.full(FORECAST_DAYS, mean_value)
                future_pred = np.full(FORECAST_DAYS, mean_value)

            actual = holdout.to_numpy(dtype=float)
            abs_error = np.abs(actual - holdout_pred)
            actual_total = float(actual.sum())
            wape_fraction = float(abs_error.sum() / actual_total) if actual_total > 0 else None
            mae = float(abs_error.mean())
            if wape_fraction is not None:
                total_abs += float(abs_error.sum())
                total_actual += actual_total
            display_mode = (
                "number"
                if (wape_fraction is not None and wape_fraction <= WAPE_LIMIT and actual_total >= 10)
                else "rank"
            )
            trend_score = None
            if last_7_total > 0:
                trend_score = round((float(future_pred.sum()) - last_7_total) / last_7_total, 3)
            future_predictions[menu_id] = future_pred
            per_menu[menu_id] = {
                "menu_id": menu_id,
                "slug": menu_info[menu_id]["slug"],
                "menu_name": menu_info[menu_id]["name"],
                "actual_total_holdout": int(actual_total),
                "wape_fraction": None if wape_fraction is None else round(wape_fraction, 4),
                "mae": round(mae, 2),
                "display_mode": display_mode,
                "trend_score": trend_score,
                "future_total": round(float(future_pred.sum()), 2),
                "insufficient_data": False,
            }

    pooled_wape = round(total_abs / total_actual, 4) if total_actual > 0 else None
    return {
        "data_days": data_days,
        "dataset_start_wib": daily.index.min().date().isoformat(),
        "dataset_end_wib": daily.index.max().date().isoformat(),
        "holdout_start_wib": daily.index[-FORECAST_DAYS].date().isoformat(),
        "holdout_end_wib": daily.index[-1].date().isoformat(),
        "future_start_wib": future_predictions.index.min().date().isoformat(),
        "future_end_wib": future_predictions.index.max().date().isoformat(),
        "pooled_wape_fraction": pooled_wape,
        "insufficient_data": insufficient,
        "per_menu": per_menu,
        "future_predictions": future_predictions,
    }


def build_note(result: dict, use_synthetic: bool = False) -> str:
    pooled = result["pooled_wape_fraction"]
    pooled_text = f"{pooled:.4f}" if pooled is not None else "NULL"
    data_label = (
        f"data sintetis {result['data_days']} hari"
        if use_synthetic
        else f"data {result['data_days']} hari"
    )
    return (
        f"Holdout {FORECAST_DAYS} hari, grain harian, event {TARGET_EVENT}, "
        f"{data_label} (latih {result['data_days'] - FORECAST_DAYS} hari), "
        f"WAPE gabungan {pooled_text}."
    )

def _future_rows(run_id, result: dict) -> list[dict]:
    """Susun baris menu_forecast dari hasil evaluate_and_forecast."""
    rows = []
    for date in result["future_predictions"].index:
        for menu_id in result["future_predictions"].columns:
            row = result["per_menu"][menu_id]
            rows.append(
                {
                    "run_id": run_id,
                    "menu_id": menu_id,
                    "forecast_date": date.date(),
                    "predicted_clicks": round(
                        float(result["future_predictions"].loc[date, menu_id]), 2
                    ),
                    "trend_score": row["trend_score"],
                    "wape": row["wape_fraction"],
                    "display_mode": row["display_mode"],
                }
            )
    return rows


def predict_menu_trend(cur, run_id, data_days: int = 30, use_synthetic: bool = False) -> dict:
    """Hitung prediksi tren menu dan tulis menu_forecast untuk run_id yang sama.

    Tidak membuat forecast_runs sendiri. Hanya menulis baris menu_forecast
    dan memperbarui kolom wape pada forecast_runs yang sudah dibuat main.py.
    Mengembalikan jumlah baris yang ditulis, WAPE gabungan, jumlah hari
    data, dan penanda data kurang.
    """
    daily, menus = load_daily_from_cursor(cur, data_days, use_synthetic)
    if daily.empty:
        return {
            "rows": 0,
            "pooled_wape_fraction": None,
            "data_days": 0,
            "insufficient_data": True,
            "per_menu": {},
        }
    result = evaluate_and_forecast(daily, menus)
    rows = _future_rows(run_id, result)
    cur.executemany(
        "INSERT INTO menu_forecast "
        "(run_id, menu_id, forecast_date, predicted_clicks, trend_score, wape, display_mode) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s)",
        [
            (
                row["run_id"],
                row["menu_id"],
                row["forecast_date"],
                row["predicted_clicks"],
                row["trend_score"],
                row["wape"],
                row["display_mode"],
            )
            for row in rows
        ],
    )
    cur.execute(
        "UPDATE forecast_runs SET wape = %s WHERE run_id = %s",
        (result["pooled_wape_fraction"], run_id),
    )
    return {
        "rows": len(rows),
        "pooled_wape_fraction": result["pooled_wape_fraction"],
        "data_days": result["data_days"],
        "insufficient_data": result["insufficient_data"],
        "per_menu": result["per_menu"],
    }

def main() -> None:
    parser = argparse.ArgumentParser(
        description="Pratinjau baca saja prediksi tren menu (tanpa tulis)."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        required=True,
        help="Hanya baca + cetak usulan, tanpa tulis.",
    )
    parser.add_argument(
        "--days", type=int, default=30, help="Jendela hari terakhir yang dibaca."
    )
    parser.add_argument(
        "--use-synthetic",
        action="store_true",
        help="Hanya data sintetis (is_synthetic = true).",
    )
    args = parser.parse_args()

    load_dotenv()
    database_url = os.environ.get("FORECAST_DB_URL") or os.environ.get("DATABASE_URL")
    if not database_url:
        raise SystemExit(
            "BERHENTI: FORECAST_DB_URL maupun DATABASE_URL tidak ditemukan di .env."
        )

    conn = psycopg2.connect(database_url)
    try:
        with conn.cursor() as cur:
            daily, menus = load_daily_from_cursor(cur, args.days, args.use_synthetic)
    finally:
        conn.close()

    if daily.empty:
        print(f"Tidak ada event {TARGET_EVENT} dalam {args.days} hari terakhir.")
        print("DRY-RUN: tidak ada yang ditulis ke database.", flush=True)
        return

    result = evaluate_and_forecast(daily, menus)
    note = build_note(result, use_synthetic=args.use_synthetic)

    print(
        f"Event: {TARGET_EVENT}, tanggal WIB, data {result['data_days']} hari.",
        flush=True,
    )
    print(f"Dataset: {result['dataset_start_wib']} s.d. {result['dataset_end_wib']}.", flush=True)
    print(f"Holdout: {result['holdout_start_wib']} s.d. {result['holdout_end_wib']}.", flush=True)
    print(f"Forecast: {result['future_start_wib']} s.d. {result['future_end_wib']}.", flush=True)
    print("", flush=True)
    for menu_id, row in result["per_menu"].items():
        wape_text = "NULL" if row["wape_fraction"] is None else f"{row['wape_fraction']:.4f}"
        print(
            f"{row['menu_name']} ({row['slug']}): aktual holdout {row['actual_total_holdout']}, "
            f"WAPE {wape_text}, display_mode {row['display_mode']}, "
            f"trend_score {row['trend_score']}, prediksi 7 hari total {row['future_total']}",
            flush=True,
        )
    print("", flush=True)
    print(f"WAPE gabungan: {result['pooled_wape_fraction']}, target < {WAPE_LIMIT}.", flush=True)
    print(f"Note: {note}", flush=True)
    print("DRY-RUN: tidak ada yang ditulis ke database.", flush=True)

if __name__ == "__main__":
    main()