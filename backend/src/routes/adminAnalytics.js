import { Router } from 'express';
import { getAnalyticsSummary } from '../services/analyticsService.js';
import { validateSummaryQuery } from '../validators/analyticsValidator.js';

// Mounted under /api/admin/analytics behind requireAuth (see app.js).
export const adminAnalyticsRouter = Router();

adminAnalyticsRouter.get('/summary', async (req, res) => {
  const summary = await getAnalyticsSummary(validateSummaryQuery(req.query));
  res.json({ status: 'success', data: summary });
});
