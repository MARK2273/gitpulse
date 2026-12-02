import { NextFunction, Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
import { store } from '../repositories/store.js';
import { getOwnedRepository } from '../services/repository.service.js';

function filterActivities(
  userId: string,
  query: {
    repositoryId?: string;
    type?: string;
    developer?: string;
    from?: string;
    to?: string;
  },
) {
  const userRepos = store.data.repositories.filter((r) => r.userId === userId);
  const repoMap = new Map(userRepos.map((r) => [r.id, r]));
  const activeCheckpointByRepo = new Map<string, string>();
  for (const cp of store.data.checkpoints) {
    if (cp.isActive && repoMap.has(cp.repositoryId)) {
      activeCheckpointByRepo.set(cp.repositoryId, cp.id);
    }
  }

  let list = store.data.activities.filter((a) => {
    const activeCpId = activeCheckpointByRepo.get(a.repositoryId);
    return Boolean(activeCpId && a.checkpointId === activeCpId);
  });

  if (query.repositoryId) {
    list = list.filter((a) => a.repositoryId === query.repositoryId);
  }
  if (query.type && query.type !== 'ALL') {
    if (query.type === 'COMMIT') {
      list = list.filter((a) => a.type === 'COMMIT');
    } else if (query.type === 'PR') {
      list = list.filter((a) => a.type.startsWith('PR_'));
    } else {
      list = list.filter((a) => a.type === query.type);
    }
  }
  if (query.developer) {
    const devLower = query.developer.toLowerCase();
    list = list.filter((a) => a.developerUsername.toLowerCase() === devLower);
  }
  if (query.from) {
    const fromTime = new Date(query.from).getTime();
    if (!Number.isNaN(fromTime)) {
      list = list.filter((a) => new Date(a.occurredAt).getTime() >= fromTime);
    }
  }
  if (query.to) {
    const toTime = new Date(query.to).getTime();
    if (!Number.isNaN(toTime)) {
      list = list.filter((a) => new Date(a.occurredAt).getTime() <= toTime);
    }
  }

  return list
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .map((a) => {
      const repo = repoMap.get(a.repositoryId);
      return {
        ...a,
        repositoryName: repo?.name ?? '',
        repositoryFullName: repo?.fullName ?? '',
      };
    });
}

export function listActivities(req: AuthRequest, res: Response): void {
  const activities = filterActivities(req.userId!, {
    repositoryId: req.query.repositoryId as string | undefined,
    type: req.query.type as string | undefined,
    developer: req.query.developer as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
  });
  res.json({ activities });
}

export function listRepositoryActivities(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  try {
    const repo = getOwnedRepository(req.userId!, String(req.params.id));
    const activities = filterActivities(req.userId!, {
      repositoryId: repo.id,
      type: req.query.type as string | undefined,
      developer: req.query.developer as string | undefined,
      from: req.query.from as string | undefined,
      to: req.query.to as string | undefined,
    });
    res.json({ activities });
  } catch (err) {
    next(err);
  }
}
