import { NextFunction, Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth.js';
import {
  clearCheckpoint,
  getActiveCheckpoint,
  listCheckpoints,
  restoreCheckpoint,
  setCheckpoint,
} from '../services/checkpoint.service.js';
import {
  addDeveloper,
  addRepository,
  deleteRepository,
  enrichRepository,
  getOwnedRepository,
  listDevelopers,
  listRepoBranches,
  listUserRepositories,
  removeDeveloper,
  updateDeveloper,
  updateRepoBranches,
  updateRepository,
} from '../services/repository.service.js';
import { logger } from '../utils/logger.js';

const branchModeEnum = z.enum(['DEFAULT_ONLY', 'ALL_BRANCHES', 'SPECIFIC_BRANCHES']);

const createRepoSchema = z.object({
  fullName: z.string().min(3),
  githubIntegrationId: z.string().min(1).optional(),
});

const updateRepoSchema = z.object({
  isMonitoringEnabled: z.boolean().optional(),
  notifyEnabled: z.boolean().optional(),
  branchMode: branchModeEnum.optional(),
  githubIntegrationId: z.string().min(1).nullable().optional(),
});

const addDeveloperSchema = z.object({
  githubUsername: z.string().min(1),
});

const updateDeveloperSchema = z.object({
  isEnabled: z.boolean().optional(),
  notifyEnabled: z.boolean().optional(),
});

const updateBranchesSchema = z.object({
  branchMode: branchModeEnum,
  branchNames: z.array(z.string()).optional(),
});

export function listRepos(req: AuthRequest, res: Response): void {
  const repositories = listUserRepositories(req.userId!);
  res.json({ repositories });
}

export async function createRepo(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = createRepoSchema.parse(req.body);
    const repository = await addRepository(req.userId!, body);
    logger.info('[REPO] Created repository for monitoring', {
      userId: req.userId,
      repositoryId: repository.id,
      fullName: repository.fullName,
      defaultBranch: repository.defaultBranch,
    });
    res.status(201).json({ repository });
  } catch (err) {
    next(err);
  }
}

export function getRepo(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const repo = getOwnedRepository(req.userId!, String(req.params.id));
    res.json({ repository: enrichRepository(repo) });
  } catch (err) {
    next(err);
  }
}

export function patchRepo(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const patch = updateRepoSchema.parse(req.body);
    const repository = updateRepository(req.userId!, String(req.params.id), patch);
    logger.info('[REPO] Updated repository settings', {
      userId: req.userId,
      repositoryId: req.params.id,
      fullName: repository.fullName,
      patch,
    });
    res.json({ repository });
  } catch (err) {
    next(err);
  }
}

export function removeRepo(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    deleteRepository(req.userId!, String(req.params.id));
    logger.info('[REPO] Deleted repository', {
      userId: req.userId,
      repositoryId: req.params.id,
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export function getDevs(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const developers = listDevelopers(req.userId!, String(req.params.id));
    res.json({ developers });
  } catch (err) {
    next(err);
  }
}

export async function createDev(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = addDeveloperSchema.parse(req.body);
    const developer = await addDeveloper(req.userId!, String(req.params.id), body);
    logger.info('[DEV] Added monitored developer', {
      userId: req.userId,
      repositoryId: req.params.id,
      developerId: developer.id,
      githubUsername: developer.githubUsername,
    });
    res.status(201).json({ developer });
  } catch (err) {
    next(err);
  }
}

export function patchDev(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const patch = updateDeveloperSchema.parse(req.body);
    const developer = updateDeveloper(
      req.userId!,
      String(req.params.id),
      String(req.params.developerId),
      patch,
    );
    logger.info('[DEV] Updated monitored developer', {
      userId: req.userId,
      repositoryId: req.params.id,
      developerId: req.params.developerId,
      username: developer.githubUsername,
      patch,
    });
    res.json({ developer });
  } catch (err) {
    next(err);
  }
}

export function deleteDev(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    removeDeveloper(req.userId!, String(req.params.id), String(req.params.developerId));
    logger.info('[DEV] Removed monitored developer', {
      userId: req.userId,
      repositoryId: req.params.id,
      developerId: req.params.developerId,
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function getBranches(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await listRepoBranches(req.userId!, String(req.params.id));
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export function putBranches(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const body = updateBranchesSchema.parse(req.body);
    const repository = updateRepoBranches(req.userId!, String(req.params.id), body);
    logger.info('[BRANCHES] Updated monitored branches', {
      userId: req.userId,
      repositoryId: req.params.id,
      branchMode: body.branchMode,
      branchNames: body.branchNames,
    });
    res.json({ repository });
  } catch (err) {
    next(err);
  }
}

export async function createCheckpoint(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const checkpoint = await setCheckpoint(req.userId!, String(req.params.id));
    logger.info('[CHECKPOINT] Created active checkpoint', {
      userId: req.userId,
      repositoryId: req.params.id,
      checkpointId: checkpoint.id,
      branchMode: checkpoint.branchMode,
      pinnedBranches: checkpoint.branches.map((b) => ({
        branch: b.branchName,
        sha: b.latestCommitSha.slice(0, 7),
      })),
    });
    res.status(201).json({ checkpoint });
  } catch (err) {
    next(err);
  }
}

export function getCheckpoint(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const checkpoint = getActiveCheckpoint(req.userId!, String(req.params.id));
    res.json({ checkpoint });
  } catch (err) {
    next(err);
  }
}

export function getCheckpointsHistory(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const checkpoints = listCheckpoints(req.userId!, String(req.params.id));
    res.json({ checkpoints });
  } catch (err) {
    next(err);
  }
}

export function postRestoreCheckpoint(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const checkpoint = restoreCheckpoint(
      req.userId!,
      String(req.params.id),
      String(req.params.checkpointId),
    );
    logger.info('[CHECKPOINT] Restored previous checkpoint', {
      userId: req.userId,
      repositoryId: req.params.id,
      checkpointId: req.params.checkpointId,
    });
    res.json({ checkpoint });
  } catch (err) {
    next(err);
  }
}

export function deleteCheckpoint(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    clearCheckpoint(req.userId!, String(req.params.id));
    logger.info('[CHECKPOINT] Cleared active checkpoint', {
      userId: req.userId,
      repositoryId: req.params.id,
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}
