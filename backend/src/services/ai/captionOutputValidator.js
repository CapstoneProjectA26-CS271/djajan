// Checks every caption the LLM writes before it is saved (docs/AI_SPEC.md §1 "Validator"). The messages go back to
// the model on the retry, so they say exactly what to change.
import { CHANNEL_GUIDE, formatRupiah } from './captionPrompt.js';
import { findUnauthorizedOffers } from './captionRules.js';

// "Rp25.000", "Rp 25.000", "Rp25000", "Rp. 25,000", "Rp25rb", "Rp 25 ribu"
// Separators only count between digits, so the comma in "Rp15.000, besok" stays in the sentence.
const RUPIAH_PATTERN = /Rp\.?\s?(\d+(?:[.,]\d+)*)(?:\s?(rb|ribu|k)\b)?/giu;
// "25rb", "25 ribu", "25k", "12,5K" written without "Rp"
const SHORT_AMOUNT_PATTERN = /\b(\d+(?:[.,]\d+)?)\s?(rb|ribu|k)\b/giu;
const URL_PATTERN =
  /\bhttps?:\/\/\S+|\bwww\.\S+|\b[a-z0-9-]+\.(?:com|id|co|net|org|me|ly|io|app|link|site)\b(?:\/\S*)?/giu;
// Indonesian phone numbers: 08xx, +62, 62 followed by 8–12 digits, with optional separators.
const PHONE_PATTERN = /(?:\+62|\b62|\b0)8[\d\s-]{7,13}\d/gu;
const HASHTAG_PATTERN = /#[\p{L}\p{N}_]+/gu;
// A savings amount ("hemat Rp12.000", "potongan 3rb"). The model gets the arithmetic wrong, so only the promo price
// and the normal price may be stated; the reader sees the difference.
const SAVINGS_PATTERN =
  /\b(?:hemat|untung|selisih|potong(?:an)?|diskon|lebih\s+murah|irit)\b[^.!?\n]{0,25}?(?:Rp\.?\s?\d|\b\d+(?:[.,]\d+)?\s?(?:rb|ribu|k)\b)/giu;
// A sentence ends at . ! ? or a line break; a dot between digits (Rp15.000) does not end it.
const SENTENCE_PATTERN = /(?:[^.!?\n]|\.(?=\d))*(?:[.!?]+|\n|$)/gu;
// Variants and extras a menu may or may not have. Mentioning one that is not in the menu name, category, or
// description promises the buyer something the shop does not sell (e.g. "Tim Spicy" for a menu with no spicy option).
const VARIANT_CLAIMS = [
  { label: 'pedas', pattern: /\b(?:pedas|spicy|sambal|chili|cabai|cabe)\b/iu },
  { label: 'level pedas', pattern: /\blevel\s*\d/iu },
  { label: 'topping', pattern: /\btoppings?\b/iu },
  { label: 'ekstra', pattern: /\b(?:extra|ekstra)\s+(?:keju|cheese|chicken|ayam|saus|sauce|pedas|spicy|topping)\b/iu },
  { label: 'ukuran jumbo', pattern: /\b(?:jumbo|large|porsi\s+besar)\b/iu },
  { label: 'mozzarella', pattern: /\bmozz?arella\b/iu },
  { label: 'daging sapi', pattern: /\b(?:beef|sapi)\b/iu },
  { label: 'seafood', pattern: /\b(?:seafood|udang|shrimp)\b/iu },
  { label: 'sosis/bacon', pattern: /\b(?:sosis|sausage|bacon)\b/iu },
  { label: 'telur', pattern: /\b(?:telur|egg)\b/iu },
  { label: 'crispy', pattern: /\b(?:crispy|crunchy|renyah|krispi)\b/iu },
];
// "Crunchy lettuce" is true for a menu with lettuce: drop such phrases before looking for an invented crispy chicken.
const VEGETABLE_PATTERN = /\b(?:lettuce|selada|sayur(?:an)?)\b/iu;
const VEGETABLE_TEXTURE_PATTERN =
  /\b(?:lettuce|selada|sayur(?:an)?)\s+(?:yang\s+)?(?:crispy|crunchy|renyah|krispi)\b|\b(?:crispy|crunchy|renyah|krispi)\s+(?:lettuce|selada|sayur(?:an)?)\b/giu;

// The brand is always "DJAJAN", also in hashtags. Catches "Djajan", "#djajan", "DJAJIN", "DJAJEL", "#DJajanan".
// "DJAJANnya" (with a suffix) is fine.
const BRAND = 'DJAJAN';
const BRAND_LIKE_PATTERN = /(?<![\p{L}\p{N}_])djaj\p{L}*/giu;
// Issue #25: the admin's persona names leaked into captions. A caption speaks as DJAJAN, never as a person.
const PERSONA_PATTERN = /(?<![\p{L}\p{N}_])(?:mijan|mijo|mimin)(?![\p{L}\p{N}_])/giu;
const BRAND_OK_PATTERN = /^DJAJAN(?:nya|ku|mu)?$/u;

// Suroboyoan words the models overuse. "santuy" is general Indonesian slang and is not counted. Brand phrases
// (Konco/Kang Njajan, the tagline) and hashtags are removed before counting.
export const MAX_SUROBOYO_WORDS = 3;
const SUROBOYO_WORD_ALTERNATIVES = [
  'arek-arek', 'arek', 'rek', 'lur', 'cak', 'konco', 'mbois', 'pol', 'puol', 'cangkruk(?:an)?', 'wani', 'ae', 'koen',
  'kon', 'su+i+p+', 'uenak', 'sueger', 'gak rewel', 'lapo', 'cangs', 'loss', 'iki', 'iku', 'sing', 'karo', 'iso',
  'wis', 'durung', 'nang', 'nek', 'lek', 'ning', 'saiki', 'jare', 'sampeyan', 'awakmu', 'mangan', 'wengi', 'duwe',
  'opo', 'piye', 'dapetno', 'ngene', 'ngono', 'ndang', 'gae', 'gawe', 'mene', String.raw`ta(?=\s*\?)`,
];
// Whole words only: a letter or hyphen on either side means it is part of another word ("bikin", "Konco").
const SUROBOYO_PATTERN = new RegExp(
  String.raw`(?<![\p{L}-])(?:${SUROBOYO_WORD_ALTERNATIVES.join('|')})(?![\p{L}-])`,
  'giu',
);
const NOT_COUNTED_PATTERN = /#[\p{L}\p{N}_]+|\b(?:konco|kang)\s+njajan\b|njajanlah sebelum njajan itu dilarang/giu;

/** Suroboyoan words in the text, one entry per occurrence, lower case. */
export function findSuroboyoWords(text) {
  return (text.replace(NOT_COUNTED_PATTERN, ' ').match(SUROBOYO_PATTERN) ?? []).map((word) => word.toLowerCase());
}

/**
 * Style problems: worth a retry, but not worth throwing away a caption whose facts are right. The pipeline sends
 * them back to the model with the hard errors, and keeps the caption if only these remain.
 */
export function checkCaptionStyle(text) {
  const words = findSuroboyoWords(text);
  if (words.length <= MAX_SUROBOYO_WORDS) return [];
  return [
    `kata Suroboyoan terlalu banyak (${words.length}: ${[...new Set(words)].join(', ')}); maksimal ` +
      `${MAX_SUROBOYO_WORDS}, ganti sisanya dengan bahasa Indonesia santai`,
  ];
}

export class CaptionFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CaptionFormatError';
  }
}

function parseAmount(digits, suffix) {
  const number = digits.replace(/[.,]$/, '');
  if (suffix) {
    return Math.round(Number.parseFloat(number.replace(',', '.')) * 1000);
  }
  // Drop a cents part (",00"), then every thousands separator.
  return Number.parseInt(number.replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, ''), 10);
}

/** Every rupiah amount in the text with its position: [{ text, index, amount }], in reading order. */
export function findRupiahAmounts(text) {
  const found = [];
  for (const match of text.matchAll(RUPIAH_PATTERN)) {
    found.push({ text: match[0], index: match.index, amount: parseAmount(match[1], match[2]) });
  }
  // Blank out the "Rp" matches (same length, so indexes stay valid) before looking for "25rb".
  let rest = text;
  for (const { text: matched, index } of found) {
    rest = rest.slice(0, index) + ' '.repeat(matched.length) + rest.slice(index + matched.length);
  }
  for (const match of rest.matchAll(SHORT_AMOUNT_PATTERN)) {
    found.push({ text: match[0], index: match.index, amount: parseAmount(match[1], match[2]) });
  }
  return found.sort((a, b) => a.index - b.index);
}

function replaceMatches(text, matches, replacement) {
  let result = text;
  for (const { text: matched, index } of [...matches].sort((a, b) => b.index - a.index)) {
    result = result.slice(0, index) + replacement + result.slice(index + matched.length);
  }
  return result;
}

/** Hides prices in liked captions reused as few-shot examples, so the model does not copy them. */
export function maskPrices(text) {
  return replaceMatches(text, findRupiahAmounts(text), '[harga]');
}

function compact(text) {
  return text.toLowerCase().replace(/\s+/g, '');
}

/** Variant claims the menu data supports: a claim found in its name, category, or description is allowed. */
function supportedVariantLabels(menuText) {
  return VARIANT_CLAIMS.filter(({ pattern }) => pattern.test(menuText)).map(({ label }) => label);
}

/**
 * Everything the checks need for one request.
 * @param {{ name: string, price: number, promoPrice?: number|null, channel: string, description?: string|null,
 *   category?: string|null }} input
 */
export function buildCaptionContext({ name, price, promoPrice = null, channel, description = null, category = null }) {
  const allowedAmounts = promoPrice ? [price, promoPrice] : [price];
  const targetAmount = promoPrice ?? price;
  const menuText = [name, category, description].filter(Boolean).join(' ');
  return {
    name,
    supportedVariants: supportedVariantLabels(menuText),
    hasVegetable: VEGETABLE_PATTERN.test(menuText),
    channelGuide: CHANNEL_GUIDE[channel],
    promoActive: Boolean(promoPrice),
    allowedAmounts,
    targetAmount,
    targetDisplay: formatRupiah(targetAmount),
    allowedDisplay: allowedAmounts.map(formatRupiah).join(' atau '),
  };
}

/** Returns the problems found (Bahasa Indonesia); an empty list means the caption may be saved. */
export function checkCaptionText(text, context) {
  if (typeof text !== 'string' || text.trim() === '') {
    return ['teks kosong'];
  }

  const errors = [];
  const { label, maxLength } = context.channelGuide;

  const length = [...text].length;
  if (length > maxLength) {
    errors.push(`terlalu panjang (${length} karakter), maksimal ${maxLength} karakter untuk ${label}`);
  }

  const hashtags = text.match(HASHTAG_PATTERN) ?? [];
  if (label === CHANNEL_GUIDE.whatsapp.label && hashtags.length > 0) {
    errors.push(`${label} tidak boleh memakai hashtag`);
  } else if (hashtags.length > 8) {
    errors.push(`hashtag ada ${hashtags.length}, maksimal 8`);
  }

  if (!compact(text).includes(compact(context.name))) {
    errors.push(`nama menu "${context.name}" tidak disebut persis`);
  }

  const misspelledBrand = findMisspelledBrand(text);
  if (misspelledBrand.length > 0) {
    errors.push(
      `nama brand harus ditulis ${BRAND} (huruf kapital semua, juga di hashtag), bukan ` +
        misspelledBrand.map((word) => `"${word}"`).join(', '),
    );
  }

  const amounts = findRupiahAmounts(text);
  const invalid = amounts.filter(({ amount }) => !context.allowedAmounts.includes(amount));
  if (invalid.length > 0) {
    const listed = invalid.map(({ text: matched }) => `"${matched.trim()}"`).join(', ');
    errors.push(`ada nominal yang tidak boleh: ${listed}; harga yang boleh hanya ${context.allowedDisplay}`);
  }
  if (!amounts.some(({ amount }) => amount === context.targetAmount)) {
    errors.push(`harga ${context.targetDisplay} tidak disebut`);
  }

  if (text.match(URL_PATTERN)) {
    errors.push('tidak boleh ada tautan atau alamat web (tautan ditambahkan sistem)');
  }
  if (text.match(PHONE_PATTERN)) {
    errors.push('tidak boleh ada nomor telepon');
  }

  const offers = findUnauthorizedOffers(text, { promoActive: context.promoActive });
  if (offers.length > 0) {
    errors.push(`tidak boleh menyebut penawaran tanpa harga promo: ${offers.join(', ')}`);
  }

  const savings = text.match(SAVINGS_PATTERN);
  if (savings) {
    errors.push(
      `jangan menyebut nominal hemat atau selisih harga ("${savings[0].trim()}"); cukup sebut ${context.allowedDisplay}`,
    );
  }

  const personas = text.match(PERSONA_PATTERN);
  if (personas) {
    errors.push(`jangan menyebut nama persona atau admin (${[...new Set(personas)].join(', ')}); tulis sebagai DJAJAN`);
  }

  const invented = findInventedVariants(text, context);
  if (invented.length > 0) {
    errors.push(
      `menyebut ${invented.join(', ')} padahal tidak ada di data menu; jangan mengarang varian, rasa, atau tambahan`,
    );
  }

  return errors;
}

/** Variant claims in the text that the menu data does not support (labels, unique, in VARIANT_CLAIMS order). */
export function findInventedVariants(text, context) {
  const supported = context.supportedVariants ?? [];
  const checked = context.hasVegetable ? text.replace(VEGETABLE_TEXTURE_PATTERN, ' ') : text;
  return VARIANT_CLAIMS.filter(({ label, pattern }) => !supported.includes(label) && pattern.test(checked)).map(
    ({ label }) => label,
  );
}

/** Brand spellings other than "DJAJAN" (and "DJAJANnya"), as written in the text. */
export function findMisspelledBrand(text) {
  return (text.match(BRAND_LIKE_PATTERN) ?? []).filter((word) => !BRAND_OK_PATTERN.test(word));
}

/**
 * "Djajan" -> "DJAJAN", "DJAJINya" -> "DJAJANnya", "#djajanan" -> "#DJAJAN". Applied to every LLM caption before
 * the checks, so a misspelled brand never reaches the owner and never costs a retry.
 */
export function fixBrandSpelling(text) {
  return text.replace(BRAND_LIKE_PATTERN, (word) =>
    BRAND_OK_PATTERN.test(word) ? word : `${BRAND}${/nya$/iu.test(word) ? 'nya' : ''}`,
  );
}

// Jakarta pronouns, whole words only (not in "Halo", "lucu", or a hashtag). In docs/eval/caption-provider-v1.md Groq
// used "lo" in 22% of captions even with the prompt rule.
const JAKARTA_PRONOUN_PATTERN = /(?<![\p{L}\p{N}_#@-])(?:elo|lo|lu|gue|gua)(?![\p{L}\p{N}_-])/giu;

/** "lo"/"lu"/"elo" -> "kamu", "gue"/"gua" -> "aku", keeping a capital at the start of a sentence. */
export function fixJakartaPronouns(text) {
  return text.replace(JAKARTA_PRONOUN_PATTERN, (word) => {
    const replacement = /^g/iu.test(word) ? 'aku' : 'kamu';
    return word[0] === word[0].toUpperCase() ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;
  });
}

/**
 * Sure fixes applied to every LLM caption before the checks: brand spelling and Jakarta pronouns. They never need a
 * retry, so these mistakes never reach the owner.
 */
export function normalizeCaptionText(text) {
  return fixJakartaPronouns(fixBrandSpelling(text));
}

/** Drops every sentence for which `isBad` is true; the rest of the caption is kept. */
function removeSentences(text, isBad) {
  const sentences = text.match(SENTENCE_PATTERN) ?? [text];
  return sentences
    .filter((sentence) => !isBad(sentence))
    .join('')
    .trim();
}

/**
 * Deterministic repair after the retry also failed: fixes the brand spelling, removes links, phone numbers, and
 * sentences with a savings amount, an invented variant, or a persona name, swaps wrong amounts for the real price,
 * and appends the price when missing. It cannot fix a missing name (for example when that sentence was removed), an offer, or a text
 * that is too long; the caller checks again and uses a template when it still fails.
 */
export function repairCaptionText(text, context) {
  let fixed = fixBrandSpelling(text);
  fixed = removeSentences(fixed, (sentence) => new RegExp(SAVINGS_PATTERN.source, 'iu').test(sentence));
  fixed = removeSentences(fixed, (sentence) => findInventedVariants(sentence, context).length > 0);
  fixed = removeSentences(fixed, (sentence) => new RegExp(PERSONA_PATTERN.source, 'iu').test(sentence));
  fixed = fixed.replace(URL_PATTERN, '').replace(PHONE_PATTERN, '').replace(/[ \t]{2,}/g, ' ').trim();

  const invalid = findRupiahAmounts(fixed).filter(({ amount }) => !context.allowedAmounts.includes(amount));
  fixed = replaceMatches(fixed, invalid, context.targetDisplay);

  if (!findRupiahAmounts(fixed).some(({ amount }) => amount === context.targetAmount)) {
    fixed = `${fixed}\nCuma ${context.targetDisplay}!`;
  }
  return fixed;
}

/**
 * Parses `{ "variants": [{ "style", "text" }] }`. Styles are assigned by position from `expectedStyles`, so a
 * mislabeled style cannot break the statistics per style.
 */
export function parseCaptionResponse(raw, expectedStyles) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/iu, '')
    .replace(/\s*```$/u, '');

  let data;
  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new CaptionFormatError('output bukan JSON yang valid');
  }

  const variants = data?.variants;
  if (!Array.isArray(variants) || variants.length !== expectedStyles.length) {
    throw new CaptionFormatError(`"variants" harus berisi tepat ${expectedStyles.length} item`);
  }

  return variants.map((variant, index) => ({
    style: expectedStyles[index],
    text: typeof variant?.text === 'string' ? variant.text.trim() : '',
  }));
}
