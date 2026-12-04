import { pool } from '../db/pool.js';

/** Throws pg error 23503 (constraint `events_menu_id_fkey`) when menu_id does not exist. */
export async function insertEvent(event) {
  await pool.query(
    `INSERT INTO events (session_id, event_type, menu_id, utm_source, utm_medium, utm_campaign, utm_content)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      event.session_id,
      event.event_type,
      event.menu_id,
      event.utm_source,
      event.utm_medium,
      event.utm_campaign,
      event.utm_content,
    ],
  );
}
