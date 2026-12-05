import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ExternalLink,
  Flag,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  Activity,
  BranchMode,
  Checkpoint,
  GitHubUserOption,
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

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['repository', id] }),
      queryClient.invalidateQueries({ queryKey: ['repository', id, 'checkpoints'] }),
      queryClient.invalidateQueries({ queryKey: ['repository', id, 'branches'] }),
      queryClient.invalidateQueries({ queryKey: ['repository', id, 'activities'] }),
      queryClient.invalidateQueries({ queryKey: ['repositories'] }),
      queryClient.invalidateQueries({ queryKey: ['activities'] }),
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
    ]);
  };

  const setCheckpointMutation = useMutation({
    mutationFn: () => apiRequest(`/repositories/${id}/checkpoint`, { method: 'POST' }),
    onSuccess: () => {
      setConfirmReplaceCp(false);
      invalidateAll();
    },
  });

  const clearCheckpointMutation = useMutation({
    mutationFn: () => apiRequest(`/repositories/${id}/checkpoint`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirmClearCp(false);
      invalidateAll();
    },
  });

  const restoreCheckpointMutation = useMutation({
    mutationFn: (checkpointId: string) =>
      apiRequest(`/repositories/${id}/checkpoint/${checkpointId}/restore`, { method: 'POST' }),
    onSuccess: invalidateAll,
  });

  const syncMutation = useMutation({
    mutationFn: () => apiRequest(`/repositories/${id}/sync`, { method: 'POST' }),
    onSuccess: () => {
      invalidateAll();
      queryClient.invalidateQueries({ queryKey: ['activities'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const addDevMutation = useMutation({
    mutationFn: (githubUsername: string) =>
      apiRequest(`/repositories/${id}/developers`, {
        method: 'POST',
        body: JSON.stringify({ githubUsername }),
      }),
    onSuccess: () => {
      setDevInput('');
      setSearchQuery('');
      setDevError(null);
      invalidateAll();
    },
    onError: (err) => {
      setDevError(err instanceof Error ? err.message : 'Failed to add developer');
    },
  });

  const toggleDevMutation = useMutation({
    mutationFn: ({ devId, isEnabled }: { devId: string; isEnabled: boolean }) =>
      apiRequest(`/repositories/${id}/developers/${devId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled }),
      }),
    onSuccess: invalidateAll,
  });

  const removeDevMutation = useMutation({
    mutationFn: (devId: string) =>
      apiRequest(`/repositories/${id}/developers/${devId}`, { method: 'DELETE' }),
    onSuccess: invalidateAll,
  });

  const saveBranchesMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/repositories/${id}/branches`, {
        method: 'PUT',
        body: JSON.stringify({ branchMode, branchNames: selectedBranches }),
      }),
    onSuccess: invalidateAll,
  });

  if (isLoading) {
    return (
      <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-500 text-center">
        Loading repository details...
      </div>
    );
  }

  const repo = repoData?.repository;
  if (!repo) {
    return (
      <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-center space-y-2">
        <p className="text-sm font-medium text-slate-800">Repository not found</p>
        <Link to="/repositories" className="text-xs text-slate-600 underline">
          Back to Repositories
        </Link>
      </div>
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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <Link
            to="/repositories"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Repositories</span>
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {repo.fullName}
            </h1>
            <a
              href={repo.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="text-slate-400 hover:text-slate-700"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
          <p className="text-xs text-slate-500">
            Default: <span className="font-mono">{repo.defaultBranch}</span> · Last sync:{' '}
            {formatRelativeTime(repo.lastSyncedAt)} ({repo.lastSyncStatus})
          </p>
        </div>

        <button
          type="button"
          onClick={() => syncMutation.mutate()}
          disabled={syncMutation.isPending}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
          <span>{syncMutation.isPending ? 'Syncing...' : 'Sync Now'}</span>
        </button>
      </div>

      {/* Checkpoint Card */}
      <section className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Flag className="w-4 h-4 text-slate-700" />
              <span>Checkpoint Baseline</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All activity before the active checkpoint is ignored.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                repo.activeCheckpoint ? setConfirmReplaceCp(true) : setCheckpointMutation.mutate()
              }
              disabled={setCheckpointMutation.isPending}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              {repo.activeCheckpoint ? 'Update Checkpoint' : 'Set Current Checkpoint'}
            </button>
            {repo.activeCheckpoint && (
              <button
                type="button"
                onClick={() => setConfirmClearCp(true)}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-xs font-medium text-slate-700 transition-colors"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {repo.activeCheckpoint ? (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/60 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-800">
                Captured {formatDateTime(repo.activeCheckpoint.createdAt)}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                Active
              </span>
            </div>
            <div className="space-y-1">
              {repo.activeCheckpoint.branches.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between text-[11px] font-mono text-slate-600"
                >
                  <span>{b.branchName}</span>
                  <span className="text-slate-500">{b.latestCommitSha.slice(0, 12)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200/80 text-xs text-amber-800">
            No active checkpoint. Click <strong>Set Current Checkpoint</strong> to establish a baseline before polling.
          </div>
        )}

        {checkpoints.length > 1 && (
          <details className="text-xs">
            <summary className="cursor-pointer font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              <span>Checkpoint History ({checkpoints.length})</span>
            </summary>
            <div className="mt-2 space-y-1.5">
              {checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="p-2.5 rounded-xl border border-slate-100 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-medium text-slate-800">
                      {formatDateTime(cp.createdAt)}
                      {cp.isActive && (
                        <span className="ml-2 text-[10px] text-emerald-700 font-semibold">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {cp.branches.length} branch(es) · Mode: {cp.branchMode}
                    </div>
                  </div>
                  {!cp.isActive && (
                    <button
                      type="button"
                      onClick={() => restoreCheckpointMutation.mutate(cp.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      {/* Monitored Developers */}
      <section className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-slate-700" />
            <span>Monitored Developers</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Only commits and PRs authored by enabled developers below will be tracked.
          </p>
        </div>

        <form onSubmit={handleAddDeveloper} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={devInput}
              onChange={(e) => {
                setDevInput(e.target.value);
                setSearchQuery(e.target.value);
              }}
              placeholder="Search or enter GitHub username..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
            />
          </div>
          <button
            type="submit"
            disabled={addDevMutation.isPending}
            className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Add</span>
          </button>
        </form>

        {userSearchData?.users && userSearchData.users.length > 0 && searchQuery.trim().length >= 2 && (
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-48 overflow-y-auto">
            {userSearchData.users.map((u) => (
              <button
                key={u.login}
                type="button"
                onClick={() => addDevMutation.mutate(u.login)}
                className="w-full p-2.5 flex items-center justify-between hover:bg-slate-50 text-left text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-slate-800">
                  <img src={u.avatarUrl} alt={u.login} className="w-5 h-5 rounded-full" />
                  {u.login}
                </span>
                <span className="text-slate-500">Add</span>
              </button>
            ))}
          </div>
        )}

        {devError && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {devError}
          </div>
        )}

        {repo.developers.length === 0 ? (
          <p className="text-xs text-slate-500">No developers configured yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {repo.developers.map((dev) => (
              <div key={dev.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {dev.avatarUrl && (
                    <img
                      src={dev.avatarUrl}
                      alt={dev.githubUsername}
                      className="w-7 h-7 rounded-full border border-slate-200"
                    />
                  )}
                  <span className="text-sm font-medium text-slate-800 truncate">
                    {dev.githubUsername}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dev.isEnabled}
                      onChange={(e) =>
                        toggleDevMutation.mutate({
                          devId: dev.id,
                          isEnabled: e.target.checked,
                        })
                      }
                      className="w-4 h-4 rounded accent-slate-900"
                    />
                    <span>Active</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => removeDevMutation.mutate(dev.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Branch Configuration */}
      <section className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-slate-700" />
            <span>Branch Monitoring</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Choose which branches to inspect during scheduled polling.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              { value: 'DEFAULT_ONLY', label: 'Default branch only' },
              { value: 'ALL_BRANCHES', label: 'All branches (incl. new)' },
              { value: 'SPECIFIC_BRANCHES', label: 'Specific branches' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setBranchMode(opt.value)}
              className={`p-3 rounded-xl border text-left text-xs font-medium transition-colors ${
                branchMode === opt.value
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {branchMode === 'SPECIFIC_BRANCHES' && (
          <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
            {ghBranches.map((b) => {
              const checked = selectedBranches.includes(b.name);
              return (
                <label
                  key={b.name}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 text-xs cursor-pointer"
                >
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
                    className="w-4 h-4 rounded accent-slate-900"
                  />
                  <span className="font-mono text-slate-800">{b.name}</span>
                </label>
              );
            })}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => saveBranchesMutation.mutate()}
            disabled={saveBranchesMutation.isPending}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            {saveBranchesMutation.isPending ? 'Saving...' : 'Save Branch Settings'}
          </button>
        </div>
      </section>

      {/* Repository Activity */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          Activity History ({activities.length})
        </h2>
        {activities.length === 0 ? (
          <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-center text-xs text-slate-500">
            No activity detected for this repository yet.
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
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">{act.developerUsername}</span>
                    <span className="text-slate-400">{formatRelativeTime(act.occurredAt)}</span>
                  </div>
                  <p className="text-sm font-medium text-slate-800 break-words">
                    {act.prNumber ? `#${act.prNumber} ` : ''}
                    {act.title}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-mono">{act.branchName}</span>
                    <a
                      href={act.githubUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-slate-600 hover:text-slate-900 font-medium inline-flex items-center gap-1"
                    >
                      View <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmReplaceCp}
        title="Update Checkpoint?"
        description="This will capture the latest commit SHA on each monitored branch and set a new baseline. Historical checkpoints are preserved."
        confirmLabel="Update Checkpoint"
        loading={setCheckpointMutation.isPending}
        onCancel={() => setConfirmReplaceCp(false)}
        onConfirm={() => setCheckpointMutation.mutate()}
      />

      <ConfirmDialog
        open={confirmClearCp}
        title="Clear Active Checkpoint?"
        description="Clearing the active checkpoint pauses detection for this repository until a new checkpoint is set."
        confirmLabel="Clear Checkpoint"
        destructive
        loading={clearCheckpointMutation.isPending}
        onCancel={() => setConfirmClearCp(false)}
        onConfirm={() => clearCheckpointMutation.mutate()}
      />
    </div>
  );
}
