import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FolderGit2, KeyRound, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { invalidateRepositoryQueries } from '../api/invalidations';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Button } from '../components/ui/Button';
import { EmptyState, NoticeBanner, SkeletonList } from '../components/ui/Feedback';
import { Input, Select } from '../components/ui/Input';
import { Panel, SectionHeader } from '../components/ui/Panel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Switch } from '../components/ui/Switch';
import { GitHubProfile, GitHubRepoOption, MonitoringStatus, Repository } from '../types';
import { formatRelativeTime, useTimeTick } from '../utils/time';

export function RepositoriesPage() {
  useTimeTick(15000);
  const queryClient = useQueryClient();
  const [manualRepo, setManualRepo] = useState('');
  const [selectedIntegrationId, setSelectedIntegrationId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'warn' | 'error';
    message: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Repository | null>(null);
  const [showPicker, setShowPicker] = useState(false);

  const { data: ghAccountsData } = useQuery({
    queryKey: ['github', 'accounts'],
    queryFn: () => apiRequest<{ accounts: GitHubProfile[] }>('/github/accounts'),
  });

  const accounts = ghAccountsData?.accounts ?? [];
  const hasGitHubToken = accounts.length > 0;

  const { data: reposData, isLoading } = useQuery({
    queryKey: ['repositories'],
    queryFn: () => apiRequest<{ repositories: Repository[] }>('/repositories'),
  });

  const { data: accessibleData, isFetching: accessibleLoading } = useQuery({
    queryKey: ['github', 'repositories', selectedIntegrationId || 'ALL'],
    queryFn: () =>
      apiRequest<{ repositories: GitHubRepoOption[] }>(
        selectedIntegrationId
          ? `/github/repositories?integrationId=${encodeURIComponent(selectedIntegrationId)}`
          : '/github/repositories',
      ),
    enabled: hasGitHubToken && showPicker,
  });

  const addMutation = useMutation({
    mutationFn: ({
      fullName,
      githubIntegrationId,
    }: {
      fullName: string;
      githubIntegrationId?: string;
    }) =>
      apiRequest('/repositories', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          githubIntegrationId: githubIntegrationId || undefined,
        }),
      }),
    onSuccess: async (_data, vars) => {
      setManualRepo('');
      setError(null);
      await invalidateRepositoryQueries(queryClient);
      setFeedback({ tone: 'ok', message: `Added ${vars.fullName}` });
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Failed to add repository');
    },
  });

  const toggleMutationKey = ['repositories-toggle-mutation'] as const;

  const toggleMutation = useMutation({
    mutationKey: toggleMutationKey,
    scope: { id: 'repositories-toggle' },
    mutationFn: ({ id, isMonitoringEnabled }: { id: string; isMonitoringEnabled: boolean }) =>
      apiRequest(`/repositories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isMonitoringEnabled }),
      }),
    onMutate: async ({ id, isMonitoringEnabled }) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['repositories'] }),
        queryClient.cancelQueries({ queryKey: ['repository', id] }),
        queryClient.cancelQueries({ queryKey: ['monitoring', 'status'] }),
      ]);

      const prevRepos = queryClient.getQueryData<{ repositories: Repository[] }>(['repositories']);
      const prevRepoDetail = queryClient.getQueryData<{ repository: Repository }>(['repository', id]);
      const prevStatus = queryClient.getQueryData<{ status: MonitoringStatus }>([
        'monitoring',
        'status',
      ]);

      if (prevRepos) {
        queryClient.setQueryData<{ repositories: Repository[] }>(['repositories'], {
          repositories: prevRepos.repositories.map((r) =>
            r.id === id ? { ...r, isMonitoringEnabled } : r,
          ),
        });
      }
      if (prevRepoDetail) {
        queryClient.setQueryData<{ repository: Repository }>(['repository', id], {
          repository: { ...prevRepoDetail.repository, isMonitoringEnabled },
        });
      }
      if (prevStatus) {
        const delta = isMonitoringEnabled ? 1 : -1;
        queryClient.setQueryData<{ status: MonitoringStatus }>(['monitoring', 'status'], {
          status: {
            ...prevStatus.status,
            activeRepositories: Math.max(0, prevStatus.status.activeRepositories + delta),
          },
        });
      }

      return { prevRepos, prevRepoDetail, prevStatus };
    },
    onError: (err, vars, ctx) => {
      if (ctx?.prevRepos) queryClient.setQueryData(['repositories'], ctx.prevRepos);
      if (ctx?.prevRepoDetail) {
        queryClient.setQueryData(['repository', vars.id], ctx.prevRepoDetail);
      }
      if (ctx?.prevStatus) queryClient.setQueryData(['monitoring', 'status'], ctx.prevStatus);
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to update repository status',
      });
    },
    onSettled: async (_data, _err, vars) => {
      if (queryClient.isMutating({ mutationKey: toggleMutationKey }) === 1) {
        await invalidateRepositoryQueries(queryClient, vars.id);
      }
    },
  });

  const syncMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{
        result: {
          repositoryFullName: string;
          status: 'SUCCESS' | 'SKIPPED' | 'FAILED';
          activitiesFound: number;
          errorMessage?: string;
        };
      }>(`/repositories/${id}/sync`, { method: 'POST' }),
    onSuccess: async (data, id) => {
      await invalidateRepositoryQueries(queryClient, id);
      const res = data.result;
      if (res.status === 'FAILED') {
        setFeedback({
          tone: 'error',
          message: `${res.repositoryFullName}: ${res.errorMessage ?? 'Sync failed'}`,
        });
      } else if (res.status === 'SKIPPED') {
        setFeedback({
          tone: 'warn',
          message: `${res.repositoryFullName}: ${res.errorMessage ?? 'Skipped'}`,
        });
      } else {
        setFeedback({
          tone: 'ok',
          message: `Synced ${res.repositoryFullName}: ${res.activitiesFound} new activity item(s)`,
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

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/repositories/${id}`, { method: 'DELETE' }),
    onSuccess: async (_data, id) => {
      const removedName = deleteTarget?.fullName ?? 'repository';
      setDeleteTarget(null);
      queryClient.removeQueries({ queryKey: ['repository', id] });
      await invalidateRepositoryQueries(queryClient);
      setFeedback({ tone: 'ok', message: `Removed ${removedName}` });
    },
    onError: (err) => {
      setDeleteTarget(null);
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to remove repository',
      });
    },
  });

  const repositories = reposData?.repositories ?? [];
  const addedFullNames = new Set(repositories.map((r) => r.fullName.toLowerCase()));
  const accessibleRepos = accessibleData?.repositories ?? [];

  function handleManualAdd(e: FormEvent) {
    e.preventDefault();
    if (!manualRepo.trim()) return;
    addMutation.mutate({
      fullName: manualRepo.trim(),
      githubIntegrationId: selectedIntegrationId || undefined,
    });
  }

  return (
    <div className="space-y-8">
      <header className="pb-5 border-b-[1.5px] border-[var(--color-rule)]">
        <h1 className="text-2xl sm:text-[30px] font-extrabold text-[var(--color-ink)] leading-tight">
          Repositories
        </h1>
        <p className="text-[13px] font-medium text-[var(--color-muted)] mt-1.5">
          Add repositories and control per-repository{' '}
          <span className="sticker-pill text-[11px] font-extrabold mx-0.5">monitoring</span> state
        </p>
      </header>

      {feedback && (
        <NoticeBanner tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.message}
        </NoticeBanner>
      )}

      {!hasGitHubToken && (
        <NoticeBanner
          tone="warn"
          action={
            <Link
              to="/settings"
              className="inline-flex items-center justify-center h-8 px-3 rounded-full bg-[var(--color-ink)] text-[#FFFFFF] text-xs font-bold shadow-[0_2px_0_var(--color-navy-lip)]"
            >
              Connect GitHub
            </Link>
          }
        >
          Connect a GitHub Personal Access Token before adding repositories
        </NoticeBanner>
      )}

      {/* Add Repository Panel */}
      <Panel className="p-5 space-y-4">
        <SectionHeader
          title="Add repository"
          description="Enter an owner/repository slug or browse repositories accessible to your connected GitHub tokens"
        />

        <form onSubmit={handleManualAdd} className="flex flex-col sm:flex-row gap-2.5">
          {accounts.length > 1 && (
            <Select
              value={selectedIntegrationId}
              onChange={(e) => setSelectedIntegrationId(e.target.value)}
              aria-label="Select GitHub token"
              className="h-10 rounded-[var(--radius-control)]"
            >
              <option value="">Auto-detect token</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.label ? `${acc.label} (@${acc.githubUsername})` : `@${acc.githubUsername}`}
                </option>
              ))}
            </Select>
          )}
          <Input
            type="text"
            value={manualRepo}
            onChange={(e) => setManualRepo(e.target.value)}
            placeholder="owner/repository"
            disabled={!hasGitHubToken || addMutation.isPending}
            className="w-full sm:w-auto sm:flex-1"
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={!hasGitHubToken || addMutation.isPending}
          >
            <Plus className="w-4 h-4" strokeWidth={2.3} />
            <span>{addMutation.isPending ? 'Adding' : 'Add repository'}</span>
          </Button>
        </form>

        {error && (
          <NoticeBanner tone="error" onDismiss={() => setError(null)}>
            {error}
          </NoticeBanner>
        )}

        {hasGitHubToken && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowPicker((v) => !v)}
              className="inline-flex items-center h-8 px-3.5 rounded-full bg-[var(--color-paper-3)] border-[1.5px] border-[var(--color-rule-2)] shadow-[0_2px_0_var(--color-rule-2)] text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-paper-4)] cursor-pointer transition-colors"
            >
              {showPicker
                ? 'Hide accessible GitHub repositories'
                : 'Browse accessible GitHub repositories'}
            </button>

            {showPicker && (
              <div className="mt-3.5 max-h-64 overflow-y-auto border-[1.5px] border-[var(--color-rule)] rounded-[14px] divide-y divide-[var(--color-rule)] bg-[var(--color-paper)]">
                {accessibleLoading ? (
                  <div className="p-4 text-xs font-semibold text-[var(--color-muted)] text-center">
                    Fetching repositories from GitHub
                  </div>
                ) : accessibleRepos.length === 0 ? (
                  <div className="p-4 text-xs font-semibold text-[var(--color-muted)] text-center">
                    No accessible repositories found
                  </div>
                ) : (
                  accessibleRepos.map((r) => {
                    const alreadyAdded = addedFullNames.has(r.fullName.toLowerCase());
                    const isAddingThis =
                      addMutation.isPending && addMutation.variables?.fullName === r.fullName;
                    return (
                      <div
                        key={r.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-2">
                            <span className="font-bold text-[var(--color-ink)] truncate">
                              {r.fullName}
                            </span>
                            {r.integrationUsername && accounts.length > 1 && (
                              <span className="font-mono-measured text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-paper-3)] border border-[var(--color-rule)] text-[var(--color-ink-2)]">
                                {r.integrationLabel || `@${r.integrationUsername}`}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-medium text-[var(--color-muted)] mt-0.5 flex items-center gap-3">
                            <span>
                              Branch{' '}
                              <span className="font-mono-measured font-semibold text-[var(--color-ink-2)]">
                                {r.defaultBranch}
                              </span>
                            </span>
                            <span>{r.private ? 'Private' : 'Public'}</span>
                          </div>
                        </div>
                        <Button
                          variant={alreadyAdded ? 'secondary' : 'primary'}
                          size="sm"
                          disabled={alreadyAdded || addMutation.isPending}
                          onClick={() =>
                            addMutation.mutate({
                              fullName: r.fullName,
                              githubIntegrationId: selectedIntegrationId || r.integrationId,
                            })
                          }
                        >
                          {alreadyAdded ? 'Added' : isAddingThis ? 'Adding' : 'Select'}
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </Panel>

      {/* Repository List */}
      <section className="space-y-4">
        <SectionHeader title={`Configured repositories (${repositories.length})`} />

        {isLoading ? (
          <SkeletonList rows={3} />
        ) : repositories.length === 0 ? (
          <EmptyState
            icon={<FolderGit2 className="w-6 h-6" strokeWidth={1.8} />}
            title="No repositories added"
            description="Add a repository above to configure monitored developers and checkpoint baselines"
          />
        ) : (
          <Panel className="divide-y divide-[var(--color-rule)] overflow-hidden">
            {repositories.map((repo) => {
              const isSyncingThis =
                syncMutation.isPending && syncMutation.variables === repo.id;
              return (
                <div
                  key={repo.id}
                  className="relative p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 hover:bg-[var(--color-paper)]/55 transition-colors"
                >
                  <div className="min-w-0 space-y-2">
                    <div className="flex items-center flex-wrap gap-2.5 min-w-0">
                      <Link
                        to={`/repositories/${repo.id}`}
                        className="text-[15px] font-extrabold text-[var(--color-ink)] hover:underline decoration-[var(--color-accent)] decoration-2 underline-offset-4 truncate"
                      >
                        {repo.fullName}
                      </Link>
                      <StatusBadge tone={repo.isMonitoringEnabled ? 'ok' : 'warn'}>
                        {repo.isMonitoringEnabled ? 'Active' : 'Paused'}
                      </StatusBadge>
                      <a
                        href={repo.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${repo.fullName} on GitHub`}
                        className="text-[var(--color-muted)] hover:text-[var(--color-ink)] shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" strokeWidth={2} />
                      </a>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-[var(--color-muted)]">
                      <span>
                        Branch{' '}
                        <span className="font-mono-measured font-semibold px-2 py-0.5 rounded-full bg-[var(--color-paper-3)] border border-[var(--color-rule)] text-[var(--color-ink)]">
                          {repo.defaultBranch}
                        </span>
                      </span>
                      {repo.githubAccount ? (
                        <span className="inline-flex items-center gap-1">
                          <KeyRound className="w-3 h-3 text-[var(--color-ink-2)]" strokeWidth={2} />
                          <span className="font-semibold text-[var(--color-ink-2)]">
                            {repo.githubAccount.label
                              ? `${repo.githubAccount.label} (@${repo.githubAccount.githubUsername})`
                              : `@${repo.githubAccount.githubUsername}`}
                          </span>
                        </span>
                      ) : hasGitHubToken ? (
                        <span className="text-[var(--color-warn)] font-bold">
                          Using default token
                        </span>
                      ) : null}
                      <span>
                        Last sync{' '}
                        <span className="font-mono-measured font-semibold text-[var(--color-ink-2)]">
                          {formatRelativeTime(repo.lastSyncedAt)}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 sm:gap-3 shrink-0">
                    <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-[var(--color-paper-3)] border border-[var(--color-rule)]">
                      <span className="text-xs font-bold text-[var(--color-ink)]">Monitor</span>
                      <Switch
                        checked={repo.isMonitoringEnabled}
                        ariaLabel={`Monitor ${repo.fullName}`}
                        onChange={(checked) =>
                          toggleMutation.mutate({
                            id: repo.id,
                            isMonitoringEnabled: checked,
                          })
                        }
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <Link
                        to={`/repositories/${repo.id}`}
                        className="inline-flex items-center justify-center h-9 px-3.5 rounded-[var(--radius-control)] bg-[var(--color-ink)] border-[1.5px] border-[var(--color-navy-lip)] shadow-[0_2px_0_var(--color-navy-lip)] text-[#FFFFFF] text-xs font-bold hover:bg-[#2A2668] active:translate-y-[1px] transition-all"
                      >
                        Configure
                      </Link>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="h-9"
                        onClick={() => syncMutation.mutate(repo.id)}
                        disabled={isSyncingThis}
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isSyncingThis ? 'motion-safe:animate-spin' : ''}`}
                          strokeWidth={2}
                        />
                        <span>{isSyncingThis ? 'Syncing' : 'Sync'}</span>
                      </Button>
                      <Button
                        variant="secondary"
                        size="icon"
                        onClick={() => setDeleteTarget(repo)}
                        title="Remove repository"
                        aria-label={`Remove ${repo.fullName}`}
                        className="text-[var(--color-ink-2)] hover:text-[var(--color-bad)] hover:bg-[var(--color-bad-soft)] hover:border-[var(--color-danger)] hover:shadow-[0_2px_0_var(--color-danger)]"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" strokeWidth={2.1} />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </Panel>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove repository?"
        description={`Removing ${deleteTarget?.fullName ?? ''} deletes its monitored developers, checkpoints, and detected activity history.`}
        confirmLabel="Remove"
        destructive
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
}
