import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { menuRouter } from './routes/menus.js';
import { adminMenuRouter } from './routes/adminMenus.js';
import { adminUploadRouter } from './routes/adminUploads.js';
import { eventRouter } from './routes/events.js';
import { requireAuth } from './middleware/requireAuth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export const app = express();

// Render sits behind one proxy; needed for the real client IP in req.ip (rate limiting).
if (env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

// The frontend lives on another site (Vercel), so responses must be loadable cross-origin; helmet's default
// "same-origin" makes the browser drop the reply to sendBeacon. Who may *read* responses is still decided by CORS.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: [...env.FRONTEND_ORIGINS] }));
app.use(express.json({ limit: '100kb' }));

// TEMPORARY, remove after the trust proxy check (docs/DEPLOY.md): shows how Render forwards the client address,
// so `trust proxy` can be set to the proven hop count. Only logs requests to /health?ipcheck=1.
app.use('/health', (req, res, next) => {
  if (req.query.ipcheck === '1') {
    console.log(
      JSON.stringify({
        ipcheck: true,
        ip: req.ip,
        ips: req.ips,
        remote: req.socket.remoteAddress,
        xff: req.get('x-forwarded-for') ?? null,
        xRealIp: req.get('x-real-ip') ?? null,
        trueClientIp: req.get('true-client-ip') ?? null,
        cfConnectingIp: req.get('cf-connecting-ip') ?? null,
      }),
    );
  }
  next();
});
app.use('/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/menus', menuRouter);
app.use('/api/events', eventRouter);

// Everything under /api/admin needs a valid JWT, including paths that do not exist (no route probing).
app.use('/api/admin', requireAuth);
app.use('/api/admin/menus', adminMenuRouter);
app.use('/api/admin/uploads', adminUploadRouter);

app.use(notFoundHandler);
app.use(errorHandler);
