#!/usr/bin/env python3
"""Generator data sintetis events 60 hari untuk T12 capstone Djajan.

Tujuan: menghasilkan events.csv yang bentuknya SAMA PERSIS dengan tabel
`events` di docs/DATA_MODEL.md (repo CapstoneProjectA26-CS271/djajan, main,
dicek 26 Nov 2026), tanpa database dan tanpa connection string.

Yang TIDAK dilakukan script ini:
- Tidak menulis ke database. String Supabase baru dibutuhkan saat load.
- Tidak menebak daftar menu. Daftar menu dibaca dari file JSON masukan.
- Tidak memakai 3 menu contoh prototipe PKL sebagai menu Djajan.

Kolom output (tanpa kolom `id`, karena itu bigserial di database):
  session_id, event_type, menu_id, utm_source, utm_medium,
  utm_campaign, utm_content, is_synthetic, created_at

Aturan yang dijaga (sesuai DATA_MODEL.md):
- event_type hanya: page_view, menu_view, wa_click.
- menu_id kosong HANYA untuk page_view beranda. menu_view dan wa_click
  selalu punya menu_id.
- is_synthetic selalu true.
- utm_source: direct / instagram / threads / whatsapp / facebook.
  Tanpa UTM -> direct, dan utm_medium/utm_campaign/utm_content kosong.
  Dengan UTM -> utm_medium = social, utm_campaign = slug menu,
  utm_content = <8 hex>-<varian a/b/c>.
- created_at timestamptz UTC (jam dibuat dalam WIB lalu diubah ke UTC).
- menu_id di sini adalah UUID deterministik dari slug (uuid5), BUKAN id
  asli dari tabel menus. Saat load ke database, menu_id HARUS diganti
  dengan menus.id asli lewat pencocokan slug. File pemetaan slug->uuid
  ditulis ke --menus-out untuk keperluan validasi lokal saja.

Cara pakai (di laptop, di dalam folder ml-pipeline, venv aktif):
  python generate_synthetic_events.py --menus menus.json --out events.csv

Isi menus.json: daftar menu dari seed:menus di repo (8 menu berlabel
"[Data contoh]"). Contoh format ada di menus_template.json.
Hanya stdlib Python, tanpa pandas/numpy.
"""

import argparse
import csv
import json
import math
import random
import re
import sys
import uuid
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone

EVENT_TYPES = ("page_view", "menu_view", "wa_click")
UTM_SOURCES = ("direct", "instagram", "threads", "whatsapp", "facebook")
COLUMNS = [
    "session_id",
    "event_type",
    "menu_id",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "is_synthetic",
    "created_at",
]
# Bobot jam WIB (0-23): ramai siang dan sore/malam, sepi dini hari.
HOUR_WEIGHTS = [1, 1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 8, 7, 8, 9, 10, 10, 9, 7, 4, 2]
WIB = timezone(timedelta(hours=7))
UUID_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "djajan:menu")


def poisson(rng, lam):
    """Poisson sederhana (Knuth), cukup untuk lam kecil seperti di sini."""
    if lam <= 0:
        return 0
    threshold = math.exp(-lam)
    k, p = 0, 1.0
    while True:
        p *= rng.random()
        if p <= threshold:
            return k
        k += 1


def menu_uuid(slug):
    return str(uuid.uuid5(UUID_NAMESPACE, "djajan:menu:" + slug))


def pick_hour(rng):
    return rng.choices(range(24), weights=HOUR_WEIGHTS, k=1)[0]


def session_utm(rng):
    """Satu sumber UTM per sesi, dipakai semua event dalam sesi itu."""
    source = rng.choices(
        UTM_SOURCES, weights=(0.50, 0.20, 0.10, 0.12, 0.08), k=1
    )[0]
    if source == "direct":
        return source, "", ""
    group = "".join(rng.choices("0123456789abcdef", k=8))
    variant = rng.choice("abc")
    return source, "social", group + "-" + variant


def generate(menus, days, end_day, seed, daily_views_default):
    rng = random.Random(seed)
    rows = []
    start_day = end_day - timedelta(days=days - 1)
    for day_offset in range(days):
        day = start_day + timedelta(days=day_offset)
        total_views = 0
        for menu in menus:
            base = float(menu.get("daily_views", daily_views_default))
            trend = float(menu.get("trend", 0.0))
            expected = max(0.0, base * (1.0 + trend * day_offset))
            n_views = poisson(rng, expected)
            total_views += n_views
            for _ in range(n_views):
                session_id = "".join(rng.choices("0123456789abcdef", k=16))
                source, medium, content = session_utm(rng)
                hour = pick_hour(rng)
                minute = rng.randrange(0, 57) if hour == 23 else rng.randrange(0, 60)
                base_time = datetime(
                    day.year, day.month, day.day, hour, minute,
                    rng.randrange(0, 60), tzinfo=WIB,
                )
                step = 0
                session_rows = []
                if rng.random() < 0.45:
                    # page_view beranda: menu_id kosong.
                    session_rows.append(("page_view", ""))
                if rng.random() < 0.30:
                    # page_view halaman menu/katalog: menu_id terisi.
                    session_rows.append(("page_view", menu["menu_id"]))
                session_rows.append(("menu_view", menu["menu_id"]))
                if rng.random() < float(menu.get("wa_rate", 0.12)):
                    session_rows.append(("wa_click", menu["menu_id"]))
                for event_type, menu_id in session_rows:
                    moment = base_time + timedelta(minutes=step)
                    step += rng.randrange(0, 4)
                    campaign = menu["slug"] if (menu_id and source != "direct") else ""
                    rows.append(
                        {
                            "session_id": session_id,
                            "event_type": event_type,
                            "menu_id": menu_id,
                            "utm_source": source,
                            "utm_medium": medium,
                            "utm_campaign": campaign,
                            "utm_content": content if source != "direct" else "",
                            "is_synthetic": "true",
                            "created_at": moment.astimezone(timezone.utc).isoformat(),
                        }
                    )
        # Sesi beranda saja, tanpa melihat menu.
        n_home = poisson(rng, max(5.0, 0.3 * total_views))
        for _ in range(n_home):
            session_id = "".join(rng.choices("0123456789abcdef", k=16))
            source, medium, content = session_utm(rng)
            hour = pick_hour(rng)
            minute = rng.randrange(0, 57) if hour == 23 else rng.randrange(0, 60)
            moment = datetime(
                day.year, day.month, day.day, hour, minute,
                rng.randrange(0, 60), tzinfo=WIB,
            )
            rows.append(
                {
                    "session_id": session_id,
                    "event_type": "page_view",
                    "menu_id": "",
                    "utm_source": source,
                    "utm_medium": medium,
                    "utm_campaign": "",
                    "utm_content": content if source != "direct" else "",
                    "is_synthetic": "true",
                    "created_at": moment.astimezone(timezone.utc).isoformat(),
                }
            )
    rows.sort(key=lambda r: r["created_at"])
    return rows, start_day


def validate(rows, menus, days, end_day):
    """Cek ulang aturan DATA_MODEL.md pada hasil yang dibangkitkan."""
    errors = []
    slug_by_id = {m["menu_id"]: m["slug"] for m in menus}
    seen_sessions = defaultdict(list)
    dates_wib = set()
    for i, r in enumerate(rows, start=2):
        if r["event_type"] not in EVENT_TYPES:
            errors.append(f"baris {i}: event_type tidak dikenal: {r['event_type']}")
        if r["is_synthetic"] != "true":
            errors.append(f"baris {i}: is_synthetic bukan true")
        if r["event_type"] in ("menu_view", "wa_click") and not r["menu_id"]:
            errors.append(f"baris {i}: {r['event_type']} tanpa menu_id")
        if r["menu_id"] and r["menu_id"] not in slug_by_id:
            errors.append(f"baris {i}: menu_id tidak ada di daftar menu")
        if r["utm_source"] not in UTM_SOURCES:
            errors.append(f"baris {i}: utm_source tidak dikenal: {r['utm_source']}")
        if r["utm_source"] == "direct":
            if r["utm_medium"] or r["utm_campaign"] or r["utm_content"]:
                errors.append(f"baris {i}: direct tapi kolom UTM terisi")
        else:
            if r["utm_medium"] != "social":
                errors.append(f"baris {i}: utm_medium bukan social")
            if r["menu_id"] and r["utm_campaign"] != slug_by_id.get(r["menu_id"]):
                errors.append(f"baris {i}: utm_campaign bukan slug menu")
            if not re.fullmatch(r"[0-9a-f]{8}-[abc]", r["utm_content"]):
                errors.append(f"baris {i}: utm_content tidak sesuai format")
        try:
            moment = datetime.fromisoformat(r["created_at"])
        except ValueError:
            errors.append(f"baris {i}: created_at tidak bisa dibaca")
            continue
        dates_wib.add(moment.astimezone(WIB).date())
        seen_sessions[r["session_id"]].append(r)
    start_day = end_day - timedelta(days=days - 1)
    expected_dates = {start_day + timedelta(days=d) for d in range(days)}
    if dates_wib != expected_dates:
        errors.append(
            f"tanggal WIB: {len(dates_wib)} hari, harus {days} hari "
            f"{start_day} s.d. {end_day}"
        )
    for session_id, events in seen_sessions.items():
        for j, r in enumerate(events):
            if r["event_type"] == "wa_click":
                earlier = [
                    e for e in events[:j]
                    if e["event_type"] == "menu_view"
                    and e["menu_id"] == r["menu_id"]
                ]
                if not earlier:
                    errors.append(
                        f"sesi {session_id}: wa_click tanpa menu_view menu yang sama"
                    )
    return errors


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--menus", required=True, help="File JSON daftar menu.")
    parser.add_argument("--days", type=int, default=60)
    parser.add_argument(
        "--end", default=None,
        help="Tanggal akhir WIB (YYYY-MM-DD). Default: hari ini.",
    )
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--daily-views", type=float, default=25.0,
                        help="Rata-rata menu_view per menu per hari bila "
                        "tidak disebut di menus.json.")
    parser.add_argument("--out", default="events.csv")
    parser.add_argument("--menus-out", default="menus_resolved.json")
    args = parser.parse_args(argv)

    with open(args.menus, encoding="utf-8") as f:
        raw_menus = json.load(f)
    menus = []
    seen_slugs = set()
    for m in raw_menus:
        slug = m["slug"]
        if slug in seen_slugs:
            print(f"slug duplikat di menus.json: {slug}", file=sys.stderr)
            return 2
        seen_slugs.add(slug)
        menus.append({**m, "menu_id": menu_uuid(slug)})
    if not menus:
        print("menus.json kosong.", file=sys.stderr)
        return 2

    end_day = date.fromisoformat(args.end) if args.end else date.today()
    rows, start_day = generate(menus, args.days, end_day, args.seed,
                               args.daily_views)
    errors = validate(rows, menus, args.days, end_day)
    if errors:
        print("VALIDASI GAGAL:", file=sys.stderr)
        for e in errors[:20]:
            print(" - " + e, file=sys.stderr)
        return 1

    with open(args.out, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=COLUMNS)
        writer.writeheader()
        writer.writerows(rows)
    with open(args.menus_out, "w", encoding="utf-8") as f:
        json.dump(
            [
                {
                    "slug": m["slug"],
                    "name": m.get("name", ""),
                    "menu_id_placeholder": m["menu_id"],
                    "catatan": "UUID placeholder dari slug. Ganti dengan "
                    "menus.id asli saat load ke database.",
                }
                for m in menus
            ],
            f, ensure_ascii=False, indent=2,
        )

    counts = Counter(r["event_type"] for r in rows)
    per_menu = Counter(
        r["menu_id"] for r in rows if r["event_type"] == "menu_view"
    )
    print(f"OK: {len(rows)} baris, {args.days} hari "
          f"({start_day} s.d. {end_day} WIB), seed {args.seed}.")
    print("Per event_type:", dict(counts))
    print("menu_view per menu (menu_id placeholder):", dict(per_menu))
    print(f"File: {args.out} dan {args.menus_out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
