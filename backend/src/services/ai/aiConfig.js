// LLM settings for the caption pipeline, read from backend/.env (GEMINI_API_KEY, GEMINI_MODEL, GROQ_API_KEY,
// GROQ_MODEL). Keys are optional: a provider without a key is skipped and the pipeline falls back to templates.
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

// Tested in docs/eval/caption-v1.md; older Gemini models are closed to new API keys.
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
// Groq's Llama 3.3 70B moved to Enterprise; gpt-oss-120b is on the developer plan (console.groq.com/docs/models).
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

/** Read on every call, so a changed environment (and tests) take effect without a restart. */
export function readAiConfig(source = process.env) {
  return {
    geminiApiKey: source.GEMINI_API_KEY?.trim() || null,
    geminiModel: source.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
    groqApiKey: source.GROQ_API_KEY?.trim() || null,
    groqModel: source.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL,
  };
}
