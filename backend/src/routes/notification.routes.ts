import { Router } from 'express';
import {
  getVapidPublicKey,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribePush,
  unsubscribePush,
} from '../controllers/notification.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const notificationRouter = Router();

notificationRouter.use(requireAuth);
notificationRouter.get('/vapid-public-key', getVapidPublicKey);
notificationRouter.get('/', listNotifications);
notificationRouter.patch('/read-all', markAllNotificationsRead);
notificationRouter.patch('/:id/read', markNotificationRead);
notificationRouter.post('/subscribe', subscribePush);
notificationRouter.delete('/subscribe', unsubscribePush);
