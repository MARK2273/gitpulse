import { Octokit } from '@octokit/rest';
import { logger } from '../../utils/logger.js';

export interface GitHubProfile {
  login: string;
  name: string | null;
  avatarUrl: string;
  email: string | null;
}

export interface GitHubRepoItem {
  id: number;
  owner: string;
  name: string;
  fullName: string;
  htmlUrl: string;
  defaultBranch: string;
  private: boolean;
  description: string | null;
  updatedAt: string | null;
}

export interface GitHubBranchItem {
  name: string;
  commitSha: string;
}

export interface GitHubUserSearchItem {
  login: string;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GitHubCommitItem {
  sha: string;
  message: string;
  authorLogin: string | null;
  committerLogin: string | null;
  authorAvatarUrl: string | null;
  occurredAt: string;
  htmlUrl: string;
}

export interface GitHubPullItem {
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  mergedAt: string | null;
  createdAt: string;
  updatedAt: string;
  authorLogin: string | null;
  authorAvatarUrl: string | null;
  headRef: string;
  headSha: string;
  baseRef: string;
  htmlUrl: string;
}

export function createOctokit(token: string): Octokit {
  return new Octokit({
    auth: token,
    userAgent: 'GitPulse/1.0.0',
  });
}

function getStatusCode(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    return Number((err as { status: unknown }).status);
  }
  return undefined;
}

function getRetryAfterMs(err: unknown): number | null {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { headers?: Record<string, string> } }).response;
    const retryAfter = resp?.headers?.['retry-after'];
    if (retryAfter) {
      const seconds = Number(retryAfter);
      if (!Number.isNaN(seconds)) return seconds * 1000;
    }
    const remaining = resp?.headers?.['x-ratelimit-remaining'];
    const reset = resp?.headers?.['x-ratelimit-reset'];
    if (remaining === '0' && reset) {
      const resetMs = Number(reset) * 1000 - Date.now();
      if (resetMs > 0 && resetMs < 120_000) return resetMs;
    }
  }
  return null;
}

export async function withGitHubRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
  baseDelayMs = 1000,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      attempt += 1;
      const status = getStatusCode(err);
      const isRateLimit = status === 429 || (status === 403 && getRetryAfterMs(err) !== null);
      const isTransient = status !== undefined && status >= 500 && status < 600;

      if (attempt > maxRetries || (!isRateLimit && !isTransient)) {
        throw err;
      }

      const retryAfterMs = getRetryAfterMs(err);
      const delayMs = retryAfterMs ?? baseDelayMs * Math.pow(2, attempt - 1);
      logger.warn('GitHub API transient error/rate limit, retrying', {
        attempt,
        status,
        delayMs,
      });
      await new Promise((resolve) => setTimeout(resolve, Math.min(delayMs, 30_000)));
    }
  }
}

export const githubClient = {
  async validateToken(token: string): Promise<GitHubProfile> {
    const octokit = createOctokit(token);
    const { data } = await withGitHubRetry(() => octokit.rest.users.getAuthenticated());
    let email = data.email ?? null;

    if (!email) {
      try {
        const emailsResp = await octokit.rest.users.listEmailsForAuthenticatedUser();
        const primary = emailsResp.data.find((e) => e.primary) ?? emailsResp.data[0];
        email = primary?.email ?? null;
      } catch {
        // Fine-grained PATs may not have user:email scope; that's completely fine.
      }
    }

    return {
      login: data.login,
      name: data.name ?? null,
      avatarUrl: data.avatar_url,
      email,
    };
  },

  async listAccessibleRepositories(token: string): Promise<GitHubRepoItem[]> {
    const octokit = createOctokit(token);
    const repos = await withGitHubRetry(() =>
      octokit.paginate(octokit.rest.repos.listForAuthenticatedUser, {
        per_page: 100,
        sort: 'updated',
        direction: 'desc',
      }),
    );

    return repos.map((r) => ({
      id: r.id,
      owner: r.owner.login,
      name: r.name,
      fullName: r.full_name,
      htmlUrl: r.html_url,
      defaultBranch: r.default_branch,
      private: r.private,
      description: r.description ?? null,
      updatedAt: r.updated_at ?? null,
    }));
  },

  async getRepository(token: string, owner: string, repo: string): Promise<GitHubRepoItem> {
    const octokit = createOctokit(token);
    const { data } = await withGitHubRetry(() => octokit.rest.repos.get({ owner, repo }));
    return {
      id: data.id,
      owner: data.owner.login,
      name: data.name,
      fullName: data.full_name,
      htmlUrl: data.html_url,
      defaultBranch: data.default_branch,
      private: data.private,
      description: data.description ?? null,
      updatedAt: data.updated_at ?? null,
    };
  },

  async searchUsers(token: string, query: string): Promise<GitHubUserSearchItem[]> {
    const octokit = createOctokit(token);
    const trimmed = query.trim();
    if (!trimmed) return [];

    const { data } = await withGitHubRetry(() =>
      octokit.rest.search.users({ q: trimmed, per_page: 12 }),
    );
    return data.items.map((u) => ({
      login: u.login,
      avatarUrl: u.avatar_url,
      htmlUrl: u.html_url,
    }));
  },

  async getUser(token: string, username: string): Promise<GitHubUserSearchItem | null> {
    const octokit = createOctokit(token);
    try {
      const { data } = await withGitHubRetry(() =>
        octokit.rest.users.getByUsername({ username: username.trim() }),
      );
      return {
        login: data.login,
        avatarUrl: data.avatar_url,
        htmlUrl: data.html_url,
      };
    } catch (err) {
      if (getStatusCode(err) === 404) return null;
      throw err;
    }
  },

  async listBranches(token: string, owner: string, repo: string): Promise<GitHubBranchItem[]> {
    const octokit = createOctokit(token);
    const branches = await withGitHubRetry(() =>
      octokit.paginate(octokit.rest.repos.listBranches, {
        owner,
        repo,
        per_page: 100,
      }),
    );

    return branches.map((b) => ({
      name: b.name,
      commitSha: b.commit.sha,
    }));
  },

  async listCommitsSinceCheckpoint(
    token: string,
    owner: string,
    repo: string,
    branch: string,
    checkpointSha: string | null,
    sinceIso: string,
  ): Promise<GitHubCommitItem[]> {
    const octokit = createOctokit(token);
    const collected: GitHubCommitItem[] = [];
    let page = 1;
    let reachedBaseline = false;

    // Subtract 5 minutes from sinceIso as a safety buffer against clock skew;
    // the exact SHA check below guarantees we stop at the exact checkpoint commit.
    const safeSince = new Date(new Date(sinceIso).getTime() - 5 * 60 * 1000).toISOString();

    while (!reachedBaseline) {
      const { data } = await withGitHubRetry(() =>
        octokit.rest.repos.listCommits({
          owner,
          repo,
          sha: branch,
          since: checkpointSha ? undefined : safeSince,
          per_page: 100,
          page,
        }),
      );

      if (data.length === 0) break;

      for (const c of data) {
        if (checkpointSha && c.sha === checkpointSha) {
          reachedBaseline = true;
          break;
        }
        const occurredAt =
          c.commit.author?.date ?? c.commit.committer?.date ?? new Date().toISOString();

        // If we don't have a branch baseline SHA (e.g. brand-new branch created after checkpoint),
        // stop once commit timestamps precede the checkpoint time.
        if (!checkpointSha && new Date(occurredAt).getTime() < new Date(sinceIso).getTime()) {
          reachedBaseline = true;
          break;
        }

        collected.push({
          sha: c.sha,
          message: c.commit.message,
          authorLogin: c.author?.login ?? null,
          committerLogin: c.committer?.login ?? null,
          authorAvatarUrl: c.author?.avatar_url ?? c.committer?.avatar_url ?? null,
          occurredAt,
          htmlUrl: c.html_url,
        });
      }

      if (data.length < 100 || page >= 10) break;
      page += 1;
    }

    return collected;
  },

  async listPullRequests(
    token: string,
    owner: string,
    repo: string,
    etag?: string | null,
  ): Promise<{ notModified: boolean; etag: string | null; pulls: GitHubPullItem[] }> {
    const octokit = createOctokit(token);

    try {
      const firstResponse = await withGitHubRetry(() =>
        octokit.rest.pulls.list({
          owner,
          repo,
          state: 'all',
          sort: 'updated',
          direction: 'desc',
          per_page: 100,
          page: 1,
          headers: etag ? { 'If-None-Match': etag } : undefined,
        }),
      );

      const newEtag = firstResponse.headers.etag ?? null;
      const allPulls = [...firstResponse.data];

      let page = 2;
      while (firstResponse.data.length === 100 && page <= 5) {
        const nextResp = await withGitHubRetry(() =>
          octokit.rest.pulls.list({
            owner,
            repo,
            state: 'all',
            sort: 'updated',
            direction: 'desc',
            per_page: 100,
            page,
          }),
        );
        allPulls.push(...nextResp.data);
        if (nextResp.data.length < 100) break;
        page += 1;
      }

      return {
        notModified: false,
        etag: newEtag,
        pulls: allPulls.map((pr) => ({
          number: pr.number,
          title: pr.title,
          body: pr.body ?? null,
          state: pr.state === 'closed' ? 'closed' : 'open',
          mergedAt: pr.merged_at ?? null,
          createdAt: pr.created_at,
          updatedAt: pr.updated_at,
          authorLogin: pr.user?.login ?? null,
          authorAvatarUrl: pr.user?.avatar_url ?? null,
          headRef: pr.head.ref,
          headSha: pr.head.sha,
          baseRef: pr.base.ref,
          htmlUrl: pr.html_url,
        })),
      };
    } catch (err) {
      if (getStatusCode(err) === 304) {
        return { notModified: true, etag: etag ?? null, pulls: [] };
      }
      throw err;
    }
  },
};
