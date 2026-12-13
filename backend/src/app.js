import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { menuRouter } from './routes/menus.js';
import { adminMenuRouter } from './routes/adminMenus.js';
import { adminUploadRouter } from './routes/adminUploads.js';
import { adminAiRouter } from './routes/adminAi.js';
import { adminAnalyticsRouter } from './routes/adminAnalytics.js';
import { adminForecastRouter } from './routes/adminForecast.js';
import { adminRecommendationRouter } from './routes/adminRecommendations.js';
import { eventRouter } from './routes/events.js';
import { requireAuth } from './middleware/requireAuth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export const app = express();

// Measured on Render 9 Des 2026: X-Forwarded-For = "<client>, <Cloudflare edge>, <Render LB 10.x>" and the
// socket peer is a local proxy (::1), so the client is 3 hops out. Cloudflare appends to a forged header
// instead of replacing it, so a hop count keeps req.ip (rate limiting) unforgeable; `true` would not, and an
// IP list cannot work because the LB address changes per request.
if (env.NODE_ENV === 'production') {
  app.set('trust proxy', 3);
}

// The frontend lives on another site (Vercel), so responses must be loadable cross-origin; helmet's default
// "same-origin" makes the browser drop the reply to sendBeacon. Who may *read* responses is still decided by CORS.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: [...env.FRONTEND_ORIGINS] }));
app.use(express.json({ limit: '100kb' }));

app.use('/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/menus', menuRouter);
app.use('/api/events', eventRouter);

// Everything under /api/admin needs a valid JWT, including paths that do not exist (no route probing).
app.use('/api/admin', requireAuth);
app.use('/api/admin/menus', adminMenuRouter);
app.use('/api/admin/uploads', adminUploadRouter);
app.use('/api/admin/ai', adminAiRouter);
app.use('/api/admin/analytics', adminAnalyticsRouter);
app.use('/api/admin/forecast', adminForecastRouter);
app.use('/api/admin/recommendations', adminRecommendationRouter);

app.use(notFoundHandler);
app.use(errorHandler);
