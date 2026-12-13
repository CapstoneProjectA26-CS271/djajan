import { Router } from 'express';
import { getAnalyticsSummary } from '../services/analyticsService.js';
import { getMenuForecast, getPostingTime } from '../services/forecastService.js';
import { validatePostingTimeQuery, validateSummaryQuery } from '../validators/analyticsValidator.js';

// Mounted under /api/admin/analytics behind requireAuth (see app.js).
export const adminAnalyticsRouter = Router();

adminAnalyticsRouter.get('/summary', async (req, res) => {
  const summary = await getAnalyticsSummary(validateSummaryQuery(req.query));
  res.json({ status: 'success', data: summary });
});

adminAnalyticsRouter.get('/posting-time', async (req, res) => {
  const postingTime = await getPostingTime(validatePostingTimeQuery(req.query));
  res.json({ status: 'success', data: postingTime });
});

adminAnalyticsRouter.get('/forecast', async (_req, res) => {
  res.json({ status: 'success', data: await getMenuForecast() });
});
