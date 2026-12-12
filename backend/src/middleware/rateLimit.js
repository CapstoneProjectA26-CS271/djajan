import { rateLimit } from 'express-rate-limit';

/**
 * Builds a rate limiter that answers 429 in the docs/API.md "fail" format.
 * Keyed by client IP (IPv6 grouped per /56); relies on `trust proxy` in production.
 * Uses the in-memory store, which is fine for a single Render instance.
 */
export function createRateLimiter({ windowMs, limit, message, ...options }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { status: 'fail', message },
    ...options,
  });
}

// POST /api/auth/login: 5 failed attempts -> 429 for 15 minutes (docs/API.md).
export const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  message: 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.',
});

// PATCH /api/auth/password: 5 failed attempts per admin -> 429 for 15 minutes. Keyed by admin id
// (set by requireAuth, which must run first) so a stolen token cannot guess the current password.
export const passwordChangeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `admin:${req.admin.id}`,
  message: 'Terlalu banyak percobaan ganti password. Coba lagi dalam 15 menit.',
});

// POST /api/admin/uploads: generous for a real owner, but caps storage abuse with a stolen token.
// Keyed by admin id, so requireAuth must run first.
export const uploadLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => `admin:${req.admin.id}`,
  message: 'Terlalu banyak unggahan foto. Coba lagi dalam 10 menit.',
});

// POST /api/events: a catalog visit sends a handful of events per minute. Two limits (docs/API.md):
// per IP, which allows several phones behind one mobile-carrier NAT,
export const eventsLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  message: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.',
});

// and per session_id, which caps one tab that loops. The body must be parsed before this runs.
export const eventsSessionLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 30,
  keyGenerator: (req) => `session:${String(req.body?.session_id ?? '').slice(0, 64)}`,
  message: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.',
});

// /api/admin/ai/*: protects the Gemini/Groq quota, 10 per admin per minute (docs/AI_SPEC.md). Keyed by admin id,
// so requireAuth must run first.
export const aiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: (req) => `admin:${req.admin.id}`,
  message: 'Batas pemakaian AI tercapai. Coba lagi dalam 1 menit.',
});

// POST /api/admin/forecast/refresh: one workflow run per 10 minutes for the whole app, since every admin
// shares the same forecast. Failed dispatches (503) do not use up the slot.
export const forecastRefreshLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  limit: 1,
  skipFailedRequests: true,
  keyGenerator: () => 'forecast-refresh',
  message: 'Prediksi baru saja diminta untuk diperbarui. Coba lagi dalam 10 menit.',
});
