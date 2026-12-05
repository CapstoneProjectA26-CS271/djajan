// Gemini text generation over REST (no SDK). First choice for captions; see captionPipeline.js for the fallback.
import { readAiConfig } from './aiConfig.js';
import { GEMINI_TIMEOUT_MS, LlmError, networkError } from './llmError.js';

export { LlmError } from './llmError.js';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export { GEMINI_TIMEOUT_MS } from './llmError.js';

export function isGeminiConfigured() {
  const { geminiApiKey, geminiModel } = readAiConfig();
  return Boolean(geminiApiKey && geminiModel);
}

/**
 * Sends a conversation and returns the model's text (expected to be JSON).
 * @param {{ system: string, messages: { role: 'user'|'assistant', text: string }[] }} input
 */
export async function generateWithGemini({ system, messages }) {
  const { geminiApiKey, geminiModel } = readAiConfig();
  if (!geminiApiKey) {
    throw new LlmError('GEMINI_API_KEY belum diisi');
  }
  if (!geminiModel) {
    throw new LlmError('GEMINI_MODEL belum diisi');
  }

  let response;
  try {
    response = await fetch(`${API_BASE}/${encodeURIComponent(geminiModel)}:generateContent`, {
      method: 'POST',
      // The key goes in a header, never in the URL, so it does not end up in proxy or access logs.
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiApiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        // Gemini calls the assistant turn "model".
        contents: messages.map(({ role, text }) => ({ role: role === 'assistant' ? 'model' : 'user', parts: [{ text }] })),
        generationConfig: { responseMimeType: 'application/json', temperature: 0.9 },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    });
  } catch (err) {
    throw networkError('Gemini', err, GEMINI_TIMEOUT_MS);
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new LlmError(`Gemini menolak permintaan (HTTP ${response.status}): ${body?.error?.message ?? ''}`.trim(), {
      status: response.status,
    });
  }

  const text = body?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
  if (!text) {
    const reason = body?.candidates?.[0]?.finishReason ?? body?.promptFeedback?.blockReason ?? 'tanpa teks';
    throw new LlmError(`Gemini tidak mengembalikan teks (${reason})`);
  }
  return text;
}
