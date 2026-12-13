export type BranchMode = 'DEFAULT_ONLY' | 'ALL_BRANCHES' | 'SPECIFIC_BRANCHES';

export type ActivityType =
  | 'COMMIT'
  | 'PR_CREATED'
  | 'PR_MERGED'
  | 'PR_CLOSED'
  | 'PR_COMMITS_ADDED';

export type SyncStatus = 'IDLE' | 'SUCCESS' | 'PARTIAL' | 'FAILED';

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  id: string;
  userId: string;
  pollingIntervalMinutes: number;
  autoPollingEnabled: boolean;
  monitorCommits: boolean;
  monitorNewPrs: boolean;
  monitorPrUpdates: boolean;
  pushNotificationsEnabled: boolean;
  updatedAt: string;
}

export interface GitHubIntegration {
  id: string;
  userId: string;
  label: string | null;
  githubUsername: string;
  displayName: string | null;
  avatarUrl: string | null;
  email: string | null;
  encryptedAccessToken: string;
  isDefault: boolean;
  connectedAt: string;
  updatedAt: string;
}

export interface Repository {
  id: string;
  userId: string;
  githubIntegrationId: string | null;
  githubRepositoryId: number;
  owner: string;
  name: string;
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  branchMode: BranchMode;
  isMonitoringEnabled: boolean;
  notifyEnabled: boolean;
  lastSyncedAt: string | null;
  lastSyncStatus: SyncStatus;
  lastSyncError: string | null;
  pullsEtag: string | null;
  isSyncing: boolean;
  syncLockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MonitoredDeveloper {
  id: string;
  repositoryId: string;
  githubUsername: string;
  avatarUrl: string | null;
  isEnabled: boolean;
  notifyEnabled: boolean;
  createdAt: string;
}

export interface MonitoredBranch {
  id: string;
  repositoryId: string;
  branchName: string;
  createdAt: string;
}

export interface CheckpointBranch {
  id: string;
  checkpointId: string;
  branchName: string;
  latestCommitSha: string;
}

export interface Checkpoint {
  id: string;
  repositoryId: string;
  branchMode: BranchMode;
  isActive: boolean;
  createdAt: string;
  clearedAt: string | null;
  branches: CheckpointBranch[];
}

export interface Activity {
  id: string;
  repositoryId: string;
  checkpointId: string;
  type: ActivityType;
  externalId: string;
  commitSha: string | null;
  prNumber: number | null;
  prState: string | null;
  prHeadSha: string | null;
  developerUsername: string;
  developerAvatarUrl: string | null;
  title: string;
  description: string | null;
  branchName: string | null;
  targetBranch: string | null;
  githubUrl: string;
  occurredAt: string;
  detectedAt: string;
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  encryptedSubscriptionKeys: string;
  userAgent: string | null;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  activityId: string | null;
  repositoryId: string | null;
  repositoryName: string;
  developerUsername: string;
  developerAvatarUrl: string | null;
  activityType: ActivityType;
  githubUrl: string;
  title: string;
  body: string;
  isRead: boolean;
  sentAt: string;
}

export interface PollingLog {
  id: string;
  userId: string;
  repositoryId: string | null;
  repositoryFullName: string | null;
  triggerType: 'CRON' | 'MANUAL';
  startedAt: string;
  completedAt: string | null;
  status: 'RUNNING' | 'SUCCESS' | 'PARTIAL' | 'FAILED';
  activitiesFound: number;
  errorMessage: string | null;
}
