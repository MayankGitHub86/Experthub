import crypto from 'crypto';
import { logger } from '../utils/logger.js';

/**
 * Attaches a correlation ID (`X-Request-Id`) to every request and response,
 * and emits a structured completion log with HTTP status and latency in ms.
 */
export function correlationIdMiddleware(req, res, next) {
  const incomingId = req.get('x-request-id');
  const requestId = incomingId && /^[a-zA-Z0-9._-]{1,64}$/.test(incomingId)
    ? incomingId
    : crypto.randomUUID();

  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startTime = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startTime) / 1e6;
    logger.info(`${req.method} ${req.originalUrl || req.path} completed`, {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      ip: req.ip,
    });
  });

  next();
}
