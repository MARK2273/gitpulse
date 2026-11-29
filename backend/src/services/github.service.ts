import { githubClient, GitHubRepoItem, GitHubUserSearchItem } from '../integrations/github/githubClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { store } from '../repositories/store.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';

export interface PublicGitHubIntegration {
  id: string;
  githubUsername: string;
  displayName: string | null;
  avatarUrl: string | null;
  email: string | null;
  connectedAt: string;
}

function toPublicIntegration(integration: {
  id: string;
  githubUsername: string;
  displayName: string | null;
  avatarUrl: string | null;
  email: string | null;
  connectedAt: string;
}): PublicGitHubIntegration {
  return {
    id: integration.id,
    githubUsername: integration.githubUsername,
    displayName: integration.displayName,
    avatarUrl: integration.avatarUrl,
    email: integration.email,
    connectedAt: integration.connectedAt,
  };
}

export function getDecryptedTokenForUser(userId: string): string {
  const integration = store.data.githubIntegrations.find((g) => g.userId === userId);
  if (!integration) {
    throw new AppError(400, 'GitHub account is not connected', 'GITHUB_NOT_CONNECTED');
  }
  return decryptSecret(integration.encryptedAccessToken);
}

export async function connectGitHubAccount(
  userId: string,
  input: {
    personalAccessToken: string;
    githubUsername?: string;
    displayName?: string;
    email?: string;
  },
): Promise<PublicGitHubIntegration> {
  let profile;
  try {
    profile = await githubClient.validateToken(input.personalAccessToken.trim());
  } catch {
    throw new AppError(401, 'Invalid GitHub Personal Access Token or insufficient permissions', 'INVALID_GITHUB_TOKEN');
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

  const encryptedAccessToken = encryptSecret(input.personalAccessToken.trim());
  const now = new Date().toISOString();
  const existing = store.data.githubIntegrations.find((g) => g.userId === userId);

  if (existing) {
    existing.githubUsername = profile.login;
    existing.displayName = input.displayName?.trim() || profile.name;
    existing.avatarUrl = profile.avatarUrl;
    existing.email = input.email?.trim() || profile.email;
    existing.encryptedAccessToken = encryptedAccessToken;
    existing.updatedAt = now;
    store.save();
    return toPublicIntegration(existing);
  }

  const created = {
    id: store.generateId(),
    userId,
    githubUsername: profile.login,
    displayName: input.displayName?.trim() || profile.name,
    avatarUrl: profile.avatarUrl,
    email: input.email?.trim() || profile.email,
    encryptedAccessToken,
    connectedAt: now,
    updatedAt: now,
  };
  store.data.githubIntegrations.push(created);
  store.save();
  return toPublicIntegration(created);
}

export function getGitHubProfile(userId: string): PublicGitHubIntegration | null {
  const existing = store.data.githubIntegrations.find((g) => g.userId === userId);
  return existing ? toPublicIntegration(existing) : null;
}

export async function getAccessibleGitHubRepositories(userId: string): Promise<GitHubRepoItem[]> {
  const token = getDecryptedTokenForUser(userId);
  try {
    return await githubClient.listAccessibleRepositories(token);
  } catch {
    throw new AppError(502, 'Failed to fetch repositories from GitHub', 'GITHUB_API_ERROR');
  }
}

export async function searchGitHubUsersForUser(
  userId: string,
  query: string,
): Promise<GitHubUserSearchItem[]> {
  const token = getDecryptedTokenForUser(userId);
  return githubClient.searchUsers(token, query);
}

export function disconnectGitHubAccount(userId: string): void {
  const idx = store.data.githubIntegrations.findIndex((g) => g.userId === userId);
  if (idx !== -1) {
    store.data.githubIntegrations.splice(idx, 1);
    store.queueDeletion('github_integrations', 'user_id', userId);
    store.save();
  }
}
