import { Router } from 'express';
import {
  getMonitoringLogs,
  getMonitoringStatus,
  syncAllRepositories,
  syncSingleRepository,
  triggerCronPoll,
} from '../controllers/monitoring.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const monitoringRouter = Router();

monitoringRouter.get('/cron/poll', triggerCronPoll);
monitoringRouter.post('/cron/poll', triggerCronPoll);

monitoringRouter.post('/repositories/:id/sync', requireAuth, syncSingleRepository);
monitoringRouter.post('/monitoring/sync-all', requireAuth, syncAllRepositories);
monitoringRouter.get('/monitoring/status', requireAuth, getMonitoringStatus);
monitoringRouter.get('/monitoring/logs', requireAuth, getMonitoringLogs);
