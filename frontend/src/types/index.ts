export type BranchMode = 'DEFAULT_ONLY' | 'ALL_BRANCHES' | 'SPECIFIC_BRANCHES';

export type ActivityType =
  | 'COMMIT'
  | 'PR_CREATED'
  | 'PR_MERGED'
  | 'PR_CLOSED'
  | 'PR_COMMITS_ADDED';

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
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

export interface GitHubProfile {
  id: string;
  label: string | null;
  githubUsername: string;
  displayName: string | null;
  avatarUrl: string | null;
  email: string | null;
  isDefault: boolean;
  connectedAt: string;
  updatedAt?: string;
}

export interface GitHubRepoOption {
  id: number;
  owner: string;
  name: string;
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  private: boolean;
  description: string | null;
  integrationId?: string;
  integrationLabel?: string | null;
  integrationUsername?: string;
}

export interface GitHubUserOption {
  login: string;
  avatarUrl: string;
  htmlUrl: string;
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

export interface Repository {
  id: string;
  userId: string;
  githubIntegrationId: string | null;
  githubAccount?: {
    id: string;
    label: string | null;
    githubUsername: string;
    avatarUrl: string | null;
  } | null;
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
  lastSyncStatus: 'IDLE' | 'SUCCESS' | 'PARTIAL' | 'FAILED';
  lastSyncError: string | null;
  isSyncing: boolean;
  developers: MonitoredDeveloper[];
  monitoredBranches: { id: string; branchName: string }[];
  activeCheckpoint: Checkpoint | null;
  stats: {
    newCommitsCount: number;
    newPrsCount: number;
  };
}

export interface Activity {
  id: string;
  repositoryId: string;
  repositoryName: string;
  repositoryFullName: string;
  checkpointId: string;
  type: ActivityType;
  commitSha: string | null;
  prNumber: number | null;
  prState: string | null;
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

export interface NotificationItem {
  id: string;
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

export interface MonitoringStatus {
  totalRepositories: number;
  activeRepositories: number;
  totalMonitoredDevelopers: number;
  newCommitsCount: number;
  newPrsCount: number;
  lastSuccessfulSyncAt: string | null;
  nextScheduledSyncAt: string | null;
  autoPollingEnabled: boolean;
  pushSubscriptionCount: number;
}

export interface PollingLog {
  id: string;
  repositoryId: string | null;
  repositoryFullName: string | null;
  triggerType: 'CRON' | 'MANUAL';
  startedAt: string;
  completedAt: string | null;
  status: 'RUNNING' | 'SUCCESS' | 'PARTIAL' | 'FAILED';
  activitiesFound: number;
  errorMessage: string | null;
}
