import { Router } from 'express';
import { listActivities, listRepositoryActivities } from '../controllers/activity.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const activityRouter = Router();

activityRouter.use(requireAuth);
activityRouter.get('/activities', listActivities);
activityRouter.get('/repositories/:id/activities', listRepositoryActivities);
