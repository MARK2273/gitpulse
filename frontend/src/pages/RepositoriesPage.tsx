import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FolderGit2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Button } from '../components/ui/Button';
import { EmptyState, NoticeBanner, SkeletonList } from '../components/ui/Feedback';
import { Input } from '../components/ui/Input';
import { Panel, SectionHeader } from '../components/ui/Panel';
import { Switch } from '../components/ui/Switch';
import { GitHubProfile, GitHubRepoOption, Repository } from '../types';
import { formatRelativeTime, useTimeTick } from '../utils/time';

export function RepositoriesPage() {
  useTimeTick(15000);
  const queryClient = useQueryClient();
  const [manualRepo, setManualRepo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Repository | null>(null);
  const [showPicker, setShowPicker] = useState(false);

  const { data: ghProfileData } = useQuery({
    queryKey: ['github', 'profile'],
    queryFn: () => apiRequest<{ profile: GitHubProfile | null }>('/github/profile'),
  });

  const { data: reposData, isLoading } = useQuery({
    queryKey: ['repositories'],
    queryFn: () => apiRequest<{ repositories: Repository[] }>('/repositories'),
  });

  const { data: accessibleData, isFetching: accessibleLoading } = useQuery({
    queryKey: ['github', 'repositories'],
    queryFn: () => apiRequest<{ repositories: GitHubRepoOption[] }>('/github/repositories'),
    enabled: Boolean(ghProfileData?.profile) && showPicker,
  });

  const addMutation = useMutation({
    mutationFn: (fullName: string) =>
      apiRequest('/repositories', {
        method: 'POST',
        body: JSON.stringify({ fullName }),
      }),
    onSuccess: async () => {
      setManualRepo('');
      setError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
      ]);
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Failed to add repository');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isMonitoringEnabled }: { id: string; isMonitoringEnabled: boolean }) =>
      apiRequest(`/repositories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isMonitoringEnabled }),
      }),
    onSuccess: async (_data, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['repository', vars.id] }),
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
      ]);
    },
  });

  const syncMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/repositories/${id}/sync`, { method: 'POST' }),
    onSuccess: async (_data, id) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['repository', id] }),
        queryClient.invalidateQueries({ queryKey: ['activities'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
      ]);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/repositories/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['activities'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
      ]);
    },
  });

  const repositories = reposData?.repositories ?? [];
  const addedFullNames = new Set(repositories.map((r) => r.fullName.toLowerCase()));
  const accessibleRepos = accessibleData?.repositories ?? [];

  function handleManualAdd(e: FormEvent) {
    e.preventDefault();
    if (!manualRepo.trim()) return;
    addMutation.mutate(manualRepo.trim());
  }

  return (
    <div className="space-y-8">
      <header className="pb-4 border-b border-[var(--color-rule)]">
        <h1 className="text-2xl sm:text-[28px] font-medium text-[var(--color-ink)] leading-tight">
          Repositories
        </h1>
        <p className="text-[13px] text-[var(--color-muted)] mt-1">
          Add repositories and manage per-repository monitoring state
        </p>
      </header>

      {!ghProfileData?.profile && (
        <NoticeBanner
          tone="warn"
          action={
            <Link
              to="/settings"
              className="inline-flex items-center justify-center h-7 px-2.5 rounded-[var(--radius-tag)] bg-[var(--color-ink)] text-[var(--color-paper-2)] text-xs font-medium"
            >
              Connect GitHub
            </Link>
          }
        >
          Connect your GitHub Personal Access Token before adding repositories
        </NoticeBanner>
      )}

      {/* Add Repository Panel */}
      <Panel className="p-4 sm:p-5 space-y-4">
        <SectionHeader
          title="Add repository"
          description="Enter an owner/repository slug or browse repositories accessible to your token"
        />

        <form onSubmit={handleManualAdd} className="flex flex-col sm:flex-row gap-2">
          <Input
            type="text"
            value={manualRepo}
            onChange={(e) => setManualRepo(e.target.value)}
            placeholder="owner/repository"
            disabled={!ghProfileData?.profile}
            className="flex-1"
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={!ghProfileData?.profile || addMutation.isPending}
          >
            <Plus className="w-4 h-4" strokeWidth={1.6} />
            <span>{addMutation.isPending ? 'Adding' : 'Add repository'}</span>
          </Button>
        </form>

        {error && (
          <NoticeBanner tone="error" onDismiss={() => setError(null)}>
            {error}
          </NoticeBanner>
        )}

        {ghProfileData?.profile && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowPicker((v) => !v)}
              className="text-xs font-medium text-[var(--color-ink-2)] hover:text-[var(--color-ink)] underline decoration-[var(--color-rule-2)] underline-offset-4 cursor-pointer"
            >
              {showPicker
                ? 'Hide accessible GitHub repositories'
                : 'Browse accessible GitHub repositories'}
            </button>

            {showPicker && (
              <div className="mt-3 max-h-64 overflow-y-auto border border-[var(--color-rule)] rounded-[var(--radius-control)] divide-y divide-[var(--color-rule)] bg-[var(--color-paper)]">
                {accessibleLoading ? (
                  <div className="p-4 text-xs text-[var(--color-muted)] text-center">
                    Fetching repositories from GitHub
                  </div>
                ) : accessibleRepos.length === 0 ? (
                  <div className="p-4 text-xs text-[var(--color-muted)] text-center">
                    No accessible repositories found
                  </div>
                ) : (
                  accessibleRepos.map((r) => {
                    const alreadyAdded = addedFullNames.has(r.fullName.toLowerCase());
                    return (
                      <div
                        key={r.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--color-ink)] truncate">
                            {r.fullName}
                          </div>
                          <div className="text-[11px] text-[var(--color-muted)] mt-0.5 flex items-center gap-3">
                            <span>
                              Branch{' '}
                              <span className="font-mono-measured text-[var(--color-ink-2)]">
                                {r.defaultBranch}
                              </span>
                            </span>
                            <span>{r.private ? 'Private' : 'Public'}</span>
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={alreadyAdded || addMutation.isPending}
                          onClick={() => addMutation.mutate(r.fullName)}
                        >
                          {alreadyAdded ? 'Added' : 'Select'}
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
      <section className="space-y-3">
        <SectionHeader title={`Configured repositories (${repositories.length})`} />

        {isLoading ? (
          <SkeletonList rows={3} />
        ) : repositories.length === 0 ? (
          <EmptyState
            icon={<FolderGit2 className="w-7 h-7" strokeWidth={1.5} />}
            title="No repositories added"
            description="Add a repository above to configure monitored developers and checkpoint baselines"
          />
        ) : (
          <Panel className="divide-y divide-[var(--color-rule)]">
            {repositories.map((repo) => {
              const isSyncingThis =
                syncMutation.isPending && syncMutation.variables === repo.id;
              return (
                <div
                  key={repo.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <Link
                        to={`/repositories/${repo.id}`}
                        className="text-[15px] font-medium text-[var(--color-ink)] hover:underline decoration-[var(--color-rule-2)] underline-offset-4 truncate"
                      >
                        {repo.fullName}
                      </Link>
                      <a
                        href={repo.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${repo.fullName} on GitHub`}
                        className="text-[var(--color-muted)] hover:text-[var(--color-ink)] shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.6} />
                      </a>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-muted)]">
                      <span>
                        Branch{' '}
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
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[var(--color-ink-2)]">Monitor</span>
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

                    <div className="h-4 w-px bg-[var(--color-rule)]" aria-hidden="true" />

                    <div className="flex items-center gap-2">
                      <Link
                        to={`/repositories/${repo.id}`}
                        className="inline-flex items-center justify-center h-8 px-3 rounded-[var(--radius-control)] bg-[var(--color-ink)] text-[var(--color-paper-2)] text-xs font-medium hover:bg-[var(--color-ink-2)] transition-colors"
                      >
                        Configure
                      </Link>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => syncMutation.mutate(repo.id)}
                        disabled={syncMutation.isPending}
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${isSyncingThis ? 'animate-spin' : ''}`}
                          strokeWidth={1.6}
                        />
                        <span>Sync</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(repo)}
                        title="Remove repository"
                        aria-label={`Remove ${repo.fullName}`}
                        className="px-2 text-[var(--color-muted)] hover:text-[var(--color-bad)] hover:bg-[var(--color-bad-soft)]"
                      >
                        <Trash2 className="w-4 h-4" strokeWidth={1.6} />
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
