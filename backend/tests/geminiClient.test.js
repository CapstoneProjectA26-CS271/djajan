import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { generateWithGemini, isGeminiConfigured, LlmError } = await import('../src/services/ai/geminiClient.js');

const INPUT = { system: 'sistem', messages: [{ role: 'user', text: 'halo' }] };

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', 'test-key');
  vi.stubEnv('GEMINI_MODEL', 'gemini-test');
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('generateWithGemini', () => {
  it('sends the key in a header and returns the text', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(200, { candidates: [{ content: { parts: [{ text: '{"variants":' }, { text: '[]}' }] } }] }),
    );

    await expect(generateWithGemini(INPUT)).resolves.toBe('{"variants":[]}');

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
    expect(url).not.toContain('test-key');
    expect(init.headers['x-goog-api-key']).toBe('test-key');
    expect(JSON.parse(init.body)).toMatchObject({
      systemInstruction: { parts: [{ text: 'sistem' }] },
      contents: [{ role: 'user', parts: [{ text: 'halo' }] }],
      generationConfig: { responseMimeType: 'application/json' },
    });
  });

  it.each([
    ['gemini-3.5-flash', undefined, { thinkingConfig: { thinkingLevel: 'low' } }],
    ['gemini-3.5-flash', 'MINIMAL', { thinkingConfig: { thinkingLevel: 'minimal' } }],
    ['gemini-4-argon', 'medium', { thinkingConfig: { thinkingLevel: 'medium' } }],
  ])('sends thinkingLevel for %s (GEMINI_THINKING_LEVEL=%s)', async (model, level, expected) => {
    vi.stubEnv('GEMINI_MODEL', model);
    if (level) vi.stubEnv('GEMINI_THINKING_LEVEL', level);
    vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { candidates: [{ content: { parts: [{ text: '{}' }] } }] }));

    await generateWithGemini(INPUT);

    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1].body).generationConfig).toMatchObject(expected);
  });

  it.each(['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-test'])(
    'does not send thinkingLevel for %s, which would reject it or has no version',
    async (model) => {
      vi.stubEnv('GEMINI_MODEL', model);
      vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { candidates: [{ content: { parts: [{ text: '{}' }] } }] }));

      await generateWithGemini(INPUT);

      expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1].body).generationConfig).not.toHaveProperty('thinkingConfig');
    },
  );

  it("passes the caller's abort signal to fetch", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { candidates: [{ content: { parts: [{ text: '{}' }] } }] }));
    const { signal } = new AbortController();

    await generateWithGemini({ ...INPUT, signal });

    expect(vi.mocked(fetch).mock.calls[0][1].signal).toBe(signal);
  });

  it('maps the assistant turn of a retry to the Gemini "model" role', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { candidates: [{ content: { parts: [{ text: '{}' }] } }] }));
    const messages = [
      { role: 'user', text: 'buat' },
      { role: 'assistant', text: '{"variants":[]}' },
      { role: 'user', text: 'perbaiki' },
    ];

    await generateWithGemini({ system: 'sistem', messages });

    const { contents } = JSON.parse(vi.mocked(fetch).mock.calls[0][1].body);
    expect(contents.map((content) => content.role)).toEqual(['user', 'model', 'user']);
  });

  it('fails without calling the API when no key is set', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');

    await expect(generateWithGemini(INPUT)).rejects.toThrow(LlmError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([429, 500, 503])('reports HTTP %i as an LlmError with its status', async (status) => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(status, { error: { message: 'sibuk' } }));

    await expect(generateWithGemini(INPUT)).rejects.toMatchObject({ name: 'LlmError', status });
  });

  it('reports a timeout', async () => {
    vi.mocked(fetch).mockRejectedValue(Object.assign(new Error('timeout'), { name: 'TimeoutError' }));

    await expect(generateWithGemini(INPUT)).rejects.toThrow('tidak menjawab dalam 15000 ms');
  });

  it('reports a blocked answer without text', async () => {
    vi.mocked(fetch).mockResolvedValue(jsonResponse(200, { candidates: [{ finishReason: 'SAFETY' }] }));

    await expect(generateWithGemini(INPUT)).rejects.toThrow('SAFETY');
  });

  it('is not configured and does not call the API without a model', async () => {
    vi.stubEnv('GEMINI_MODEL', '');

    expect(isGeminiConfigured()).toBe(false);
    await expect(generateWithGemini(INPUT)).rejects.toThrow('GEMINI_MODEL belum diisi');
    expect(fetch).not.toHaveBeenCalled();
  });
});
