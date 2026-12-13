import { NextFunction, Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth.js';
import {
  connectGitHubAccount,
  disconnectGitHubAccount,
  getAccessibleGitHubRepositories,
  getGitHubProfile,
  listGitHubAccounts,
  searchGitHubUsersForUser,
  updateGitHubAccount,
} from '../services/github.service.js';
import { logger } from '../utils/logger.js';

const connectSchema = z.object({
  personalAccessToken: z.string().min(10, 'Personal Access Token is required'),
  label: z.string().max(60).optional(),
  githubUsername: z.string().optional(),
  displayName: z.string().optional(),
  email: z.string().email().optional().or(z.literal('')),
  isDefault: z.boolean().optional(),
});

const updateAccountSchema = z.object({
  label: z.string().max(60).nullable().optional(),
  displayName: z.string().max(120).nullable().optional(),
  email: z.string().email().nullable().optional().or(z.literal('')),
  personalAccessToken: z.string().min(10).optional(),
  isDefault: z.boolean().optional(),
});

export async function connect(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = connectSchema.parse(req.body);
    const account = await connectGitHubAccount(req.userId!, {
      ...body,
      email: body.email || undefined,
    });
    const accounts = listGitHubAccounts(req.userId!);
    logger.info('[GITHUB] Connected GitHub token successfully', {
      userId: req.userId,
      integrationId: account.id,
      label: account.label,
      githubUsername: account.githubUsername,
      totalAccounts: accounts.length,
    });
    res.json({ profile: account, account, accounts });
  } catch (err) {
    next(err);
  }
}

export function profile(req: AuthRequest, res: Response): void {
  const integration = getGitHubProfile(req.userId!);
  const accounts = listGitHubAccounts(req.userId!);
  res.json({ profile: integration, accounts });
}

export function accounts(req: AuthRequest, res: Response): void {
  const list = listGitHubAccounts(req.userId!);
  res.json({ accounts: list });
}

export async function patchAccount(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = updateAccountSchema.parse(req.body);
    const account = await updateGitHubAccount(req.userId!, String(req.params.id), {
      ...body,
      email: body.email === '' ? null : body.email,
    });
    const list = listGitHubAccounts(req.userId!);
    logger.info('[GITHUB] Updated GitHub token account', {
      userId: req.userId,
      integrationId: account.id,
      label: account.label,
      isDefault: account.isDefault,
    });
    res.json({ account, accounts: list });
  } catch (err) {
    next(err);
  }
}

export async function repositories(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const integrationId = req.query.integrationId ? String(req.query.integrationId) : undefined;
    const repos = await getAccessibleGitHubRepositories(req.userId!, integrationId);
    logger.info('[GITHUB] Fetched accessible repositories from GitHub API', {
      userId: req.userId,
      integrationId: integrationId ?? 'ALL',
      count: repos.length,
    });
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
    const integrationId = req.query.integrationId ? String(req.query.integrationId) : undefined;
    const repositoryId = req.query.repositoryId ? String(req.query.repositoryId) : undefined;
    const users = await searchGitHubUsersForUser(req.userId!, q, {
      integrationId,
      repositoryId,
    });
    res.json({ users });
  } catch (err) {
    next(err);
  }
}

export function disconnect(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const integrationId = req.params.id
      ? String(req.params.id)
      : req.query.integrationId
        ? String(req.query.integrationId)
        : undefined;
    disconnectGitHubAccount(req.userId!, integrationId);
    const list = listGitHubAccounts(req.userId!);
    logger.info('[GITHUB] Disconnected GitHub account', {
      userId: req.userId,
      integrationId: integrationId ?? 'ALL',
      remainingAccounts: list.length,
    });
    res.json({ success: true, accounts: list });
  } catch (err) {
    next(err);
  }
}
