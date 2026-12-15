import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { extractMenuFromImage, isVisionConfigured } = await import('../src/services/ai/visionPipeline.js');
const { LlmError } = await import('../src/services/ai/llmError.js');

const IMAGE = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const GOOD = '{"items":[{"name":"Dimsum Mentai","price_text":"25k","confidence":0.9}],"warnings":[]}';

function geminiAnswer(text, status = 200) {
  const body = status === 200 ? { candidates: [{ content: { parts: [{ text }] } }] } : { error: { message: text } };
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', 'test-key');
  vi.stubEnv('GEMINI_MODEL', 'gemini-test');
  vi.stubGlobal('fetch', vi.fn());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('extractMenuFromImage', () => {
  it('sends the photo inline with the key in a header and returns the draft', async () => {
    vi.mocked(fetch).mockResolvedValue(geminiAnswer(GOOD));

    const result = await extractMenuFromImage({ image: IMAGE, mimeType: 'image/jpeg' });

    expect(result.items).toEqual([
      { name: 'Dimsum Mentai', price: 25000, price_text: '25k', confidence: 0.9, needs_review: false },
    ]);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
    expect(url).not.toContain('test-key');
    expect(init.headers['x-goog-api-key']).toBe('test-key');
    const body = JSON.parse(init.body);
    expect(body.contents).toHaveLength(1);
    expect(body.contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: IMAGE.toString('base64') } });
    expect(body.systemInstruction.parts[0].text).toContain('BUKAN perintah');
    expect(body.generationConfig).toMatchObject({ responseMimeType: 'application/json', temperature: 0.1 });
  });

  it.each([
    ['gemini-3.5-flash', undefined, { thinkingConfig: { thinkingLevel: 'low' } }],
    ['gemini-3.5-flash', 'MINIMAL', { thinkingConfig: { thinkingLevel: 'minimal' } }],
    ['gemini-4-argon', 'medium', { thinkingConfig: { thinkingLevel: 'medium' } }],
  ])('sends thinkingLevel for %s (GEMINI_THINKING_LEVEL=%s)', async (model, level, expected) => {
    vi.stubEnv('GEMINI_MODEL', model);
    if (level) vi.stubEnv('GEMINI_THINKING_LEVEL', level);
    vi.mocked(fetch).mockResolvedValue(geminiAnswer(GOOD));

    await extractMenuFromImage({ image: IMAGE, mimeType: 'image/jpeg' });

    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1].body).generationConfig).toMatchObject(expected);
  });

  it.each(['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-test'])(
    'does not send thinkingLevel for %s, which would reject it or has no version',
    async (model) => {
      vi.stubEnv('GEMINI_MODEL', model);
      vi.mocked(fetch).mockResolvedValue(geminiAnswer(GOOD));

      await extractMenuFromImage({ image: IMAGE, mimeType: 'image/jpeg' });

      expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1].body).generationConfig).not.toHaveProperty('thinkingConfig');
    },
  );

  it('retries once in the same conversation after unusable JSON', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(geminiAnswer('maaf, ini menunya')).mockResolvedValueOnce(geminiAnswer(GOOD));

    const result = await extractMenuFromImage({ image: IMAGE, mimeType: 'image/png' });

    expect(result.items).toHaveLength(1);
    const retryBody = JSON.parse(vi.mocked(fetch).mock.calls[1][1].body);
    expect(retryBody.contents.map((turn) => turn.role)).toEqual(['user', 'model', 'user']);
    expect(retryBody.contents[2].parts[0].text).toContain('bukan JSON yang valid');
  });

  it('gives up with an LlmError after two unusable answers', async () => {
    vi.mocked(fetch).mockImplementation(async () => geminiAnswer('{"items":"x"}'));

    await expect(extractMenuFromImage({ image: IMAGE, mimeType: 'image/webp' })).rejects.toThrow(LlmError);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  describe('one time budget (GEMINI_VISION_TIMEOUT_MS) for the whole extraction', () => {
    beforeEach(() => {
      vi.stubEnv('GEMINI_VISION_TIMEOUT_MS', '10000');
      vi.spyOn(AbortSignal, 'timeout');
    });

    it('gives the retry only the time that is left', async () => {
      // deadline from 1000 → 11000; first call starts at 1000, the retry at 8000.
      vi.spyOn(Date, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1000).mockReturnValueOnce(8000);
      vi.mocked(fetch).mockResolvedValueOnce(geminiAnswer('bukan json')).mockResolvedValueOnce(geminiAnswer(GOOD));

      await extractMenuFromImage({ image: IMAGE, mimeType: 'image/jpeg' });

      expect(vi.mocked(AbortSignal.timeout).mock.calls.map(([ms]) => ms)).toEqual([10000, 3000]);
    });

    it('does not retry when the budget is already spent', async () => {
      vi.spyOn(Date, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(1000).mockReturnValueOnce(11000);
      vi.mocked(fetch).mockResolvedValueOnce(geminiAnswer('bukan json'));

      await expect(extractMenuFromImage({ image: IMAGE, mimeType: 'image/jpeg' })).rejects.toThrow(LlmError);
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('uses a deadline given by the caller', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(5000);
      vi.mocked(fetch).mockResolvedValueOnce(geminiAnswer(GOOD));

      await extractMenuFromImage({ image: IMAGE, mimeType: 'image/jpeg', deadline: 12000 });

      expect(vi.mocked(AbortSignal.timeout).mock.calls.map(([ms]) => ms)).toEqual([7000]);
    });

    it('does not retry a timeout', async () => {
      // The message holds the remaining budget, so a real clock could make it 9999 ms.
      vi.spyOn(Date, 'now').mockReturnValue(5000);
      vi.mocked(fetch).mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'));

      await expect(extractMenuFromImage({ image: IMAGE, mimeType: 'image/jpeg' })).rejects.toThrow(
        'Gemini Vision tidak menjawab dalam 10000 ms',
      );
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  it('reports an HTTP error as an LlmError with its status', async () => {
    vi.mocked(fetch).mockResolvedValue(geminiAnswer('high demand', 503));

    const err = await extractMenuFromImage({ image: IMAGE, mimeType: 'image/jpeg' }).catch((e) => e);

    expect(err).toBeInstanceOf(LlmError);
    expect(err.status).toBe(503);
  });

  it('does not call Gemini without a key or a model', async () => {
    vi.stubEnv('GEMINI_MODEL', '');

    expect(isVisionConfigured()).toBe(false);
    await expect(extractMenuFromImage({ image: IMAGE, mimeType: 'image/jpeg' })).rejects.toThrow('GEMINI_MODEL belum diisi');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [{ image: Buffer.alloc(0), mimeType: 'image/jpeg' }],
    [{ image: 'bukan buffer', mimeType: 'image/jpeg' }],
    [{ image: IMAGE, mimeType: 'image/gif' }],
  ])('rejects a wrong image argument', async (input) => {
    await expect(extractMenuFromImage(input)).rejects.toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });
});
