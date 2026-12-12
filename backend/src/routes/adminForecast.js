import { Router } from 'express';
import { forecastRefreshLimiter } from '../middleware/rateLimit.js';
import { requestForecastRefresh } from '../services/forecastService.js';

// Mounted under /api/admin/forecast behind requireAuth (see app.js).
export const adminForecastRouter = Router();

adminForecastRouter.post('/refresh', forecastRefreshLimiter, async (_req, res) => {
  res.status(202).json({ status: 'success', data: await requestForecastRefresh() });
});
