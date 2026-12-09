import sys
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

ML_PIPELINE_DIR = Path(__file__).resolve().parent.parent
if str(ML_PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_PIPELINE_DIR))

from load_synthetic_events import build_placeholder_map, menu_uuid, resolve_rows  # noqa: E402


def test_build_placeholder_map_resolves_slug():
    real_id = UUID("11111111-1111-1111-1111-111111111111")
    placeholder_map = build_placeholder_map([(real_id, "classic-mac")])
    assert placeholder_map[menu_uuid("classic-mac")] == real_id


def test_resolve_rows_replaces_placeholder_with_real_id():
    real_id = UUID("11111111-1111-1111-1111-111111111111")
    placeholder_map = {menu_uuid("classic-mac"): real_id}
    rows = [
        {
            "session_id": "0123456789abcdef",
            "event_type": "menu_view",
            "menu_id": menu_uuid("classic-mac"),
            "utm_source": "direct",
            "utm_medium": "",
            "utm_campaign": "",
            "utm_content": "",
            "is_synthetic": "true",
            "created_at": datetime(2026, 1, 10, 10, 0, tzinfo=timezone.utc).isoformat(),
        },
        {
            "session_id": "0123456789abcdef",
            "event_type": "page_view",
            "menu_id": "",
            "utm_source": "direct",
            "utm_medium": "",
            "utm_campaign": "",
            "utm_content": "",
            "is_synthetic": "true",
            "created_at": datetime(2026, 1, 10, 10, 0, tzinfo=timezone.utc).isoformat(),
        },
    ]
    resolved = resolve_rows(rows, placeholder_map)
    assert resolved[0][2] == real_id
    assert resolved[1][2] is None
    assert resolved[0][4] is None
    assert resolved[0][5] is None
    assert resolved[0][6] is None


def test_resolve_rows_keeps_nonempty_utm():
    real_id = UUID("11111111-1111-1111-1111-111111111111")
    placeholder_map = {menu_uuid("classic-mac"): real_id}
    rows = [
        {
            "session_id": "0123456789abcdef",
            "event_type": "menu_view",
            "menu_id": menu_uuid("classic-mac"),
            "utm_source": "instagram",
            "utm_medium": "social",
            "utm_campaign": "classic-mac",
            "utm_content": "01234567-a",
            "is_synthetic": "true",
            "created_at": datetime(2026, 1, 10, 10, 0, tzinfo=timezone.utc).isoformat(),
        },
    ]
    resolved = resolve_rows(rows, placeholder_map)
    assert resolved[0][4] == "social"
    assert resolved[0][5] == "classic-mac"
    assert resolved[0][6] == "01234567-a"