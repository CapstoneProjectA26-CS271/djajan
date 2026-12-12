// Checks and normalizes the AI Vision answer (docs/AI_SPEC.md §2). The model only copies text from the photo; every
// number is parsed here, in code, so a price is never something the model computed or guessed. Owned by AI-2.
import { MAX_VISION_ITEMS } from './visionPrompt.js';

// Same limits as the admin menu form (backend/src/validators/menuValidator.js), so a draft item can be saved as is.
const MAX_NAME_LENGTH = 100;
const MAX_PRICE = 10_000_000;
// Below this an item is marked for the owner to check (docs/AI_SPEC.md §2).
export const REVIEW_CONFIDENCE = 0.6;
const MAX_WARNINGS = 10;
const MAX_WARNING_LENGTH = 200;

const rupiah = new Intl.NumberFormat('id-ID');

export class VisionFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = 'VisionFormatError';
  }
}

const MULTIPLIERS = { k: 1000, rb: 1000, ribu: 1000, jt: 1_000_000, juta: 1_000_000 };

/**
 * Turns a price as written on a menu into integer rupiah:
 * `25k`, `25rb`, `25 ribu`, `25.000`, `Rp 25.000`, `25,000`, `Rp25.000,-`, `IDR 25000`, `25,5k` → see tests.
 * A bare number under 100 (`25`) is how many menus write thousands; it is read as `25000` with `assumed: true`, and
 * a bare 100–999 stays as written with `assumed: true`, so the owner checks both. Ranges (`20-25k`), several prices,
 * and anything else unclear give `price: null`.
 * @returns {{ price: number|null, assumed: boolean }}
 */
export function parsePriceText(text) {
  const none = { price: null, assumed: false };
  if (typeof text === 'number') text = String(text);
  if (typeof text !== 'string') return none;

  const cleaned = text
    .toLowerCase()
    .replace(/\b(rp|idr)\.?/g, '')
    .replace(/[,.]-+$/, '')
    .replace(/-+$/, '')
    .replace(/\s+/g, '')
    // "25.000,00": zero cents after a thousands group.
    .replace(/(\.\d{3}),00$/, '$1');
  if (!cleaned) return none;

  const match = /^(\d+(?:[.,]\d+)*)(k|rb|ribu|jt|juta)?$/.exec(cleaned);
  if (!match) return none;
  const [, digits, suffix] = match;

  let price;
  if (suffix) {
    // "25k" or "25,5k": at most one separator, used as a decimal point.
    if ((digits.match(/[.,]/g) ?? []).length > 1) return none;
    price = Math.round(Number(digits.replace(',', '.')) * MULTIPLIERS[suffix]);
  } else if (/^\d{1,3}([.,]\d{3})+$/.test(digits)) {
    // Thousands separators: "25.000", "25,000", "1.250.000". Mixed separators ("1.250,000") are unclear.
    if (new Set(digits.replace(/\d/g, '')).size > 1) return none;
    price = Number(digits.replace(/[.,]/g, ''));
  } else if (/^\d+$/.test(digits)) {
    price = Number(digits);
  } else {
    return none;
  }

  if (!Number.isInteger(price) || price <= 0) return none;
  if (!suffix && price < 100) return { price: price * 1000, assumed: true };
  if (price > MAX_PRICE) return none;
  return { price, assumed: !suffix && price < 1000 };
}

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function readConfidence(value) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(Math.min(1, Math.max(0, number)) * 100) / 100;
}

function parseJson(raw) {
  if (typeof raw !== 'string') throw new VisionFormatError('balasan kosong');
  // Some models wrap JSON in a ```json fence even when asked not to.
  const unfenced = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(unfenced);
  } catch {
    throw new VisionFormatError('bukan JSON yang valid');
  }
}

/**
 * Parses `{ "items": [{ "name", "price_text", "confidence" }], "warnings": [] }` into the draft the admin form shows.
 * Throws VisionFormatError when the shape is wrong (the caller retries once). Items without a name are dropped.
 *
 * @returns {{ items: { name: string, price: number|null, price_text: string|null, confidence: number,
 *   needs_review: boolean }[], warnings: string[] }}
 */
export function parseVisionResponse(raw) {
  const data = parseJson(raw);
  if (typeof data !== 'object' || data === null || !Array.isArray(data.items)) {
    throw new VisionFormatError('"items" harus berupa array');
  }

  const warnings = Array.isArray(data.warnings)
    ? data.warnings.map((warning) => cleanText(warning, MAX_WARNING_LENGTH)).filter(Boolean)
    : [];

  const items = [];
  for (const item of data.items) {
    const name = cleanText(item?.name, MAX_NAME_LENGTH);
    if (!name) continue;

    const priceText =
      typeof item.price_text === 'number' ? String(item.price_text) : cleanText(item.price_text, 50) || null;
    const { price, assumed } = parsePriceText(priceText);
    const confidence = readConfidence(item.confidence);

    if (price === null) {
      warnings.push(
        priceText
          ? `Harga ${name} ("${priceText}") tidak bisa dibaca otomatis, isi manual.`
          : `Harga ${name} tidak terbaca, isi manual.`,
      );
    } else if (assumed) {
      warnings.push(`Harga ${name} tertulis "${priceText}", dibaca sebagai Rp${rupiah.format(price)}. Cek lagi.`);
    }

    items.push({
      name,
      price,
      price_text: priceText,
      confidence,
      needs_review: confidence < REVIEW_CONFIDENCE || price === null || assumed,
    });
  }

  if (items.length > MAX_VISION_ITEMS) {
    warnings.push(`Hanya ${MAX_VISION_ITEMS} menu pertama yang diambil; sisanya tambahkan manual.`);
  }

  return { items: items.slice(0, MAX_VISION_ITEMS), warnings: [...new Set(warnings)].slice(0, MAX_WARNINGS) };
}
