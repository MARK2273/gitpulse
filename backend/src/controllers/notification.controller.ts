import { NextFunction, Response } from 'express';
import { z } from 'zod';
import { vapidConfig } from '../config/env.js';
import { AuthRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  removePushSubscription,
  savePushSubscription,
  sendTestPushNotification,
} from '../notifications/push.service.js';
import { store } from '../repositories/store.js';
import { logger } from '../utils/logger.js';

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

export function getVapidPublicKey(_req: AuthRequest, res: Response): void {
  res.json({ publicKey: vapidConfig.publicKey });
}

export function listNotifications(req: AuthRequest, res: Response): void {
  const filter = (req.query.filter as string | undefined) ?? 'ALL';
  let list = store.data.notifications.filter((n) => n.userId === req.userId!);

  if (filter === 'UNREAD') {
    list = list.filter((n) => !n.isRead);
  } else if (filter === 'READ') {
    list = list.filter((n) => n.isRead);
  } else if (filter === 'COMMIT') {
    list = list.filter((n) => n.activityType === 'COMMIT');
  } else if (filter === 'PR') {
    list = list.filter((n) => n.activityType.startsWith('PR_'));
  }

  list.sort((a, b) => new Date(b.sentAt).getTime() - new Date(a.sentAt).getTime());
  const unreadCount = store.data.notifications.filter(
    (n) => n.userId === req.userId! && !n.isRead,
  ).length;

  res.json({ notifications: list, unreadCount });
}

export function markNotificationRead(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  try {
    const notification = store.data.notifications.find(
      (n) => n.id === String(req.params.id) && n.userId === req.userId!,
    );
    if (!notification) {
      throw new AppError(404, 'Notification not found');
    }
    notification.isRead = true;
    store.save();
    logger.info('[NOTIF] Marked notification as read', {
      userId: req.userId,
      notificationId: req.params.id,
    });
    res.json({ notification });
  } catch (err) {
    next(err);
  }
}

export function markAllNotificationsRead(req: AuthRequest, res: Response): void {
  let count = 0;
  for (const n of store.data.notifications) {
    if (n.userId === req.userId! && !n.isRead) {
      n.isRead = true;
      count += 1;
    }
  }
  store.save();
  logger.info('[NOTIF] Marked all notifications as read', {
    userId: req.userId,
    countUpdated: count,
  });
  res.json({ success: true });
}

export function subscribePush(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const body = subscribeSchema.parse(req.body);
    savePushSubscription(req.userId!, body, req.headers['user-agent']);
    logger.info('[PUSH] Saved Web Push subscription', {
      userId: req.userId,
      endpointHost: new URL(body.endpoint).hostname,
      userAgent: req.headers['user-agent'],
    });
    res.status(201).json({ success: true });
  } catch (err) {
    next(err);
  }
}

export function unsubscribePush(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const body = unsubscribeSchema.parse(req.body);
    removePushSubscription(req.userId!, body.endpoint);
    logger.info('[PUSH] Removed Web Push subscription', {
      userId: req.userId,
      endpointHost: new URL(body.endpoint).hostname,
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function sendTestNotification(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await sendTestPushNotification(req.userId!);
    logger.info('[PUSH TEST] Completed test push notification', {
      userId: req.userId,
      deliveredCount: result.deliveredCount,
      subscribersCount: result.subscribersCount,
    });
    res.json({
      success: true,
      deliveredCount: result.deliveredCount,
      subscribersCount: result.subscribersCount,
      message:
        result.subscribersCount > 0
          ? `Sent test notification to ${result.deliveredCount} of ${result.subscribersCount} device(s)!`
          : 'Created in-app test notification. No devices are currently subscribed to push notifications on this account.',
      notification: result.notification,
    });
  } catch (err) {
    next(err);
  }
}
