import multer from 'multer';
import { ClientError } from './errors.js';
import { detectImageType } from './imageType.js';

/**
 * Middleware for one photo in the multipart field "image", held in memory (never written to local disk). Sends
 * multer's English errors on as ClientError so the response follows docs/API.md, and rejects a missing file or one
 * that is not JPEG/PNG/WEBP by its first bytes. On success `req.imageType` is `{ mime, ext }`.
 */
export function singleImageUpload(maxBytes) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 0, parts: 1 },
  });
  const oneImage = 'Kirim satu foto di field "image"';
  const messages = {
    LIMIT_FILE_SIZE: [413, `Ukuran foto maksimal ${maxBytes / 1024 / 1024} MB`],
    LIMIT_UNEXPECTED_FILE: [400, oneImage],
    LIMIT_FILE_COUNT: [400, oneImage],
    LIMIT_PART_COUNT: [400, oneImage],
    LIMIT_FIELD_COUNT: [400, oneImage],
  };

  return (req, res, next) => {
    upload.single('image')(req, res, (err) => {
      if (err) {
        // Memory storage cannot fail on its own, so any other error is a malformed multipart body.
        const [status, message] = (err instanceof multer.MulterError && messages[err.code]) || [
          400,
          'Unggahan foto tidak valid',
        ];
        next(new ClientError(message, status));
        return;
      }
      if (!req.file) {
        next(new ClientError('Foto wajib diunggah dalam field "image" (multipart/form-data)', 400));
        return;
      }
      req.imageType = detectImageType(req.file.buffer);
      if (!req.imageType) {
        next(new ClientError('Format foto harus JPG, PNG, atau WEBP', 400));
        return;
      }
      next();
    });
  };
}
