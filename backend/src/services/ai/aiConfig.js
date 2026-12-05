// LLM settings for the caption pipeline (GEMINI_API_KEY, GEMINI_MODEL, GROQ_API_KEY, GROQ_MODEL), parsed by
// src/config/loadEnv.js. A provider needs both its key and its model; without either it is skipped and the
// pipeline falls back to templates.
import { loadAiEnv } from '../../config/loadEnv.js';

/** Read on every call, so a changed environment (and tests) take effect without a restart. */
export function readAiConfig(source = process.env) {
  return loadAiEnv(source);
}
