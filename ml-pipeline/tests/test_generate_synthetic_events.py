import sys
from datetime import date, datetime, timezone
from pathlib import Path

ML_PIPELINE_DIR = Path(__file__).resolve().parent.parent
if str(ML_PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_PIPELINE_DIR))

from generate_synthetic_events import generate, menu_uuid, validate  # noqa: E402


def _menus():
    return [
        {
            "name": "Classic Mac",
            "slug": "classic-mac",
            "daily_views": 25,
            "trend": 0.0,
            "wa_rate": 0.1,
            "menu_id": menu_uuid("classic-mac"),
        },
        {
            "name": "Signature Mac",
            "slug": "signature-mac",
            "daily_views": 25,
            "trend": 0.01,
            "wa_rate": 0.18,
            "menu_id": menu_uuid("signature-mac"),
        },
    ]


def _row(menu_id, event_type="menu_view"):
    return {
        "session_id": "0123456789abcdef",
        "event_type": event_type,
        "menu_id": menu_id,
        "utm_source": "direct",
        "utm_medium": "",
        "utm_campaign": "",
        "utm_content": "",
        "is_synthetic": "true",
        "created_at": datetime(2026, 1, 10, 10, 0, tzinfo=timezone.utc).isoformat(),
    }


def test_generate_small_fixed_seed_validates():
    menus = _menus()
    end_day = date(2026, 1, 10)
    rows, start_day = generate(menus, 2, end_day, 42, 25.0)
    assert rows
    assert validate(rows, menus, 2, end_day) == []
    assert all(
        r["menu_id"] == "" for r in rows if r["event_type"] == "page_view"
    )
    assert all(
        r["menu_id"] for r in rows if r["event_type"] in ("menu_view", "wa_click")
    )


def test_generate_same_seed_is_deterministic():
    menus = _menus()
    end_day = date(2026, 1, 10)
    first, _ = generate(menus, 2, end_day, 42, 25.0)
    second, _ = generate(menus, 2, end_day, 42, 25.0)
    assert first == second


def test_validate_rejects_menu_view_without_menu_id():
    menus = _menus()
    errors = validate([_row("")], menus, 1, date(2026, 1, 10))
    assert any("tanpa menu_id" in e for e in errors)


def test_validate_rejects_unknown_menu_id():
    menus = _menus()
    errors = validate([_row("00000000-0000-0000-0000-000000000000")], menus, 1, date(2026, 1, 10))
    assert any("tidak ada di daftar menu" in e for e in errors)