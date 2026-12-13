import { ClientError } from '../utils/errors.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
// Same limit as the dashboard filter: at most 366 days, so a whole (leap) year fits.
const MAX_RANGE_DAYS = 366;
// Event data starts in 2026; the floor also keeps out year 0000, which JavaScript accepts but PostgreSQL rejects.
const MIN_DATE = '2000-01-01';

function fail(message) {
  throw new ClientError(message, 400);
}

// Rejects shapes like 2026-02-30 that Date would silently roll over into March.
function readDate(value, label) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
    fail(`${label} wajib berformat YYYY-MM-DD`);
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    fail(`${label} bukan tanggal yang valid`);
  }
  if (value < MIN_DATE) fail(`${label} tidak boleh sebelum ${MIN_DATE}`);
  return date;
}

function readIncludeSynthetic(query) {
  const synthetic = query.include_synthetic ?? 'false';
  if (synthetic !== 'true' && synthetic !== 'false') fail('include_synthetic harus true atau false');
  return synthetic === 'true';
}

/** Query of GET /api/admin/analytics/summary. Dates are Asia/Jakarta calendar days, both inclusive. */
export function validateSummaryQuery(query) {
  const from = readDate(query.from, 'from');
  const to = readDate(query.to, 'to');
  if (from > to) fail('from tidak boleh setelah to');
  if ((to - from) / DAY_MS + 1 > MAX_RANGE_DAYS) fail(`Rentang tanggal maksimal ${MAX_RANGE_DAYS} hari`);

  return { from: query.from, to: query.to, includeSynthetic: readIncludeSynthetic(query) };
}

/** Query of GET /api/admin/recommendations: `include_synthetic` applies to the WhatsApp clicks only. */
export function validateRecommendationsQuery(query) {
  return { includeSynthetic: readIncludeSynthetic(query) };
}

// Channels are lowercase utm_source values (the ml-pipeline stores LOWER(TRIM(utm_source))).
const CHANNEL_PATTERN = /^[a-z0-9_-]{1,50}$/;

/** Query of GET /api/admin/analytics/posting-time. Without `channel` every channel is returned. */
export function validatePostingTimeQuery(query) {
  if (query.channel === undefined) return { channel: null };
  if (typeof query.channel !== 'string' || !CHANNEL_PATTERN.test(query.channel)) {
    fail('channel hanya boleh huruf kecil, angka, - atau _ (maksimal 50 karakter)');
  }
  return { channel: query.channel };
}
