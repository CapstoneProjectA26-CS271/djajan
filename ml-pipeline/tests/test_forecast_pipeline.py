import sys
from pathlib import Path
from unittest.mock import MagicMock

import pytest

ML_PIPELINE_DIR = Path(__file__).resolve().parent.parent
if str(ML_PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(ML_PIPELINE_DIR))

import main as pipeline_main  # noqa: E402
from posting_time_stats import SUPPORTED_CHANNELS, posting_time_stats  # noqa: E402


def test_posting_time_stats_executes_wa_click_query():
    cur = MagicMock()
    cur.rowcount = 4

    rows = posting_time_stats(cur, "run-123", data_days=30, use_synthetic=False)

    assert rows == 4
    cur.execute.assert_called_once()
    sql, params = cur.execute.call_args[0]
    assert "event_type = 'wa_click'" in sql
    assert "AT TIME ZONE 'Asia/Jakarta'" in sql
    assert "LOWER(TRIM(utm_source)) IN %s" in sql
    assert "ON CONFLICT (run_id, channel, hour) DO UPDATE" in sql
    assert params == (False, SUPPORTED_CHANNELS, 30, "run-123")


def test_posting_time_stats_rejects_non_positive_days():
    cur = MagicMock()
    with pytest.raises(ValueError, match="data_days"):
        posting_time_stats(cur, "run-123", data_days=0)


def test_get_database_url_prefers_forecast_db_url(monkeypatch):
    monkeypatch.setenv("FORECAST_DB_URL", "postgresql://forecast_job@db.example.com/postgres")
    monkeypatch.setenv("DATABASE_URL", "postgresql://local@localhost:5433/djajan")
    assert pipeline_main.get_database_url() == "postgresql://forecast_job@db.example.com/postgres"

    monkeypatch.delenv("FORECAST_DB_URL")
    assert pipeline_main.get_database_url() == "postgresql://local@localhost:5433/djajan"


def test_build_connect_kwargs_local_vs_remote(tmp_path):
    fake_ca = tmp_path / "prod-ca-2021.crt"
    fake_ca.write_text("dummy-ca", encoding="utf-8")

    local_kwargs = pipeline_main.build_connect_kwargs(
        "postgresql://djajan:djajan@localhost:5433/djajan",
        ca_path=fake_ca,
    )
    assert local_kwargs == {"connect_timeout": 10}

    remote_kwargs = pipeline_main.build_connect_kwargs(
        "postgresql://forecast_job.ref:pass@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres",
        ca_path=fake_ca,
    )
    assert remote_kwargs == {
        "connect_timeout": 10,
        "sslmode": "verify-full",
        "sslrootcert": str(fake_ca),
    }

    explicit_ssl_kwargs = pipeline_main.build_connect_kwargs(
        "postgresql://forecast_job.ref:pass@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require",
        ca_path=fake_ca,
    )
    assert explicit_ssl_kwargs == {"connect_timeout": 10}


def test_run_pipeline_success(monkeypatch):
    cur = MagicMock()
    cur.fetchone.side_effect = [("run-abc",), (7,)]
    cur.rowcount = 5
    cur.__enter__.return_value = cur
    cur.__exit__.return_value = False

    conn = MagicMock()
    conn.closed = 0
    conn.cursor.return_value = cur
    conn.__enter__.return_value = conn
    conn.__exit__.return_value = False

    monkeypatch.setattr(
        pipeline_main,
        "predict_menu_trend",
        lambda cur, run_id, **kwargs: {
            "rows": 28,
            "pooled_wape_fraction": 0.1611,
            "data_days": 60,
            "insufficient_data": False,
            "per_menu": {},
        },
    )

    status = pipeline_main.run_pipeline(conn, data_days=30, use_synthetic=False)

    assert status == "success"
    last_sql, last_params = cur.execute.call_args_list[-1][0]
    assert "UPDATE forecast_runs" in last_sql
    assert last_params == (
        "success",
        7,
        "posting_time_stats: 5 baris dari 7 hari data; menu_forecast: 28 baris; WAPE gabungan 0.1611.",
        "run-abc",
    )


def test_run_pipeline_insufficient_data(monkeypatch):
    cur = MagicMock()
    cur.fetchone.side_effect = [("run-empty",), (0,)]
    cur.rowcount = 0
    cur.__enter__.return_value = cur
    cur.__exit__.return_value = False

    conn = MagicMock()
    conn.closed = 0
    conn.cursor.return_value = cur
    conn.__enter__.return_value = conn
    conn.__exit__.return_value = False

    monkeypatch.setattr(
        pipeline_main,
        "predict_menu_trend",
        lambda cur, run_id, **kwargs: {
            "rows": 0,
            "pooled_wape_fraction": None,
            "data_days": 0,
            "insufficient_data": True,
            "per_menu": {},
        },
    )

    status = pipeline_main.run_pipeline(conn, data_days=30, use_synthetic=False)

    assert status == "insufficient_data"
    last_sql, last_params = cur.execute.call_args_list[-1][0]
    assert "UPDATE forecast_runs" in last_sql
    assert last_params[0] == "insufficient_data"
    assert last_params[1] == 0
    assert last_params[3] == "run-empty"


def test_run_pipeline_records_failed_and_reraises(monkeypatch):
    cur = MagicMock()
    cur.fetchone.return_value = ("run-fail",)
    cur.__enter__.return_value = cur
    cur.__exit__.return_value = False

    conn = MagicMock()
    conn.closed = 0
    conn.cursor.return_value = cur
    conn.__enter__.return_value = conn
    conn.__exit__.return_value = False

    def explode(*args, **kwargs):
        raise RuntimeError("db error")

    monkeypatch.setattr(pipeline_main, "count_available_days", explode)

    with pytest.raises(RuntimeError, match="db error"):
        pipeline_main.run_pipeline(conn, data_days=30, use_synthetic=False)

    conn.rollback.assert_called_once()
    last_sql, last_params = cur.execute.call_args_list[-1][0]
    assert "SET status = 'failed'" in last_sql
    assert last_params == ("db error", "run-fail")

def test_run_pipeline_insufficient_when_menu_missing(monkeypatch):
    cur = MagicMock()
    cur.fetchone.side_effect = [("run-menu",), (7,)]
    cur.rowcount = 5
    cur.__enter__.return_value = cur
    cur.__exit__.return_value = False

    conn = MagicMock()
    conn.closed = 0
    conn.cursor.return_value = cur
    conn.__enter__.return_value = conn
    conn.__exit__.return_value = False

    monkeypatch.setattr(
        pipeline_main,
        "predict_menu_trend",
        lambda cur, run_id, **kwargs: {
            "rows": 0,
            "pooled_wape_fraction": None,
            "data_days": 0,
            "insufficient_data": True,
            "per_menu": {},
        },
    )

    status = pipeline_main.run_pipeline(conn, data_days=30, use_synthetic=False)

    assert status == "insufficient_data"
    last_sql, last_params = cur.execute.call_args_list[-1][0]
    assert "UPDATE forecast_runs" in last_sql
    assert "menu_forecast: 0 baris" in last_params[2]