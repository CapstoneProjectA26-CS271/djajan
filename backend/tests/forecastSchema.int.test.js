// Integration test against a real, fully migrated Postgres (migration 004). Runs only when
// INTEGRATION_DATABASE_URL (owner connection) is set, as in the CI "backend" job; skipped otherwise.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';

const ownerUrl = process.env.INTEGRATION_DATABASE_URL;

describe.skipIf(!ownerUrl)('menu_forecast display columns (migration 004)', () => {
  let db;
  let runId;
  let menuId;

  beforeAll(async () => {
    db = new pg.Client({ connectionString: ownerUrl });
    await db.connect();
    ({ rows: [{ run_id: runId }] } = await db.query(
      "INSERT INTO forecast_runs (status, wape) VALUES ('success', 0.18) RETURNING run_id",
    ));
    ({ rows: [{ id: menuId }] } = await db.query(
      "INSERT INTO menus (slug, name, category, price) VALUES ('int-test-forecast', 'Uji', 'uji', 1000) RETURNING id",
    ));
  });

  afterAll(async () => {
    if (runId) await db.query('DELETE FROM forecast_runs WHERE run_id = $1', [runId]);
    if (menuId) await db.query('DELETE FROM menus WHERE id = $1', [menuId]);
    await db?.end();
  });

  function insertForecast(date, extra = {}) {
    const columns = ['run_id', 'menu_id', 'forecast_date', 'predicted_clicks', ...Object.keys(extra)];
    const values = [runId, menuId, date, 3.5, ...Object.values(extra)];
    const params = values.map((_, i) => `$${i + 1}`).join(', ');
    return db.query(
      `INSERT INTO menu_forecast (${columns.join(', ')}) VALUES (${params}) RETURNING wape, display_mode`,
      values,
    );
  }

  it('defaults to rank with no menu WAPE, so an unrated row never shows numbers', async () => {
    const { rows } = await insertForecast('2026-12-10');

    expect(rows[0]).toEqual({ wape: null, display_mode: 'rank' });
  });

  it('stores menu WAPE as a fraction next to display_mode number', async () => {
    const { rows } = await insertForecast('2026-12-11', { wape: 0.125, display_mode: 'number' });

    expect(rows[0]).toEqual({ wape: '0.1250', display_mode: 'number' });
  });

  it('rejects any other display_mode', async () => {
    await expect(insertForecast('2026-12-12', { display_mode: 'angka' })).rejects.toMatchObject({ code: '23514' });
  });

  it.each([
    ['forecast_job', 'wape', 'INSERT'],
    ['forecast_job', 'display_mode', 'UPDATE'],
    ['app_backend', 'wape', 'SELECT'],
    ['app_backend', 'display_mode', 'SELECT'],
  ])('%s has %s privilege %s through the table-level GRANT', async (role, column, privilege) => {
    const { rows } = await db.query('SELECT has_column_privilege($1, $2, $3, $4) AS ok', [
      role,
      'menu_forecast',
      column,
      privilege,
    ]);

    expect(rows[0].ok).toBe(true);
  });
});
