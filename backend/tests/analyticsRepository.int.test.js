// Integration test of the analytics SQL against a real, fully migrated Postgres. Runs only when
// INTEGRATION_DATABASE_URL (owner connection) is set, as in the CI "backend" job; skipped otherwise.
// Dates are far in the future so rows from other tests never fall inside these ranges.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import pg from 'pg';

const ownerUrl = process.env.INTEGRATION_DATABASE_URL;
if (ownerUrl) vi.stubEnv('DATABASE_URL', ownerUrl);

const { listMenuWaClickWeeks, readSummarySnapshot } = await import('../src/repositories/analyticsRepository.js');
const { pool } = await import('../src/db/pool.js');

const SESSION_PREFIX = 'int-analytics-';
const MARCH = { from: '2031-03-01', to: '2031-03-03', includeSynthetic: false };
const APRIL = { from: '2031-04-01', to: '2031-04-02', includeSynthetic: false };

describe.skipIf(!ownerUrl)('analytics repository (Asia/Jakarta days, first-touch, caption groups)', () => {
  let db;
  let menuId;
  let deletedMenuId;
  const newestGroup = '0affffff-0000-4000-8000-000000000000';

  async function insertEvent(session, type, createdAt, { menu = null, source = 'direct', content = null, synthetic = false } = {}) {
    await db.query(
      `INSERT INTO events (session_id, event_type, menu_id, utm_source, utm_content, is_synthetic, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [SESSION_PREFIX + session, type, menu, source, content, synthetic, createdAt],
    );
  }

  async function insertCaption(groupId, variant, createdAt) {
    await db.query(
      `INSERT INTO captions (menu_id, channel, variant, style, content, provider, utm_url, utm_content, group_id, created_at)
       VALUES ($1, 'instagram', $2, 'promo', 'Uji Rp1.000', 'template', 'https://example.test', $3, $4, $5)`,
      [menuId, variant, `${groupId.slice(0, 8)}-${variant}`, groupId, createdAt],
    );
  }

  beforeAll(async () => {
    db = new pg.Client({ connectionString: ownerUrl });
    await db.connect();
    ({ rows: [{ id: menuId }] } = await db.query(
      "INSERT INTO menus (slug, name, category, price) VALUES ('int-analytics', 'Uji Analitik', 'uji', 1000) RETURNING id",
    ));
    ({ rows: [{ id: deletedMenuId }] } = await db.query(
      `INSERT INTO menus (slug, name, category, price, deleted_at)
       VALUES ('int-analytics-deleted', 'Uji Terhapus', 'uji', 1000, now()) RETURNING id`,
    ));

    // March: Jakarta is UTC+7, so 16:59Z is 23:59 the same day and 17:00Z is 00:00 the next day.
    await insertEvent('before', 'page_view', '2031-02-28T16:59:59Z');
    await insertEvent('s2', 'menu_view', '2031-03-01T16:59:00Z', { menu: menuId, source: 'threads' });
    await insertEvent('s1', 'page_view', '2031-03-01T17:30:00Z', { source: 'instagram' });
    await insertEvent('s1', 'wa_click', '2031-03-01T18:00:00Z', { menu: menuId, source: 'direct' });
    await insertEvent('s3', 'wa_click', '2031-03-02T03:00:00Z', { menu: menuId, synthetic: true });
    await insertEvent('after', 'page_view', '2031-03-03T17:00:00Z');

    // April: 11 caption groups; only the 10 newest are reported.
    for (let i = 0; i < 10; i += 1) {
      await insertCaption(`0a0000${String(i).padStart(2, '0')}-0000-4000-8000-000000000000`, 'a', `2031-04-01T0${i}:00:00Z`);
    }
    await insertCaption(newestGroup, 'a', '2031-04-01T12:00:00Z');
    await insertCaption(newestGroup, 'b', '2031-04-01T12:00:00Z');
    await insertEvent('v1', 'page_view', '2031-04-01T13:00:00Z', { source: 'instagram', content: '0affffff-a' });
    await insertEvent('v1', 'wa_click', '2031-04-01T13:01:00Z', { menu: menuId, source: 'instagram', content: '0affffff-a' });

    // May, "today" = 15 May (Jakarta): this week = 8-14 May, last week = 1-7 May, 15 May itself is not counted.
    await insertEvent('w0', 'wa_click', '2031-04-30T16:59:59Z', { menu: menuId }); // 30 Apr 23:59, too early
    await insertEvent('w1', 'wa_click', '2031-04-30T17:00:00Z', { menu: menuId }); // 1 May 00:00, last week
    await insertEvent('w2', 'wa_click', '2031-05-07T16:59:59Z', { menu: menuId }); // 7 May 23:59, last week
    await insertEvent('w3', 'wa_click', '2031-05-07T17:00:00Z', { menu: menuId }); // 8 May 00:00, this week
    await insertEvent('w4', 'wa_click', '2031-05-14T16:59:59Z', { menu: menuId }); // 14 May 23:59, this week
    await insertEvent('w5', 'wa_click', '2031-05-14T17:00:00Z', { menu: menuId }); // 15 May 00:00, today
    await insertEvent('w6', 'wa_click', '2031-05-10T03:00:00Z', { menu: menuId, synthetic: true });
    await insertEvent('w7', 'menu_view', '2031-05-10T03:00:00Z', { menu: menuId });
  });

  afterAll(async () => {
    if (db) {
      await db.query('DELETE FROM events WHERE session_id LIKE $1', [`${SESSION_PREFIX}%`]);
      await db.query('DELETE FROM captions WHERE menu_id = $1', [menuId]);
      await db.query('DELETE FROM menus WHERE id = ANY($1)', [[menuId, deletedMenuId].filter(Boolean)]);
      await db.end();
    }
    await pool.end();
  });

  it('counts sessions and WhatsApp clicks inside the Jakarta days only, without synthetic data by default', async () => {
    expect((await readSummarySnapshot(MARCH)).totals).toEqual({ sessions: 2, wa_clicks: 1 });
    expect((await readSummarySnapshot({ ...MARCH, includeSynthetic: true })).totals).toEqual({ sessions: 3, wa_clicks: 2 });
  });

  it('gives one trend row per Jakarta day, empty days as zeros', async () => {
    expect((await readSummarySnapshot(MARCH)).trend).toEqual([
      { date: '2031-03-01', sessions: 1, wa_clicks: 0 },
      { date: '2031-03-02', sessions: 1, wa_clicks: 1 },
      { date: '2031-03-03', sessions: 0, wa_clicks: 0 },
    ]);
  });

  it('puts each session and its clicks in the channel of its first event, so channels add up to sessions', async () => {
    expect((await readSummarySnapshot(MARCH)).channels).toEqual([
      { source: 'instagram', sessions: 1, wa_clicks: 1 },
      { source: 'threads', sessions: 1, wa_clicks: 0 },
    ]);
    const { totals, channels } = await readSummarySnapshot({ ...MARCH, includeSynthetic: true });
    expect(channels.reduce((sum, row) => sum + row.sessions, 0)).toBe(totals.sessions);
  });

  it('lists menus that are not deleted, also without events', async () => {
    const menus = (await readSummarySnapshot(MARCH)).menus;

    expect(menus.find((row) => row.menu_id === menuId)).toEqual({
      menu_id: menuId, name: 'Uji Analitik', views: 1, wa_clicks: 1,
    });
    expect(menus.some((row) => row.menu_id === deletedMenuId)).toBe(false);
    expect((await readSummarySnapshot(APRIL)).menus.find((row) => row.menu_id === menuId)).toMatchObject({ views: 0 });
  });

  it('reports the 10 newest caption groups of the range, one row per variant, matched on utm_content', async () => {
    const variants = (await readSummarySnapshot(APRIL)).variants;

    expect(new Set(variants.map((row) => row.group_id)).size).toBe(10);
    expect(variants.some((row) => row.group_id.startsWith('0a000000'))).toBe(false);
    expect(variants.slice(0, 2)).toEqual([
      {
        group_id: newestGroup, variant: 'a', style: 'promo', channel: 'instagram', menu_id: menuId,
        menu_name: 'Uji Analitik', created_at: new Date('2031-04-01T12:00:00Z'), sessions: 1, wa_clicks: 1,
      },
      expect.objectContaining({ group_id: newestGroup, variant: 'b', sessions: 0, wa_clicks: 0 }),
    ]);
    expect((await readSummarySnapshot(MARCH)).variants).toEqual([]);
  });

  it('counts WhatsApp clicks per menu in the 7 full Jakarta days before today and the 7 before, without today', async () => {
    const weeks = async (includeSynthetic) =>
      (await listMenuWaClickWeeks({ today: '2031-05-15', includeSynthetic })).find((row) => row.menu_id === menuId);

    expect(await weeks(false)).toEqual({ menu_id: menuId, this_week: 2, last_week: 2 });
    expect(await weeks(true)).toEqual({ menu_id: menuId, this_week: 3, last_week: 2 });
  });
});
