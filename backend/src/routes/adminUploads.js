import { Router } from 'express';
import { uploadLimiter } from '../middleware/rateLimit.js';
import { uploadMenuImage } from '../services/storageService.js';
import { singleImageUpload } from '../utils/imageUpload.js';
import { MAX_IMAGE_BYTES } from '../utils/imageType.js';

// Mounted under /api/admin/uploads behind requireAuth (see app.js).
export const adminUploadRouter = Router();

// At most 2 MB, so the file goes straight to Supabase from memory.
adminUploadRouter.post('/', uploadLimiter, singleImageUpload(MAX_IMAGE_BYTES), async (req, res) => {
  const url = await uploadMenuImage({ buffer: req.file.buffer, ...req.imageType });
  res.status(201).json({ status: 'success', data: { url } });
});
