import { useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ExternalLink,
  Flag,
  FolderGit2,
  GitCommitHorizontal,
  GitPullRequest,
  RefreshCw,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { invalidateRepositoryQueries } from '../api/invalidations';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Button } from '../components/ui/Button';
import { EmptyState, NoticeBanner, SkeletonList } from '../components/ui/Feedback';
import { Input, Select } from '../components/ui/Input';
import { Panel, SectionHeader } from '../components/ui/Panel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Activity, MonitoringStatus, Repository } from '../types';
import { formatDateTime, formatRelativeTime, useTimeTick } from '../utils/time';

interface SyncResultItem {
  repositoryId: string;
  repositoryFullName: string;
  status: 'SUCCESS' | 'SKIPPED' | 'FAILED';
  activitiesFound: number;
  errorMessage?: string;
}

export function DashboardPage() {
  useTimeTick(15000);
  const queryClient = useQueryClient();
  const [activityType, setActivityType] = useState<'ALL' | 'COMMIT' | 'PR'>('ALL');
  const [repoFilter, setRepoFilter] = useState('');
  const [devFilter, setDevFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [checkpointTarget, setCheckpointTarget] = useState<Repository | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'warn' | 'error';
    message: string;
  } | null>(null);

  const { data: statusData, isLoading: statusLoading } = useQuery({
    queryKey: ['monitoring', 'status'],
    queryFn: () => apiRequest<{ status: MonitoringStatus }>('/monitoring/status'),
  });

  const { data: reposData, isLoading: reposLoading } = useQuery({
    queryKey: ['repositories'],
    queryFn: () => apiRequest<{ repositories: Repository[] }>('/repositories'),
  });

  const params = new URLSearchParams();
  if (activityType !== 'ALL') params.set('type', activityType);
  if (repoFilter) params.set('repositoryId', repoFilter);
  if (devFilter) params.set('developer', devFilter);
  if (fromDate) params.set('from', new Date(fromDate).toISOString());

  const {
    data: activitiesData,
    isLoading: activitiesLoading,
    isFetching: activitiesFetching,
  } = useQuery({
    queryKey: ['activities', activityType, repoFilter, devFilter, fromDate],
    queryFn: () => apiRequest<{ activities: Activity[] }>(`/activities?${params.toString()}`),
    placeholderData: keepPreviousData,
  });

  const syncAllMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ results: SyncResultItem[] }>('/monitoring/sync-all', { method: 'POST' }),
    onSuccess: async (data) => {
      await invalidateRepositoryQueries(queryClient);
      const results = data.results ?? [];
      if (results.length === 0) {
        setFeedback({ tone: 'warn', message: 'No enabled repositories to sync' });
        return;
      }
      const failed = results.filter((r) => r.status === 'FAILED');
      const skipped = results.filter((r) => r.status === 'SKIPPED');
      const totalNew = results.reduce((sum, r) => sum + r.activitiesFound, 0);

      if (failed.length > 0) {
        setFeedback({
          tone: 'error',
          message: `Sync failed for ${failed[0].repositoryFullName}: ${failed[0].errorMessage ?? 'Unknown error'}`,
        });
      } else if (skipped.length === results.length) {
        setFeedback({
          tone: 'warn',
          message: skipped[0].errorMessage ?? 'All repositories were skipped',
        });
      } else {
        setFeedback({
          tone: 'ok',
          message: `Synced ${results.length} repository(s): ${totalNew} new activity item(s) found`,
        });
      }
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to sync repositories',
      });
    },
  });

  const syncRepoMutation = useMutation({
    mutationFn: (repoId: string) =>
      apiRequest<{ result: SyncResultItem }>(`/repositories/${repoId}/sync`, { method: 'POST' }),
    onSuccess: async (data, repoId) => {
      await invalidateRepositoryQueries(queryClient, repoId);
      const result = data.result;
      if (result.status === 'FAILED') {
        setFeedback({
          tone: 'error',
          message: `${result.repositoryFullName}: ${result.errorMessage ?? 'Sync failed'}`,
        });
      } else if (result.status === 'SKIPPED') {
        setFeedback({
          tone: 'warn',
          message: `${result.repositoryFullName}: ${result.errorMessage ?? 'Skipped'}`,
        });
      } else {
        setFeedback({
          tone: 'ok',
          message: `Synced ${result.repositoryFullName}: ${result.activitiesFound} new activity item(s)`,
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

  const checkpointMutation = useMutation({
    mutationFn: (repoId: string) =>
      apiRequest(`/repositories/${repoId}/checkpoint`, { method: 'POST' }),
    onSuccess: async (_data, repoId) => {
      const repoName = repositories.find((r) => r.id === repoId)?.name ?? 'repository';
      setCheckpointTarget(null);
      await invalidateRepositoryQueries(queryClient, repoId);
      setFeedback({
        tone: 'ok',
        message: `Checkpoint updated for ${repoName}`,
      });
    },
    onError: (err) => {
      setCheckpointTarget(null);
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to set checkpoint',
      });
    },
  });

  const status = statusData?.status;
  const repositories = reposData?.repositories ?? [];
  const activities = activitiesData?.activities ?? [];

  const allDevelopers = Array.from(
    new Set(repositories.flatMap((r) => r.developers.map((d) => d.githubUsername))),
  ).sort();

  function handleSetCheckpointClick(repo: Repository) {
    if (repo.activeCheckpoint) {
      setCheckpointTarget(repo);
    } else {
      checkpointMutation.mutate(repo.id);
    }
  }

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-4 border-b border-[var(--color-rule)]">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium text-[var(--color-ink)] leading-tight">
            Dashboard
          </h1>
          <p className="text-[13px] text-[var(--color-muted)] mt-1">
            Monitoring commits and pull requests since active repository checkpoints
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          onClick={() => syncAllMutation.mutate()}
          disabled={syncAllMutation.isPending || repositories.length === 0}
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${syncAllMutation.isPending ? 'motion-safe:animate-spin' : ''}`}
            strokeWidth={1.6}
          />
          <span>{syncAllMutation.isPending ? 'Syncing' : 'Sync now'}</span>
        </Button>
      </header>

      {feedback && (
        <NoticeBanner tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.message}
        </NoticeBanner>
      )}

      {/* Telemetry Ledger */}
      <section aria-label="Monitoring telemetry">
        <div className="console-ledger grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
          <TelemetryCell
            label="Active repos"
            value={statusLoading ? '—' : String(status?.activeRepositories ?? 0)}
            sub={`${status?.totalRepositories ?? 0} total`}
          />
          <TelemetryCell
            label="Developers"
            value={statusLoading ? '—' : String(status?.totalMonitoredDevelopers ?? 0)}
            sub="monitored"
          />
          <TelemetryCell
            label="New commits"
            value={statusLoading ? '—' : String(status?.newCommitsCount ?? 0)}
            sub="since checkpoint"
            tone="ok"
          />
          <TelemetryCell
            label="New pull requests"
            value={statusLoading ? '—' : String(status?.newPrsCount ?? 0)}
            sub="since checkpoint"
            tone="cool"
          />
          <TelemetryCell
            label="Last sync"
            value={formatRelativeTime(status?.lastSuccessfulSyncAt)}
            sub={formatDateTime(status?.lastSuccessfulSyncAt)}
          />
          <TelemetryCell
            label="Next check"
            value={
              status?.autoPollingEnabled
                ? formatRelativeTime(status?.nextScheduledSyncAt)
                : 'Paused'
            }
            sub={status?.autoPollingEnabled ? 'Every 30m schedule' : 'Auto-polling off'}
          />
        </div>
      </section>

      {/* Monitored Repositories */}
      <section className="space-y-3">
        <SectionHeader
          title="Monitored repositories"
          action={
            <Link
              to="/repositories"
              className="text-xs font-medium text-[var(--color-ink-2)] hover:text-[var(--color-ink)] underline decoration-[var(--color-rule-2)] underline-offset-4 transition-colors"
            >
              Manage all
            </Link>
          }
        />

        {reposLoading ? (
          <SkeletonList rows={2} />
        ) : repositories.length === 0 ? (
          <EmptyState
            icon={<FolderGit2 className="w-7 h-7" strokeWidth={1.5} />}
            title="No repositories monitored yet"
            description="Connect your GitHub Personal Access Token in Settings and add repositories to begin tracking"
            action={
              <>
                <Link
                  to="/settings"
                  className="inline-flex items-center justify-center h-8 px-3 rounded-[var(--radius-control)] bg-[var(--color-paper-2)] border border-[var(--color-rule-2)] text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-paper-3)] transition-colors"
                >
                  Connect GitHub
                </Link>
                <Link
                  to="/repositories"
                  className="inline-flex items-center justify-center h-8 px-3 rounded-[var(--radius-control)] bg-[var(--color-ink)] text-xs font-medium text-[var(--color-paper-2)] hover:bg-[var(--color-ink-2)] transition-colors"
                >
                  Add repository
                </Link>
              </>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {repositories.map((repo) => {
              const isSyncingThis =
                (syncRepoMutation.isPending && syncRepoMutation.variables === repo.id) ||
                (syncAllMutation.isPending && repo.isMonitoringEnabled);
              const isCheckpointingThis =
                checkpointMutation.isPending && checkpointMutation.variables === repo.id;

              return (
                <div
                  key={repo.id}
                  className="p-4 sm:p-5 rounded-[var(--radius-panel)] bg-[var(--color-paper-2)] border border-[var(--color-rule)] flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          to={`/repositories/${repo.id}`}
                          className="text-[15px] font-medium text-[var(--color-ink)] hover:underline decoration-[var(--color-rule-2)] underline-offset-4 truncate block"
                        >
                          {repo.name}
                        </Link>
                        <p className="text-xs text-[var(--color-muted)] truncate mt-0.5">
                          {repo.owner}
                        </p>
                      </div>
                      <StatusBadge tone={repo.isMonitoringEnabled ? 'ok' : 'neutral'}>
                        {repo.isMonitoringEnabled ? 'Active' : 'Paused'}
                      </StatusBadge>
                    </div>

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 py-2.5 border-y border-[var(--color-rule)] text-xs">
                      <div>
                        <dt className="text-[11px] text-[var(--color-muted)]">Checkpoint</dt>
                        <dd className="font-mono-measured text-[var(--color-ink)] mt-0.5 truncate">
                          {repo.activeCheckpoint
                            ? formatRelativeTime(repo.activeCheckpoint.createdAt)
                            : 'Not set'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[var(--color-muted)]">Last sync</dt>
                        <dd className="font-mono-measured text-[var(--color-ink)] mt-0.5 truncate">
                          {formatRelativeTime(repo.lastSyncedAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[var(--color-muted)]">Developers</dt>
                        <dd className="font-mono-measured text-[var(--color-ink-2)] mt-0.5">
                          {repo.developers.filter((d) => d.isEnabled).length} active
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[var(--color-muted)]">Detected</dt>
                        <dd className="font-mono-measured text-[var(--color-ink-2)] mt-0.5">
                          {repo.stats.newCommitsCount} commits, {repo.stats.newPrsCount} PRs
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/repositories/${repo.id}`}
                      className="flex-1 inline-flex items-center justify-center h-8 px-3 rounded-[var(--radius-control)] bg-[var(--color-paper-3)] hover:bg-[var(--color-rule)] text-xs font-medium text-[var(--color-ink)] transition-colors"
                    >
                      Details
                    </Link>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleSetCheckpointClick(repo)}
                      disabled={isCheckpointingThis}
                    >
                      <Flag className="w-3 h-3" strokeWidth={1.6} />
                      <span>{isCheckpointingThis ? 'Updating' : 'Checkpoint'}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => syncRepoMutation.mutate(repo.id)}
                      disabled={isSyncingThis}
                      title="Sync repository now"
                      aria-label={`Sync ${repo.name}`}
                      className="px-2.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isSyncingThis ? 'animate-spin' : ''}`}
                        strokeWidth={1.6}
                      />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Activity Audit Trail */}
      <section className="space-y-3">
        <SectionHeader
          title="Activity trail"
          description="Qualifying commits and pull requests detected after active checkpoints"
          action={
            activitiesFetching && !activitiesLoading ? (
              <span className="text-xs text-[var(--color-muted)] font-mono-measured">
                Updating
              </span>
            ) : undefined
          }
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-[var(--color-paper-3)] border border-[var(--color-rule)] rounded-[var(--radius-control)] p-0.5">
            {(['ALL', 'COMMIT', 'PR'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActivityType(t)}
                className={`h-8 px-3 rounded-[var(--radius-tag)] text-xs font-medium transition-[background-color,color] duration-[var(--dur-micro)] cursor-pointer ${
                  activityType === t
                    ? 'bg-[var(--color-paper-2)] text-[var(--color-ink)] shadow-[var(--shadow-subtle)]'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
                }`}
              >
                {t === 'ALL' ? 'All' : t === 'COMMIT' ? 'Commits' : 'Pull requests'}
              </button>
            ))}
          </div>

          <Select
            value={repoFilter}
            onChange={(e) => setRepoFilter(e.target.value)}
            aria-label="Filter by repository"
          >
            <option value="">All repositories</option>
            {repositories.map((r) => (
              <option key={r.id} value={r.id}>
                {r.fullName}
              </option>
            ))}
          </Select>

          <Select
            value={devFilter}
            onChange={(e) => setDevFilter(e.target.value)}
            aria-label="Filter by developer"
          >
            <option value="">All developers</option>
            {allDevelopers.map((dev) => (
              <option key={dev} value={dev}>
                @{dev}
              </option>
            ))}
          </Select>

          <Input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="Filter from date"
            className="w-auto h-9 text-xs"
          />
        </div>

        {activitiesLoading ? (
          <SkeletonList rows={4} />
        ) : activities.length === 0 ? (
          <EmptyState
            title="No qualifying activity detected"
            description="Commits and pull requests from monitored developers after the active checkpoint will appear here"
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
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        {act.developerAvatarUrl && (
                          <img
                            src={act.developerAvatarUrl}
                            alt={act.developerUsername}
                            className="w-4 h-4 rounded-full border border-[var(--color-rule)] shrink-0"
                          />
                        )}
                        <span className="text-xs font-medium text-[var(--color-accent)] truncate">
                          {act.developerUsername}
                        </span>
                        <span className="text-xs text-[var(--color-muted)] truncate">
                          {act.repositoryName}
                        </span>
                      </div>
                      <span className="font-mono-measured text-[11px] text-[var(--color-muted)] shrink-0">
                        {formatRelativeTime(act.occurredAt)}
                      </span>
                    </div>

                    <p className="text-[13px] font-medium text-[var(--color-ink)] leading-snug break-words">
                      {act.prNumber ? (
                        <span className="font-mono-measured text-[var(--color-cool)] mr-1.5">
                          #{act.prNumber}
                        </span>
                      ) : null}
                      {act.title}
                    </p>

                    <div className="flex items-center justify-between gap-3 pt-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        {act.branchName && (
                          <span className="font-mono-measured px-1.5 py-0.5 rounded-[var(--radius-tag)] bg-[var(--color-paper-3)] border border-[var(--color-rule)] text-[11px] text-[var(--color-ink-2)] truncate max-w-[220px]">
                            {act.branchName}
                          </span>
                        )}
                        {act.commitSha && (
                          <span className="font-mono-measured text-[11px] text-[var(--color-muted)]">
                            {act.commitSha.slice(0, 7)}
                          </span>
                        )}
                      </div>
                      <a
                        href={act.githubUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-ink-2)] hover:text-[var(--color-ink)] shrink-0"
                      >
                        <span>GitHub</span>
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
        open={Boolean(checkpointTarget)}
        title="Replace existing checkpoint?"
        description={`Setting a new checkpoint for ${checkpointTarget?.fullName ?? ''} captures the current branch commit SHAs and timestamp. Previous checkpoint history stays preserved, and future checks only detect activity after this point.`}
        confirmLabel="Set new checkpoint"
        loading={checkpointMutation.isPending}
        onCancel={() => setCheckpointTarget(null)}
        onConfirm={() => checkpointTarget && checkpointMutation.mutate(checkpointTarget.id)}
      />
    </div>
  );
}

function TelemetryCell({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string;
  sub: string;
  tone?: 'default' | 'ok' | 'cool';
}) {
  const valueColor =
    tone === 'ok'
      ? 'text-[var(--color-ok)]'
      : tone === 'cool'
        ? 'text-[var(--color-cool)]'
        : 'text-[var(--color-ink)]';

  return (
    <div className="p-3.5 sm:p-4 flex flex-col justify-between gap-2">
      <span className="text-xs text-[var(--color-muted)]">{label}</span>
      <span
        className={`font-mono-measured text-xl sm:text-2xl font-normal tracking-tight leading-none truncate ${valueColor}`}
      >
        {value}
      </span>
      <span className="text-[11px] text-[var(--color-muted)] truncate">{sub}</span>
    </div>
  );
}
