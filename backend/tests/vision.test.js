import { crc32 } from 'node:zlib';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';

vi.mock('../src/services/ai/visionPipeline.js', () => ({
  extractMenuFromImage: vi.fn(),
  isVisionConfigured: vi.fn(),
}));

const { app } = await import('../src/app.js');
const { extractMenuFromImage, isVisionConfigured } = await import('../src/services/ai/visionPipeline.js');
const { LlmError } = await import('../src/services/ai/llmError.js');
const { signAccessToken } = await import('../src/services/authService.js');
const { MAX_QUEUED_PHOTOS, shrinkPhoto } = await import('../src/services/visionService.js');
const { ServiceUnavailableError } = await import('../src/utils/errors.js');

const AUTH = `Bearer ${signAccessToken({ id: '3b1c2d4e-5f60-4718-9a0b-1c2d3e4f5a6b', email: 'owner@djajan.id' })}`;
const DRAFT = {
  items: [{ name: 'Classic Mac', price: 15000, price_text: '15k', confidence: 0.93, needs_review: false }],
  warnings: [],
};

function photo(width, height, format = 'png') {
  return sharp({ create: { width, height, channels: 3, background: '#f26b0f' } })[format]().toBuffer();
}

// A valid PNG header that claims `width`×`height` pixels, so the pixel limit is hit without allocating the bitmap.
async function pngClaiming(width, height) {
  const png = await photo(1, 1);
  const ihdr = png.subarray(12, 29); // "IHDR" + 13 data bytes
  ihdr.writeUInt32BE(width, 4);
  ihdr.writeUInt32BE(height, 8);
  png.writeUInt32BE(crc32(ihdr), 29);
  return png;
}

function extract(image, filename = 'menu.png') {
  return request(app).post('/api/admin/ai/vision/extract').set('Authorization', AUTH).attach('image', image, filename);
}

beforeEach(() => {
  vi.mocked(isVisionConfigured).mockReset().mockReturnValue(true);
  vi.mocked(extractMenuFromImage).mockReset().mockResolvedValue(DRAFT);
});

describe('POST /api/admin/ai/vision/extract', () => {
  it('returns the draft without saving it', async () => {
    const res = await extract(await photo(400, 300));

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'success', data: DRAFT });
  });

  it('sends Gemini a JPEG with the longest side at most 1600 px', async () => {
    await extract(await photo(3200, 2000, 'jpeg'), 'menu.jpg');

    const [{ image, mimeType }] = vi.mocked(extractMenuFromImage).mock.calls[0];
    const sent = await sharp(image).metadata();
    expect(mimeType).toBe('image/jpeg');
    expect(sent).toMatchObject({ format: 'jpeg', width: 1600, height: 1000 });
  });

  it('starts the 30 second budget when the request arrives, before resizing', async () => {
    const before = Date.now();
    await extract(await photo(400, 300));
    const after = Date.now();

    const [{ deadline }] = vi.mocked(extractMenuFromImage).mock.calls[0];
    expect(deadline).toBeGreaterThanOrEqual(before + 30000);
    expect(deadline).toBeLessThanOrEqual(after + 30000);
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).post('/api/admin/ai/vision/extract').attach('image', await photo(10, 10), 'a.png');

    expect(res.status).toBe(401);
    expect(extractMenuFromImage).not.toHaveBeenCalled();
  });

  it('returns 400 without a photo', async () => {
    const res = await request(app).post('/api/admin/ai/vision/extract').set('Authorization', AUTH).field('x', '1');

    expect(res.status).toBe(400);
    expect(extractMenuFromImage).not.toHaveBeenCalled();
  });

  it('returns 400 for a file that is not JPG, PNG, or WEBP', async () => {
    const res = await extract(Buffer.from('bukan foto, hanya teks biasa'), 'menu.png');

    expect(res).toMatchObject({ status: 400, body: { status: 'fail', message: 'Format foto harus JPG, PNG, atau WEBP' } });
  });

  it('returns 400 for a photo that cannot be decoded', async () => {
    const broken = Buffer.concat([(await photo(10, 10)).subarray(0, 40), Buffer.alloc(200)]);
    const res = await extract(broken);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Foto rusak atau tidak bisa dibaca. Coba foto ulang.');
  });

  it('returns 413 for a file over 10 MB', async () => {
    const big = Buffer.concat([await photo(10, 10), Buffer.alloc(10 * 1024 * 1024)]);
    const res = await extract(big);

    expect(res).toMatchObject({ status: 413, body: { message: 'Ukuran foto maksimal 10 MB' } });
  });

  it('returns 413 for a photo over 40 megapixels', async () => {
    const res = await extract(await pngClaiming(8000, 6000));

    expect(res).toMatchObject({ status: 413, body: { message: 'Resolusi foto terlalu besar, maksimal 40 megapiksel' } });
    expect(extractMenuFromImage).not.toHaveBeenCalled();
  });

  it('returns 503 when Gemini is not configured', async () => {
    vi.mocked(isVisionConfigured).mockReturnValue(false);
    const res = await extract(await photo(10, 10));

    expect(res).toMatchObject({ status: 503, body: { status: 'error' } });
    expect(extractMenuFromImage).not.toHaveBeenCalled();
  });

  it('returns 503 when Gemini fails', async () => {
    vi.mocked(extractMenuFromImage).mockRejectedValue(new LlmError('Gemini Vision timeout'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await extract(await photo(10, 10));

    expect(res).toMatchObject({
      status: 503,
      body: { status: 'error', message: 'AI Vision sedang tidak bisa dipakai. Isi menu secara manual.' },
    });
  });
});

describe('shrinkPhoto', () => {
  const BUSY = 'AI Vision sedang sibuk. Coba lagi sebentar lagi.';

  it(`answers 503 at once when ${MAX_QUEUED_PHOTOS} photos are already waiting`, async () => {
    const image = await photo(50, 50);
    const queued = Array.from({ length: MAX_QUEUED_PHOTOS }, () => shrinkPhoto(image));

    await expect(shrinkPhoto(image)).rejects.toThrow(new ServiceUnavailableError(BUSY));
    await Promise.all(queued);
    await expect(shrinkPhoto(image)).resolves.toBeInstanceOf(Buffer);
  });

  it('answers 503 without resizing when the wait left too little time for Gemini', async () => {
    const err = await shrinkPhoto(await photo(50, 50), Date.now() + 1000).catch((e) => e);

    expect(err).toBeInstanceOf(ServiceUnavailableError);
    expect(err.message).toBe(BUSY);
  });

  it('turns the photo upright by its EXIF orientation', async () => {
    const sideways = await sharp(await photo(300, 100, 'jpeg')).withMetadata({ orientation: 6 }).toBuffer();

    expect(await sharp(await shrinkPhoto(sideways)).metadata()).toMatchObject({ width: 100, height: 300 });
  });

  it('drops EXIF metadata such as GPS location', async () => {
    const tagged = await sharp(await photo(50, 50, 'jpeg'))
      .withExif({ IFD0: { Make: 'TestPhone' }, IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '7/1 15/1 0/1' } })
      .toBuffer();
    expect((await sharp(tagged).metadata()).exif).toBeDefined();

    expect((await sharp(await shrinkPhoto(tagged)).metadata()).exif).toBeUndefined();
  });

  it('does not enlarge a small photo', async () => {
    expect(await sharp(await shrinkPhoto(await photo(200, 120))).metadata()).toMatchObject({ width: 200, height: 120 });
  });
});
