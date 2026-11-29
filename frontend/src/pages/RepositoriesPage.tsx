import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ExternalLink,
  FolderGit2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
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
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Repositories</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Add and configure independent monitoring per repository
        </p>
      </div>

      {!ghProfileData?.profile && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3">
          <div className="text-xs text-amber-900">
            Connect your GitHub Personal Access Token before adding repositories.
          </div>
          <Link
            to="/settings"
            className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-900 text-white text-xs font-medium"
          >
            Connect GitHub
          </Link>
        </div>
      )}

      {/* Add Repository Card */}
      <div className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-4">
        <form onSubmit={handleManualAdd} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={manualRepo}
            onChange={(e) => setManualRepo(e.target.value)}
            placeholder="owner/repository (e.g. company/frontend)"
            disabled={!ghProfileData?.profile}
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={!ghProfileData?.profile || addMutation.isPending}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{addMutation.isPending ? 'Adding...' : 'Add Repository'}</span>
          </button>
        </form>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        {ghProfileData?.profile && (
          <div>
            <button
              type="button"
              onClick={() => setShowPicker((v) => !v)}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {showPicker ? 'Hide accessible GitHub repositories' : 'Browse accessible GitHub repositories →'}
            </button>

            {showPicker && (
              <div className="mt-3 max-h-64 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {accessibleLoading ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    Fetching repositories from GitHub...
                  </div>
                ) : accessibleRepos.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    No accessible repositories found.
                  </div>
                ) : (
                  accessibleRepos.map((r) => {
                    const alreadyAdded = addedFullNames.has(r.fullName.toLowerCase());
                    return (
                      <div
                        key={r.id}
                        className="p-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">{r.fullName}</div>
                          <div className="text-[11px] text-slate-500">
                            Default: {r.defaultBranch} · {r.private ? 'Private' : 'Public'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={alreadyAdded || addMutation.isPending}
                          onClick={() => addMutation.mutate(r.fullName)}
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium disabled:opacity-50"
                        >
                          {alreadyAdded ? 'Added' : 'Select'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Repository List */}
      {isLoading ? (
        <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-500 text-center">
          Loading repositories...
        </div>
      ) : repositories.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white border border-slate-200/80 text-center space-y-2">
          <FolderGit2 className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-800">No repositories added</p>
          <p className="text-xs text-slate-500">Add a repository above to configure developers and checkpoints.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {repositories.map((repo) => (
            <div
              key={repo.id}
              className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/repositories/${repo.id}`}
                      className="text-sm font-semibold text-slate-900 hover:underline truncate"
                    >
                      {repo.fullName}
                    </Link>
                    <a
                      href={repo.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Default branch: <span className="font-mono">{repo.defaultBranch}</span> · Last sync:{' '}
                    {formatRelativeTime(repo.lastSyncedAt)}
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={repo.isMonitoringEnabled}
                    onChange={(e) =>
                      toggleMutation.mutate({
                        id: repo.id,
                        isMonitoringEnabled: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-slate-900"
                  />
                  <span className="text-xs font-medium text-slate-700">Monitor</span>
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <Link
                    to={`/repositories/${repo.id}`}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                  >
                    Configure
                  </Link>
                  <button
                    type="button"
                    onClick={() => syncMutation.mutate(repo.id)}
                    disabled={syncMutation.isPending}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        syncMutation.isPending && syncMutation.variables === repo.id
                          ? 'animate-spin'
                          : ''
                      }`}
                    />
                    <span>Sync</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setDeleteTarget(repo)}
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  title="Remove repository"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Repository?"
        description={`Removing ${deleteTarget?.fullName ?? ''} will delete its monitored developers, checkpoints, and detected activity history.`}
        confirmLabel="Remove"
        destructive
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
}
