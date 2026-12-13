import { Router } from 'express';
import { getRecommendations } from '../services/recommendationService.js';
import { validateRecommendationsQuery } from '../validators/analyticsValidator.js';

// Mounted under /api/admin/recommendations behind requireAuth (see app.js).
export const adminRecommendationRouter = Router();

adminRecommendationRouter.get('/', async (req, res) => {
  res.json({ status: 'success', data: await getRecommendations(validateRecommendationsQuery(req.query)) });
});
