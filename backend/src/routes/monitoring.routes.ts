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

monitoringRouter.use(requireAuth);
monitoringRouter.post('/repositories/:id/sync', syncSingleRepository);
monitoringRouter.post('/monitoring/sync-all', syncAllRepositories);
monitoringRouter.get('/monitoring/status', getMonitoringStatus);
monitoringRouter.get('/monitoring/logs', getMonitoringLogs);
