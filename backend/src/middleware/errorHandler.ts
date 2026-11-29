import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger, sanitize } from '../utils/logger.js';

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const method = req.method;
  const path = req.originalUrl || req.path;
  const userId = (req as Request & { userId?: string }).userId;

  if (err instanceof AppError) {
    logger.warn(`[APP_ERROR] ${method} ${path} (${err.statusCode}): ${err.message}`, {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      method,
      path,
      userId,
      body: req.body ? sanitize(req.body) : undefined,
    });
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }

  if (err instanceof ZodError) {
    const details = err.flatten().fieldErrors;
    logger.warn(`[VALIDATION_ERROR] ${method} ${path}: Input validation failed`, {
      method,
      path,
      userId,
      validationErrors: details,
      body: req.body ? sanitize(req.body) : undefined,
    });
    res.status(400).json({
      error: 'Validation failed',
      details,
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  const stack = err instanceof Error ? err.stack : undefined;
  logger.error(`[SERVER_ERROR] ${method} ${path}: ${message}`, {
    method,
    path,
    userId,
    message,
    stack,
    body: req.body ? sanitize(req.body) : undefined,
  });
  res.status(500).json({ error: 'Internal server error' });
}
