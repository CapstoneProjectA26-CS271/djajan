import { Router } from 'express';
import { aiLimiter } from '../middleware/rateLimit.js';
import { createCaptions } from '../services/captionService.js';
import { validateCaptionRequest } from '../validators/captionValidator.js';

// Mounted under /api/admin/ai behind requireAuth (see app.js).
export const adminAiRouter = Router();

adminAiRouter.post('/captions', aiLimiter, async (req, res) => {
  const captions = await createCaptions(validateCaptionRequest(req.body));
  res.status(201).json({ status: 'success', data: captions });
});
