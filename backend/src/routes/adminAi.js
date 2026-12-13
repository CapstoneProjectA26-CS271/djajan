import { Router } from 'express';
import { aiLimiter } from '../middleware/rateLimit.js';
import { createCaptions } from '../services/captionService.js';
import { extractMenuDraft, MAX_VISION_UPLOAD_BYTES } from '../services/visionService.js';
import { singleImageUpload } from '../utils/imageUpload.js';
import { validateCaptionRequest } from '../validators/captionValidator.js';

// Mounted under /api/admin/ai behind requireAuth (see app.js).
export const adminAiRouter = Router();

adminAiRouter.post('/captions', aiLimiter, async (req, res) => {
  const captions = await createCaptions(validateCaptionRequest(req.body));
  res.status(201).json({ status: 'success', data: captions });
});

// The draft is never saved: the owner checks it in the menu form first (docs/AI_SPEC.md §2).
adminAiRouter.post('/vision/extract', aiLimiter, singleImageUpload(MAX_VISION_UPLOAD_BYTES), async (req, res) => {
  const draft = await extractMenuDraft(req.file.buffer);
  res.json({ status: 'success', data: draft });
});
