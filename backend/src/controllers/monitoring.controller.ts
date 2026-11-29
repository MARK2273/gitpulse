import { NextFunction, Request, Response } from 'express';
import { getNextHourlyRunIso } from '../jobs/githubPolling.job.js';
import { AuthRequest } from '../middleware/auth.js';
import { store } from '../repositories/store.js';
import { runScheduledPollingCycle, syncRepository } from '../services/polling.service.js';
import { getOwnedRepository } from '../services/repository.service.js';
import { getOrCreateSettings } from './settings.controller.js';

export async function triggerCronPoll(req: Request, res: Response): Promise<void> {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${cronSecret}`) {
      res.status(401).json({ error: 'Unauthorized cron invocation' });
      return;
    }
  }
  const results = await runScheduledPollingCycle();
  res.json({
    ok: true,
    repositoriesProcessed: results.length,
    activitiesFound: results.reduce((sum, r) => sum + r.activitiesFound, 0),
    results,
  });
}

export async function syncSingleRepository(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const repo = getOwnedRepository(req.userId!, String(req.params.id));
    const result = await syncRepository(repo.id, 'MANUAL');
    res.json({ result });
  } catch (err) {
    next(err);
  }
}

export async function syncAllRepositories(req: AuthRequest, res: Response): Promise<void> {
  const repos = store.data.repositories.filter(
    (r) => r.userId === req.userId! && r.isMonitoringEnabled,
  );
  const results = [];
  for (const repo of repos) {
    results.push(await syncRepository(repo.id, 'MANUAL'));
  }
  res.json({ results });
}

export function getMonitoringStatus(req: AuthRequest, res: Response): void {
  const userId = req.userId!;
  const settings = getOrCreateSettings(userId);
  const repos = store.data.repositories.filter((r) => r.userId === userId);
  const activeRepos = repos.filter((r) => r.isMonitoringEnabled);
  const repoIds = new Set(repos.map((r) => r.id));

  const uniqueDevelopers = new Set(
    store.data.monitoredDevelopers
      .filter((d) => repoIds.has(d.repositoryId) && d.isEnabled)
      .map((d) => d.githubUsername.toLowerCase()),
  );

  const activeCheckpointIds = new Set(
    store.data.checkpoints
      .filter((c) => repoIds.has(c.repositoryId) && c.isActive)
      .map((c) => c.id),
  );

  const activitiesSinceCheckpoints = store.data.activities.filter(
    (a) => repoIds.has(a.repositoryId) && activeCheckpointIds.has(a.checkpointId),
  );

  const newCommitsCount = activitiesSinceCheckpoints.filter((a) => a.type === 'COMMIT').length;
  const newPrsCount = activitiesSinceCheckpoints.filter((a) => a.type === 'PR_CREATED').length;

  const syncedTimestamps = repos
    .map((r) => r.lastSyncedAt)
    .filter((t): t is string => Boolean(t))
    .sort((a, b) => Date.parse(b) - Date.parse(a));

  const pushSubscriptionCount = store.data.pushSubscriptions.filter(
    (s) => s.userId === userId,
  ).length;

  res.json({
    status: {
      totalRepositories: repos.length,
      activeRepositories: activeRepos.length,
      totalMonitoredDevelopers: uniqueDevelopers.size,
      newCommitsCount,
      newPrsCount,
      lastSuccessfulSyncAt: syncedTimestamps[0] ?? null,
      nextScheduledSyncAt: settings.autoPollingEnabled ? getNextHourlyRunIso() : null,
      autoPollingEnabled: settings.autoPollingEnabled,
      pushSubscriptionCount,
    },
  });
}

export function getMonitoringLogs(req: AuthRequest, res: Response): void {
  const logs = store.data.pollingLogs
    .filter((l) => l.userId === req.userId!)
    .slice(0, 50);
  res.json({ logs });
}
