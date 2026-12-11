import { pool } from '../db/pool.js';

// The ml-pipeline fills posting_time_stats and menu_forecast in separate steps, so a successful run may have only
// one of them. Each endpoint takes the newest successful run that has rows in its own table.
const RUN_COLUMNS = `r.run_id, r.finished_at, r.data_days, r.wape::float8 AS wape, r.used_synthetic`;
const NEWEST_FIRST = `ORDER BY r.finished_at DESC NULLS LAST, r.started_at DESC LIMIT 1`;

export async function findLatestPostingTimeRun() {
  const { rows } = await pool.query(
    `SELECT ${RUN_COLUMNS}
     FROM forecast_runs r
     WHERE r.status = 'success' AND EXISTS (SELECT 1 FROM posting_time_stats p WHERE p.run_id = r.run_id)
     ${NEWEST_FIRST}`,
  );
  return rows[0] ?? null;
}

export async function findLatestMenuForecastRun() {
  const { rows } = await pool.query(
    `SELECT ${RUN_COLUMNS}
     FROM forecast_runs r
     WHERE r.status = 'success' AND EXISTS (SELECT 1 FROM menu_forecast f WHERE f.run_id = r.run_id)
     ${NEWEST_FIRST}`,
  );
  return rows[0] ?? null;
}

/** Only the hours the pipeline stored; hours without clicks are missing. `channel` null means every channel. */
export async function listPostingTimeStats(runId, channel) {
  const { rows } = await pool.query(
    `SELECT channel, hour, clicks, is_recommended
     FROM posting_time_stats
     WHERE run_id = $1 AND ($2::text IS NULL OR channel = $2)
     ORDER BY channel, hour`,
    [runId, channel],
  );
  return rows;
}

/**
 * One row per menu that is not deleted, summed over the first `horizonDays` forecast days of the run. trend_score,
 * wape, and display_mode are per menu (same on every day), so max() and bool_and() only pick that value.
 */
export async function listMenuForecast(runId, horizonDays) {
  const { rows } = await pool.query(
    `WITH horizon AS (SELECT min(forecast_date) AS first_day FROM menu_forecast WHERE run_id = $1)
     SELECT f.menu_id, m.name, m.slug,
            round(sum(f.predicted_clicks), 2)::float8 AS predicted_clicks_7d,
            max(f.trend_score)::float8 AS trend_score,
            max(f.wape)::float8 AS wape,
            bool_and(f.display_mode = 'number') AS number_mode
     FROM menu_forecast f
     JOIN menus m ON m.id = f.menu_id
     CROSS JOIN horizon h
     WHERE f.run_id = $1 AND m.deleted_at IS NULL AND f.forecast_date < h.first_day + $2::int
     GROUP BY f.menu_id, m.name, m.slug
     ORDER BY trend_score DESC NULLS LAST, predicted_clicks_7d DESC, m.name`,
    [runId, horizonDays],
  );
  return rows;
}
