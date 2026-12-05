import express, { Router } from 'express';
import { eventsLimiter, eventsSessionLimiter } from '../middleware/rateLimit.js';
import { recordEvent } from '../services/eventService.js';
import { ClientError } from '../utils/errors.js';
import { validateEvent } from '../validators/eventValidator.js';

// An event is a few hundred bytes; anything bigger is not from the catalog.
const MAX_EVENT_BYTES = '2kb';

/**
 * navigator.sendBeacon can only send cross-origin without a CORS preflight as text/plain, so the catalog
 * sends JSON with that content type. application/json (fetch) is parsed by the global express.json().
 */
function parsePlainTextJson(req, res, next) {
  if (typeof req.body !== 'string') {
    next();
    return;
  }
  try {
    req.body = JSON.parse(req.body);
  } catch {
    throw new ClientError('Format JSON tidak valid', 400);
  }
  next();
}

export const eventRouter = Router();

eventRouter.post(
  '/',
  eventsLimiter,
  express.text({ type: 'text/plain', limit: MAX_EVENT_BYTES }),
  parsePlainTextJson,
  eventsSessionLimiter,
  async (req, res) => {
    await recordEvent(validateEvent(req.body));
    res.status(201).json({ status: 'success' });
  },
);
