import sys
from pathlib import Path

import pandas as pd

ML_PIPELINE_DIR = Path(__file__).resolve().parent.parent

if str(ML_PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_PIPELINE_DIR))

import predict_trend_db  # noqa: E402


class FakeCursor:
    def __init__(self):
        self.executemany_calls = []
        self.execute_calls = []

    def executemany(self, sql, params):
        self.executemany_calls.append((sql, list(params)))

    def execute(self, sql, params=None):
        self.execute_calls.append((sql, params))


def test_build_daily_fills_missing_days_and_menus():
    menus = pd.DataFrame(
        [
            {"id": "11111111-1111-1111-1111-111111111111", "slug": "a", "name": "A"},
            {"id": "22222222-2222-2222-2222-222222222222", "slug": "b", "name": "B"},
        ]
    )
    rows = [
        (pd.Timestamp("2026-11-27").date(), "11111111-1111-1111-1111-111111111111", 3),
        (pd.Timestamp("2026-11-29").date(), "11111111-1111-1111-1111-111111111111", 5),
    ]
    daily = predict_trend_db._build_daily(menus, rows)
    assert list(daily.index) == [
        pd.Timestamp("2026-11-27"),
        pd.Timestamp("2026-11-28"),
        pd.Timestamp("2026-11-29"),
    ]
    assert daily.loc["2026-11-28", "11111111-1111-1111-1111-111111111111"] == 0
    assert daily["22222222-2222-2222-2222-222222222222"].sum() == 0


def test_predict_menu_trend_writes_forecast_and_wape(monkeypatch):
    idx = pd.date_range("2026-11-15", periods=14, freq="D")
    daily = pd.DataFrame(
        {"11111111-1111-1111-1111-111111111111": [10.0] * 14}, index=idx
    )
    daily.index.name = "date_wib"
    menus = pd.DataFrame(
        [{"id": "11111111-1111-1111-1111-111111111111", "slug": "a", "name": "A"}]
    )
    monkeypatch.setattr(
        predict_trend_db,
        "load_daily_from_cursor",
        lambda cur, data_days, use_synthetic: (daily, menus),
    )
    cur = FakeCursor()
    result = predict_trend_db.predict_menu_trend(
        cur, "run-123", data_days=14, use_synthetic=True
    )
    assert result["rows"] == 7
    assert result["insufficient_data"] is False
    assert result["pooled_wape_fraction"] is not None
    assert result["pooled_wape_fraction"] < 0.25
    assert len(cur.executemany_calls) == 1
    assert "INSERT INTO menu_forecast" in cur.executemany_calls[0][0]
    assert len(cur.executemany_calls[0][1]) == 7
    assert any(
        "UPDATE forecast_runs SET wape" in sql for sql, _ in cur.execute_calls
    )


def test_predict_menu_trend_no_data_returns_zero_rows(monkeypatch):
    menus = pd.DataFrame(
        [{"id": "11111111-1111-1111-1111-111111111111", "slug": "a", "name": "A"}]
    )
    empty = pd.DataFrame(
        columns=["11111111-1111-1111-1111-111111111111"], dtype=float
    )
    monkeypatch.setattr(
        predict_trend_db,
        "load_daily_from_cursor",
        lambda cur, data_days, use_synthetic: (empty, menus),
    )
    cur = FakeCursor()
    result = predict_trend_db.predict_menu_trend(
        cur, "run-123", data_days=30, use_synthetic=False
    )
    assert result == {
        "rows": 0,
        "pooled_wape_fraction": None,
        "data_days": 0,
        "insufficient_data": True,
        "per_menu": {},
    }
    assert cur.executemany_calls == []
def test_evaluate_and_forecast_constant_and_empty_menu():
    idx = pd.date_range("2026-11-15", periods=14, freq="D")
    daily = pd.DataFrame(
        {
            "11111111-1111-1111-1111-111111111111": [10.0] * 14,
            "22222222-2222-2222-2222-222222222222": [0.0] * 14,
        },
        index=idx,
    )
    daily.index.name = "date_wib"
    menus = pd.DataFrame(
        [
            {"id": "11111111-1111-1111-1111-111111111111", "slug": "a", "name": "A"},
            {"id": "22222222-2222-2222-2222-222222222222", "slug": "b", "name": "B"},
        ]
    )
    result = predict_trend_db.evaluate_and_forecast(daily, menus)
    assert result["data_days"] == 14
    assert result["insufficient_data"] is False
    constant = result["per_menu"]["11111111-1111-1111-1111-111111111111"]
    assert constant["actual_total_holdout"] == 70
    assert constant["display_mode"] == "number"
    assert constant["wape_fraction"] is not None
    assert constant["wape_fraction"] < 0.25
    assert 60 <= constant["future_total"] <= 80
    empty = result["per_menu"]["22222222-2222-2222-2222-222222222222"]
    assert empty["wape_fraction"] is None
    assert empty["display_mode"] == "rank"
    assert empty["trend_score"] is None
    assert empty["future_total"] == 0.0
    assert result["pooled_wape_fraction"] == constant["wape_fraction"]


def test_evaluate_and_forecast_short_data_does_not_crash():
    idx = pd.date_range("2026-11-22", periods=7, freq="D")
    daily = pd.DataFrame(
        {"11111111-1111-1111-1111-111111111111": [5.0] * 7}, index=idx
    )
    daily.index.name = "date_wib"
    menus = pd.DataFrame(
        [{"id": "11111111-1111-1111-1111-111111111111", "slug": "a", "name": "A"}]
    )
    result = predict_trend_db.evaluate_and_forecast(daily, menus)
    assert result["insufficient_data"] is True
    assert result["pooled_wape_fraction"] is None
    row = result["per_menu"]["11111111-1111-1111-1111-111111111111"]
    assert row["insufficient_data"] is True
    assert row["display_mode"] == "rank"
    assert row["future_total"] == 35.0