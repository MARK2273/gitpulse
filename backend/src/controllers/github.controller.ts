import { NextFunction, Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth.js';
import {
  connectGitHubAccount,
  disconnectGitHubAccount,
  getAccessibleGitHubRepositories,
  getGitHubProfile,
  searchGitHubUsersForUser,
} from '../services/github.service.js';

const connectSchema = z.object({
  personalAccessToken: z.string().min(10, 'Personal Access Token is required'),
  githubUsername: z.string().optional(),
  displayName: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
});

export async function connect(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = connectSchema.parse(req.body);
    const profile = await connectGitHubAccount(req.userId!, {
      ...body,
      email: body.email || undefined,
    });
    res.json({ profile });
  } catch (err) {
    next(err);
  }
}

export function profile(req: AuthRequest, res: Response): void {
  const integration = getGitHubProfile(req.userId!);
  res.json({ profile: integration });
}

export async function repositories(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const repos = await getAccessibleGitHubRepositories(req.userId!);
    res.json({ repositories: repos });
  } catch (err) {
    next(err);
  }
}

export async function searchUsers(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const q = String(req.query.q ?? '');
    const users = await searchGitHubUsersForUser(req.userId!, q);
    res.json({ users });
  } catch (err) {
    next(err);
  }
}

export function disconnect(req: AuthRequest, res: Response): void {
  disconnectGitHubAccount(req.userId!);
  res.json({ success: true });
}
