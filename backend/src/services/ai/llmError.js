/**
 * An LLM provider is not configured, timed out, refused, or returned no text. The caption service then moves on
 * to the next provider (Gemini -> Groq -> template). `status` is the HTTP status when there is one.
 */
export class LlmError extends Error {
  constructor(message, { status = null, cause } = {}) {
    super(message, { cause });
    this.name = 'LlmError';
    this.status = status;
  }
}

// docs/AI_SPEC.md sets 8 seconds. Gemini gets 10: in docs/eval it often needed 5–8 seconds, so at 8 a slow but
// good answer was thrown away for the backup. Groq usually answers in 3–6 seconds and keeps 8.
export const GEMINI_TIMEOUT_MS = 10_000;
export const GROQ_TIMEOUT_MS = 8000;

/** Turns a fetch failure into an LlmError with a message for the server log. */
export function networkError(provider, err, timeoutMs) {
  const timedOut = err.name === 'TimeoutError' || err.name === 'AbortError';
  return new LlmError(
    timedOut ? `${provider} tidak menjawab dalam ${timeoutMs} ms` : `${provider} tidak bisa dihubungi`,
    { cause: err },
  );
}
