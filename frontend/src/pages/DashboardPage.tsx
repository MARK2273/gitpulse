import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Flag,
  FolderGit2,
  GitCommitHorizontal,
  GitPullRequest,
  RefreshCw,
  Users,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Activity, MonitoringStatus, Repository } from '../types';
import { formatDateTime, formatRelativeTime, useTimeTick } from '../utils/time';

export function DashboardPage() {
  useTimeTick(15000);
  const queryClient = useQueryClient();
  const [activityType, setActivityType] = useState<'ALL' | 'COMMIT' | 'PR'>('ALL');
  const [repoFilter, setRepoFilter] = useState('');
  const [devFilter, setDevFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [checkpointTarget, setCheckpointTarget] = useState<Repository | null>(null);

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

  const { data: activitiesData, isLoading: activitiesLoading } = useQuery({
    queryKey: ['activities', activityType, repoFilter, devFilter, fromDate],
    queryFn: () => apiRequest<{ activities: Activity[] }>(`/activities?${params.toString()}`),
  });

  const syncAllMutation = useMutation({
    mutationFn: () => apiRequest('/monitoring/sync-all', { method: 'POST' }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['repository'] }),
        queryClient.invalidateQueries({ queryKey: ['activities'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      ]);
    },
  });

  const syncRepoMutation = useMutation({
    mutationFn: (repoId: string) => apiRequest(`/repositories/${repoId}/sync`, { method: 'POST' }),
    onSuccess: async (_data, repoId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['repository', repoId] }),
        queryClient.invalidateQueries({ queryKey: ['activities'] }),
        queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      ]);
    },
  });

  const checkpointMutation = useMutation({
    mutationFn: (repoId: string) =>
      apiRequest(`/repositories/${repoId}/checkpoint`, { method: 'POST' }),
    onSuccess: async (_data, repoId) => {
      setCheckpointTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['repository', repoId] }),
        queryClient.invalidateQueries({ queryKey: ['activities'] }),
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
      ]);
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitoring commits &amp; PRs since your repository checkpoints
          </p>
        </div>
        <button
          type="button"
          onClick={() => syncAllMutation.mutate()}
          disabled={syncAllMutation.isPending || repositories.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${syncAllMutation.isPending ? 'animate-spin' : ''}`}
          />
          <span>{syncAllMutation.isPending ? 'Syncing...' : 'Sync Now'}</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <SummaryCard
          label="Repositories"
          value={statusLoading ? '—' : String(status?.activeRepositories ?? 0)}
          sub={`${status?.totalRepositories ?? 0} total`}
          icon={<FolderGit2 className="w-4 h-4 text-slate-600" />}
        />
        <SummaryCard
          label="Developers"
          value={statusLoading ? '—' : String(status?.totalMonitoredDevelopers ?? 0)}
          sub="monitored"
          icon={<Users className="w-4 h-4 text-slate-600" />}
        />
        <SummaryCard
          label="New Commits"
          value={statusLoading ? '—' : String(status?.newCommitsCount ?? 0)}
          sub="since checkpoint"
          icon={<GitCommitHorizontal className="w-4 h-4 text-emerald-600" />}
        />
        <SummaryCard
          label="New PRs"
          value={statusLoading ? '—' : String(status?.newPrsCount ?? 0)}
          sub="since checkpoint"
          icon={<GitPullRequest className="w-4 h-4 text-sky-600" />}
        />
        <SummaryCard
          label="Last Sync"
          value={formatRelativeTime(status?.lastSuccessfulSyncAt)}
          sub={formatDateTime(status?.lastSuccessfulSyncAt)}
          icon={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}
        />
        <SummaryCard
          label="Next Check"
          value={
            status?.autoPollingEnabled
              ? formatRelativeTime(status?.nextScheduledSyncAt)
              : 'Paused'
          }
          sub={status?.autoPollingEnabled ? 'Every 30m schedule' : 'Auto-polling off'}
          icon={<Clock className="w-4 h-4 text-slate-600" />}
        />
      </div>

      {/* Repositories Overview */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Monitored Repositories</h2>
          <Link
            to="/repositories"
            className="text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Manage all →
          </Link>
        </div>

        {reposLoading ? (
          <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-500 text-center">
            Loading repositories...
          </div>
        ) : repositories.length === 0 ? (
          <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800">No repositories monitored yet</p>
            <p className="text-xs text-slate-500">
              Connect your GitHub account in Settings and add repositories to begin tracking.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <Link
                to="/settings"
                className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-medium hover:bg-slate-200"
              >
                Connect GitHub
              </Link>
              <Link
                to="/repositories"
                className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                Add Repository
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {repositories.map((repo) => (
              <div
                key={repo.id}
                className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      to={`/repositories/${repo.id}`}
                      className="text-sm font-semibold text-slate-900 hover:underline truncate block"
                    >
                      {repo.name}
                    </Link>
                    <p className="text-xs text-slate-500 truncate">{repo.owner}</p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                      repo.isMonitoringEnabled
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {repo.isMonitoringEnabled ? 'Active' : 'Paused'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50">
                    <div className="text-slate-500 text-[11px]">Checkpoint</div>
                    <div className="font-medium text-slate-800 mt-0.5 truncate">
                      {repo.activeCheckpoint
                        ? formatRelativeTime(repo.activeCheckpoint.createdAt)
                        : 'Not set'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50">
                    <div className="text-slate-500 text-[11px]">Last Sync</div>
                    <div className="font-medium text-slate-800 mt-0.5 truncate">
                      {formatRelativeTime(repo.lastSyncedAt)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {repo.developers.filter((d) => d.isEnabled).length}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <GitCommitHorizontal className="w-3.5 h-3.5 text-emerald-600" />
                      {repo.stats.newCommitsCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <GitPullRequest className="w-3.5 h-3.5 text-sky-600" />
                      {repo.stats.newPrsCount}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <Link
                    to={`/repositories/${repo.id}`}
                    className="flex-1 text-center py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-800 transition-colors"
                  >
                    Details
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleSetCheckpointClick(repo)}
                    disabled={checkpointMutation.isPending}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-medium text-white transition-colors"
                  >
                    <Flag className="w-3 h-3" />
                    <span>Checkpoint</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => syncRepoMutation.mutate(repo.id)}
                    disabled={syncRepoMutation.isPending}
                    title="Sync repository now"
                    className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        syncRepoMutation.isPending &&
                        syncRepoMutation.variables === repo.id
                          ? 'animate-spin'
                          : ''
                      }`}
                    />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Activity Feed */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Recent Activity</h2>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1">
            {(['ALL', 'COMMIT', 'PR'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActivityType(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  activityType === t
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'ALL' ? 'All' : t === 'COMMIT' ? 'Commits' : 'Pull Requests'}
              </button>
            ))}
          </div>

          <select
            value={repoFilter}
            onChange={(e) => setRepoFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 focus:outline-none"
          >
            <option value="">All Repositories</option>
            {repositories.map((r) => (
              <option key={r.id} value={r.id}>
                {r.fullName}
              </option>
            ))}
          </select>

          <select
            value={devFilter}
            onChange={(e) => setDevFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 focus:outline-none"
          >
            <option value="">All Developers</option>
            {allDevelopers.map((dev) => (
              <option key={dev} value={dev}>
                @{dev}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="Filter from date"
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 focus:outline-none"
          />
        </div>

        {activitiesLoading ? (
          <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-500 text-center">
            Loading activity feed...
          </div>
        ) : activities.length === 0 ? (
          <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-center text-xs text-slate-500">
            No qualifying commits or pull requests detected yet.
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100">
            {activities.map((act) => (
              <div key={act.id} className="p-4 flex items-start gap-3">
                <div
                  className={`mt-0.5 p-2 rounded-xl shrink-0 ${
                    act.type === 'COMMIT'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-sky-50 text-sky-700'
                  }`}
                >
                  {act.type === 'COMMIT' ? (
                    <GitCommitHorizontal className="w-4 h-4" />
                  ) : (
                    <GitPullRequest className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {act.developerAvatarUrl && (
                        <img
                          src={act.developerAvatarUrl}
                          alt={act.developerUsername}
                          className="w-4 h-4 rounded-full"
                        />
                      )}
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {act.developerUsername}
                      </span>
                      <span className="text-[11px] text-slate-400">·</span>
                      <span className="text-xs text-slate-500 truncate">
                        {act.repositoryName}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {formatRelativeTime(act.occurredAt)}
                    </span>
                  </div>

                  <p className="text-sm font-medium text-slate-800 leading-snug break-words">
                    {act.prNumber ? `#${act.prNumber} ` : ''}
                    {act.title}
                  </p>

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      {act.branchName && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono">
                          {act.branchName}
                        </span>
                      )}
                      {act.commitSha && (
                        <span className="font-mono text-slate-400">
                          {act.commitSha.slice(0, 7)}
                        </span>
                      )}
                    </div>
                    <a
                      href={act.githubUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <span>GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(checkpointTarget)}
        title="Replace Existing Checkpoint?"
        description={`Setting a new checkpoint for ${checkpointTarget?.fullName ?? ''} will capture the current branch commit SHAs and timestamp. Previous checkpoint history will be preserved, and future checks will only detect new activity after this point.`}
        confirmLabel="Set New Checkpoint"
        loading={checkpointMutation.isPending}
        onCancel={() => setCheckpointTarget(null)}
        onConfirm={() => checkpointTarget && checkpointMutation.mutate(checkpointTarget.id)}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        {icon}
      </div>
      <div className="text-2xl font-semibold tracking-tight text-slate-900">{value}</div>
      <div className="text-[11px] text-slate-400 truncate">{sub}</div>
    </div>
  );
}
