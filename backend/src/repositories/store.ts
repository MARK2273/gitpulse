import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import {
  Activity,
  Checkpoint,
  GitHubIntegration,
  MonitoredBranch,
  MonitoredDeveloper,
  NotificationRecord,
  PollingLog,
  PushSubscriptionRecord,
  Repository,
  User,
  UserSettings,
} from '../types/models.js';

export interface StoreState {
  users: User[];
  userSettings: UserSettings[];
  githubIntegrations: GitHubIntegration[];
  repositories: Repository[];
  monitoredDevelopers: MonitoredDeveloper[];
  monitoredBranches: MonitoredBranch[];
  checkpoints: Checkpoint[];
  activities: Activity[];
  pushSubscriptions: PushSubscriptionRecord[];
  notifications: NotificationRecord[];
  pollingLogs: PollingLog[];
}

function createEmptyState(): StoreState {
  return {
    users: [],
    userSettings: [],
    githubIntegrations: [],
    repositories: [],
    monitoredDevelopers: [],
    monitoredBranches: [],
    checkpoints: [],
    activities: [],
    pushSubscriptions: [],
    notifications: [],
    pollingLogs: [],
  };
}

class DataStore {
  private state: StoreState = createEmptyState();
  private persistEnabled: boolean = env.PERSIST_TO_FILE && env.NODE_ENV !== 'test';
  private dataFilePath: string = process.env.VERCEL
    ? '/tmp/gitpulse-state.json'
    : path.resolve(process.cwd(), env.DATA_FILE_PATH);

  constructor() {
    this.load();
  }

  public generateId(): string {
    return crypto.randomUUID();
  }

  private load(): void {
    if (!this.persistEnabled) return;
    try {
      if (fs.existsSync(this.dataFilePath)) {
        const raw = fs.readFileSync(this.dataFilePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<StoreState>;
        this.state = { ...createEmptyState(), ...parsed };
        // Clear any stale in-progress sync locks from an unexpected crash/restart
        const now = new Date().toISOString();
        for (const repo of this.state.repositories) {
          if (repo.isSyncing) {
            repo.isSyncing = false;
            repo.syncLockedUntil = null;
          }
        }
        for (const log of this.state.pollingLogs) {
          if (log.status === 'RUNNING') {
            log.status = 'FAILED';
            log.completedAt = now;
            log.errorMessage = 'Interrupted by server restart';
          }
        }
      }
    } catch {
      this.state = createEmptyState();
    }
  }

  public save(): void {
    if (!this.persistEnabled) return;
    const dir = path.dirname(this.dataFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.dataFilePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dataFilePath);
  }

  public resetForTests(): void {
    this.persistEnabled = false;
    this.state = createEmptyState();
  }

  public get data(): StoreState {
    return this.state;
  }

  // --- Concurrency Locking for Repository Polling ---
  public acquireRepoLock(repositoryId: string, ttlMs = 5 * 60 * 1000): boolean {
    const repo = this.state.repositories.find((r) => r.id === repositoryId);
    if (!repo) return false;

    const now = Date.now();
    const lockedUntil = repo.syncLockedUntil ? new Date(repo.syncLockedUntil).getTime() : 0;

    if (repo.isSyncing && lockedUntil > now) {
      return false;
    }

    repo.isSyncing = true;
    repo.syncLockedUntil = new Date(now + ttlMs).toISOString();
    this.save();
    return true;
  }

  public releaseRepoLock(repositoryId: string): void {
    const repo = this.state.repositories.find((r) => r.id === repositoryId);
    if (!repo) return;
    repo.isSyncing = false;
    repo.syncLockedUntil = null;
    this.save();
  }

  // --- Idempotent Activity Insert ---
  public insertActivityIfUnique(activity: Omit<Activity, 'id' | 'detectedAt'>): Activity | null {
    const exists = this.state.activities.some(
      (a) =>
        a.repositoryId === activity.repositoryId &&
        a.type === activity.type &&
        a.externalId === activity.externalId,
    );
    if (exists) return null;

    const record: Activity = {
      ...activity,
      id: this.generateId(),
      detectedAt: new Date().toISOString(),
    };
    this.state.activities.push(record);
    this.save();
    return record;
  }

  // --- Idempotent Notification Insert ---
  public insertNotificationIfUnique(
    notification: Omit<NotificationRecord, 'id' | 'sentAt' | 'isRead'>,
  ): NotificationRecord | null {
    const exists = this.state.notifications.some(
      (n) => n.userId === notification.userId && n.activityId === notification.activityId,
    );
    if (exists) return null;

    const record: NotificationRecord = {
      ...notification,
      id: this.generateId(),
      isRead: false,
      sentAt: new Date().toISOString(),
    };
    this.state.notifications.push(record);
    this.save();
    return record;
  }
}

export const store = new DataStore();
