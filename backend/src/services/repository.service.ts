import { githubClient, GitHubBranchItem } from '../integrations/github/githubClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { store } from '../repositories/store.js';
import { BranchMode, MonitoredBranch, MonitoredDeveloper, Repository } from '../types/models.js';
import {
  getDecryptedTokenForRepository,
  getGitHubIntegrationForUser,
  getUserIntegrationsSorted,
} from './github.service.js';
import { decryptSecret } from '../utils/crypto.js';

export interface RepositoryGitHubAccountSummary {
  id: string;
  label: string | null;
  githubUsername: string;
  avatarUrl: string | null;
}

export interface RepositoryWithDetails extends Repository {
  developers: MonitoredDeveloper[];
  monitoredBranches: MonitoredBranch[];
  activeCheckpoint: ReturnType<typeof getActiveCheckpointForRepo>;
  githubAccount: RepositoryGitHubAccountSummary | null;
  stats: {
    newCommitsCount: number;
    newPrsCount: number;
  };
}

function getActiveCheckpointForRepo(repositoryId: string) {
  return (
    store.data.checkpoints.find((c) => c.repositoryId === repositoryId && c.isActive) ?? null
  );
}

export function getOwnedRepository(userId: string, repositoryId: string): Repository {
  const repo = store.data.repositories.find(
    (r) => r.id === repositoryId && r.userId === userId,
  );
  if (!repo) {
    throw new AppError(404, 'Repository not found', 'REPO_NOT_FOUND');
  }
  return repo;
}

export function enrichRepository(repo: Repository): RepositoryWithDetails {
  const developers = store.data.monitoredDevelopers.filter((d) => d.repositoryId === repo.id);
  const monitoredBranches = store.data.monitoredBranches.filter((b) => b.repositoryId === repo.id);
  const activeCheckpoint = getActiveCheckpointForRepo(repo.id);

  const relevantActivities = activeCheckpoint
    ? store.data.activities.filter(
        (a) => a.repositoryId === repo.id && a.checkpointId === activeCheckpoint.id,
      )
    : [];

  const newCommitsCount = relevantActivities.filter((a) => a.type === 'COMMIT').length;
  const newPrsCount = relevantActivities.filter((a) => a.type === 'PR_CREATED').length;

  const linkedAccount = repo.githubIntegrationId
    ? store.data.githubIntegrations.find(
        (g) => g.id === repo.githubIntegrationId && g.userId === repo.userId,
      )
    : undefined;

  return {
    ...repo,
    developers,
    monitoredBranches,
    activeCheckpoint,
    githubAccount: linkedAccount
      ? {
          id: linkedAccount.id,
          label: linkedAccount.label ?? null,
          githubUsername: linkedAccount.githubUsername,
          avatarUrl: linkedAccount.avatarUrl,
        }
      : null,
    stats: {
      newCommitsCount,
      newPrsCount,
    },
  };
}

export function listUserRepositories(userId: string): RepositoryWithDetails[] {
  return store.data.repositories
    .filter((r) => r.userId === userId)
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .map(enrichRepository);
}

export async function addRepository(
  userId: string,
  input: { fullName: string; githubIntegrationId?: string },
): Promise<RepositoryWithDetails> {
  const parts = input.fullName.trim().split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new AppError(400, 'Repository must be in owner/repository format');
  }
  const [owner, name] = parts;

  let ghRepo;
  let resolvedIntegrationId: string;

  if (input.githubIntegrationId) {
    const selected = getGitHubIntegrationForUser(userId, input.githubIntegrationId);
    const token = decryptSecret(selected.encryptedAccessToken);
    try {
      ghRepo = await githubClient.getRepository(token, owner, name);
      resolvedIntegrationId = selected.id;
    } catch {
      throw new AppError(
        404,
        `Repository "${owner}/${name}" could not be found or accessed with the selected GitHub token`,
        'GITHUB_REPO_NOT_FOUND',
      );
    }
  } else {
    const candidates = getUserIntegrationsSorted(userId);
    if (candidates.length === 0) {
      throw new AppError(400, 'GitHub account is not connected', 'GITHUB_NOT_CONNECTED');
    }

    let matchedId: string | null = null;
    for (const acc of candidates) {
      try {
        const token = decryptSecret(acc.encryptedAccessToken);
        ghRepo = await githubClient.getRepository(token, owner, name);
        matchedId = acc.id;
        break;
      } catch {
        // Try next connected GitHub token
      }
    }

    if (!ghRepo || !matchedId) {
      throw new AppError(
        404,
        `Repository "${owner}/${name}" could not be found or accessed with any connected GitHub token`,
        'GITHUB_REPO_NOT_FOUND',
      );
    }
    resolvedIntegrationId = matchedId;
  }

  const existing = store.data.repositories.find(
    (r) => r.userId === userId && r.githubRepositoryId === ghRepo.id,
  );
  if (existing) {
    throw new AppError(409, `Repository "${ghRepo.fullName}" is already added`, 'REPO_EXISTS');
  }

  const now = new Date().toISOString();
  const repo: Repository = {
    id: store.generateId(),
    userId,
    githubIntegrationId: resolvedIntegrationId,
    githubRepositoryId: ghRepo.id,
    owner: ghRepo.owner,
    name: ghRepo.name,
    fullName: ghRepo.fullName,
    htmlUrl: ghRepo.htmlUrl,
    defaultBranch: ghRepo.defaultBranch,
    branchMode: 'DEFAULT_ONLY',
    isMonitoringEnabled: true,
    notifyEnabled: true,
    lastSyncedAt: null,
    lastSyncStatus: 'IDLE',
    lastSyncError: null,
    pullsEtag: null,
    isSyncing: false,
    syncLockedUntil: null,
    createdAt: now,
    updatedAt: now,
  };

  store.data.repositories.push(repo);
  store.save();
  return enrichRepository(repo);
}

export function updateRepository(
  userId: string,
  repositoryId: string,
  patch: {
    isMonitoringEnabled?: boolean;
    notifyEnabled?: boolean;
    branchMode?: BranchMode;
    githubIntegrationId?: string | null;
  },
): RepositoryWithDetails {
  const repo = getOwnedRepository(userId, repositoryId);
  if (patch.githubIntegrationId !== undefined && patch.githubIntegrationId !== null) {
    getGitHubIntegrationForUser(userId, patch.githubIntegrationId);
  }
  Object.assign(repo, patch, { updatedAt: new Date().toISOString() });
  store.save();
  return enrichRepository(repo);
}

export function deleteRepository(userId: string, repositoryId: string): void {
  const idx = store.data.repositories.findIndex(
    (r) => r.id === repositoryId && r.userId === userId,
  );
  if (idx === -1) {
    throw new AppError(404, 'Repository not found');
  }

  store.data.repositories.splice(idx, 1);
  store.data.monitoredDevelopers = store.data.monitoredDevelopers.filter(
    (d) => d.repositoryId !== repositoryId,
  );
  store.data.monitoredBranches = store.data.monitoredBranches.filter(
    (b) => b.repositoryId !== repositoryId,
  );
  store.data.checkpoints = store.data.checkpoints.filter((c) => c.repositoryId !== repositoryId);
  store.data.activities = store.data.activities.filter((a) => a.repositoryId !== repositoryId);
  store.data.notifications = store.data.notifications.filter(
    (n) => n.repositoryId !== repositoryId,
  );
  store.queueDeletion('repositories', 'id', repositoryId);
  store.save();
}

// --- Monitored Developers ---

export function listDevelopers(userId: string, repositoryId: string): MonitoredDeveloper[] {
  getOwnedRepository(userId, repositoryId);
  return store.data.monitoredDevelopers.filter((d) => d.repositoryId === repositoryId);
}

export async function addDeveloper(
  userId: string,
  repositoryId: string,
  input: { githubUsername: string },
): Promise<MonitoredDeveloper> {
  const repo = getOwnedRepository(userId, repositoryId);
  const username = input.githubUsername.trim();
  if (!username) {
    throw new AppError(400, 'GitHub username is required');
  }

  const duplicate = store.data.monitoredDevelopers.find(
    (d) =>
      d.repositoryId === repositoryId &&
      d.githubUsername.toLowerCase() === username.toLowerCase(),
  );
  if (duplicate) {
    throw new AppError(409, `Developer "${username}" is already monitored for this repository`);
  }

  const token = getDecryptedTokenForRepository(repo);
  const ghUser = await githubClient.getUser(token, username);
  if (!ghUser) {
    throw new AppError(404, `GitHub user "${username}" not found`);
  }

  const dev: MonitoredDeveloper = {
    id: store.generateId(),
    repositoryId,
    githubUsername: ghUser.login,
    avatarUrl: ghUser.avatarUrl,
    isEnabled: true,
    notifyEnabled: true,
    createdAt: new Date().toISOString(),
  };
  store.data.monitoredDevelopers.push(dev);
  store.save();
  return dev;
}

export function updateDeveloper(
  userId: string,
  repositoryId: string,
  developerId: string,
  patch: { isEnabled?: boolean; notifyEnabled?: boolean },
): MonitoredDeveloper {
  getOwnedRepository(userId, repositoryId);
  const dev = store.data.monitoredDevelopers.find(
    (d) => d.id === developerId && d.repositoryId === repositoryId,
  );
  if (!dev) {
    throw new AppError(404, 'Monitored developer not found');
  }
  Object.assign(dev, patch);
  store.save();
  return dev;
}

export function removeDeveloper(
  userId: string,
  repositoryId: string,
  developerId: string,
): void {
  getOwnedRepository(userId, repositoryId);
  const idx = store.data.monitoredDevelopers.findIndex(
    (d) => d.id === developerId && d.repositoryId === repositoryId,
  );
  if (idx === -1) {
    throw new AppError(404, 'Monitored developer not found');
  }
  store.data.monitoredDevelopers.splice(idx, 1);
  store.queueDeletion('monitored_developers', 'id', developerId);
  store.save();
}

// --- Branches ---

export async function listRepoBranches(
  userId: string,
  repositoryId: string,
): Promise<{
  githubBranches: GitHubBranchItem[];
  selectedBranches: string[];
  branchMode: BranchMode;
}> {
  const repo = getOwnedRepository(userId, repositoryId);
  const token = getDecryptedTokenForRepository(repo);
  const githubBranches = await githubClient.listBranches(token, repo.owner, repo.name);
  const selectedBranches = store.data.monitoredBranches
    .filter((b) => b.repositoryId === repositoryId)
    .map((b) => b.branchName);

  return {
    githubBranches,
    selectedBranches,
    branchMode: repo.branchMode,
  };
}

export function updateRepoBranches(
  userId: string,
  repositoryId: string,
  input: { branchMode: BranchMode; branchNames?: string[] },
): RepositoryWithDetails {
  const repo = getOwnedRepository(userId, repositoryId);
  repo.branchMode = input.branchMode;
  repo.updatedAt = new Date().toISOString();

  if (input.branchMode === 'SPECIFIC_BRANCHES') {
    const uniqueNames = Array.from(
      new Set((input.branchNames ?? []).map((b) => b.trim()).filter(Boolean)),
    );
    if (uniqueNames.length === 0) {
      throw new AppError(400, 'Select at least one branch for SPECIFIC_BRANCHES mode');
    }
    store.data.monitoredBranches = store.data.monitoredBranches.filter(
      (b) => b.repositoryId !== repositoryId,
    );
    const now = new Date().toISOString();
    for (const branchName of uniqueNames) {
      store.data.monitoredBranches.push({
        id: store.generateId(),
        repositoryId,
        branchName,
        createdAt: now,
      });
    }
  }

  store.save();
  return enrichRepository(repo);
}
