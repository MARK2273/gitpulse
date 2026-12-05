import cron, { ScheduledTask } from 'node-cron';
import { env } from '../config/env.js';
import { runScheduledPollingCycle } from '../services/polling.service.js';
import { logger } from '../utils/logger.js';

let pollingTask: ScheduledTask | null = null;
let isCycleRunning = false;

export function getNextScheduledRunIso(): string {
  const now = new Date();
  const next = new Date(now);
  if (next.getMinutes() < 30) {
    next.setMinutes(30, 0, 0);
  } else {
    next.setMinutes(0, 0, 0);
    next.setHours(next.getHours() + 1);
  }
  return next.toISOString();
}

export function startPollingScheduler(): void {
  if (!env.AUTO_POLLING_ENABLED) {
    logger.info('Automatic polling scheduler disabled via AUTO_POLLING_ENABLED=false');
    return;
  }

  if (pollingTask) {
    pollingTask.stop();
  }

  pollingTask = cron.schedule(env.POLLING_CRON, async () => {
    if (isCycleRunning) {
      logger.warn('Previous polling cycle still running; skipping overlapping cron tick');
      return;
    }

    isCycleRunning = true;
    logger.info('Starting scheduled 30-minute GitHub polling cycle');
    try {
      const results = await runScheduledPollingCycle();
      logger.info('Completed scheduled 30-minute GitHub polling cycle', {
        repositoriesProcessed: results.length,
        totalActivities: results.reduce((sum, r) => sum + r.activitiesFound, 0),
      });
    } catch (err) {
      logger.error('Unexpected error in scheduled polling cycle', {
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    } finally {
      isCycleRunning = false;
    }
  });

  logger.info('GitHub 30-minute polling scheduler started', { cron: env.POLLING_CRON });
}

export function stopPollingScheduler(): void {
  if (pollingTask) {
    pollingTask.stop();
    pollingTask = null;
  }
}
