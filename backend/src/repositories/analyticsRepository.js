import { pool } from '../db/pool.js';

// Every query takes [$1 from, $2 to, $3 includeSynthetic]. from/to are Asia/Jakarta calendar days, both inclusive,
// turned into a timestamptz range so the created_at index is used.
const RANGE_START = `($1::date::timestamp AT TIME ZONE 'Asia/Jakarta')`;
const RANGE_END = `(($2::date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')`;
const EVENT_IN_RANGE = `e.created_at >= ${RANGE_START} AND e.created_at < ${RANGE_END}
  AND ($3::boolean OR NOT e.is_synthetic)`;

const params = ({ from, to, includeSynthetic }) => [from, to, includeSynthetic];

export async function getTotals(range) {
  const { rows } = await pool.query(
    `SELECT count(DISTINCT e.session_id)::int AS sessions,
            count(*) FILTER (WHERE e.event_type = 'wa_click')::int AS wa_clicks
     FROM events e
     WHERE ${EVENT_IN_RANGE}`,
    params(range),
  );
  return rows[0];
}

/** One row per day of the range, days without events included as zeros. */
export async function getDailyTrend(range) {
  const { rows } = await pool.query(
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
export async function getChannels(range) {
  const { rows } = await pool.query(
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
export async function getMenuStats(range) {
  const { rows } = await pool.query(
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
export async function getCaptionVariantStats(range) {
  const { rows } = await pool.query(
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
