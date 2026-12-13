import { githubClient } from '../integrations/github/githubClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { notifyForActivity } from '../notifications/push.service.js';
import { store } from '../repositories/store.js';
import { Activity, PollingLog, Repository } from '../types/models.js';
import { logger } from '../utils/logger.js';
import { getOrCreateSettings } from '../controllers/settings.controller.js';
import { resolveMonitoredBranchNames } from './checkpoint.service.js';
import { getDecryptedTokenForRepository } from './github.service.js';

export interface SyncResult {
  repositoryId: string;
  repositoryFullName: string;
  status: 'SUCCESS' | 'SKIPPED' | 'FAILED';
  activitiesFound: number;
  errorMessage?: string;
}

export async function syncRepository(
  repositoryId: string,
  triggerType: 'CRON' | 'MANUAL',
): Promise<SyncResult> {
  const repo = store.data.repositories.find((r) => r.id === repositoryId);
  if (!repo) {
    throw new AppError(404, 'Repository not found');
  }

  if (!repo.isMonitoringEnabled) {
    return {
      repositoryId: repo.id,
      repositoryFullName: repo.fullName,
      status: 'SKIPPED',
      activitiesFound: 0,
    };
  }

  const activeCheckpoint = store.data.checkpoints.find(
    (c) => c.repositoryId === repo.id && c.isActive,
  );
  if (!activeCheckpoint) {
    return {
      repositoryId: repo.id,
      repositoryFullName: repo.fullName,
      status: 'SKIPPED',
      activitiesFound: 0,
      errorMessage: 'No active checkpoint configured',
    };
  }

  const lockAcquired = store.acquireRepoLock(repo.id);
  if (!lockAcquired) {
    return {
      repositoryId: repo.id,
      repositoryFullName: repo.fullName,
      status: 'SKIPPED',
      activitiesFound: 0,
      errorMessage: 'Sync already in progress',
    };
  }

  const logEntry: PollingLog = {
    id: store.generateId(),
    userId: repo.userId,
    repositoryId: repo.id,
    repositoryFullName: repo.fullName,
    triggerType,
    startedAt: new Date().toISOString(),
    completedAt: null,
    status: 'RUNNING',
    activitiesFound: 0,
    errorMessage: null,
  };
  store.data.pollingLogs.unshift(logEntry);
  if (store.data.pollingLogs.length > 200) {
    store.data.pollingLogs.length = 200;
  }
  store.save();

  let activitiesFound = 0;

  try {
    const token = getDecryptedTokenForRepository(repo);
    const settings = getOrCreateSettings(repo.userId);

    const enabledDevelopers = store.data.monitoredDevelopers.filter(
      (d) => d.repositoryId === repo.id && d.isEnabled,
    );
    const devMap = new Map(
      enabledDevelopers.map((d) => [d.githubUsername.toLowerCase(), d]),
    );

    if (devMap.size === 0) {
      repo.lastSyncedAt = new Date().toISOString();
      repo.lastSyncStatus = 'SUCCESS';
      repo.lastSyncError = null;
      logEntry.status = 'SUCCESS';
      logEntry.completedAt = repo.lastSyncedAt;
      store.save();
      logger.info(`[POLL] Repository '${repo.fullName}' has no enabled developers; skipped check`, {
        repoId: repo.id,
      });
      return {
        repositoryId: repo.id,
        repositoryFullName: repo.fullName,
        status: 'SUCCESS',
        activitiesFound: 0,
      };
    }

    // 1. Commit Detection
    if (settings.monitorCommits) {
      const ghBranches = await githubClient.listBranches(token, repo.owner, repo.name);
      const targetBranches = resolveMonitoredBranchNames(
        repo,
        ghBranches.map((b) => b.name),
      );
      const ghBranchMap = new Map(ghBranches.map((b) => [b.name, b]));
      const cpBranchMap = new Map(
        activeCheckpoint.branches.map((b) => [b.branchName, b]),
      );

      for (const branchName of targetBranches) {
        // Guard: abort if checkpoint was replaced or cleared mid-poll
        const stillActive = store.data.checkpoints.find(
          (c) => c.id === activeCheckpoint.id && c.isActive,
        );
        if (!stillActive) break;

        const ghBranch = ghBranchMap.get(branchName);
        if (!ghBranch) continue;

        const cpBranch = cpBranchMap.get(branchName);
        if (cpBranch && cpBranch.latestCommitSha === ghBranch.commitSha) {
          // Branch HEAD has not moved since checkpoint
          continue;
        }

        const commits = await githubClient.listCommitsSinceCheckpoint(
          token,
          repo.owner,
          repo.name,
          branchName,
          cpBranch?.latestCommitSha ?? null,
          activeCheckpoint.createdAt,
        );

        // Process oldest -> newest
        for (const commit of commits.reverse()) {
          const authorMatch = commit.authorLogin
            ? devMap.get(commit.authorLogin.toLowerCase())
            : undefined;
          const committerMatch = commit.committerLogin
            ? devMap.get(commit.committerLogin.toLowerCase())
            : undefined;

          const matchedDev = authorMatch ?? committerMatch;
          if (!matchedDev) continue;

          const inserted = store.insertActivityIfUnique({
            repositoryId: repo.id,
            checkpointId: activeCheckpoint.id,
            type: 'COMMIT',
            externalId: commit.sha,
            commitSha: commit.sha,
            prNumber: null,
            prState: null,
            prHeadSha: null,
            developerUsername: matchedDev.githubUsername,
            developerAvatarUrl: commit.authorAvatarUrl ?? matchedDev.avatarUrl,
            title: commit.message.split('\n')[0],
            description: commit.message,
            branchName,
            targetBranch: null,
            githubUrl: commit.htmlUrl,
            occurredAt: commit.occurredAt,
          });

          if (inserted) {
            activitiesFound += 1;
            logger.info(
              `[ACTIVITY] New commit by ${matchedDev.githubUsername} on ${branchName}: ${commit.sha.slice(0, 7)}`,
              {
                repo: repo.fullName,
                developer: matchedDev.githubUsername,
                branch: branchName,
                sha: commit.sha,
                title: commit.message.split('\n')[0],
              },
            );
            await notifyForActivity(repo, matchedDev, inserted);
          }
        }
      }
    }

    // 2. Pull Request Detection
    if (settings.monitorNewPrs || settings.monitorPrUpdates) {
      const stillActive = store.data.checkpoints.find(
        (c) => c.id === activeCheckpoint.id && c.isActive,
      );
      if (stillActive) {
        const prResult = await githubClient.listPullRequests(
          token,
          repo.owner,
          repo.name,
          repo.pullsEtag,
        );

        if (!prResult.notModified) {
          repo.pullsEtag = prResult.etag;
          const cpTime = new Date(activeCheckpoint.createdAt).getTime();

          for (const pr of prResult.pulls) {
            const matchedDev = pr.authorLogin
              ? devMap.get(pr.authorLogin.toLowerCase())
              : undefined;
            if (!matchedDev) continue;

            const createdTime = new Date(pr.createdAt).getTime();
            const updatedTime = new Date(pr.updatedAt).getTime();

            // Newly created PR after checkpoint
            if (settings.monitorNewPrs && createdTime > cpTime) {
              const inserted = store.insertActivityIfUnique({
                repositoryId: repo.id,
                checkpointId: activeCheckpoint.id,
                type: 'PR_CREATED',
                externalId: String(pr.number),
                commitSha: null,
                prNumber: pr.number,
                prState: pr.mergedAt ? 'merged' : pr.state,
                prHeadSha: pr.headSha,
                developerUsername: matchedDev.githubUsername,
                developerAvatarUrl: pr.authorAvatarUrl ?? matchedDev.avatarUrl,
                title: pr.title,
                description: pr.body,
                branchName: pr.headRef,
                targetBranch: pr.baseRef,
                githubUrl: pr.htmlUrl,
                occurredAt: pr.createdAt,
              });

              if (inserted) {
                activitiesFound += 1;
                logger.info(
                  `[ACTIVITY] New PR #${pr.number} by ${matchedDev.githubUsername}: ${pr.title}`,
                  {
                    repo: repo.fullName,
                    developer: matchedDev.githubUsername,
                    prNumber: pr.number,
                    title: pr.title,
                  },
                );
                await notifyForActivity(repo, matchedDev, inserted);
              }
            }

            // Optional PR updates (merged, closed, new commits pushed to PR)
            if (settings.monitorPrUpdates && updatedTime > cpTime) {
              if (pr.mergedAt && new Date(pr.mergedAt).getTime() > cpTime) {
                const inserted = store.insertActivityIfUnique({
                  repositoryId: repo.id,
                  checkpointId: activeCheckpoint.id,
                  type: 'PR_MERGED',
                  externalId: `${pr.number}:merged`,
                  commitSha: null,
                  prNumber: pr.number,
                  prState: 'merged',
                  prHeadSha: pr.headSha,
                  developerUsername: matchedDev.githubUsername,
                  developerAvatarUrl: pr.authorAvatarUrl ?? matchedDev.avatarUrl,
                  title: pr.title,
                  description: pr.body,
                  branchName: pr.headRef,
                  targetBranch: pr.baseRef,
                  githubUrl: pr.htmlUrl,
                  occurredAt: pr.mergedAt,
                });
                if (inserted) {
                  activitiesFound += 1;
                  await notifyForActivity(repo, matchedDev, inserted);
                }
              } else if (pr.state === 'closed' && !pr.mergedAt) {
                const inserted = store.insertActivityIfUnique({
                  repositoryId: repo.id,
                  checkpointId: activeCheckpoint.id,
                  type: 'PR_CLOSED',
                  externalId: `${pr.number}:closed`,
                  commitSha: null,
                  prNumber: pr.number,
                  prState: 'closed',
                  prHeadSha: pr.headSha,
                  developerUsername: matchedDev.githubUsername,
                  developerAvatarUrl: pr.authorAvatarUrl ?? matchedDev.avatarUrl,
                  title: pr.title,
                  description: pr.body,
                  branchName: pr.headRef,
                  targetBranch: pr.baseRef,
                  githubUrl: pr.htmlUrl,
                  occurredAt: pr.updatedAt,
                });
                if (inserted) {
                  activitiesFound += 1;
                  await notifyForActivity(repo, matchedDev, inserted);
                }
              } else if (pr.state === 'open') {
                // Track new commits pushed to an existing open PR via headSha
                const existingPrActivities = store.data.activities.filter(
                  (a: Activity) =>
                    a.repositoryId === repo.id &&
                    a.prNumber === pr.number &&
                    a.prHeadSha !== null,
                );
                const knownHeads = new Set(existingPrActivities.map((a) => a.prHeadSha));
                if (existingPrActivities.length > 0 && !knownHeads.has(pr.headSha)) {
                  const inserted = store.insertActivityIfUnique({
                    repositoryId: repo.id,
                    checkpointId: activeCheckpoint.id,
                    type: 'PR_COMMITS_ADDED',
                    externalId: `${pr.number}:head:${pr.headSha}`,
                    commitSha: pr.headSha,
                    prNumber: pr.number,
                    prState: 'open',
                    prHeadSha: pr.headSha,
                    developerUsername: matchedDev.githubUsername,
                    developerAvatarUrl: pr.authorAvatarUrl ?? matchedDev.avatarUrl,
                    title: pr.title,
                    description: pr.body,
                    branchName: pr.headRef,
                    targetBranch: pr.baseRef,
                    githubUrl: pr.htmlUrl,
                    occurredAt: pr.updatedAt,
                  });
                  if (inserted) {
                    activitiesFound += 1;
                    await notifyForActivity(repo, matchedDev, inserted);
                  }
                }
              }
            }
          }
        }
      }
    }

    const completedAt = new Date().toISOString();
    repo.lastSyncedAt = completedAt;
    repo.lastSyncStatus = 'SUCCESS';
    repo.lastSyncError = null;
    repo.updatedAt = completedAt;

    logEntry.status = 'SUCCESS';
    logEntry.completedAt = completedAt;
    logEntry.activitiesFound = activitiesFound;
    store.save();

    logger.info(
      `[POLL FINISHED] Polled '${repo.fullName}' successfully (${activitiesFound} activities found)`,
      {
        repositoryId: repo.id,
        fullName: repo.fullName,
        triggerType,
        activitiesFound,
      },
    );

    return {
      repositoryId: repo.id,
      repositoryFullName: repo.fullName,
      status: 'SUCCESS',
      activitiesFound,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Polling failed';
    const completedAt = new Date().toISOString();
    repo.lastSyncStatus = 'FAILED';
    repo.lastSyncError = message;
    repo.updatedAt = completedAt;

    logEntry.status = 'FAILED';
    logEntry.completedAt = completedAt;
    logEntry.errorMessage = message;
    store.save();

    logger.error('Repository sync failed', {
      repositoryId: repo.id,
      fullName: repo.fullName,
      error: message,
    });

    return {
      repositoryId: repo.id,
      repositoryFullName: repo.fullName,
      status: 'FAILED',
      activitiesFound,
      errorMessage: message,
    };
  } finally {
    store.releaseRepoLock(repo.id);
  }
}

export async function runScheduledPollingCycle(): Promise<SyncResult[]> {
  const activeRepos: Repository[] = store.data.repositories.filter((repo) => {
    if (!repo.isMonitoringEnabled) return false;
    const settings = getOrCreateSettings(repo.userId);
    return settings.autoPollingEnabled;
  });

  const results: SyncResult[] = [];
  for (const repo of activeRepos) {
    try {
      const result = await syncRepository(repo.id, 'CRON');
      results.push(result);
    } catch (err) {
      results.push({
        repositoryId: repo.id,
        repositoryFullName: repo.fullName,
        status: 'FAILED',
        activitiesFound: 0,
        errorMessage: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  }
  return results;
}
