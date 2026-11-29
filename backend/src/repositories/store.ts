import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { del, get, list, put } from '@vercel/blob';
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
import { logger } from '../utils/logger.js';

const BLOB_PREFIX = 'gitpulse-state-';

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
  private pendingBlobSave: Promise<void> | null = null;
  private isTestMode = false;
  private lastKnownBlobPathname: string | null = null;
  private writeSeq = 0;

  constructor() {
    this.load();
  }

  private get useVercelBlob(): boolean {
    return !this.isTestMode && env.NODE_ENV !== 'test' && Boolean(process.env.BLOB_READ_WRITE_TOKEN);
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
        this.clearStaleLocks();
      }
    } catch {
      this.state = createEmptyState();
    }
  }

  private clearStaleLocks(): void {
    const now = new Date().toISOString();
    for (const repo of this.state.repositories) {
      if (repo.isSyncing) {
        const until = repo.syncLockedUntil ? Date.parse(repo.syncLockedUntil) : 0;
        if (!until || until < Date.now()) {
          repo.isSyncing = false;
          repo.syncLockedUntil = null;
        }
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

  public async syncFromRemote(): Promise<void> {
    if (!this.useVercelBlob) return;
    try {
      const { blobs } = await list({ prefix: BLOB_PREFIX });
      if (blobs.length === 0) return;

      // Pick the newest versioned blob by pathname (timestamp + seq)
      blobs.sort((a, b) => b.pathname.localeCompare(a.pathname));
      const latest = blobs[0];

      if (latest.pathname === this.lastKnownBlobPathname) {
        return;
      }

      const result = await get(latest.pathname, { access: 'private' });
      if (!result || result.statusCode !== 200 || !result.stream) return;
      const raw = await new Response(result.stream).text();
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<StoreState>;
      this.state = { ...createEmptyState(), ...parsed };
      this.lastKnownBlobPathname = latest.pathname;
      this.clearStaleLocks();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.toLowerCase().includes('not found') && !msg.includes('404')) {
        logger.warn('Failed to sync state from Vercel Blob', { message: msg });
      }
    }
  }

  private async persistToBlob(): Promise<void> {
    if (!this.useVercelBlob) return;
    try {
      this.writeSeq += 1;
      const ts = String(Date.now()).padStart(15, '0');
      const seq = String(this.writeSeq).padStart(6, '0');
      const newKey = `${BLOB_PREFIX}${ts}-${seq}.json`;

      await put(newKey, JSON.stringify(this.state), {
        access: 'private',
        addRandomSuffix: false,
        contentType: 'application/json',
      });
      this.lastKnownBlobPathname = newKey;

      // Clean up older state blobs
      const { blobs } = await list({ prefix: BLOB_PREFIX });
      const oldUrls = blobs.filter((b) => b.pathname !== newKey).map((b) => b.url);
      if (oldUrls.length > 0) {
        await del(oldUrls).catch(() => undefined);
      }
    } catch (err) {
      logger.error('Failed to persist state to Vercel Blob', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  public save(): void {
    if (this.useVercelBlob) {
      this.pendingBlobSave = (this.pendingBlobSave ?? Promise.resolve()).then(() =>
        this.persistToBlob(),
      );
    }
    if (!this.persistEnabled) return;
    try {
      const dir = path.dirname(this.dataFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.dataFilePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.dataFilePath);
    } catch {
      // Ignore local /tmp errors when running on read-only environments
    }
  }

  public async flush(): Promise<void> {
    if (this.pendingBlobSave) {
      await this.pendingBlobSave;
      this.pendingBlobSave = null;
    }
  }

  public resetForTests(): void {
    this.isTestMode = true;
    this.persistEnabled = false;
    this.pendingBlobSave = null;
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
