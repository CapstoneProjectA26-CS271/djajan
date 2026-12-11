// AI part of caption generation (docs/AI_SPEC.md §1): prompt -> Gemini, or Groq when Gemini fails -> output
// validator -> one retry on the same provider with the errors -> deterministic repair -> template for any variant
// still wrong. No database, HTTP, or UTM here: the backend endpoint (FS-1) loads the menu and liked captions, calls
// draftCaptions, then saves the result and adds the UTM links.
import {
  buildCaptionContext,
  CaptionFormatError,
  checkCaptionStyle,
  checkCaptionText,
  normalizeCaptionText,
  maskPrices,
  parseCaptionResponse,
  repairCaptionText,
} from './captionOutputValidator.js';
import { buildRetryPrompt, buildSystemPrompt, buildUserPrompt } from './captionPrompt.js';
import { CAPTION_STYLES } from './captionRules.js';
import { buildTemplateCaption } from './captionTemplates.js';
import { generateWithGemini, isGeminiConfigured } from './geminiClient.js';
import { generateWithGroq, isGroqConfigured } from './groqClient.js';
import { GEMINI_TIMEOUT_MS, GROQ_TIMEOUT_MS, LlmError } from './llmError.js';

const VARIANTS = ['a', 'b', 'c'];

// In order of preference. A provider without a key is skipped. budgetMs covers every call to that provider.
// retries: HTTP statuses worth one quick retry. Groq's free tier allows 8K tokens per minute, so its 429 means the
// minute's budget is spent and a retry within 8 seconds cannot succeed: it goes straight to the next fallback.
const PROVIDERS = [
  {
    name: 'gemini',
    isConfigured: isGeminiConfigured,
    generate: generateWithGemini,
    budgetMs: GEMINI_TIMEOUT_MS,
    retries: (status) => status === 429 || status >= 500,
  },
  {
    name: 'groq',
    isConfigured: isGroqConfigured,
    generate: generateWithGroq,
    budgetMs: GROQ_TIMEOUT_MS,
    retries: (status) => status >= 500,
  },
];

// A quick refusal gets one more try only if this much budget is left; a timeout never does, its budget is gone.
const MIN_RETRY_BUDGET_MS = 2000;

// Brand spelling and Jakarta pronouns are fixed on every answer before any check: sure fixes, never a retry.
function parseOrNull(raw, styles) {
  try {
    const variants = parseCaptionResponse(raw, styles).map((variant) => ({
      ...variant,
      text: normalizeCaptionText(variant.text),
    }));
    return { variants, error: null };
  } catch (err) {
    if (!(err instanceof CaptionFormatError)) throw err;
    return { variants: null, error: err.message };
  }
}

/** Returns the answer, or null when the provider failed or its budget ran out. Every call is logged in `calls`. */
async function callProvider(provider, system, messages, { signal, deadline, calls }) {
  for (let attempt = 1; ; attempt += 1) {
    if (signal.aborted) return null;
    const startedAt = Date.now();
    try {
      const text = await provider.generate({ system, messages, signal });
      calls.push({ provider: provider.name, outcome: 'ok', ms: Date.now() - startedAt });
      return text;
    } catch (err) {
      if (!(err instanceof LlmError)) throw err;
      calls.push({ provider: provider.name, outcome: err.status ?? 'error', ms: Date.now() - startedAt });
      console.warn(`Caption AI (${provider.name}): ${err.message}`);
      const retryable = err.status !== null && provider.retries(err.status);
      if (attempt > 1 || !retryable || deadline - Date.now() < MIN_RETRY_BUDGET_MS) return null;
    }
  }
}

/**
 * One provider within its time budget: first answer, then one retry in the same conversation telling it exactly
 * what was wrong. Returns null when the provider is down, out of time, or never answered with usable JSON, so the
 * next provider is tried.
 */
async function draftWith(provider, { system, userPrompt, styles, context }, budget) {
  const messages = [{ role: 'user', text: userPrompt }];
  const firstRaw = await callProvider(provider, system, messages, budget);
  if (firstRaw === null) return null;

  const first = parseOrNull(firstRaw, styles);
  const firstProblems = first.variants?.map((variant) => [
    ...checkCaptionText(variant.text, context),
    ...checkCaptionStyle(variant.text),
  ]);
  if (firstProblems?.every((problems) => problems.length === 0)) {
    return first.variants.map((variant) => variant.text);
  }

  const retryMessage = first.variants
    ? buildRetryPrompt(firstProblems)
    : `Balasan sebelumnya ${first.error}. Balas lagi HANYA dengan JSON lengkap 3 varian.`;
  const secondRaw = await callProvider(
    provider,
    system,
    [...messages, { role: 'assistant', text: firstRaw }, { role: 'user', text: retryMessage }],
    budget,
  );
  const second = secondRaw === null ? { variants: null } : parseOrNull(secondRaw, styles);

  // Two unusable answers: let the next provider try.
  const attempts = [second.variants, first.variants].filter(Boolean);
  if (attempts.length === 0) return null;

  const isCorrect = (text) => checkCaptionText(text, context).length === 0;
  return styles.map((_, index) => {
    const texts = attempts.map((attempt) => attempt[index].text);
    // Best: right facts and right style. Then right facts only (style problems are not worth a template).
    const best = texts.find((text) => isCorrect(text) && checkCaptionStyle(text).length === 0) ?? texts.find(isCorrect);
    if (best) return best;

    const repaired = repairCaptionText(texts[0], context);
    return isCorrect(repaired) ? repaired : null;
  });
}

/**
 * Writes three caption variants for one menu. Never throws for an LLM problem: without a working provider every
 * variant comes from a template. The caller must check promoPrice < menu.price beforehand.
 *
 * @param {{ menu: { name: string, price: number, description?: string|null, category?: string|null },
 *   channel: string, style?: string|null, promoPrice?: number|null, extraNote?: string|null,
 *   trendHint?: string|null, likedCaptions?: { style: string, content: string }[] }} input
 *   likedCaptions: the owner's liked/edited captions for this channel (newest first); prices are masked here.
 * @returns {Promise<{ provider: 'gemini'|'groq'|'template',
 *   variants: { variant: 'a'|'b'|'c', style: string, content: string, provider: 'gemini'|'groq'|'template' }[],
 *   calls: { provider: 'gemini'|'groq', outcome: 'ok'|number|'error', ms: number }[] }>}
 *   calls: every LLM request in order, for the caption log.
 */
export async function draftCaptions({
  menu,
  channel,
  style = null,
  promoPrice = null,
  extraNote = null,
  trendHint = null,
  likedCaptions = [],
}) {
  const styles = style ? [style, style, style] : [...CAPTION_STYLES];
  const context = buildCaptionContext({
    name: menu.name,
    price: menu.price,
    promoPrice,
    channel,
    description: menu.description,
    category: menu.category,
  });

  let provider = null;
  let texts = styles.map(() => null);
  const calls = [];
  const available = PROVIDERS.filter((candidate) => candidate.isConfigured());
  if (available.length > 0) {
    const liked = likedCaptions.map((caption) => ({ style: caption.style, text: maskPrices(caption.content) }));
    const system = buildSystemPrompt();
    const userPrompt = buildUserPrompt(menu, { channel, styles, promoPrice, trendHint, extraNote }, liked);

    for (const candidate of available) {
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(new DOMException(`budget ${candidate.budgetMs} ms habis`, 'TimeoutError')),
        candidate.budgetMs,
      );
      let drafted;
      try {
        drafted = await draftWith(
          candidate,
          { system, userPrompt, styles, context },
          { signal: controller.signal, deadline: Date.now() + candidate.budgetMs, calls },
        );
      } finally {
        clearTimeout(timer);
      }
      if (drafted !== null) {
        provider = candidate.name;
        texts = drafted;
        break;
      }
    }
  }

  const variants = styles.map((variantStyle, index) => {
    const fromLlm = texts[index] !== null;
    return {
      variant: VARIANTS[index],
      style: variantStyle,
      content: fromLlm
        ? texts[index]
        : buildTemplateCaption({
            style: variantStyle,
            channel,
            name: menu.name,
            price: menu.price,
            promoPrice,
            variantIndex: index,
          }),
      provider: fromLlm ? provider : 'template',
    };
  });

  return {
    provider: variants.find((variant) => variant.provider !== 'template')?.provider ?? 'template',
    variants,
    calls,
  };
}
