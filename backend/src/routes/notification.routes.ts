import { NextFunction, Response, Router } from 'express';
import {
  getVapidPublicKey,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sendTestNotification,
  subscribePush,
  unsubscribePush,
} from '../controllers/notification.controller.js';
import { AuthRequest, requireAuth } from '../middleware/auth.js';
import { store } from '../repositories/store.js';

export const notificationRouter = Router();

// Allow /test with either JWT session OR CRON_SECRET (query param ?secret=... or Bearer token)
notificationRouter.post(
  '/test',
  (req: AuthRequest, res: Response, next: NextFunction) => {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = req.headers.authorization;
    const querySecret = (req.query.secret || req.query.key) as string | undefined;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : authHeader;

    if (cronSecret && (bearerToken === cronSecret || querySecret === cronSecret)) {
      const user = store.data.users[0];
      if (user) {
        req.userId = user.id;
        return next();
      }
    }

    requireAuth(req, res, next);
  },
  sendTestNotification,
);

notificationRouter.use(requireAuth);
notificationRouter.get('/vapid-public-key', getVapidPublicKey);
notificationRouter.get('/', listNotifications);
notificationRouter.patch('/read-all', markAllNotificationsRead);
notificationRouter.patch('/:id/read', markNotificationRead);
notificationRouter.post('/subscribe', subscribePush);
notificationRouter.delete('/subscribe', unsubscribePush);
