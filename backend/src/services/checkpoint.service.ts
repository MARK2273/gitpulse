import { githubClient } from '../integrations/github/githubClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { store } from '../repositories/store.js';
import { Checkpoint, CheckpointBranch, Repository } from '../types/models.js';
import { getDecryptedTokenForRepository } from './github.service.js';
import { getOwnedRepository } from './repository.service.js';

export function resolveMonitoredBranchNames(
  repo: Repository,
  allGitHubBranchNames: string[],
): string[] {
  if (repo.branchMode === 'DEFAULT_ONLY') {
    return allGitHubBranchNames.includes(repo.defaultBranch)
      ? [repo.defaultBranch]
      : allGitHubBranchNames.slice(0, 1);
  }
  if (repo.branchMode === 'ALL_BRANCHES') {
    return allGitHubBranchNames;
  }
  const configured = store.data.monitoredBranches
    .filter((b) => b.repositoryId === repo.id)
    .map((b) => b.branchName);
  const existingSet = new Set(allGitHubBranchNames);
  const valid = configured.filter((name) => existingSet.has(name));
  return valid.length > 0 ? valid : [repo.defaultBranch];
}

export async function setCheckpoint(userId: string, repositoryId: string): Promise<Checkpoint> {
  const repo = getOwnedRepository(userId, repositoryId);
  const token = getDecryptedTokenForRepository(repo);

  const ghBranches = await githubClient.listBranches(token, repo.owner, repo.name);
  const branchShaMap = new Map(ghBranches.map((b) => [b.name, b.commitSha]));
  const targetBranches = resolveMonitoredBranchNames(
    repo,
    ghBranches.map((b) => b.name),
  );

  // Deactivate any currently active checkpoint while keeping full historical records
  const now = new Date().toISOString();
  for (const cp of store.data.checkpoints) {
    if (cp.repositoryId === repo.id && cp.isActive) {
      cp.isActive = false;
    }
  }

  const checkpointId = store.generateId();
  const branches: CheckpointBranch[] = targetBranches.map((branchName) => ({
    id: store.generateId(),
    checkpointId,
    branchName,
    latestCommitSha: branchShaMap.get(branchName) ?? '',
  }));

  const checkpoint: Checkpoint = {
    id: checkpointId,
    repositoryId: repo.id,
    branchMode: repo.branchMode,
    isActive: true,
    createdAt: now,
    clearedAt: null,
    branches,
  };

  store.data.checkpoints.push(checkpoint);
  // Reset PR ETag so the next sync evaluates PRs cleanly against the new checkpoint
  repo.pullsEtag = null;
  repo.updatedAt = now;
  store.save();

  return checkpoint;
}

export function getActiveCheckpoint(userId: string, repositoryId: string): Checkpoint | null {
  getOwnedRepository(userId, repositoryId);
  return store.data.checkpoints.find((c) => c.repositoryId === repositoryId && c.isActive) ?? null;
}

export function listCheckpoints(userId: string, repositoryId: string): Checkpoint[] {
  getOwnedRepository(userId, repositoryId);
  return store.data.checkpoints
    .filter((c) => c.repositoryId === repositoryId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function restoreCheckpoint(
  userId: string,
  repositoryId: string,
  checkpointId: string,
): Checkpoint {
  const repo = getOwnedRepository(userId, repositoryId);
  const target = store.data.checkpoints.find(
    (c) => c.id === checkpointId && c.repositoryId === repositoryId,
  );
  if (!target) {
    throw new AppError(404, 'Checkpoint not found');
  }

  for (const cp of store.data.checkpoints) {
    if (cp.repositoryId === repositoryId) {
      cp.isActive = cp.id === checkpointId;
    }
  }

  target.clearedAt = null;
  repo.branchMode = target.branchMode;
  repo.pullsEtag = null;
  repo.updatedAt = new Date().toISOString();
  store.save();
  return target;
}

export function clearCheckpoint(userId: string, repositoryId: string): void {
  const repo = getOwnedRepository(userId, repositoryId);
  const now = new Date().toISOString();
  for (const cp of store.data.checkpoints) {
    if (cp.repositoryId === repositoryId && cp.isActive) {
      cp.isActive = false;
      cp.clearedAt = now;
    }
  }
  repo.updatedAt = now;
  store.save();
}
