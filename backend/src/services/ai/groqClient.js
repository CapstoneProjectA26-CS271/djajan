// Groq chat completions (OpenAI-compatible REST). Backup for captions when Gemini times out, is rate limited, or
// is down (docs/AI_SPEC.md "Fallback & batas").
import { readAiConfig } from './aiConfig.js';
import { GROQ_TIMEOUT_MS, LlmError, networkError } from './llmError.js';

const API_URL = 'https://api.groq.com/openai/v1/chat/completions';

export function isGroqConfigured() {
  const { groqApiKey, groqModel } = readAiConfig();
  return Boolean(groqApiKey && groqModel);
}

/**
 * Sends a conversation and returns the model's text (expected to be JSON).
 * @param {{ system: string, messages: { role: 'user'|'assistant', text: string }[], signal?: AbortSignal }} input
 *   signal: the caller's time budget; without it the call gets GROQ_TIMEOUT_MS.
 */
export async function generateWithGroq({ system, messages, signal = AbortSignal.timeout(GROQ_TIMEOUT_MS) }) {
  const { groqApiKey, groqModel } = readAiConfig();
  if (!groqApiKey) {
    throw new LlmError('GROQ_API_KEY belum diisi');
  }
  if (!groqModel) {
    throw new LlmError('GROQ_MODEL belum diisi');
  }

  let response;
  try {
    response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqApiKey}` },
      body: JSON.stringify({
        model: groqModel,
        messages: [
          { role: 'system', content: system },
          ...messages.map(({ role, text }) => ({ role, content: text })),
        ],
        // JSON mode; the system prompt already says "JSON", which Groq requires for this mode.
        response_format: { type: 'json_object' },
        temperature: 0.9,
        // gpt-oss thinks before it answers. At the default effort ~80% of the output was thinking (1,188 of 1,484
        // tokens); "low" cut a call from ~2,960 to ~1,900 tokens and from 3.8 to 1.5 seconds, which matters on the
        // free tier's 8,000 tokens per minute. The cap keeps a runaway answer from eating the minute's budget.
        reasoning_effort: 'low',
        max_completion_tokens: 1500,
      }),
      signal,
    });
  } catch (err) {
    throw networkError('Groq', err, GROQ_TIMEOUT_MS);
  }

  const body = await response.json().catch(() => null);
  // JSON mode rejects an answer that is not strict JSON (HTTP 400 "Failed to generate JSON") and sends the text back
  // in `failed_generation`. In docs/eval/caption-provider-v1.md this sent 2 of 20 requests straight to templates.
  // Returning the text lets the caption pipeline parse it, or retry once with "reply with JSON only".
  const failedGeneration = body?.error?.failed_generation;
  if (response.status === 400 && typeof failedGeneration === 'string' && failedGeneration.trim() !== '') {
    return failedGeneration;
  }
  if (!response.ok) {
    throw new LlmError(`Groq menolak permintaan (HTTP ${response.status}): ${body?.error?.message ?? ''}`.trim(), {
      status: response.status,
    });
  }

  const text = body?.choices?.[0]?.message?.content ?? '';
  if (!text) {
    throw new LlmError(`Groq tidak mengembalikan teks (${body?.choices?.[0]?.finish_reason ?? 'tanpa teks'})`);
  }
  return text;
}
