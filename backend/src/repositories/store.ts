import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { getSupabase } from '../integrations/supabase/client.js';
import {
  Activity,
  Checkpoint,
  CheckpointBranch,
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
  private pendingRemoteSave: Promise<void> | null = null;
  private isTestMode = false;
  private isInitialized = false;
  private pendingDeletions: Array<{ table: string; column: string; value: string }> = [];

  constructor() {
    this.loadLocal();
  }

  public queueDeletion(table: string, column: string, value: string): void {
    this.pendingDeletions.push({ table, column, value });
  }

  private get useSupabase(): boolean {
    return !this.isTestMode && env.NODE_ENV !== 'test' && Boolean(env.SUPABASE_URL && env.SUPABASE_KEY);
  }

  public generateId(): string {
    return crypto.randomUUID();
  }

  private loadLocal(): void {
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

  private saveLocal(): void {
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
      // Ignore local filesystem errors in readonly environments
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
    if (!this.useSupabase) return;
    if (this.pendingRemoteSave) {
      await this.pendingRemoteSave;
    }
    const start = Date.now();
    try {
      const supabase = getSupabase();

      const [
        usersRes,
        settingsRes,
        githubRes,
        reposRes,
        devsRes,
        branchesRes,
        checkpointsRes,
        cpBranchesRes,
        activitiesRes,
        pushRes,
        notifRes,
        logsRes,
      ] = await Promise.all([
        supabase.from('users').select('*'),
        supabase.from('user_settings').select('*'),
        supabase.from('github_integrations').select('*'),
        supabase.from('repositories').select('*'),
        supabase.from('monitored_developers').select('*'),
        supabase.from('monitored_branches').select('*'),
        supabase.from('checkpoints').select('*'),
        supabase.from('checkpoint_branches').select('*'),
        supabase.from('activities').select('*'),
        supabase.from('push_subscriptions').select('*'),
        supabase.from('notifications').select('*'),
        supabase.from('polling_logs').select('*').order('started_at', { ascending: false }).limit(200),
      ]);

      const users: User[] = (usersRes.data || []).map((row: any) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        passwordHash: row.password_hash,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));

      const userSettings: UserSettings[] = (settingsRes.data || []).map((row: any) => ({
        id: row.id,
        userId: row.user_id,
        pollingIntervalMinutes: row.polling_interval_minutes,
        autoPollingEnabled: row.auto_polling_enabled,
        monitorCommits: row.monitor_commits,
        monitorNewPrs: row.monitor_new_prs,
        monitorPrUpdates: row.monitor_pr_updates,
        pushNotificationsEnabled: row.push_notifications_enabled,
        updatedAt: row.updated_at,
      }));

      const githubIntegrations: GitHubIntegration[] = (githubRes.data || []).map((row: any) => ({
        id: row.id,
        userId: row.user_id,
        label: row.label ?? null,
        githubUsername: row.github_username,
        displayName: row.display_name,
        avatarUrl: row.avatar_url,
        email: row.email,
        encryptedAccessToken: row.encrypted_access_token,
        isDefault: Boolean(row.is_default),
        connectedAt: row.connected_at,
        updatedAt: row.updated_at,
      }));

      const repositories: Repository[] = (reposRes.data || []).map((row: any) => ({
        id: row.id,
        userId: row.user_id,
        githubIntegrationId: row.github_integration_id ?? null,
        githubRepositoryId: Number(row.github_repository_id),
        owner: row.owner,
        name: row.name,
        fullName: row.full_name,
        htmlUrl: row.html_url,
        defaultBranch: row.default_branch,
        branchMode: row.branch_mode,
        isMonitoringEnabled: row.is_monitoring_enabled,
        notifyEnabled: row.notify_enabled,
        lastSyncedAt: row.last_synced_at,
        lastSyncStatus: row.last_sync_status,
        lastSyncError: row.last_sync_error,
        pullsEtag: row.pulls_etag,
        isSyncing: row.is_syncing,
        syncLockedUntil: row.sync_locked_until,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));

      const monitoredDevelopers: MonitoredDeveloper[] = (devsRes.data || []).map((row: any) => ({
        id: row.id,
        repositoryId: row.repository_id,
        githubUsername: row.github_username,
        avatarUrl: row.avatar_url,
        isEnabled: row.is_enabled,
        notifyEnabled: row.notify_enabled,
        createdAt: row.created_at,
      }));

      const monitoredBranches: MonitoredBranch[] = (branchesRes.data || []).map((row: any) => ({
        id: row.id,
        repositoryId: row.repository_id,
        branchName: row.branch_name,
        createdAt: row.created_at,
      }));

      const cpBranchesMap = new Map<string, CheckpointBranch[]>();
      for (const row of cpBranchesRes.data || []) {
        const item: CheckpointBranch = {
          id: row.id,
          checkpointId: row.checkpoint_id,
          branchName: row.branch_name,
          latestCommitSha: row.latest_commit_sha,
        };
        const list = cpBranchesMap.get(row.checkpoint_id) || [];
        list.push(item);
        cpBranchesMap.set(row.checkpoint_id, list);
      }

      const checkpoints: Checkpoint[] = (checkpointsRes.data || []).map((row: any) => ({
        id: row.id,
        repositoryId: row.repository_id,
        branchMode: row.branch_mode,
        isActive: row.is_active,
        createdAt: row.created_at,
        clearedAt: row.cleared_at,
        branches: cpBranchesMap.get(row.id) || [],
      }));

      const activities: Activity[] = (activitiesRes.data || []).map((row: any) => ({
        id: row.id,
        repositoryId: row.repository_id,
        checkpointId: row.checkpoint_id,
        type: row.type,
        externalId: row.external_id,
        commitSha: row.commit_sha,
        prNumber: row.pr_number,
        prState: row.pr_state,
        prHeadSha: row.pr_head_sha,
        developerUsername: row.developer_username,
        developerAvatarUrl: row.developer_avatar_url,
        title: row.title,
        description: row.description,
        branchName: row.branch_name,
        targetBranch: row.target_branch,
        githubUrl: row.github_url,
        occurredAt: row.occurred_at,
        detectedAt: row.detected_at,
      }));

      const pushSubscriptions: PushSubscriptionRecord[] = (pushRes.data || []).map((row: any) => ({
        id: row.id,
        userId: row.user_id,
        endpoint: row.endpoint,
        encryptedSubscriptionKeys: row.encrypted_subscription_keys,
        userAgent: row.user_agent,
        createdAt: row.created_at,
      }));

      const notifications: NotificationRecord[] = (notifRes.data || []).map((row: any) => ({
        id: row.id,
        userId: row.user_id,
        activityId: row.activity_id,
        repositoryId: row.repository_id,
        repositoryName: row.repository_name,
        developerUsername: row.developer_username,
        developerAvatarUrl: row.developer_avatar_url ?? null,
        activityType: row.activity_type,
        githubUrl: row.github_url,
        title: row.title,
        body: row.body,
        isRead: row.is_read,
        sentAt: row.sent_at,
      }));

      const pollingLogs: PollingLog[] = (logsRes.data || []).map((row: any) => ({
        id: row.id,
        userId: row.user_id,
        repositoryId: row.repository_id,
        repositoryFullName: row.repository_full_name,
        triggerType: row.trigger_type,
        startedAt: row.started_at,
        completedAt: row.completed_at,
        status: row.status,
        activitiesFound: row.activities_found,
        errorMessage: row.error_message,
      }));

      this.state = {
        users,
        userSettings,
        githubIntegrations,
        repositories,
        monitoredDevelopers,
        monitoredBranches,
        checkpoints,
        activities,
        pushSubscriptions,
        notifications,
        pollingLogs,
      };

      this.clearStaleLocks();
      this.isInitialized = true;

      const durationMs = Date.now() - start;
      logger.info(`[SUPABASE SYNC] Loaded database state in ${durationMs}ms`, {
        users: users.length,
        repos: repositories.length,
        devs: monitoredDevelopers.length,
        checkpoints: checkpoints.length,
        activities: activities.length,
        notifications: notifications.length,
        durationMs,
      });
    } catch (err) {
      logger.error('Failed to sync state from Supabase', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  private async persistToSupabase(): Promise<void> {
    if (!this.useSupabase) return;
    if (!this.isInitialized) {
      logger.warn('[SUPABASE FLUSH] Skipped persist because store is not yet initialized from database');
      return;
    }
    const start = Date.now();
    try {
      const supabase = getSupabase();

      // Process any explicit pending deletions first
      if (this.pendingDeletions.length > 0) {
        const deletions = [...this.pendingDeletions];
        this.pendingDeletions = [];
        for (const del of deletions) {
          try {
            await supabase.from(del.table).delete().eq(del.column, del.value);
          } catch (delErr) {
            logger.error(`[SUPABASE FLUSH] Failed to delete from ${del.table}`, {
              column: del.column,
              value: del.value,
              error: delErr instanceof Error ? delErr.message : 'Unknown error',
            });
          }
        }
      }

      // Upsert users
      if (this.state.users.length > 0) {
        const payload = this.state.users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          password_hash: u.passwordHash,
          created_at: u.createdAt,
          updated_at: u.updatedAt,
        }));
        await supabase.from('users').upsert(payload);
      }

      // Upsert settings
      if (this.state.userSettings.length > 0) {
        const payload = this.state.userSettings.map((s) => ({
          id: s.id,
          user_id: s.userId,
          polling_interval_minutes: s.pollingIntervalMinutes,
          auto_polling_enabled: s.autoPollingEnabled,
          monitor_commits: s.monitorCommits,
          monitor_new_prs: s.monitorNewPrs,
          monitor_pr_updates: s.monitorPrUpdates,
          push_notifications_enabled: s.pushNotificationsEnabled,
          updated_at: s.updatedAt,
        }));
        await supabase.from('user_settings').upsert(payload);
      }

      // Upsert GitHub integrations
      if (this.state.githubIntegrations.length > 0) {
        const payload = this.state.githubIntegrations.map((g) => ({
          id: g.id,
          user_id: g.userId,
          label: g.label,
          github_username: g.githubUsername,
          display_name: g.displayName,
          avatar_url: g.avatarUrl,
          email: g.email,
          encrypted_access_token: g.encryptedAccessToken,
          is_default: g.isDefault,
          connected_at: g.connectedAt,
          updated_at: g.updatedAt,
        }));
        const { error: ghErr } = await supabase.from('github_integrations').upsert(payload);
        if (ghErr) {
          logger.error('[SUPABASE FLUSH] Failed to upsert github_integrations', {
            message: ghErr.message,
            code: ghErr.code,
          });
        }
      }

      // Upsert Repositories
      if (this.state.repositories.length > 0) {
        const payload = this.state.repositories.map((r) => ({
          id: r.id,
          user_id: r.userId,
          github_integration_id: r.githubIntegrationId,
          github_repository_id: r.githubRepositoryId,
          owner: r.owner,
          name: r.name,
          full_name: r.fullName,
          html_url: r.htmlUrl,
          default_branch: r.defaultBranch,
          branch_mode: r.branchMode,
          is_monitoring_enabled: r.isMonitoringEnabled,
          notify_enabled: r.notifyEnabled,
          last_synced_at: r.lastSyncedAt,
          last_sync_status: r.lastSyncStatus,
          last_sync_error: r.lastSyncError,
          pulls_etag: r.pullsEtag,
          is_syncing: r.isSyncing,
          sync_locked_until: r.syncLockedUntil,
          created_at: r.createdAt,
          updated_at: r.updatedAt,
        }));
        await supabase.from('repositories').upsert(payload);
      }

      // Upsert Monitored Developers
      if (this.state.monitoredDevelopers.length > 0) {
        const payload = this.state.monitoredDevelopers.map((d) => ({
          id: d.id,
          repository_id: d.repositoryId,
          github_username: d.githubUsername,
          avatar_url: d.avatarUrl,
          is_enabled: d.isEnabled,
          notify_enabled: d.notifyEnabled,
          created_at: d.createdAt,
        }));
        await supabase.from('monitored_developers').upsert(payload);
      }

      // Upsert Monitored Branches
      if (this.state.monitoredBranches.length > 0) {
        const payload = this.state.monitoredBranches.map((b) => ({
          id: b.id,
          repository_id: b.repositoryId,
          branch_name: b.branchName,
          created_at: b.createdAt,
        }));
        await supabase.from('monitored_branches').upsert(payload);
      }

      // Upsert Checkpoints & Checkpoint Branches
      if (this.state.checkpoints.length > 0) {
        const cpPayload = this.state.checkpoints.map((c) => ({
          id: c.id,
          repository_id: c.repositoryId,
          branch_mode: c.branchMode,
          is_active: c.isActive,
          created_at: c.createdAt,
          cleared_at: c.clearedAt,
        }));
        await supabase.from('checkpoints').upsert(cpPayload);

        const allBranches = this.state.checkpoints.flatMap((c) => c.branches);
        if (allBranches.length > 0) {
          const bPayload = allBranches.map((b) => ({
            id: b.id,
            checkpoint_id: b.checkpointId,
            branch_name: b.branchName,
            latest_commit_sha: b.latestCommitSha,
          }));
          await supabase.from('checkpoint_branches').upsert(bPayload);
        }
      }

      // Upsert Activities
      if (this.state.activities.length > 0) {
        const payload = this.state.activities.map((a) => ({
          id: a.id,
          repository_id: a.repositoryId,
          checkpoint_id: a.checkpointId,
          type: a.type,
          external_id: a.externalId,
          commit_sha: a.commitSha,
          pr_number: a.prNumber,
          pr_state: a.prState,
          pr_head_sha: a.prHeadSha,
          developer_username: a.developerUsername,
          developer_avatar_url: a.developerAvatarUrl,
          title: a.title,
          description: a.description,
          branch_name: a.branchName,
          target_branch: a.targetBranch,
          github_url: a.githubUrl,
          occurred_at: a.occurredAt,
          detected_at: a.detectedAt,
        }));
        await supabase.from('activities').upsert(payload);
      }

      // Upsert Push Subscriptions
      if (this.state.pushSubscriptions.length > 0) {
        const payload = this.state.pushSubscriptions.map((s) => ({
          id: s.id,
          user_id: s.userId,
          endpoint: s.endpoint,
          encrypted_subscription_keys: s.encryptedSubscriptionKeys,
          user_agent: s.userAgent,
          created_at: s.createdAt,
        }));
        await supabase.from('push_subscriptions').upsert(payload);
      }

      // Upsert Notifications
      if (this.state.notifications.length > 0) {
        const payload = this.state.notifications.map((n) => ({
          id: n.id,
          user_id: n.userId,
          activity_id: n.activityId,
          repository_id: n.repositoryId,
          repository_name: n.repositoryName,
          developer_username: n.developerUsername,
          developer_avatar_url: n.developerAvatarUrl,
          activity_type: n.activityType,
          github_url: n.githubUrl,
          title: n.title,
          body: n.body,
          is_read: n.isRead,
          sent_at: n.sentAt,
        }));
        const { error: notifErr } = await supabase.from('notifications').upsert(payload);
        if (notifErr) {
          logger.error('[SUPABASE FLUSH] Failed to upsert notifications', {
            message: notifErr.message,
            code: notifErr.code,
          });
        }
      }

      // Upsert Polling Logs
      if (this.state.pollingLogs.length > 0) {
        const payload = this.state.pollingLogs.slice(0, 50).map((l) => ({
          id: l.id,
          user_id: l.userId,
          repository_id: l.repositoryId,
          repository_full_name: l.repositoryFullName,
          trigger_type: l.triggerType,
          started_at: l.startedAt,
          completed_at: l.completedAt,
          status: l.status,
          activities_found: l.activitiesFound,
          error_message: l.errorMessage,
        }));
        await supabase.from('polling_logs').upsert(payload);
      }

      const durationMs = Date.now() - start;
      logger.info(`[SUPABASE FLUSH] Persisted state to Supabase in ${durationMs}ms`, {
        users: this.state.users.length,
        repos: this.state.repositories.length,
        checkpoints: this.state.checkpoints.length,
        activities: this.state.activities.length,
        notifications: this.state.notifications.length,
        durationMs,
      });
    } catch (err) {
      logger.error('Failed to persist state to Supabase', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  public save(): void {
    if (this.useSupabase) {
      this.pendingRemoteSave = (this.pendingRemoteSave ?? Promise.resolve()).then(() =>
        this.persistToSupabase(),
      );
    }
    this.saveLocal();
  }

  public async flush(): Promise<void> {
    if (this.pendingRemoteSave) {
      await this.pendingRemoteSave;
      this.pendingRemoteSave = null;
    }
  }

  public resetForTests(): void {
    this.isTestMode = true;
    this.persistEnabled = false;
    this.pendingRemoteSave = null;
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
    const exists =
      notification.activityId !== null &&
      this.state.notifications.some(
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
