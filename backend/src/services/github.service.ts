import {
  githubClient,
  GitHubRepoItem,
  GitHubUserSearchItem,
} from '../integrations/github/githubClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { store } from '../repositories/store.js';
import { GitHubIntegration, Repository } from '../types/models.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';

export interface PublicGitHubIntegration {
  id: string;
  label: string | null;
  githubUsername: string;
  displayName: string | null;
  avatarUrl: string | null;
  email: string | null;
  isDefault: boolean;
  connectedAt: string;
  updatedAt: string;
}

export interface AccessibleRepoWithAccount extends GitHubRepoItem {
  integrationId: string;
  integrationLabel: string | null;
  integrationUsername: string;
}

function toPublicIntegration(integration: GitHubIntegration): PublicGitHubIntegration {
  return {
    id: integration.id,
    label: integration.label ?? null,
    githubUsername: integration.githubUsername,
    displayName: integration.displayName,
    avatarUrl: integration.avatarUrl,
    email: integration.email,
    isDefault: Boolean(integration.isDefault),
    connectedAt: integration.connectedAt,
    updatedAt: integration.updatedAt,
  };
}

export function getUserIntegrationsSorted(userId: string): GitHubIntegration[] {
  return store.data.githubIntegrations
    .filter((g) => g.userId === userId)
    .sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return new Date(a.connectedAt).getTime() - new Date(b.connectedAt).getTime();
    });
}

export function listGitHubAccounts(userId: string): PublicGitHubIntegration[] {
  return getUserIntegrationsSorted(userId).map(toPublicIntegration);
}

export function getGitHubIntegrationForUser(
  userId: string,
  integrationId?: string | null,
): GitHubIntegration {
  const userIntegrations = getUserIntegrationsSorted(userId);
  if (userIntegrations.length === 0) {
    throw new AppError(400, 'GitHub account is not connected', 'GITHUB_NOT_CONNECTED');
  }

  if (integrationId) {
    const exact = userIntegrations.find((g) => g.id === integrationId);
    if (!exact) {
      throw new AppError(
        404,
        'Selected GitHub token was not found or has been disconnected',
        'GITHUB_ACCOUNT_NOT_FOUND',
      );
    }
    return exact;
  }

  return userIntegrations[0];
}

export function getDecryptedTokenForUser(
  userId: string,
  integrationId?: string | null,
): string {
  const integration = getGitHubIntegrationForUser(userId, integrationId);
  return decryptSecret(integration.encryptedAccessToken);
}

export function getDecryptedTokenForRepository(repo: Repository): string {
  if (repo.githubIntegrationId) {
    const specific = store.data.githubIntegrations.find(
      (g) => g.id === repo.githubIntegrationId && g.userId === repo.userId,
    );
    if (specific) {
      return decryptSecret(specific.encryptedAccessToken);
    }
  }
  return getDecryptedTokenForUser(repo.userId);
}

export async function connectGitHubAccount(
  userId: string,
  input: {
    personalAccessToken: string;
    label?: string;
    githubUsername?: string;
    displayName?: string;
    email?: string;
    isDefault?: boolean;
  },
): Promise<PublicGitHubIntegration> {
  const trimmedToken = input.personalAccessToken.trim();
  let profile;
  try {
    profile = await githubClient.validateToken(trimmedToken);
  } catch {
    throw new AppError(
      401,
      'Invalid GitHub Personal Access Token or insufficient permissions',
      'INVALID_GITHUB_TOKEN',
    );
  }

  if (
    input.githubUsername &&
    input.githubUsername.trim().toLowerCase() !== profile.login.toLowerCase()
  ) {
    throw new AppError(
      400,
      `Token belongs to GitHub user "${profile.login}", not "${input.githubUsername.trim()}"`,
      'GITHUB_USERNAME_MISMATCH',
    );
  }

  const existingAccounts = store.data.githubIntegrations.filter((g) => g.userId === userId);
  const shouldMakeDefault = existingAccounts.length === 0 || Boolean(input.isDefault);

  if (shouldMakeDefault) {
    for (const acc of existingAccounts) {
      acc.isDefault = false;
    }
  }

  const encryptedAccessToken = encryptSecret(trimmedToken);
  const now = new Date().toISOString();
  const created: GitHubIntegration = {
    id: store.generateId(),
    userId,
    label: input.label?.trim() || null,
    githubUsername: profile.login,
    displayName: input.displayName?.trim() || profile.name,
    avatarUrl: profile.avatarUrl,
    email: input.email?.trim() || profile.email,
    encryptedAccessToken,
    isDefault: shouldMakeDefault,
    connectedAt: now,
    updatedAt: now,
  };

  store.data.githubIntegrations.push(created);

  // If this is the first connected account, bind any unlinked repos owned by this user
  if (existingAccounts.length === 0) {
    for (const repo of store.data.repositories) {
      if (repo.userId === userId && !repo.githubIntegrationId) {
        repo.githubIntegrationId = created.id;
      }
    }
  }

  store.save();
  return toPublicIntegration(created);
}

export async function updateGitHubAccount(
  userId: string,
  integrationId: string,
  patch: {
    label?: string | null;
    displayName?: string | null;
    email?: string | null;
    personalAccessToken?: string;
    isDefault?: boolean;
  },
): Promise<PublicGitHubIntegration> {
  const existing = store.data.githubIntegrations.find(
    (g) => g.id === integrationId && g.userId === userId,
  );
  if (!existing) {
    throw new AppError(404, 'GitHub token not found', 'GITHUB_ACCOUNT_NOT_FOUND');
  }

  if (patch.personalAccessToken) {
    const trimmedToken = patch.personalAccessToken.trim();
    let profile;
    try {
      profile = await githubClient.validateToken(trimmedToken);
    } catch {
      throw new AppError(
        401,
        'Invalid GitHub Personal Access Token or insufficient permissions',
        'INVALID_GITHUB_TOKEN',
      );
    }
    existing.githubUsername = profile.login;
    existing.avatarUrl = profile.avatarUrl;
    existing.encryptedAccessToken = encryptSecret(trimmedToken);
    if (patch.displayName === undefined && !existing.displayName) {
      existing.displayName = profile.name;
    }
    if (patch.email === undefined && !existing.email) {
      existing.email = profile.email;
    }
  }

  if (patch.label !== undefined) {
    existing.label = patch.label?.trim() || null;
  }
  if (patch.displayName !== undefined) {
    existing.displayName = patch.displayName?.trim() || null;
  }
  if (patch.email !== undefined) {
    existing.email = patch.email?.trim() || null;
  }

  if (patch.isDefault) {
    for (const acc of store.data.githubIntegrations) {
      if (acc.userId === userId) {
        acc.isDefault = acc.id === integrationId;
      }
    }
  }

  existing.updatedAt = new Date().toISOString();
  store.save();
  return toPublicIntegration(existing);
}

export function getGitHubProfile(
  userId: string,
  integrationId?: string,
): PublicGitHubIntegration | null {
  const list = getUserIntegrationsSorted(userId);
  if (list.length === 0) return null;
  if (integrationId) {
    const found = list.find((g) => g.id === integrationId);
    return found ? toPublicIntegration(found) : null;
  }
  return toPublicIntegration(list[0]);
}

export async function getAccessibleGitHubRepositories(
  userId: string,
  integrationId?: string,
): Promise<AccessibleRepoWithAccount[]> {
  const accounts = integrationId
    ? [getGitHubIntegrationForUser(userId, integrationId)]
    : getUserIntegrationsSorted(userId);

  if (accounts.length === 0) {
    throw new AppError(400, 'GitHub account is not connected', 'GITHUB_NOT_CONNECTED');
  }

  const results = await Promise.allSettled(
    accounts.map(async (acc) => {
      const token = decryptSecret(acc.encryptedAccessToken);
      const repos = await githubClient.listAccessibleRepositories(token);
      return repos.map((repo) => ({
        ...repo,
        integrationId: acc.id,
        integrationLabel: acc.label,
        integrationUsername: acc.githubUsername,
      }));
    }),
  );

  const succeeded = results.filter(
    (r): r is PromiseFulfilledResult<AccessibleRepoWithAccount[]> => r.status === 'fulfilled',
  );

  if (succeeded.length === 0) {
    throw new AppError(502, 'Failed to fetch repositories from GitHub', 'GITHUB_API_ERROR');
  }

  const seenRepoIds = new Set<number>();
  const combined: AccessibleRepoWithAccount[] = [];
  for (const res of succeeded) {
    for (const item of res.value) {
      if (!seenRepoIds.has(item.id)) {
        seenRepoIds.add(item.id);
        combined.push(item);
      }
    }
  }

  return combined;
}

export async function searchGitHubUsersForUser(
  userId: string,
  query: string,
  options?: { integrationId?: string; repositoryId?: string },
): Promise<GitHubUserSearchItem[]> {
  let token: string;
  if (options?.repositoryId) {
    const repo = store.data.repositories.find(
      (r) => r.id === options.repositoryId && r.userId === userId,
    );
    token = repo
      ? getDecryptedTokenForRepository(repo)
      : getDecryptedTokenForUser(userId, options.integrationId);
  } else {
    token = getDecryptedTokenForUser(userId, options?.integrationId);
  }

  return githubClient.searchUsers(token, query);
}

export function disconnectGitHubAccount(userId: string, integrationId?: string): void {
  if (integrationId) {
    const idx = store.data.githubIntegrations.findIndex(
      (g) => g.id === integrationId && g.userId === userId,
    );
    if (idx === -1) {
      throw new AppError(404, 'GitHub token not found', 'GITHUB_ACCOUNT_NOT_FOUND');
    }
    const [removed] = store.data.githubIntegrations.splice(idx, 1);
    store.queueDeletion('github_integrations', 'id', removed.id);

    for (const repo of store.data.repositories) {
      if (repo.userId === userId && repo.githubIntegrationId === removed.id) {
        repo.githubIntegrationId = null;
        repo.updatedAt = new Date().toISOString();
      }
    }

    if (removed.isDefault) {
      const remaining = getUserIntegrationsSorted(userId);
      if (remaining.length > 0) {
        remaining[0].isDefault = true;
      }
    }

    store.save();
    return;
  }

  const hadAny = store.data.githubIntegrations.some((g) => g.userId === userId);
  if (hadAny) {
    store.data.githubIntegrations = store.data.githubIntegrations.filter(
      (g) => g.userId !== userId,
    );
    for (const repo of store.data.repositories) {
      if (repo.userId === userId) {
        repo.githubIntegrationId = null;
        repo.updatedAt = new Date().toISOString();
      }
    }
    store.queueDeletion('github_integrations', 'user_id', userId);
    store.save();
  }
}
