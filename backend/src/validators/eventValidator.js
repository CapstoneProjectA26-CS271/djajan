import { ClientError } from '../utils/errors.js';

export const EVENT_TYPES = ['page_view', 'menu_view', 'wa_click'];

// Random id made by the catalog (crypto.randomUUID); never anything that identifies the visitor.
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UTM_FIELDS = ['source', 'medium', 'campaign', 'content'];
const MAX_UTM_LENGTH = 100;

function fail(message) {
  throw new ClientError(message, 400);
}

// Visitors arrive with whatever UTM their link had, so values are only trimmed and capped, not whitelisted.
// source and medium are lower-cased so "Instagram" and "instagram" count as one channel.
function readUtm(utm) {
  if (utm === undefined || utm === null) return {};
  if (typeof utm !== 'object' || Array.isArray(utm)) fail('utm harus berupa objek');

  const result = {};
  for (const field of UTM_FIELDS) {
    const value = utm[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string' || value.trim().length > MAX_UTM_LENGTH) {
      fail(`utm.${field} harus teks maksimal ${MAX_UTM_LENGTH} karakter`);
    }
    const trimmed = value.trim();
    if (trimmed) result[field] = field === 'source' || field === 'medium' ? trimmed.toLowerCase() : trimmed;
  }
  return result;
}

/**
 * POST /api/events body. Returns the row to insert. `is_synthetic` is never taken from the client:
 * events from the API are always real visits.
 */
export function validateEvent(body) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    fail('Data event wajib dikirim dalam format JSON');
  }
  if (typeof body.session_id !== 'string' || !SESSION_ID_PATTERN.test(body.session_id)) {
    fail('session_id tidak valid');
  }
  if (!EVENT_TYPES.includes(body.event_type)) {
    fail('event_type tidak dikenal');
  }

  const menuId = body.menu_id ?? null;
  if (menuId !== null && (typeof menuId !== 'string' || !UUID_PATTERN.test(menuId))) {
    fail('menu_id harus UUID atau null');
  }
  if (body.event_type === 'menu_view' && menuId === null) {
    fail('menu_id wajib untuk menu_view');
  }

  const utm = readUtm(body.utm);
  return {
    session_id: body.session_id,
    event_type: body.event_type,
    menu_id: menuId,
    utm_source: utm.source ?? 'direct',
    utm_medium: utm.medium ?? null,
    utm_campaign: utm.campaign ?? null,
    utm_content: utm.content ?? null,
  };
}
