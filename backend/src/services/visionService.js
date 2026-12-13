// POST /api/admin/ai/vision/extract (docs/AI_SPEC.md §2): shrink the photo, then let the AI-2 pipeline read it.
// The result is only a draft for the admin form; nothing is saved here.
import sharp from 'sharp';
import { readAiConfig } from './ai/aiConfig.js';
import { extractMenuFromImage, isVisionConfigured } from './ai/visionPipeline.js';
import { LlmError } from './ai/llmError.js';
import { ClientError, ServiceUnavailableError } from '../utils/errors.js';

// Phone photos of a menu board are usually 3–8 MB; the menu photo upload (2 MB) would reject most of them.
export const MAX_VISION_UPLOAD_BYTES = 10 * 1024 * 1024;
// A 10 MB file can still decode to a huge bitmap. 40 MP covers every phone camera (a 48 MP sensor saves 12 MP by
// default) and keeps one decoded image around 160 MB, inside Render's 512 MB.
export const MAX_VISION_INPUT_PIXELS = 40_000_000;
// docs/AI_SPEC.md §2: longest side at most 1600 px is enough to read text and keeps the Gemini request small.
export const MAX_VISION_SIDE = 1600;

const UNAVAILABLE = 'AI Vision sedang tidak bisa dipakai. Isi menu secara manual.';
const BUSY = 'AI Vision sedang sibuk. Coba lagi sebentar lagi.';
// Photos waiting or being resized; each holds up to 10 MB, so a short queue keeps memory bounded.
export const MAX_QUEUED_PHOTOS = 3;
// A photo still waiting when less than this is left of the time budget would only time out at Gemini.
const MIN_GEMINI_MS = 5_000;

// One libvips thread per image, and one image at a time (see shrinkPhoto), so two uploads cannot double the memory.
sharp.concurrency(1);
let resizeQueue = Promise.resolve();
let queuedPhotos = 0;

/**
 * Rotates by EXIF orientation, fits the photo inside 1600×1600 and re-encodes it as JPEG. sharp drops all metadata
 * (EXIF, GPS location, ICC) on output unless asked to keep it, so none of it reaches Gemini. A full queue, or a
 * wait that eats the time budget (`deadline`, ms since epoch), gives 503 so the owner can try again.
 */
export function shrinkPhoto(buffer, deadline = Infinity) {
  if (queuedPhotos >= MAX_QUEUED_PHOTOS) return Promise.reject(new ServiceUnavailableError(BUSY));
  queuedPhotos += 1;

  const resized = resizeQueue.then(() => {
    if (Date.now() > deadline - MIN_GEMINI_MS) throw new ServiceUnavailableError(BUSY);
    return sharp(buffer, { limitInputPixels: MAX_VISION_INPUT_PIXELS })
      .rotate()
      .resize({ width: MAX_VISION_SIDE, height: MAX_VISION_SIDE, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
  });
  resizeQueue = resized.catch(() => {});
  return resized
    .finally(() => {
      queuedPhotos -= 1;
    })
    .catch((err) => {
      if (err instanceof ServiceUnavailableError) throw err;
      if (/pixel limit/i.test(err.message)) {
        throw new ClientError('Resolusi foto terlalu besar, maksimal 40 megapiksel', 413);
      }
      // The first bytes looked like an image, but the file itself cannot be decoded.
      throw new ClientError('Foto rusak atau tidak bisa dibaca. Coba foto ulang.', 400);
    });
}

/**
 * Reads menu names and prices from a photo. One time budget (GEMINI_VISION_TIMEOUT_MS) starts once the upload is
 * received and covers the resize queue, Gemini, and its retry; upload time depends on the owner's network, so it is
 * not counted. Gemini missing, down, or twice unusable → 503.
 */
export async function extractMenuDraft(buffer) {
  if (!isVisionConfigured()) throw new ServiceUnavailableError(UNAVAILABLE);
  const deadline = Date.now() + readAiConfig().geminiVisionTimeoutMs;
  const image = await shrinkPhoto(buffer, deadline);
  try {
    return await extractMenuFromImage({ image, mimeType: 'image/jpeg', deadline });
  } catch (err) {
    if (err instanceof LlmError) throw new ServiceUnavailableError(UNAVAILABLE, { cause: err });
    throw err;
  }
}
