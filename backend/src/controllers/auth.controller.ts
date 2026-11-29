import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AuthRequest } from '../middleware/auth.js';
import { getUserById, loginUser, registerUser } from '../services/auth.service.js';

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
    res.json({ user: result.user, token: result.token });
  } catch (err) {
    next(err);
  }
}

export function logout(_req: Request, res: Response): void {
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
