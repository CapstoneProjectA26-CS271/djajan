import { CHANNEL_GUIDE, MAX_EXTRA_NOTE_LENGTH } from '../services/ai/captionPrompt.js';
import { CAPTION_STYLES } from '../services/ai/captionRules.js';
import { ClientError } from '../utils/errors.js';
import { UUID_PATTERN } from './menuValidator.js';

const CHANNELS = Object.keys(CHANNEL_GUIDE);

function fail(message) {
  throw new ClientError(message, 400);
}

// The owner's note reaches the LLM as one JSON field. Line breaks and control characters could make it read like
// separate instructions, so every run of them becomes a single space.
function normalizeExtraNote(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') fail('Catatan harus berupa teks');
  const note = value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  if (note.length > MAX_EXTRA_NOTE_LENGTH) fail(`Catatan maksimal ${MAX_EXTRA_NOTE_LENGTH} karakter`);
  return note || null;
}

/** Body of POST /api/admin/ai/captions (docs/API.md). promo_price < menu price is checked in the service. */
export function validateCaptionRequest(body) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) fail('Data caption tidak valid');
  const {
    menu_id: menuId,
    channel,
    style = null,
    promo_price: promoPrice = null,
    extra_note: extraNote,
    trend_hint: trendHint = false,
  } = body;

  if (typeof menuId !== 'string' || !UUID_PATTERN.test(menuId)) fail('menu_id tidak valid');
  if (!CHANNELS.includes(channel)) fail(`Kanal harus salah satu dari: ${CHANNELS.join(', ')}`);
  if (style !== null && !CAPTION_STYLES.includes(style)) {
    fail(`Gaya caption harus salah satu dari: ${CAPTION_STYLES.join(', ')}`);
  }
  if (promoPrice !== null && (!Number.isInteger(promoPrice) || promoPrice <= 0)) {
    fail('Harga promo harus bilangan bulat rupiah lebih dari 0, contoh 20000');
  }

  // Only a switch: the hint text is written by the server, so no client text reaches the prompt this way.
  if (typeof trendHint !== 'boolean') fail('trend_hint harus true atau false');

  return { menuId, channel, style, promoPrice, extraNote: normalizeExtraNote(extraNote), trendHint };
}
