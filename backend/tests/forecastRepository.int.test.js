// Integration test of the forecast SQL against a real, fully migrated Postgres. Runs only when
// INTEGRATION_DATABASE_URL (owner connection) is set, as in the CI "backend" job; skipped otherwise.
// Runs finish in 2099 so they are newer than any run another test inserts.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import pg from 'pg';

const ownerUrl = process.env.INTEGRATION_DATABASE_URL;
if (ownerUrl) vi.stubEnv('DATABASE_URL', ownerUrl);

const repository = await import('../src/repositories/forecastRepository.js');
const { pool } = await import('../src/db/pool.js');

describe.skipIf(!ownerUrl)('forecast repository (newest successful run, 7-day horizon)', () => {
  let db;
  const runIds = {};
  const menuIds = {};

  async function insertRun(name, status, finishedAt, wape = null) {
    const { rows } = await db.query(
      `INSERT INTO forecast_runs (status, finished_at, data_days, wape, used_synthetic)
       VALUES ($1, $2, 60, $3, true) RETURNING run_id`,
      [status, finishedAt, wape],
    );
    runIds[name] = rows[0].run_id;
  }

  async function insertMenu(name, deleted = false) {
    const { rows } = await db.query(
      `INSERT INTO menus (slug, name, category, price, deleted_at)
       VALUES ($1, $2, 'uji', 1000, CASE WHEN $3 THEN now() END) RETURNING id`,
      [`int-forecast-${name.toLowerCase()}`, name, deleted],
    );
    menuIds[name] = rows[0].id;
  }

  async function insertForecastDays(run, menu, days, { clicks = 2, trend = null, wape = null, mode = 'rank' } = {}) {
    for (let day = 0; day < days; day += 1) {
      await db.query(
        `INSERT INTO menu_forecast (run_id, menu_id, forecast_date, predicted_clicks, trend_score, wape, display_mode)
         VALUES ($1, $2, DATE '2099-02-01' + $3::int, $4, $5, $6, $7)`,
        [runIds[run], menuIds[menu], day, clicks, trend, wape, mode],
      );
    }
  }

  async function insertPostingHour(run, channel, hour, clicks, recommended) {
    await db.query(
      'INSERT INTO posting_time_stats (run_id, channel, hour, clicks, is_recommended) VALUES ($1, $2, $3, $4, $5)',
      [runIds[run], channel, hour, clicks, recommended],
    );
  }

  beforeAll(async () => {
    db = new pg.Client({ connectionString: ownerUrl });
    await db.connect();
    await insertMenu('Naik');
    await insertMenu('Turun');
    await insertMenu('Baru');
    await insertMenu('Terhapus', true);

    await insertRun('older', 'success', '2099-01-01T00:00:00Z', 0.1);
    await insertRun('latest', 'success', '2099-01-02T00:00:00Z', 0.2);
    await insertRun('failed', 'failed', '2099-01-03T00:00:00Z');
    await insertRun('empty', 'success', '2099-01-04T00:00:00Z');

    for (const run of ['older', 'latest', 'failed']) await insertPostingHour(run, 'instagram', 19, 1, true);
    for (const run of ['older', 'failed']) await insertForecastDays(run, 'Turun', 1);
    // 8 days: the 8th must fall outside the 7-day horizon.
    await insertForecastDays('latest', 'Naik', 8, { clicks: 1.25, trend: 0.4, wape: 0.18, mode: 'number' });
    await insertForecastDays('latest', 'Turun', 6, { trend: -0.2 });
    await insertForecastDays('latest', 'Baru', 7);
    await insertForecastDays('latest', 'Terhapus', 7, { trend: 0.9 });
    await insertPostingHour('latest', 'threads', 12, 5, true);
  });

  afterAll(async () => {
    const ids = Object.values(runIds);
    if (ids.length) await db.query('DELETE FROM forecast_runs WHERE run_id = ANY($1)', [ids]);
    const menus = Object.values(menuIds);
    if (menus.length) await db.query('DELETE FROM menus WHERE id = ANY($1)', [menus]);
    await db?.end();
    await pool.end();
  });

  it('picks the newest successful run that has rows, skipping failed and empty runs', async () => {
    const postingRun = await repository.findLatestPostingTimeRun();
    const forecastRun = await repository.findLatestMenuForecastRun();

    expect(postingRun.run_id).toBe(runIds.latest);
    expect(forecastRun).toEqual({
      run_id: runIds.latest,
      finished_at: new Date('2099-01-02T00:00:00Z'),
      data_days: 60,
      wape: 0.2,
      used_synthetic: true,
    });
  });

  it('lists posting hours of one run, optionally for one channel', async () => {
    const all = await repository.listPostingTimeStats(runIds.latest, null);
    const threads = await repository.listPostingTimeStats(runIds.latest, 'threads');

    expect(all.map((row) => row.channel)).toEqual(['instagram', 'threads']);
    expect(threads).toEqual([{ channel: 'threads', hour: 12, clicks: 5, is_recommended: true }]);
  });

  it('sums 7 days per menu, ranks by trend with null last, and leaves out deleted menus', async () => {
    const rows = await repository.listMenuForecast(runIds.latest, 7);

    expect(rows).toEqual([
      {
        menu_id: menuIds.Naik, name: 'Naik', slug: 'int-forecast-naik', predicted_clicks_7d: 8.75,
        trend_score: 0.4, wape: 0.18, number_mode: true,
      },
      {
        menu_id: menuIds.Turun, name: 'Turun', slug: 'int-forecast-turun', predicted_clicks_7d: 12,
        trend_score: -0.2, wape: null, number_mode: false,
      },
      {
        menu_id: menuIds.Baru, name: 'Baru', slug: 'int-forecast-baru', predicted_clicks_7d: 14,
        trend_score: null, wape: null, number_mode: false,
      },
    ]);
  });
});
