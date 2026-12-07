import { NextFunction, Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth.js';
import { store } from '../repositories/store.js';
import { logger } from '../utils/logger.js';

const updateSettingsSchema = z.object({
  pollingIntervalMinutes: z.number().int().min(5).max(1440).optional(),
  autoPollingEnabled: z.boolean().optional(),
  monitorCommits: z.boolean().optional(),
  monitorNewPrs: z.boolean().optional(),
  monitorPrUpdates: z.boolean().optional(),
  pushNotificationsEnabled: z.boolean().optional(),
});

export function getOrCreateSettings(userId: string) {
  let settings = store.data.userSettings.find((s) => s.userId === userId);
  if (!settings) {
    settings = {
      id: store.generateId(),
      userId,
      pollingIntervalMinutes: 30,
      autoPollingEnabled: true,
      monitorCommits: true,
      monitorNewPrs: true,
      monitorPrUpdates: false,
      pushNotificationsEnabled: true,
      updatedAt: new Date().toISOString(),
    };
    store.data.userSettings.push(settings);
    store.save();
    logger.info('[SETTINGS] Initialized default user settings', { userId });
  }
  return settings;
}

export function getSettings(req: AuthRequest, res: Response): void {
  const settings = getOrCreateSettings(req.userId!);
  const subscribedEndpoints = store.data.pushSubscriptions
    .filter((s) => s.userId === req.userId!)
    .map((s) => s.endpoint);
  res.json({ settings, subscribedEndpoints });
}

export function updateSettings(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    const patch = updateSettingsSchema.parse(req.body);
    const settings = getOrCreateSettings(req.userId!);
    Object.assign(settings, patch, { updatedAt: new Date().toISOString() });
    store.save();
    logger.info('[SETTINGS] Updated user settings', {
      userId: req.userId,
      patch,
    });
    res.json({ settings });
  } catch (err) {
    next(err);
  }
}
