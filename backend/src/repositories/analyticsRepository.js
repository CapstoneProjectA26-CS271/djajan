import { pool } from '../db/pool.js';

// Every query takes [$1 from, $2 to, $3 includeSynthetic]. from/to are Asia/Jakarta calendar days, both inclusive,
// turned into a timestamptz range so the created_at index is used.
const RANGE_START = `($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')`;
const RANGE_END = `(($2::date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')`;
const EVENT_IN_RANGE = `e.created_at >= ${RANGE_START} AND e.created_at < ${RANGE_END}
  AND ($3::boolean OR NOT e.is_synthetic)`;

const params = ({ from, to, includeSynthetic }) => [from, to, includeSynthetic];

async function getTotals(db, range) {
  const { rows } = await db.query(
    `SELECT count(DISTINCT e.session_id)::int AS sessions,
            count(*) FILTER (WHERE e.event_type = 'wa_click')::int AS wa_clicks
     FROM events e
     WHERE ${EVENT_IN_RANGE}`,
    params(range),
  );
  return rows[0];
}

/** One row per day of the range, days without events included as zeros. */
async function getDailyTrend(db, range) {
  const { rows } = await db.query(
    `WITH daily AS (
       SELECT (e.created_at AT TIME ZONE 'Asia/Jakarta')::date AS day,
              count(DISTINCT e.session_id)::int AS sessions,
              count(*) FILTER (WHERE e.event_type = 'wa_click')::int AS wa_clicks
       FROM events e
       WHERE ${EVENT_IN_RANGE}
       GROUP BY 1
     )
     SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
            coalesce(daily.sessions, 0) AS sessions,
            coalesce(daily.wa_clicks, 0) AS wa_clicks
     FROM generate_series($1::date, $2::date, interval '1 day') AS d(day)
     LEFT JOIN daily ON daily.day = d.day::date
     ORDER BY d.day`,
    params(range),
  );
  return rows;
}

/**
 * First-touch: each session counts once, for the utm_source of its first event in the range, so the channel
 * sessions add up to the total. Its WhatsApp clicks go to that same channel.
 */
async function getChannels(db, range) {
  const { rows } = await db.query(
    `WITH first_touch AS (
       SELECT DISTINCT ON (e.session_id) e.session_id, e.utm_source
       FROM events e
       WHERE ${EVENT_IN_RANGE}
       ORDER BY e.session_id, e.created_at, e.id
     ), session_clicks AS (
       SELECT e.session_id, count(*)::int AS wa_clicks
       FROM events e
       WHERE ${EVENT_IN_RANGE} AND e.event_type = 'wa_click'
       GROUP BY e.session_id
     )
     SELECT f.utm_source AS source, count(*)::int AS sessions, coalesce(sum(c.wa_clicks), 0)::int AS wa_clicks
     FROM first_touch f
     LEFT JOIN session_clicks c ON c.session_id = f.session_id
     GROUP BY f.utm_source
     ORDER BY sessions DESC, source`,
    params(range),
  );
  return rows;
}

/** Every menu that is not deleted, also those without events, most WhatsApp clicks first. */
async function getMenuStats(db, range) {
  const { rows } = await db.query(
    `SELECT m.id AS menu_id, m.name,
            count(e.id) FILTER (WHERE e.event_type = 'menu_view')::int AS views,
            count(e.id) FILTER (WHERE e.event_type = 'wa_click')::int AS wa_clicks
     FROM menus m
     LEFT JOIN events e ON e.menu_id = m.id AND ${EVENT_IN_RANGE}
     WHERE m.deleted_at IS NULL
     GROUP BY m.id
     ORDER BY wa_clicks DESC, views DESC, m.name`,
    params(range),
  );
  return rows;
}

/**
 * The 10 newest caption groups made in the range, one row per variant. Visits are matched on the caption's
 * utm_content ('<group 8 chars>-<variant>'), counting events in the range.
 */
async function getCaptionVariantStats(db, range) {
  const { rows } = await db.query(
    `WITH recent_groups AS (
       SELECT group_id, min(created_at) AS created_at
       FROM captions
       WHERE created_at >= ${RANGE_START} AND created_at < ${RANGE_END}
       GROUP BY group_id
       ORDER BY created_at DESC, group_id
       LIMIT 10
     )
     SELECT c.group_id, c.variant, c.style, c.channel::text AS channel, c.menu_id, m.name AS menu_name,
            g.created_at,
            count(DISTINCT e.session_id)::int AS sessions,
            count(e.id) FILTER (WHERE e.event_type = 'wa_click')::int AS wa_clicks
     FROM recent_groups g
     JOIN captions c ON c.group_id = g.group_id
     JOIN menus m ON m.id = c.menu_id
     LEFT JOIN events e ON e.utm_content = c.utm_content AND ${EVENT_IN_RANGE}
     GROUP BY c.id, m.name, g.created_at
     ORDER BY g.created_at DESC, c.group_id, c.variant`,
    params(range),
  );
  return rows;
}

/**
 * Runs every summary query on one connection inside one REPEATABLE READ snapshot, so an event that arrives while the
 * queries run is counted in all numbers or in none: the channel sessions always add up to `sessions`.
 */
export async function readSummarySnapshot(range) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const totals = await getTotals(client, range);
    const trend = await getDailyTrend(client, range);
    const channels = await getChannels(client, range);
    const menus = await getMenuStats(client, range);
    const variants = await getCaptionVariantStats(client, range);
    await client.query('COMMIT');
    return { totals, trend, channels, menus, variants };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * WhatsApp clicks per menu in the 7 full Asia/Jakarta days before `today` (YYYY-MM-DD) and in the 7 days before
 * those. The running day is left out, so a half-finished day never reads as a drop. Menus without clicks are absent.
 */
export async function listMenuWaClickWeeks({ today, includeSynthetic }) {
  const { rows } = await pool.query(
    `SELECT e.menu_id,
            count(*) FILTER (WHERE e.created_at >= (($1::date - 7)::timestamp AT TIME ZONE 'Asia/Jakarta'))::int
              AS this_week,
            count(*) FILTER (WHERE e.created_at < (($1::date - 7)::timestamp AT TIME ZONE 'Asia/Jakarta'))::int
              AS last_week
     FROM events e
     WHERE e.event_type = 'wa_click' AND e.menu_id IS NOT NULL
       AND e.created_at >= (($1::date - 14)::timestamp AT TIME ZONE 'Asia/Jakarta')
       AND e.created_at < ($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')
       AND ($2::boolean OR NOT e.is_synthetic)
     GROUP BY e.menu_id`,
    [today, includeSynthetic],
  );
  return rows;
}
