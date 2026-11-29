import { NextFunction, Request, Response } from 'express';
import { logger, sanitize } from '../utils/logger.js';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  // Silence regular health check polls to prevent log clutter
  if (req.path === '/api/health') {
    next();
    return;
  }

  const startTime = Date.now();
  const method = req.method.toUpperCase();
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  const path = req.originalUrl || req.path;
  const ip = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || 'unknown';

  // Log incoming mutation requests immediately with their payload
  if (isMutation) {
    logger.info(`--> [MUTATION START] ${method} ${path}`, {
      method,
      path,
      query: Object.keys(req.query || {}).length > 0 ? req.query : undefined,
      body: req.body ? sanitize(req.body) : undefined,
      ip,
    });
  } else {
    logger.info(`--> [QUERY START] ${method} ${path}`, {
      method,
      path,
      query: Object.keys(req.query || {}).length > 0 ? req.query : undefined,
      ip,
    });
  }

  // Hook into response finish event to log completion, latency, and status
  res.on('finish', () => {
    const durationMs = Date.now() - startTime;
    const statusCode = res.statusCode;
    const userId = (req as Request & { userId?: string }).userId;

    const prefix = isMutation ? 'MUTATION' : 'QUERY';
    const message = `<-- [${prefix} END] ${method} ${path} -> ${statusCode} (${durationMs}ms)`;

    const meta = {
      method,
      path,
      statusCode,
      durationMs,
      userId: userId || undefined,
    };

    if (statusCode >= 500) {
      logger.error(message, meta);
    } else if (statusCode >= 400) {
      logger.warn(message, meta);
    } else {
      logger.info(message, meta);
    }
  });

  next();
}
