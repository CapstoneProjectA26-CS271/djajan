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

// Time budget per provider for one caption request, retries included: Gemini, then Groq, then templates, so the
// owner waits at most about 23 seconds. Gemini 3.5 Flash with thinking "low" usually answers in 3–7 seconds but
// sometimes stalls for 30–60, which is what the budget cuts off. Groq usually answers in 3–6 seconds.
export const GEMINI_TIMEOUT_MS = 15_000;
export const GROQ_TIMEOUT_MS = 8000;

/** Turns a fetch failure into an LlmError with a message for the server log. */
export function networkError(provider, err, timeoutMs) {
  const timedOut = err.name === 'TimeoutError' || err.name === 'AbortError';
  return new LlmError(
    timedOut ? `${provider} tidak menjawab dalam ${timeoutMs} ms` : `${provider} tidak bisa dihubungi`,
    { cause: err },
  );
}
