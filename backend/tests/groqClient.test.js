import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { generateWithGroq, isGroqConfigured } = await import('../src/services/ai/groqClient.js');
const { LlmError } = await import('../src/services/ai/llmError.js');

const INPUT = {
  system: 'sistem',
  messages: [
    { role: 'user', text: 'buat' },
    { role: 'assistant', text: '{"variants":[]}' },
    { role: 'user', text: 'perbaiki' },
  ],
};

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  vi.stubEnv('GROQ_API_KEY', 'groq-key');
  vi.stubEnv('GROQ_MODEL', 'groq-test');
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('generateWithGroq', () => {
  it('sends an OpenAI-style chat in JSON mode and returns the text', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { choices: [{ message: { content: '{"variants":[]}' } }] }));

    await expect(generateWithGroq(INPUT)).resolves.toBe('{"variants":[]}');

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer groq-key');
    expect(JSON.parse(init.body)).toMatchObject({
      model: 'groq-test',
      response_format: { type: 'json_object' },
      reasoning_effort: 'low',
      max_completion_tokens: 1500,
      messages: [
        { role: 'system', content: 'sistem' },
        { role: 'user', content: 'buat' },
        { role: 'assistant', content: '{"variants":[]}' },
        { role: 'user', content: 'perbaiki' },
      ],
    });
  });

  it('is not configured and does not call the API without a key', async () => {
    vi.stubEnv('GROQ_API_KEY', '');

    expect(isGroqConfigured()).toBe(false);
    await expect(generateWithGroq(INPUT)).rejects.toThrow(LlmError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('is not configured and does not call the API without a model', async () => {
    vi.stubEnv('GROQ_MODEL', '');

    expect(isGroqConfigured()).toBe(false);
    await expect(generateWithGroq(INPUT)).rejects.toThrow('GROQ_MODEL belum diisi');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([401, 429, 503])('reports HTTP %i as an LlmError with its status', async (status) => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(status, { error: { message: 'ditolak' } }));

    await expect(generateWithGroq(INPUT)).rejects.toMatchObject({ name: 'LlmError', status });
  });

  it('returns the failed generation of a JSON-mode rejection for the pipeline to parse or retry', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(400, {
        error: { message: 'Failed to generate JSON.', code: 'json_validate_failed', failed_generation: '{"variants": [' },
      }),
    );

    await expect(generateWithGroq(INPUT)).resolves.toBe('{"variants": [');
  });

  it('still fails on a 400 without a failed generation', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(400, { error: { message: 'model tidak dikenal' } }));

    await expect(generateWithGroq(INPUT)).rejects.toMatchObject({ name: 'LlmError', status: 400 });
  });

  it('reports a timeout', async () => {
    vi.mocked(fetch).mockRejectedValue(Object.assign(new Error('timeout'), { name: 'TimeoutError' }));

    await expect(generateWithGroq(INPUT)).rejects.toThrow('Groq tidak menjawab dalam 8000 ms');
  });

  it('reports an empty answer', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { choices: [{ message: { content: '' }, finish_reason: 'length' }] }));

    await expect(generateWithGroq(INPUT)).rejects.toThrow('length');
  });
});
