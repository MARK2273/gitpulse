import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { store } from '../repositories/store.js';
import { User, UserSettings } from '../types/models.js';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

export function signUserToken(userId: string): string {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: '30d' });
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: PublicUser; token: string }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = store.data.users.find((u) => u.email === normalizedEmail);
  if (existing) {
    throw new AppError(409, 'An account with this email already exists', 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const now = new Date().toISOString();
  const user: User = {
    id: store.generateId(),
    name: input.name.trim(),
    email: normalizedEmail,
    passwordHash,
    createdAt: now,
    updatedAt: now,
  };
  store.data.users.push(user);

  const settings: UserSettings = {
    id: store.generateId(),
    userId: user.id,
    pollingIntervalMinutes: 60,
    autoPollingEnabled: true,
    monitorCommits: true,
    monitorNewPrs: true,
    monitorPrUpdates: false,
    pushNotificationsEnabled: true,
    updatedAt: now,
  };
  store.data.userSettings.push(settings);
  store.save();

  return {
    user: toPublicUser(user),
    token: signUserToken(user.id),
  };
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<{ user: PublicUser; token: string }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const user = store.data.users.find((u) => u.email === normalizedEmail);
  if (!user) {
    throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  return {
    user: toPublicUser(user),
    token: signUserToken(user.id),
  };
}

export function getUserById(userId: string): PublicUser {
  const user = store.data.users.find((u) => u.id === userId);
  if (!user) {
    throw new AppError(404, 'User not found');
  }
  return toPublicUser(user);
}
