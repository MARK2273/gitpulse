import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AuthRequest } from '../middleware/auth.js';
import { getUserById, loginUser, registerUser } from '../services/auth.service.js';
import { logger } from '../utils/logger.js';

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(6).max(128),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function setAuthCookie(res: Response, token: string): void {
  res.cookie('gitpulse_token', token, {
    httpOnly: true,
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    secure: env.NODE_ENV === 'production',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = registerSchema.parse(req.body);
    const result = await registerUser(body);
    setAuthCookie(res, result.token);
    logger.info('[AUTH] User registered successfully', {
      userId: result.user.id,
      email: result.user.email,
      name: result.user.name,
    });
    res.status(201).json({ user: result.user, token: result.token });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = loginSchema.parse(req.body);
    const result = await loginUser(body);
    setAuthCookie(res, result.token);
    logger.info('[AUTH] User logged in successfully', {
      userId: result.user.id,
      email: result.user.email,
    });
    res.json({ user: result.user, token: result.token });
  } catch (err) {
    next(err);
  }
}

export function logout(req: Request, res: Response): void {
  const userId = (req as AuthRequest).userId;
  logger.info('[AUTH] User logged out', { userId });
  res.clearCookie('gitpulse_token', { path: '/' });
  res.json({ success: true });
}

export function me(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const user = getUserById(req.userId!);
    res.json({ user });
  } catch (err) {
    next(err);
  }
}
