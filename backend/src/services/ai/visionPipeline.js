// AI Vision (docs/AI_SPEC.md §2): photo of a menu list -> Gemini (multimodal) -> output check -> one retry when the
// answer is not usable JSON. Owned by AI-2. No HTTP, upload, or resizing here: the backend endpoint
// (POST /api/admin/ai/vision/extract, FS-1) receives the photo, shrinks it to ≤ 1600 px on the longest side, calls
// extractMenuFromImage, and answers 503 on an LlmError. The result is always a draft and is never saved here.
import { readAiConfig } from './aiConfig.js';
import { LlmError, networkError } from './llmError.js';
import { buildVisionRetryPrompt, buildVisionSystemPrompt, buildVisionUserPrompt } from './visionPrompt.js';
import { parseVisionResponse, VisionFormatError } from './visionOutput.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
// Reading a whole photo takes longer than a caption; a busy menu can need 10–15 seconds.
export const VISION_TIMEOUT_MS = 20_000;
export const VISION_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
// Gemini accepts inline images up to 20 MB per request; the endpoint already caps uploads far below that.
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export function isVisionConfigured() {
  const { geminiApiKey, geminiModel } = readAiConfig();
  return Boolean(geminiApiKey && geminiModel);
}

// thinkingLevel exists from Gemini 3 on; Gemini 2.5 rejects it with HTTP 400, and an alias like
// "gemini-flash-latest" has no version to check, so neither gets it.
function supportsThinkingLevel(model) {
  return Number(model.match(/^gemini-(\d+)/)?.[1]) >= 3;
}

/**
 * One Gemini call with the photo in the first user turn. `messages` are the text turns after it (for the retry).
 * Low temperature: this is copying text, not writing.
 */
async function callGeminiVision({ image, mimeType, messages }) {
  const { geminiApiKey, geminiModel, geminiThinkingLevel } = readAiConfig();
  if (!geminiApiKey) throw new LlmError('GEMINI_API_KEY belum diisi');
  if (!geminiModel) throw new LlmError('GEMINI_MODEL belum diisi');

  const [first, ...rest] = messages;
  const contents = [
    { role: 'user', parts: [{ inlineData: { mimeType, data: image.toString('base64') } }, { text: first.text }] },
    ...rest.map(({ role, text }) => ({ role: role === 'assistant' ? 'model' : 'user', parts: [{ text }] })),
  ];

  let response;
  try {
    response = await fetch(`${API_BASE}/${encodeURIComponent(geminiModel)}:generateContent`, {
      method: 'POST',
      // The key goes in a header, never in the URL, so it does not end up in proxy or access logs.
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiApiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildVisionSystemPrompt() }] },
        contents,
        // Gemini 3.5 Flash thinks at "medium" by default, which can push photo extraction past 20 seconds.
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
          ...(supportsThinkingLevel(geminiModel) && { thinkingConfig: { thinkingLevel: geminiThinkingLevel } }),
        },
      }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
    });
  } catch (err) {
    throw networkError('Gemini Vision', err, VISION_TIMEOUT_MS);
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new LlmError(
      `Gemini Vision menolak permintaan (HTTP ${response.status}): ${body?.error?.message ?? ''}`.trim(),
      { status: response.status },
    );
  }

  const text = body?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
  if (!text) {
    const reason = body?.candidates?.[0]?.finishReason ?? body?.promptFeedback?.blockReason ?? 'tanpa teks';
    throw new LlmError(`Gemini Vision tidak mengembalikan teks (${reason})`);
  }
  return text;
}

/**
 * Reads menu names and prices from a photo. Throws LlmError when Gemini is not configured, down, or twice answers
 * with unusable JSON; the endpoint turns that into 503. Throws TypeError for a wrong image or MIME type (a bug in
 * the caller: the endpoint checks the file type first).
 *
 * @param {{ image: Buffer, mimeType: 'image/jpeg'|'image/png'|'image/webp' }} input
 * @returns {Promise<{ items: { name: string, price: number|null, price_text: string|null, confidence: number,
 *   needs_review: boolean }[], warnings: string[] }>}
 */
export async function extractMenuFromImage({ image, mimeType }) {
  if (!Buffer.isBuffer(image) || image.length === 0) throw new TypeError('image harus Buffer berisi foto');
  if (image.length > MAX_IMAGE_BYTES) throw new TypeError('image terlalu besar untuk Gemini');
  if (!VISION_MIME_TYPES.includes(mimeType)) throw new TypeError(`mimeType harus ${VISION_MIME_TYPES.join(', ')}`);

  const messages = [{ role: 'user', text: buildVisionUserPrompt() }];
  const firstRaw = await callGeminiVision({ image, mimeType, messages });
  try {
    return parseVisionResponse(firstRaw);
  } catch (err) {
    if (!(err instanceof VisionFormatError)) throw err;
    console.warn(`AI Vision: balasan pertama ${err.message}, coba lagi`);

    const secondRaw = await callGeminiVision({
      image,
      mimeType,
      messages: [
        ...messages,
        { role: 'assistant', text: firstRaw },
        { role: 'user', text: buildVisionRetryPrompt(err.message) },
      ],
    });
    try {
      return parseVisionResponse(secondRaw);
    } catch (retryErr) {
      if (!(retryErr instanceof VisionFormatError)) throw retryErr;
      throw new LlmError(`Gemini Vision dua kali membalas dengan format salah (${retryErr.message})`);
    }
  }
}
