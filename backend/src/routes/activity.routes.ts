import { Router } from 'express';
import { listActivities, listRepositoryActivities } from '../controllers/activity.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const activityRouter = Router();

activityRouter.get('/activities', requireAuth, listActivities);
activityRouter.get('/repositories/:id/activities', requireAuth, listRepositoryActivities);
