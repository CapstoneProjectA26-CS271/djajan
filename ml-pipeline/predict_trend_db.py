#!/usr/bin/env python3
"""Prediksi tren menu v1 (data sintetis) — baca dari database, tulis satu run.

Jangan jalankan --write sebelum mode baca-saja (--dry-run) diverifikasi.

Aturan (docs/AI_SPEC.md, PR #16, sudah di-merge ke main):
- Event: menu_view saja, tanggal WIB, hanya is_synthetic=true.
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

Penggunaan:
    python predict_trend_db.py --dry-run   # hanya baca + cetak usulan, tanpa tulis
    python predict_trend_db.py --write     # tulis SATU run ke database
"""
from __future__ import annotations

import argparse
import itertools
import json
import os
import uuid
import warnings
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from statsmodels.tsa.holtwinters import Holt

TIMEZONE = "Asia/Jakarta"
TARGET_EVENT = "menu_view"
FORECAST_DAYS = 7
WAPE_LIMIT = 0.25

ALPHAS = np.round(np.arange(0.05, 0.951, 0.05), 2)
BETAS = np.round(np.arange(0.05, 0.951, 0.05), 2)
DAMPING_FACTORS = np.round(np.arange(0.80, 0.981, 0.02), 2)


def load_daily_from_db(engine) -> tuple[pd.DataFrame, pd.DataFrame]:
    with engine.connect() as conn:
        menus = pd.read_sql(
            text(
                "SELECT id, slug, name FROM menus "
                "WHERE deleted_at IS NULL AND is_available ORDER BY slug"
            ),
            conn,
        )
        events = pd.read_sql(
            text(
                "SELECT created_at, menu_id FROM events "
                "WHERE event_type = :event AND is_synthetic = true AND menu_id IS NOT NULL"
            ),
            conn,
            params={"event": TARGET_EVENT},
        )
    if menus.empty:
        raise ValueError("Tidak ada menu aktif di tabel menus.")
    if events.empty:
        raise ValueError("Tidak ada event menu_view sintetis di tabel events.")

    events["created_at"] = pd.to_datetime(events["created_at"], errors="coerce", utc=True)
    events = events.dropna(subset=["created_at"]).copy()
    events["date_wib"] = (
        events["created_at"].dt.tz_convert(TIMEZONE).dt.normalize().dt.tz_localize(None)
    )
    calendar = pd.date_range(events["date_wib"].min(), events["date_wib"].max(), freq="D")
    menu_ids = [str(x) for x in menus["id"]]
    daily = (
        events.assign(menu_id=events["menu_id"].astype(str))
        .groupby(["date_wib", "menu_id"])
        .size()
        .unstack(fill_value=0)
        .reindex(index=calendar, columns=menu_ids, fill_value=0)
        .astype(float)
    )
    daily.index.name = "date_wib"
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


def build_note(result: dict) -> str:
    pooled = result["pooled_wape_fraction"]
    pooled_text = f"{pooled:.4f}" if pooled is not None else "NULL"
    return (
        f"Holdout {FORECAST_DAYS} hari, grain harian, event {TARGET_EVENT}, "
        f"data sintetis {result['data_days']} hari (latih {result['data_days'] - FORECAST_DAYS} hari), "
        f"WAPE gabungan {pooled_text}."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Prediksi tren menu v1 (data sintetis), baca dari database.")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true", help="Hanya baca + cetak usulan, tanpa tulis.")
    mode.add_argument("--write", action="store_true", help="Tulis SATU run ke database.")
    args = parser.parse_args()

    load_dotenv(Path(".env"))
    database_url = os.environ.get("DATABASE_URL", "")
    if not database_url:
        raise SystemExit("BERHENTI: DATABASE_URL tidak ditemukan di .env.")
    engine = create_engine(database_url)

    started_at = datetime.now(timezone.utc)
    daily, menus = load_daily_from_db(engine)
    result = evaluate_and_forecast(daily, menus)
    finished_at = datetime.now(timezone.utc)
    note = build_note(result)
    run_id = uuid.uuid4()
    status = "insufficient_data" if result["insufficient_data"] else "success"

    print(f"Event: {TARGET_EVENT}, tanggal WIB, data sintetis {result['data_days']} hari.", flush=True)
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
    print(f"Run ID (usulan): {run_id}", flush=True)

    out_dir = Path("outputs_db")
    out_dir.mkdir(exist_ok=True)
    future_rows = []
    for date in result["future_predictions"].index:
        for menu_id in result["future_predictions"].columns:
            row = result["per_menu"][menu_id]
            future_rows.append({
                "run_id": str(run_id),
                "menu_id": menu_id,
                "menu_name": row["menu_name"],
                "forecast_date": date.date().isoformat(),
                "predicted_clicks": round(float(result["future_predictions"].loc[date, menu_id]), 2),
                "trend_score": row["trend_score"],
                "wape": row["wape_fraction"],
                "display_mode": row["display_mode"],
            })
    pd.DataFrame(future_rows).to_csv(out_dir / "usulan_menu_forecast.csv", index=False)
    summary = {
        "run_id": str(run_id),
        "status": status,
        "data_days": result["data_days"],
        "wape_fraction": result["pooled_wape_fraction"],
        "used_synthetic": True,
        "note": note,
        "per_menu": list(result["per_menu"].values()),
        "database_write_performed": False,
    }
    (out_dir / "usulan_forecast_runs.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"Usulan tersimpan: {out_dir}/usulan_menu_forecast.csv dan {out_dir}/usulan_forecast_runs.json", flush=True)

    if args.dry_run:
        print("DRY-RUN: tidak ada yang ditulis ke database.", flush=True)
        return

    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO forecast_runs (run_id, started_at, finished_at, status, data_days, wape, used_synthetic, note) "
                "VALUES (:run_id, :started_at, :finished_at, :status, :data_days, :wape, :used_synthetic, :note)"
            ),
            {
                "run_id": run_id,
                "started_at": started_at,
                "finished_at": finished_at,
                "status": status,
                "data_days": result["data_days"],
                "wape": result["pooled_wape_fraction"],
                "used_synthetic": True,
                "note": note,
            },
        )
        conn.execute(
            text(
                "INSERT INTO menu_forecast (run_id, menu_id, forecast_date, predicted_clicks, trend_score, wape, display_mode) "
                "VALUES (:run_id, :menu_id, :forecast_date, :predicted_clicks, :trend_score, :wape, :display_mode)"
            ),
            future_rows,
        )
    summary["database_write_performed"] = True
    (out_dir / "usulan_forecast_runs.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"TERTULIS: 1 forecast_runs + {len(future_rows)} menu_forecast, run_id {run_id}.", flush=True)


if __name__ == "__main__":
    main()