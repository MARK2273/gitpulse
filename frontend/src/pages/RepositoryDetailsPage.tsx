import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ExternalLink,
  Flag,
  GitCommitHorizontal,
  GitPullRequest,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { invalidateRepositoryQueries } from '../api/invalidations';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Button } from '../components/ui/Button';
import { EmptyState, NoticeBanner, SkeletonList } from '../components/ui/Feedback';
import { Input } from '../components/ui/Input';
import { Panel, SectionHeader } from '../components/ui/Panel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Switch } from '../components/ui/Switch';
import {
  Activity,
  BranchMode,
  Checkpoint,
  GitHubUserOption,
  MonitoringStatus,
  Repository,
} from '../types';
import { formatDateTime, formatRelativeTime, useTimeTick } from '../utils/time';

export function RepositoryDetailsPage() {
  useTimeTick(15000);
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const [devInput, setDevInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [devError, setDevError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'warn' | 'error';
    message: string;
  } | null>(null);
  const [confirmReplaceCp, setConfirmReplaceCp] = useState(false);
  const [confirmClearCp, setConfirmClearCp] = useState(false);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [branchMode, setBranchMode] = useState<BranchMode>('DEFAULT_ONLY');

  const { data: repoData, isLoading } = useQuery({
    queryKey: ['repository', id],
    queryFn: () => apiRequest<{ repository: Repository }>(`/repositories/${id}`),
    enabled: Boolean(id),
  });

  const { data: checkpointsData } = useQuery({
    queryKey: ['repository', id, 'checkpoints'],
    queryFn: () => apiRequest<{ checkpoints: Checkpoint[] }>(`/repositories/${id}/checkpoints`),
    enabled: Boolean(id),
  });

  const { data: branchesData } = useQuery({
    queryKey: ['repository', id, 'branches'],
    queryFn: () =>
      apiRequest<{
        githubBranches: { name: string; commitSha: string }[];
        selectedBranches: string[];
        branchMode: BranchMode;
      }>(`/repositories/${id}/branches`),
    enabled: Boolean(id),
  });

  const { data: activitiesData } = useQuery({
    queryKey: ['repository', id, 'activities'],
    queryFn: () => apiRequest<{ activities: Activity[] }>(`/repositories/${id}/activities`),
    enabled: Boolean(id),
  });

  const { data: userSearchData } = useQuery({
    queryKey: ['github', 'users', searchQuery],
    queryFn: () =>
      apiRequest<{ users: GitHubUserOption[] }>(
        `/github/users/search?q=${encodeURIComponent(searchQuery)}`,
      ),
    enabled: searchQuery.trim().length >= 2,
  });

  useEffect(() => {
    if (branchesData) {
      setBranchMode(branchesData.branchMode);
      setSelectedBranches(branchesData.selectedBranches);
    }
  }, [branchesData]);

  const invalidateAll = () => invalidateRepositoryQueries(queryClient, id);

  const setCheckpointMutation = useMutation({
    mutationFn: () => apiRequest(`/repositories/${id}/checkpoint`, { method: 'POST' }),
    onSuccess: async () => {
      setConfirmReplaceCp(false);
      await invalidateAll();
      setFeedback({ tone: 'ok', message: 'Checkpoint baseline updated' });
    },
    onError: (err) => {
      setConfirmReplaceCp(false);
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to update checkpoint',
      });
    },
  });

  const clearCheckpointMutation = useMutation({
    mutationFn: () => apiRequest(`/repositories/${id}/checkpoint`, { method: 'DELETE' }),
    onSuccess: async () => {
      setConfirmClearCp(false);
      await invalidateAll();
      setFeedback({ tone: 'ok', message: 'Active checkpoint cleared' });
    },
    onError: (err) => {
      setConfirmClearCp(false);
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to clear checkpoint',
      });
    },
  });

  const restoreCheckpointMutation = useMutation({
    mutationFn: (checkpointId: string) =>
      apiRequest(`/repositories/${id}/checkpoint/${checkpointId}/restore`, { method: 'POST' }),
    onSuccess: async () => {
      await invalidateAll();
      setFeedback({ tone: 'ok', message: 'Checkpoint restored' });
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to restore checkpoint',
      });
    },
  });

  const syncMutation = useMutation({
    mutationFn: () =>
      apiRequest<{
        result: {
          repositoryFullName: string;
          status: 'SUCCESS' | 'SKIPPED' | 'FAILED';
          activitiesFound: number;
          errorMessage?: string;
        };
      }>(`/repositories/${id}/sync`, { method: 'POST' }),
    onSuccess: async (data) => {
      await invalidateAll();
      const res = data.result;
      if (res.status === 'FAILED') {
        setFeedback({
          tone: 'error',
          message: res.errorMessage ?? 'Repository sync failed',
        });
      } else if (res.status === 'SKIPPED') {
        setFeedback({
          tone: 'warn',
          message: res.errorMessage ?? 'Repository sync skipped',
        });
      } else {
        setFeedback({
          tone: 'ok',
          message: `Sync complete: ${res.activitiesFound} new activity item(s) found`,
        });
      }
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to sync repository',
      });
    },
  });

  const addDevMutation = useMutation({
    mutationFn: (githubUsername: string) =>
      apiRequest(`/repositories/${id}/developers`, {
        method: 'POST',
        body: JSON.stringify({ githubUsername }),
      }),
    onSuccess: async (_data, githubUsername) => {
      setDevInput('');
      setSearchQuery('');
      setDevError(null);
      await invalidateAll();
      setFeedback({ tone: 'ok', message: `Added @${githubUsername} to monitored developers` });
    },
    onError: (err) => {
      setDevError(err instanceof Error ? err.message : 'Failed to add developer');
    },
  });

  const devMutationKey = ['repo-devs-mutation', id] as const;

  const toggleDevMutation = useMutation({
    mutationKey: devMutationKey,
    scope: { id: `repo-devs-${id}` },
    mutationFn: ({ devId, isEnabled }: { devId: string; isEnabled: boolean }) =>
      apiRequest(`/repositories/${id}/developers/${devId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled }),
      }),
    onMutate: async ({ devId, isEnabled }) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['repository', id] }),
        queryClient.cancelQueries({ queryKey: ['repositories'] }),
      ]);

      const prevRepo = queryClient.getQueryData<{ repository: Repository }>(['repository', id]);
      const prevRepos = queryClient.getQueryData<{ repositories: Repository[] }>(['repositories']);

      if (prevRepo) {
        queryClient.setQueryData<{ repository: Repository }>(['repository', id], {
          repository: {
            ...prevRepo.repository,
            developers: prevRepo.repository.developers.map((d) =>
              d.id === devId ? { ...d, isEnabled } : d,
            ),
          },
        });
      }
      if (prevRepos) {
        queryClient.setQueryData<{ repositories: Repository[] }>(['repositories'], {
          repositories: prevRepos.repositories.map((r) =>
            r.id === id
              ? {
                  ...r,
                  developers: r.developers.map((d) =>
                    d.id === devId ? { ...d, isEnabled } : d,
                  ),
                }
              : r,
          ),
        });
      }

      return { prevRepo, prevRepos };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prevRepo) queryClient.setQueryData(['repository', id], ctx.prevRepo);
      if (ctx?.prevRepos) queryClient.setQueryData(['repositories'], ctx.prevRepos);
      setDevError(err instanceof Error ? err.message : 'Failed to update developer');
    },
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey: devMutationKey }) === 1) {
        await invalidateAll();
      }
    },
  });

  const removeDevMutation = useMutation({
    mutationKey: devMutationKey,
    scope: { id: `repo-devs-${id}` },
    mutationFn: (devId: string) =>
      apiRequest(`/repositories/${id}/developers/${devId}`, { method: 'DELETE' }),
    onMutate: async (devId) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['repository', id] }),
        queryClient.cancelQueries({ queryKey: ['repositories'] }),
        queryClient.cancelQueries({ queryKey: ['monitoring', 'status'] }),
      ]);

      const prevRepo = queryClient.getQueryData<{ repository: Repository }>(['repository', id]);
      const prevRepos = queryClient.getQueryData<{ repositories: Repository[] }>(['repositories']);
      const prevStatus = queryClient.getQueryData<{ status: MonitoringStatus }>([
        'monitoring',
        'status',
      ]);

      if (prevRepo) {
        queryClient.setQueryData<{ repository: Repository }>(['repository', id], {
          repository: {
            ...prevRepo.repository,
            developers: prevRepo.repository.developers.filter((d) => d.id !== devId),
          },
        });
      }
      if (prevRepos) {
        queryClient.setQueryData<{ repositories: Repository[] }>(['repositories'], {
          repositories: prevRepos.repositories.map((r) =>
            r.id === id
              ? { ...r, developers: r.developers.filter((d) => d.id !== devId) }
              : r,
          ),
        });
      }

      return { prevRepo, prevRepos, prevStatus };
    },
    onError: (err, _devId, ctx) => {
      if (ctx?.prevRepo) queryClient.setQueryData(['repository', id], ctx.prevRepo);
      if (ctx?.prevRepos) queryClient.setQueryData(['repositories'], ctx.prevRepos);
      if (ctx?.prevStatus) queryClient.setQueryData(['monitoring', 'status'], ctx.prevStatus);
      setDevError(err instanceof Error ? err.message : 'Failed to remove developer');
    },
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey: devMutationKey }) === 1) {
        await invalidateAll();
      }
    },
  });

  const saveBranchesMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/repositories/${id}/branches`, {
        method: 'PUT',
        body: JSON.stringify({ branchMode, branchNames: selectedBranches }),
      }),
    onSuccess: async () => {
      await invalidateAll();
      setFeedback({ tone: 'ok', message: 'Branch settings saved' });
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to save branch settings',
      });
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <SkeletonList rows={3} />
      </div>
    );
  }

  const repo = repoData?.repository;
  if (!repo) {
    return (
      <EmptyState
        title="Repository not found"
        description="This repository may have been removed or is unavailable"
        action={
          <Link
            to="/repositories"
            className="inline-flex items-center justify-center h-8 px-3 rounded-[var(--radius-control)] bg-[var(--color-ink)] text-[var(--color-paper-2)] text-xs font-medium"
          >
            Back to repositories
          </Link>
        }
      />
    );
  }

  const checkpoints = checkpointsData?.checkpoints ?? [];
  const activities = activitiesData?.activities ?? [];
  const ghBranches = branchesData?.githubBranches ?? [];

  function handleAddDeveloper(e: FormEvent) {
    e.preventDefault();
    if (!devInput.trim()) return;
    addDevMutation.mutate(devInput.trim());
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-4 border-b border-[var(--color-rule)]">
        <div className="space-y-1.5 min-w-0">
          <Link
            to="/repositories"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.6} />
            <span>Repositories</span>
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-2xl sm:text-[26px] font-medium text-[var(--color-ink)] truncate">
              {repo.fullName}
            </h1>
            <a
              href={repo.htmlUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${repo.fullName} on GitHub`}
              className="text-[var(--color-muted)] hover:text-[var(--color-ink)] shrink-0"
            >
              <ExternalLink className="w-4 h-4" strokeWidth={1.6} />
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-muted)]">
            <span>
              Default branch{' '}
              <span className="font-mono-measured text-[var(--color-ink-2)]">
                {repo.defaultBranch}
              </span>
            </span>
            <span>
              Last sync{' '}
              <span className="font-mono-measured text-[var(--color-ink-2)]">
                {formatRelativeTime(repo.lastSyncedAt)}
              </span>
            </span>
            <StatusBadge
              tone={
                repo.lastSyncStatus === 'SUCCESS'
                  ? 'ok'
                  : repo.lastSyncStatus === 'FAILED'
                    ? 'bad'
                    : 'neutral'
              }
            >
              {repo.lastSyncStatus}
            </StatusBadge>
          </div>
        </div>

        <Button
          variant="primary"
          size="md"
          onClick={() => syncMutation.mutate()}
          disabled={syncMutation.isPending}
          className="shrink-0"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`}
            strokeWidth={1.6}
          />
          <span>{syncMutation.isPending ? 'Syncing' : 'Sync now'}</span>
        </Button>
      </header>

      {feedback && (
        <NoticeBanner tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.message}
        </NoticeBanner>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left Column: Checkpoint + Branch Monitoring */}
        <div className="space-y-6">
          <Panel className="p-4 sm:p-5 space-y-4">
            <SectionHeader
              title="Checkpoint baseline"
              description="All activity before the active checkpoint is ignored"
              action={
                <div className="flex items-center gap-2">
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() =>
                      repo.activeCheckpoint
                        ? setConfirmReplaceCp(true)
                        : setCheckpointMutation.mutate()
                    }
                    disabled={setCheckpointMutation.isPending}
                  >
                    <Flag className="w-3 h-3" strokeWidth={1.6} />
                    <span>
                      {setCheckpointMutation.isPending
                        ? 'Updating'
                        : repo.activeCheckpoint
                          ? 'Update checkpoint'
                          : 'Set checkpoint'}
                    </span>
                  </Button>
                  {repo.activeCheckpoint && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={clearCheckpointMutation.isPending}
                      onClick={() => setConfirmClearCp(true)}
                    >
                      Clear
                    </Button>
                  )}
                </div>
              }
            />

            {repo.activeCheckpoint ? (
              <div className="border-t border-[var(--color-rule)] pt-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--color-ink-2)]">
                    Captured{' '}
                    <span className="font-mono-measured text-[var(--color-ink)]">
                      {formatDateTime(repo.activeCheckpoint.createdAt)}
                    </span>
                  </span>
                  <StatusBadge tone="ok">Active</StatusBadge>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--color-paper-3)] border border-[var(--color-rule)] divide-y divide-[var(--color-rule)]">
                  {repo.activeCheckpoint.branches.map((b) => (
                    <div
                      key={b.id}
                      className="px-3 py-2 flex items-center justify-between text-xs font-mono-measured"
                    >
                      <span className="text-[var(--color-ink)] truncate">{b.branchName}</span>
                      <span className="text-[var(--color-muted)] shrink-0">
                        {b.latestCommitSha.slice(0, 12)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <NoticeBanner tone="warn">
                No active checkpoint set. Capture a baseline before polling.
              </NoticeBanner>
            )}

            {checkpoints.length > 1 && (
              <details className="pt-2 border-t border-[var(--color-rule)] text-xs">
                <summary className="cursor-pointer font-medium text-[var(--color-ink-2)] hover:text-[var(--color-ink)] inline-flex items-center gap-1.5 select-none">
                  <History className="w-3.5 h-3.5" strokeWidth={1.6} />
                  <span>Checkpoint history ({checkpoints.length})</span>
                </summary>
                <div className="mt-3 divide-y divide-[var(--color-rule)] border border-[var(--color-rule)] rounded-[var(--radius-control)] bg-[var(--color-paper)]">
                  {checkpoints.map((cp) => {
                    const isRestoringThis =
                      restoreCheckpointMutation.isPending &&
                      restoreCheckpointMutation.variables === cp.id;
                    return (
                      <div
                        key={cp.id}
                        className="px-3 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono-measured text-[var(--color-ink)]">
                              {formatDateTime(cp.createdAt)}
                            </span>
                            {cp.isActive && <StatusBadge tone="ok">Active</StatusBadge>}
                          </div>
                          <div className="text-[11px] text-[var(--color-muted)] mt-0.5">
                            {cp.branches.length} branch(es) · {cp.branchMode}
                          </div>
                        </div>
                        {!cp.isActive && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={restoreCheckpointMutation.isPending}
                            onClick={() => restoreCheckpointMutation.mutate(cp.id)}
                          >
                            <RotateCcw
                              className={`w-3 h-3 ${isRestoringThis ? 'animate-spin' : ''}`}
                              strokeWidth={1.6}
                            />
                            <span>{isRestoringThis ? 'Restoring' : 'Restore'}</span>
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
          </Panel>

          {/* Branch Configuration */}
          <Panel className="p-4 sm:p-5 space-y-4">
            <SectionHeader
              title="Branch monitoring"
              description="Choose which branches to inspect during scheduled polling"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { value: 'DEFAULT_ONLY', label: 'Default branch' },
                  { value: 'ALL_BRANCHES', label: 'All branches' },
                  { value: 'SPECIFIC_BRANCHES', label: 'Specific branches' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setBranchMode(opt.value)}
                  className={`h-9 px-3 rounded-[var(--radius-control)] border text-left text-xs font-medium transition-[background-color,border-color,color] duration-[var(--dur-micro)] cursor-pointer ${
                    branchMode === opt.value
                      ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-paper-2)]'
                      : 'border-[var(--color-rule)] bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {branchMode === 'SPECIFIC_BRANCHES' && (
              <div className="max-h-48 overflow-y-auto border border-[var(--color-rule)] rounded-[var(--radius-control)] divide-y divide-[var(--color-rule)] bg-[var(--color-paper)]">
                {ghBranches.map((b) => {
                  const checked = selectedBranches.includes(b.name);
                  return (
                    <label
                      key={b.name}
                      className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-[var(--color-paper-3)] text-xs cursor-pointer"
                    >
                      <span className="font-mono-measured text-[var(--color-ink)] truncate">
                        {b.name}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedBranches((prev) => [...prev, b.name]);
                          } else {
                            setSelectedBranches((prev) => prev.filter((n) => n !== b.name));
                          }
                        }}
                        className="w-4 h-4 rounded accent-[var(--color-accent)] shrink-0"
                      />
                    </label>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <Button
                variant="primary"
                size="sm"
                onClick={() => saveBranchesMutation.mutate()}
                disabled={saveBranchesMutation.isPending}
              >
                {saveBranchesMutation.isPending ? 'Saving' : 'Save branch settings'}
              </Button>
            </div>
          </Panel>
        </div>

        {/* Right Column: Monitored Developers */}
        <Panel className="p-4 sm:p-5 space-y-4">
          <SectionHeader
            title="Monitored developers"
            description="Only commits and pull requests authored by enabled developers are tracked"
          />

          <form onSubmit={handleAddDeveloper} className="flex gap-2">
            <div className="relative flex-1">
              <Search
                className="w-3.5 h-3.5 text-[var(--color-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.6}
              />
              <Input
                type="text"
                value={devInput}
                disabled={addDevMutation.isPending}
                onChange={(e) => {
                  setDevInput(e.target.value);
                  setSearchQuery(e.target.value);
                }}
                placeholder="Search or enter GitHub username"
                className="pl-9"
              />
            </div>
            <Button type="submit" variant="primary" size="md" disabled={addDevMutation.isPending}>
              <Plus className="w-4 h-4" strokeWidth={1.6} />
              <span>{addDevMutation.isPending ? 'Adding' : 'Add'}</span>
            </Button>
          </form>

          {userSearchData?.users &&
            userSearchData.users.length > 0 &&
            searchQuery.trim().length >= 2 && (
              <div className="border border-[var(--color-rule)] rounded-[var(--radius-control)] divide-y divide-[var(--color-rule)] max-h-48 overflow-y-auto bg-[var(--color-paper)]">
                {userSearchData.users.map((u) => {
                  const isAddingUser =
                    addDevMutation.isPending && addDevMutation.variables === u.login;
                  return (
                    <button
                      key={u.login}
                      type="button"
                      disabled={addDevMutation.isPending}
                      onClick={() => addDevMutation.mutate(u.login)}
                      className="w-full px-3 py-2 flex items-center justify-between hover:bg-[var(--color-paper-3)] text-left text-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-2 font-medium text-[var(--color-ink)]">
                        <img
                          src={u.avatarUrl}
                          alt={u.login}
                          className="w-5 h-5 rounded-full border border-[var(--color-rule)]"
                        />
                        {u.login}
                      </span>
                      <span className="text-[var(--color-accent)] font-medium">
                        {isAddingUser ? 'Adding' : 'Add'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

          {devError && (
            <NoticeBanner tone="error" onDismiss={() => setDevError(null)}>
              {devError}
            </NoticeBanner>
          )}

          {repo.developers.length === 0 ? (
            <p className="text-xs text-[var(--color-muted)] py-4 text-center border-t border-[var(--color-rule)]">
              No developers configured yet
            </p>
          ) : (
            <div className="divide-y divide-[var(--color-rule)] border-t border-[var(--color-rule)]">
              {repo.developers.map((dev) => {
                const isRemovingThis =
                  removeDevMutation.isPending && removeDevMutation.variables === dev.id;
                return (
                  <div key={dev.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {dev.avatarUrl && (
                        <img
                          src={dev.avatarUrl}
                          alt={dev.githubUsername}
                          className="w-7 h-7 rounded-full border border-[var(--color-rule)] shrink-0"
                        />
                      )}
                      <span className="text-[13px] font-medium text-[var(--color-ink)] truncate">
                        {dev.githubUsername}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <Switch
                        checked={dev.isEnabled}
                        ariaLabel={`Toggle monitoring for ${dev.githubUsername}`}
                        onChange={(checked) =>
                          toggleDevMutation.mutate({
                            devId: dev.id,
                            isEnabled: checked,
                          })
                        }
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isRemovingThis}
                        onClick={() => removeDevMutation.mutate(dev.id)}
                        aria-label={`Remove ${dev.githubUsername}`}
                        className="px-2 text-[var(--color-muted)] hover:text-[var(--color-bad)] hover:bg-[var(--color-bad-soft)]"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.6} />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      {/* Repository Activity */}
      <section className="space-y-3">
        <SectionHeader title={`Activity history (${activities.length})`} />

        {activities.length === 0 ? (
          <EmptyState
            title="No activity detected since active checkpoint"
            description="New commits and pull requests by monitored developers will appear here after the next sync"
          />
        ) : (
          <Panel className="divide-y divide-[var(--color-rule)]">
            {activities.map((act) => {
              const isCommit = act.type === 'COMMIT';
              return (
                <div
                  key={act.id}
                  className="p-4 flex items-start gap-3.5 hover:bg-[var(--color-paper)] transition-colors duration-[var(--dur-micro)]"
                >
                  <div className="mt-0.5 shrink-0">
                    {isCommit ? (
                      <GitCommitHorizontal
                        className="w-4 h-4 text-[var(--color-ok)]"
                        strokeWidth={1.7}
                      />
                    ) : (
                      <GitPullRequest
                        className="w-4 h-4 text-[var(--color-cool)]"
                        strokeWidth={1.7}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-[var(--color-accent)]">
                        {act.developerUsername}
                      </span>
                      <span className="font-mono-measured text-[11px] text-[var(--color-muted)]">
                        {formatRelativeTime(act.occurredAt)}
                      </span>
                    </div>
                    <p className="text-[13px] font-medium text-[var(--color-ink)] break-words leading-snug">
                      {act.prNumber ? (
                        <span className="font-mono-measured text-[var(--color-cool)] mr-1.5">
                          #{act.prNumber}
                        </span>
                      ) : null}
                      {act.title}
                    </p>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono-measured px-1.5 py-0.5 rounded-[var(--radius-tag)] bg-[var(--color-paper-3)] border border-[var(--color-rule)] text-[var(--color-ink-2)]">
                        {act.branchName}
                      </span>
                      <a
                        href={act.githubUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-[var(--color-ink-2)] hover:text-[var(--color-ink)] font-medium inline-flex items-center gap-1"
                      >
                        <span>View</span>
                        <ExternalLink className="w-3 h-3" strokeWidth={1.6} />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </Panel>
        )}
      </section>

      <ConfirmDialog
        open={confirmReplaceCp}
        title="Update checkpoint?"
        description="This captures the latest commit SHA on each monitored branch and sets a new baseline. Historical checkpoints remain preserved."
        confirmLabel="Update checkpoint"
        loading={setCheckpointMutation.isPending}
        onCancel={() => setConfirmReplaceCp(false)}
        onConfirm={() => setCheckpointMutation.mutate()}
      />

      <ConfirmDialog
        open={confirmClearCp}
        title="Clear active checkpoint?"
        description="Clearing the active checkpoint pauses detection for this repository until a new checkpoint is set."
        confirmLabel="Clear checkpoint"
        destructive
        loading={clearCheckpointMutation.isPending}
        onCancel={() => setConfirmClearCp(false)}
        onConfirm={() => clearCheckpointMutation.mutate()}
      />
    </div>
  );
}
