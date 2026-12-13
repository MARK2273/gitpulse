import webpush from 'web-push';
import { vapidConfig } from '../config/env.js';
import { store } from '../repositories/store.js';
import {
  Activity,
  MonitoredDeveloper,
  NotificationRecord,
  PushSubscriptionRecord,
  Repository,
} from '../types/models.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import { logger } from '../utils/logger.js';
import { getOrCreateSettings } from '../controllers/settings.controller.js';
import { getGitHubProfile } from '../services/github.service.js';

webpush.setVapidDetails(vapidConfig.subject, vapidConfig.publicKey, vapidConfig.privateKey);

export interface WebPushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export function savePushSubscription(
  userId: string,
  sub: WebPushSubscriptionInput,
  userAgent?: string,
): void {
  const encryptedKeys = encryptSecret(JSON.stringify(sub.keys));
  const existing = store.data.pushSubscriptions.find((s) => s.endpoint === sub.endpoint);

  if (existing) {
    existing.userId = userId;
    existing.encryptedSubscriptionKeys = encryptedKeys;
    existing.userAgent = userAgent ?? null;
    store.save();
    return;
  }

  store.data.pushSubscriptions.push({
    id: store.generateId(),
    userId,
    endpoint: sub.endpoint,
    encryptedSubscriptionKeys: encryptedKeys,
    userAgent: userAgent ?? null,
    createdAt: new Date().toISOString(),
  });
  store.save();
}

export function removePushSubscription(userId: string, endpoint: string): void {
  store.data.pushSubscriptions = store.data.pushSubscriptions.filter(
    (s) => !(s.userId === userId && s.endpoint === endpoint),
  );
  store.queueDeletion('push_subscriptions', 'endpoint', endpoint);
  store.save();
}

function buildNotificationMessage(
  repo: Repository,
  activity: Activity,
): { title: string; body: string } {
  if (activity.type === 'COMMIT') {
    const firstLine = activity.title.split('\n')[0].slice(0, 120);
    return {
      title: `New Commit – ${repo.name}`,
      body: `${activity.developerUsername} pushed a new commit:\n"${firstLine}"`,
    };
  }
  if (activity.type === 'PR_CREATED') {
    return {
      title: `New Pull Request – ${repo.name}`,
      body: `${activity.developerUsername} created PR #${activity.prNumber}:\n"${activity.title}"`,
    };
  }
  if (activity.type === 'PR_MERGED') {
    return {
      title: `PR Merged – ${repo.name}`,
      body: `${activity.developerUsername}'s PR #${activity.prNumber} was merged:\n"${activity.title}"`,
    };
  }
  if (activity.type === 'PR_CLOSED') {
    return {
      title: `PR Closed – ${repo.name}`,
      body: `${activity.developerUsername}'s PR #${activity.prNumber} was closed:\n"${activity.title}"`,
    };
  }
  return {
    title: `PR Updated – ${repo.name}`,
    body: `${activity.developerUsername} added new commits to PR #${activity.prNumber}:\n"${activity.title}"`,
  };
}

export async function notifyForActivity(
  repo: Repository,
  developer: MonitoredDeveloper | undefined,
  activity: Activity,
): Promise<void> {
  const settings = getOrCreateSettings(repo.userId);
  if (!repo.notifyEnabled) return;
  if (developer && !developer.notifyEnabled) return;

  const { title, body } = buildNotificationMessage(repo, activity);
  const avatarUrl = activity.developerAvatarUrl ?? developer?.avatarUrl ?? null;

  const notification = store.insertNotificationIfUnique({
    userId: repo.userId,
    activityId: activity.id,
    repositoryId: repo.id,
    repositoryName: repo.fullName,
    developerUsername: activity.developerUsername,
    developerAvatarUrl: avatarUrl,
    activityType: activity.type,
    githubUrl: activity.githubUrl,
    title,
    body,
  });

  if (!notification || !settings.pushNotificationsEnabled) {
    return;
  }

  const subs = store.data.pushSubscriptions.filter((s) => s.userId === repo.userId);
  if (subs.length === 0) return;

  logger.info(
    `[PUSH] Dispatching Web Push notification for ${activity.type} to ${subs.length} device(s)`,
    {
      userId: repo.userId,
      repository: repo.fullName,
      title,
      subscribersCount: subs.length,
    },
  );

  const payload = JSON.stringify({
    title,
    body,
    icon: avatarUrl ?? undefined,
    url: `/repositories/${repo.id}`,
    githubUrl: activity.githubUrl,
    notificationId: notification.id,
  });

  await Promise.allSettled(
    subs.map((sub) => sendPushToSubscriber(repo.userId, sub, payload, 'live')),
  );
}

async function sendPushToSubscriber(
  userId: string,
  sub: PushSubscriptionRecord,
  payload: string,
  mode: 'live' | 'test',
): Promise<boolean> {
  try {
    const keys = JSON.parse(decryptSecret(sub.encryptedSubscriptionKeys)) as {
      p256dh: string;
      auth: string;
    };
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys,
      },
      payload,
      { timeout: 5000 },
    );
    return true;
  } catch (err) {
    const statusCode =
      typeof err === 'object' && err !== null && 'statusCode' in err
        ? Number((err as { statusCode: unknown }).statusCode)
        : undefined;
    if (statusCode === 404 || statusCode === 410) {
      logger.info('Removing expired push subscription', { endpoint: sub.endpoint });
      removePushSubscription(userId, sub.endpoint);
    } else {
      logger.warn(
        mode === 'test'
          ? '[PUSH TEST] Failed delivering to subscriber'
          : 'Failed to send web push notification',
        {
          statusCode,
          message: err instanceof Error ? err.message : 'Unknown error',
        },
      );
    }
    return false;
  }
}

export async function sendTestPushNotification(userId: string): Promise<{
  deliveredCount: number;
  subscribersCount: number;
  notification: NotificationRecord;
}> {
  const title = 'GitPulse Test Notification';
  const body = 'Push notifications are working properly on this device!';
  const defaultAccount = getGitHubProfile(userId);
  const avatarUrl = defaultAccount?.avatarUrl ?? null;

  const notification = store.insertNotificationIfUnique({
    userId,
    activityId: null,
    repositoryId: null,
    repositoryName: 'GitPulse',
    developerUsername: defaultAccount?.githubUsername ?? 'system',
    developerAvatarUrl: avatarUrl,
    activityType: 'COMMIT',
    githubUrl: 'https://github.com',
    title,
    body,
  }) || {
    id: store.generateId(),
    userId,
    activityId: null,
    repositoryId: null,
    repositoryName: 'GitPulse',
    developerUsername: defaultAccount?.githubUsername ?? 'system',
    developerAvatarUrl: avatarUrl,
    activityType: 'COMMIT' as const,
    githubUrl: 'https://github.com',
    title,
    body,
    isRead: false,
    sentAt: new Date().toISOString(),
  };

  const subs = store.data.pushSubscriptions.filter((s) => s.userId === userId);
  let deliveredCount = 0;

  if (subs.length > 0) {
    logger.info(
      `[PUSH TEST] Sending test notification to ${subs.length} device(s) for user ${userId}`,
    );

    const payload = JSON.stringify({
      title,
      body,
      icon: avatarUrl ?? undefined,
      url: '/notifications',
      githubUrl: 'https://github.com',
      notificationId: notification.id,
    });

    const results = await Promise.allSettled(
      subs.map((sub) => sendPushToSubscriber(userId, sub, payload, 'test')),
    );
    deliveredCount = results.filter((r) => r.status === 'fulfilled' && r.value).length;
  }

  return {
    deliveredCount,
    subscribersCount: subs.length,
    notification,
  };
}
