"""Load data sintetis hasil generator ke tabel events.

Membaca CSV dari generate_synthetic_events.py, mengganti menu_id
placeholder (uuid5 dari slug) dengan menus.id asli lewat pencocokan
slug, lalu menulisnya dengan is_synthetic = true.

Koneksi hanya lewat SYNTHETIC_DB_URL (role synthetic_loader).
Jangan memakai DATABASE_URL / FORECAST_DB_URL di sini, karena peran
itu tidak berhak menulis tabel events. Nilai URL tidak pernah
dicetak. File env hanya dibaca bila ada; isinya tidak ikut
di-commit.

Loader berhenti tanpa menulis apa pun bila sudah ada baris
is_synthetic = true di database, supaya load tidak dobel.
Menghapus data lama, bila perlu, adalah langkah terpisah di luar
script ini.
"""

import argparse
import csv
import os
import sys
import uuid
from collections import Counter
from datetime import datetime

import psycopg2
from dotenv import load_dotenv
from psycopg2.extras import execute_values

# Rumus yang sama persis seperti di generate_synthetic_events.py.
# Jangan diubah tanpa mengubah generator juga.
UUID_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "djajan:menu")

EVENT_TYPES = ("page_view", "menu_view", "wa_click")

COLUMNS = (
    "session_id",
    "event_type",
    "menu_id",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "is_synthetic",
    "created_at",
)


def menu_uuid(slug):
    """Placeholder menu_id untuk satu slug, sama seperti generator."""
    return str(uuid.uuid5(UUID_NAMESPACE, "djajan:menu:" + slug))


def build_placeholder_map(menu_rows):
    """Peta placeholder uuid5 -> menus.id asli, dari baris (id, slug)."""
    placeholder_map = {}
    for menu_id, slug in menu_rows:
        if not slug:
            raise ValueError("tabel menus punya baris tanpa slug")
        placeholder = menu_uuid(slug)
        if placeholder in placeholder_map:
            raise ValueError(f"placeholder duplikat untuk slug: {slug}")
        placeholder_map[placeholder] = menu_id
    if not placeholder_map:
        raise ValueError("tabel menus kosong, tidak ada menu untuk dipetakan")
    return placeholder_map


def resolve_rows(rows, placeholder_map):
    """Ganti menu_id placeholder dengan id asli, dan validasi baris.

    Mengembalikan daftar tuple siap insert, dengan urutan COLUMNS.
    Baris yang tidak valid membuat ValueError berisi nomor baris CSV
    (baris data pertama = 2, karena baris 1 adalah header).
    """
    resolved = []
    for i, row in enumerate(rows, start=2):
        missing = [c for c in COLUMNS if c not in row]
        if missing:
            raise ValueError(f"baris {i}: kolom hilang: {', '.join(missing)}")
        event_type = row["event_type"]
        if event_type not in EVENT_TYPES:
            raise ValueError(f"baris {i}: event_type tidak dikenal: {event_type}")
        if row["is_synthetic"] != "true":
            raise ValueError(f"baris {i}: is_synthetic bukan true")
        menu_id = row["menu_id"]
        if event_type in ("menu_view", "wa_click") and not menu_id:
            raise ValueError(f"baris {i}: {event_type} tanpa menu_id")
        if menu_id:
            if menu_id not in placeholder_map:
                raise ValueError(f"baris {i}: menu_id tidak ada di daftar menu")
            menu_id = placeholder_map[menu_id]
        else:
            menu_id = None
        try:
            created_at = datetime.fromisoformat(row["created_at"])
        except ValueError:
            raise ValueError(f"baris {i}: created_at tidak bisa dibaca")
        if created_at.tzinfo is None:
            raise ValueError(f"baris {i}: created_at tanpa zona waktu")
        resolved.append(
            (
                row["session_id"],
                event_type,
                menu_id,
                row["utm_source"],
                row["utm_medium"] or None,
                row["utm_campaign"] or None,
                row["utm_content"] or None,
                True,
                created_at,
            )
        )
    if not resolved:
        raise ValueError("CSV kosong, tidak ada baris untuk di-load")
    return resolved


def load(csv_path, database_url, batch_size=500, dry_run=False):
    """Load satu file CSV ke tabel events. Mengembalikan jumlah baris."""
    with psycopg2.connect(database_url) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, slug FROM menus")
            placeholder_map = build_placeholder_map(cur.fetchall())
            cur.execute(
                "SELECT COUNT(*) FROM events WHERE is_synthetic = true"
            )
            existing = cur.fetchone()[0]
            if existing:
                print(
                    f"Berhenti: sudah ada {existing} baris sintetis, "
                    "tidak ada baris yang ditulis."
                )
                return 0
            with open(csv_path, newline="", encoding="utf-8") as f:
                rows = list(csv.DictReader(f))
            resolved = resolve_rows(rows, placeholder_map)
            counts = Counter(r[1] for r in resolved)
            if dry_run:
                print(f"Dry run: {len(resolved)} baris akan ditulis.")
                print("Per event_type:", dict(counts))
                return len(resolved)
            execute_values(
                cur,
                "INSERT INTO events "
                "(session_id, event_type, menu_id, utm_source, "
                "utm_medium, utm_campaign, utm_content, is_synthetic, "
                "created_at) VALUES %s",
                resolved,
                page_size=batch_size,
            )
        conn.commit()
    print(f"OK: {len(resolved)} baris ditulis.")
    print("Per event_type:", dict(counts))
    return len(resolved)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", default="events.csv",
                        help="File CSV hasil generator.")
    parser.add_argument("--env-file", default=".env.synthetic",
                        help="File env berisi SYNTHETIC_DB_URL. "
                        "Bila file tidak ada, dipakai variabel env "
                        "yang sudah diset.")
    parser.add_argument("--batch-size", type=int, default=500)
    parser.add_argument("--dry-run", action="store_true",
                        help="Cek pemetaan dan validasi tanpa menulis.")
    args = parser.parse_args(argv)

    if args.env_file and os.path.exists(args.env_file):
        load_dotenv(args.env_file)
    database_url = os.environ.get("SYNTHETIC_DB_URL")
    if not database_url:
        print("Error: SYNTHETIC_DB_URL tidak ditemukan.", file=sys.stderr)
        return 2
    try:
        load(args.csv, database_url,
             batch_size=args.batch_size, dry_run=args.dry_run)
    except (ValueError, FileNotFoundError, psycopg2.Error) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())