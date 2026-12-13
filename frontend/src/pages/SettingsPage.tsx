import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Send, ShieldCheck, Smartphone, Star, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import {
  invalidateGitHubQueries,
  invalidateNotificationQueries,
  invalidateSettingsQueries,
} from '../api/invalidations';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Button } from '../components/ui/Button';
import { NoticeBanner } from '../components/ui/Feedback';
import { Input } from '../components/ui/Input';
import { Panel, SectionHeader } from '../components/ui/Panel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Switch } from '../components/ui/Switch';
import { GitHubProfile, MonitoringStatus, PollingLog, UserSettings } from '../types';
import {
  clearLocalPushSubscription,
  getPushSubscriptionEndpoint,
  isPushSupported,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from '../utils/push';
import { formatDateTime } from '../utils/time';

interface SettingsQueryData {
  settings: UserSettings;
  subscribedEndpoints?: string[];
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const [label, setLabel] = useState('');
  const [pat, setPat] = useState('');
  const [ghUsername, setGhUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [ghEmail, setGhEmail] = useState('');
  const [makeDefault, setMakeDefault] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [ghError, setGhError] = useState<string | null>(null);
  const [ghSuccess, setGhSuccess] = useState<string | null>(null);
  const [pushBanner, setPushBanner] = useState<{
    tone: 'info' | 'ok' | 'error';
    message: string;
  } | null>(null);
  const [prefsError, setPrefsError] = useState<string | null>(null);
  const [localEndpoint, setLocalEndpoint] = useState<string | null>(null);
  const [isTogglingPush, setIsTogglingPush] = useState(false);
  const [pendingPushState, setPendingPushState] = useState<boolean | null>(null);
  const [disconnectTarget, setDisconnectTarget] = useState<GitHubProfile | null>(null);

  useEffect(() => {
    void getPushSubscriptionEndpoint().then(setLocalEndpoint);
  }, []);

  const { data: ghAccountsData } = useQuery({
    queryKey: ['github', 'accounts'],
    queryFn: () => apiRequest<{ accounts: GitHubProfile[] }>('/github/accounts'),
  });

  const { data: settingsData, isFetching: settingsFetching } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest<SettingsQueryData>('/settings'),
  });

  const { data: logsData } = useQuery({
    queryKey: ['monitoring', 'logs'],
    queryFn: () => apiRequest<{ logs: PollingLog[] }>('/monitoring/logs'),
  });

  const connectMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ account: GitHubProfile; accounts: GitHubProfile[] }>('/github/accounts', {
        method: 'POST',
        body: JSON.stringify({
          personalAccessToken: pat,
          label: label || undefined,
          githubUsername: ghUsername || undefined,
          displayName: displayName || undefined,
          email: ghEmail || undefined,
          isDefault: makeDefault || undefined,
        }),
      }),
    onSuccess: async (res) => {
      setLabel('');
      setPat('');
      setGhUsername('');
      setDisplayName('');
      setGhEmail('');
      setMakeDefault(false);
      setShowAddForm(false);
      setGhError(null);
      await invalidateGitHubQueries(queryClient);
      setGhSuccess(
        `Connected ${res.account.label ? `${res.account.label} (@${res.account.githubUsername})` : `@${res.account.githubUsername}`}`,
      );
    },
    onError: (err) => {
      setGhSuccess(null);
      setGhError(err instanceof Error ? err.message : 'Failed to validate GitHub token');
    },
  });

  const updateAccountMutation = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: { label?: string | null; isDefault?: boolean };
    }) =>
      apiRequest<{ account: GitHubProfile; accounts: GitHubProfile[] }>(`/github/accounts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: ['github', 'accounts'] });
      const prev = queryClient.getQueryData<{ accounts: GitHubProfile[] }>(['github', 'accounts']);
      if (prev) {
        queryClient.setQueryData<{ accounts: GitHubProfile[] }>(['github', 'accounts'], {
          accounts: prev.accounts.map((acc) => ({
            ...acc,
            label: acc.id === id && patch.label !== undefined ? patch.label : acc.label,
            isDefault: patch.isDefault ? acc.id === id : acc.isDefault,
          })),
        });
      }
      return { prev };
    },
    onSuccess: async (res, vars) => {
      setEditingAccountId(null);
      setEditingLabel('');
      setGhError(null);
      await invalidateGitHubQueries(queryClient);
      if (vars.patch.isDefault) {
        setGhSuccess(`Set @${res.account.githubUsername} as default GitHub token`);
      } else {
        setGhSuccess(`Updated token label for @${res.account.githubUsername}`);
      }
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['github', 'accounts'], ctx.prev);
      setGhError(err instanceof Error ? err.message : 'Failed to update GitHub token');
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: (id: string) => apiRequest(`/github/accounts/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      const removedName = disconnectTarget?.githubUsername ?? 'account';
      setDisconnectTarget(null);
      setGhError(null);
      await invalidateGitHubQueries(queryClient);
      setGhSuccess(`Disconnected @${removedName}`);
    },
    onError: (err) => {
      setDisconnectTarget(null);
      setGhError(err instanceof Error ? err.message : 'Failed to disconnect GitHub token');
    },
  });

  const settingsMutationKey = ['settings-update-mutation'] as const;

  const updateSettingsMutation = useMutation({
    mutationKey: settingsMutationKey,
    scope: { id: 'settings-update' },
    mutationFn: (patch: Partial<UserSettings>) =>
      apiRequest<{ settings: UserSettings }>('/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onMutate: async (patch) => {
      setPrefsError(null);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['settings'] }),
        queryClient.cancelQueries({ queryKey: ['monitoring', 'status'] }),
      ]);

      const prevSettings = queryClient.getQueryData<SettingsQueryData>(['settings']);
      const prevStatus = queryClient.getQueryData<{ status: MonitoringStatus }>([
        'monitoring',
        'status',
      ]);

      if (prevSettings) {
        queryClient.setQueryData<SettingsQueryData>(['settings'], {
          ...prevSettings,
          settings: {
            ...prevSettings.settings,
            ...patch,
            updatedAt: new Date().toISOString(),
          },
        });
      }

      if (prevStatus && typeof patch.autoPollingEnabled === 'boolean') {
        queryClient.setQueryData<{ status: MonitoringStatus }>(['monitoring', 'status'], {
          status: {
            ...prevStatus.status,
            autoPollingEnabled: patch.autoPollingEnabled,
          },
        });
      }

      return { prevSettings, prevStatus };
    },
    onError: (err, _patch, ctx) => {
      if (ctx?.prevSettings) queryClient.setQueryData(['settings'], ctx.prevSettings);
      if (ctx?.prevStatus) queryClient.setQueryData(['monitoring', 'status'], ctx.prevStatus);
      setPrefsError(err instanceof Error ? err.message : 'Failed to update preferences');
    },
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey: settingsMutationKey }) === 1) {
        await invalidateSettingsQueries(queryClient);
      }
    },
  });

  const serverAllowsPush = Boolean(settingsData?.settings?.pushNotificationsEnabled);
  const serverHasEndpoint = Boolean(
    localEndpoint && settingsData?.subscribedEndpoints?.includes(localEndpoint),
  );
  const devicePushEnabled = Boolean(localEndpoint && serverAllowsPush && serverHasEndpoint);
  const displayedDevicePushEnabled =
    pendingPushState !== null ? pendingPushState : devicePushEnabled;

  // Clean up any stale local browser subscription only when settled
  useEffect(() => {
    if (
      !settingsData ||
      !localEndpoint ||
      isTogglingPush ||
      settingsFetching ||
      updateSettingsMutation.isPending
    ) {
      return;
    }
    if (!serverAllowsPush || !serverHasEndpoint) {
      void clearLocalPushSubscription().then(() => setLocalEndpoint(null));
    }
  }, [
    settingsData,
    localEndpoint,
    isTogglingPush,
    settingsFetching,
    updateSettingsMutation.isPending,
    serverAllowsPush,
    serverHasEndpoint,
  ]);

  const testNotificationMutation = useMutation({
    mutationFn: () =>
      apiRequest<{
        success: boolean;
        message: string;
        deliveredCount: number;
        subscribersCount: number;
      }>('/notifications/test', { method: 'POST' }),
    onSuccess: async (data) => {
      await invalidateNotificationQueries(queryClient);
      setPushBanner({ tone: 'ok', message: data.message });
    },
    onError: (err) => {
      setPushBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to send test notification',
      });
    },
  });

  async function handleTogglePush(nextEnabled: boolean) {
    if (isTogglingPush) return;
    setIsTogglingPush(true);
    setPendingPushState(nextEnabled);
    setPushBanner({
      tone: 'info',
      message: nextEnabled
        ? 'Enabling push notifications on this device...'
        : 'Disabling push notifications on this device...',
    });

    try {
      if (nextEnabled) {
        const result = await subscribeToPushNotifications();
        if (result.subscribed) {
          const endpoint = await getPushSubscriptionEndpoint();
          await updateSettingsMutation.mutateAsync({ pushNotificationsEnabled: true });
          await queryClient.refetchQueries({ queryKey: ['settings'] });
          setLocalEndpoint(endpoint);
          setPushBanner({ tone: 'ok', message: 'Push notifications enabled on this device' });
        } else {
          setLocalEndpoint(null);
          setPushBanner({
            tone: 'error',
            message: result.reason ?? 'Could not enable push notifications',
          });
        }
      } else {
        await unsubscribeFromPushNotifications();
        setLocalEndpoint(null);
        await updateSettingsMutation.mutateAsync({ pushNotificationsEnabled: false });
        await queryClient.refetchQueries({ queryKey: ['settings'] });
        setPushBanner({ tone: 'info', message: 'Push notifications disabled for this device' });
      }
    } catch (err) {
      setPushBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to update push notification state',
      });
    } finally {
      setPendingPushState(null);
      setIsTogglingPush(false);
    }
  }

  function handleConnectSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pat.trim()) return;
    connectMutation.mutate();
  }

  const accounts = ghAccountsData?.accounts ?? [];
  const settings = settingsData?.settings;
  const logs = logsData?.logs ?? [];
  const isAddFormVisible = accounts.length === 0 || showAddForm;

  return (
    <div className="space-y-8">
      <header className="pb-5 border-b-[1.5px] border-[var(--color-rule)]">
        <h1 className="text-2xl sm:text-[30px] font-extrabold text-[var(--color-ink)] leading-tight">
          Settings
        </h1>
        <p className="text-[13px] font-medium text-[var(--color-muted)] mt-1.5">
          GitHub tokens, device push alerts, and{' '}
          <span className="sticker-pill text-[11px] font-extrabold mx-0.5">polling</span> preferences
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* GitHub Tokens & Accounts */}
        <Panel className="p-5 space-y-4">
          <SectionHeader
            title="GitHub tokens & accounts"
            description="Connect one or more Personal Access Tokens for different accounts or organizations"
            action={
              accounts.length > 0 ? (
                <Button
                  variant={showAddForm ? 'secondary' : 'primary'}
                  size="sm"
                  onClick={() => {
                    setShowAddForm((v) => !v);
                    setGhError(null);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.3} />
                  <span>{showAddForm ? 'Close' : 'Add token'}</span>
                </Button>
              ) : undefined
            }
          />

          {ghSuccess && (
            <NoticeBanner tone="ok" onDismiss={() => setGhSuccess(null)}>
              {ghSuccess}
            </NoticeBanner>
          )}

          {ghError && (
            <NoticeBanner tone="error" onDismiss={() => setGhError(null)}>
              {ghError}
            </NoticeBanner>
          )}

          {accounts.length > 0 && (
            <div className="space-y-2.5">
              {accounts.map((acc) => {
                const isEditingThis = editingAccountId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className="p-3.5 rounded-[14px] bg-[var(--color-paper-3)] border border-[var(--color-rule)] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {acc.avatarUrl && (
                          <img
                            src={acc.avatarUrl}
                            alt={acc.githubUsername}
                            className="w-10 h-10 rounded-full border-[1.5px] border-[var(--color-rule)] bg-[var(--color-paper-2)] shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-2">
                            <span className="text-sm font-bold text-[var(--color-ink)] truncate">
                              {acc.label || acc.displayName || acc.githubUsername}
                            </span>
                            {acc.isDefault && <StatusBadge tone="ok">Default</StatusBadge>}
                          </div>
                          <div className="text-xs font-medium text-[var(--color-muted)] truncate mt-0.5">
                            @{acc.githubUsername}
                            {acc.email ? ` (${acc.email})` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!acc.isDefault && (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={updateAccountMutation.isPending}
                            onClick={() =>
                              updateAccountMutation.mutate({
                                id: acc.id,
                                patch: { isDefault: true },
                              })
                            }
                            className="bg-[var(--color-paper-2)]"
                            title="Make default GitHub token"
                          >
                            <Star className="w-3 h-3" strokeWidth={2.2} />
                            <span>Set default</span>
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="icon"
                          disabled={updateAccountMutation.isPending}
                          onClick={() => {
                            if (isEditingThis) {
                              setEditingAccountId(null);
                              setEditingLabel('');
                            } else {
                              setEditingAccountId(acc.id);
                              setEditingLabel(acc.label ?? '');
                            }
                          }}
                          title="Edit token label"
                          aria-label={`Edit label for ${acc.githubUsername}`}
                          className="bg-[var(--color-paper-2)]"
                        >
                          <Pencil className="w-3.5 h-3.5 shrink-0" strokeWidth={2.1} />
                        </Button>
                        <Button
                          variant="secondary"
                          size="icon"
                          disabled={disconnectMutation.isPending}
                          onClick={() => setDisconnectTarget(acc)}
                          title="Remove token"
                          aria-label={`Disconnect ${acc.githubUsername}`}
                          className="bg-[var(--color-paper-2)] text-[var(--color-ink-2)] hover:text-[var(--color-bad)] hover:bg-[var(--color-bad-soft)] hover:border-[var(--color-danger)] hover:shadow-[0_2px_0_var(--color-danger)]"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2.1} />
                        </Button>
                      </div>
                    </div>

                    {isEditingThis && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          updateAccountMutation.mutate({
                            id: acc.id,
                            patch: { label: editingLabel.trim() || null },
                          });
                        }}
                        className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[var(--color-rule)]"
                      >
                        <Input
                          type="text"
                          value={editingLabel}
                          onChange={(e) => setEditingLabel(e.target.value)}
                          placeholder="Label (e.g. Work, Personal, Client)"
                          className="w-full sm:w-auto sm:flex-1 h-9 min-h-9"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            className="h-9"
                            disabled={updateAccountMutation.isPending}
                          >
                            Save
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="h-9 bg-[var(--color-paper-2)]"
                            onClick={() => {
                              setEditingAccountId(null);
                              setEditingLabel('');
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {isAddFormVisible && (
            <form
              onSubmit={handleConnectSubmit}
              className={`space-y-3.5 ${accounts.length > 0 ? 'pt-3.5 border-t-[1.5px] border-[var(--color-rule)]' : 'pt-3 border-t-[1.5px] border-[var(--color-rule)]'}`}
            >
              <div className="p-3 rounded-[14px] bg-[var(--color-paper-3)] border border-[var(--color-rule)] text-xs font-medium text-[var(--color-ink-2)] flex items-start gap-2.5 leading-relaxed">
                <ShieldCheck
                  className="w-4 h-4 text-[var(--color-ink)] shrink-0 mt-0.5"
                  strokeWidth={2}
                />
                <span>
                  Use a read-only fine-grained GitHub PAT (Metadata, Contents, Pull Requests). Each token is encrypted with AES-256-GCM on the server.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Input
                  type="text"
                  value={label}
                  disabled={connectMutation.isPending}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Label (e.g. Work, Personal)"
                />
                <Input
                  type="text"
                  value={ghUsername}
                  disabled={connectMutation.isPending}
                  onChange={(e) => setGhUsername(e.target.value)}
                  placeholder="GitHub username (optional)"
                />
                <Input
                  type="text"
                  value={displayName}
                  disabled={connectMutation.isPending}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Display name (optional)"
                />
                <Input
                  type="email"
                  value={ghEmail}
                  disabled={connectMutation.isPending}
                  onChange={(e) => setGhEmail(e.target.value)}
                  placeholder="Email address (optional)"
                />
                <Input
                  type="password"
                  required
                  value={pat}
                  disabled={connectMutation.isPending}
                  onChange={(e) => setPat(e.target.value)}
                  placeholder="GitHub Personal Access Token"
                  className="sm:col-span-2"
                />
              </div>

              {accounts.length > 0 && (
                <label className="inline-flex items-center gap-2 text-xs font-bold text-[var(--color-ink)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={makeDefault}
                    onChange={(e) => setMakeDefault(e.target.checked)}
                    className="w-4 h-4 rounded accent-[var(--color-ink)]"
                  />
                  <span>Make this the default GitHub token</span>
                </label>
              )}

              <div className="flex items-center gap-2">
                <Button type="submit" variant="primary" size="md" disabled={connectMutation.isPending}>
                  {connectMutation.isPending ? 'Validating token' : 'Validate and connect'}
                </Button>
                {accounts.length > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    disabled={connectMutation.isPending}
                    onClick={() => setShowAddForm(false)}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          )}
        </Panel>

        {/* Push Notifications */}
        <Panel className="p-5 space-y-4">
          <SectionHeader
            title="Push notifications"
            description="Deliver Web Push alerts to this browser or iPhone Home Screen"
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => testNotificationMutation.mutate()}
                disabled={testNotificationMutation.isPending}
              >
                <Send className="w-3.5 h-3.5" strokeWidth={2} />
                <span>
                  {testNotificationMutation.isPending ? 'Sending' : 'Test notification'}
                </span>
              </Button>
            }
          />

          <div className="border-t-[1.5px] border-[var(--color-rule)] pt-1">
            <Switch
              label="Enable push on this device"
              description={
                isPushSupported()
                  ? 'Receive real-time alerts when qualifying commits or PRs are detected'
                  : 'Requires a supported browser or iOS Home Screen PWA (iOS 16.4+)'
              }
              checked={displayedDevicePushEnabled}
              disabled={!isPushSupported() || isTogglingPush}
              onChange={handleTogglePush}
            />
          </div>

          {pushBanner && (
            <NoticeBanner tone={pushBanner.tone} onDismiss={() => setPushBanner(null)}>
              {pushBanner.message}
            </NoticeBanner>
          )}

          <div className="p-3.5 rounded-[14px] bg-[var(--color-paper-3)] border border-[var(--color-rule)] text-xs font-medium text-[var(--color-muted)] space-y-1 leading-relaxed">
            <div className="font-bold text-[var(--color-ink)] flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" strokeWidth={2.1} />
              <span>iPhone Home Screen setup (iOS 16.4+)</span>
            </div>
            <p>1. Open GitPulse in Safari on your iPhone over HTTPS.</p>
            <p>2. Tap Share, then Add to Home Screen.</p>
            <p>3. Launch from your Home Screen and turn on the switch above.</p>
          </div>
        </Panel>
      </div>

      {/* Monitoring Preferences */}
      {settings && (
        <Panel className="p-5 space-y-2">
          <SectionHeader title="Monitoring preferences" />

          {prefsError && (
            <NoticeBanner tone="error" onDismiss={() => setPrefsError(null)}>
              {prefsError}
            </NoticeBanner>
          )}

          <div className="divide-y divide-[var(--color-rule)] border-t-[1.5px] border-[var(--color-rule)] mt-3">
            <Switch
              label="Automatic 30-minute polling"
              description="Check all active repositories every 30 minutes in the background"
              checked={settings.autoPollingEnabled}
              onChange={(v) => updateSettingsMutation.mutate({ autoPollingEnabled: v })}
            />
            <Switch
              label="Monitor commits"
              description="Detect new commits pushed by monitored developers"
              checked={settings.monitorCommits}
              onChange={(v) => updateSettingsMutation.mutate({ monitorCommits: v })}
            />
            <Switch
              label="Monitor new pull requests"
              description="Detect newly created PRs by monitored developers"
              checked={settings.monitorNewPrs}
              onChange={(v) => updateSettingsMutation.mutate({ monitorNewPrs: v })}
            />
            <Switch
              label="Monitor PR updates"
              description="Send alerts when a PR is merged, closed, or receives new commits"
              checked={settings.monitorPrUpdates}
              onChange={(v) => updateSettingsMutation.mutate({ monitorPrUpdates: v })}
            />
            <Switch
              label="Push notifications"
              description="Deliver Web Push alerts when new qualifying activities are saved"
              checked={settings.pushNotificationsEnabled}
              onChange={(v) => updateSettingsMutation.mutate({ pushNotificationsEnabled: v })}
            />
          </div>
        </Panel>
      )}

      {/* Polling Execution History */}
      <Panel className="p-5 space-y-3">
        <SectionHeader
          title="Polling execution history"
          description="Recent manual and scheduled cron runs"
        />
        {logs.length === 0 ? (
          <p className="text-xs font-medium text-[var(--color-muted)] py-4 border-t-[1.5px] border-[var(--color-rule)]">
            No polling runs recorded yet
          </p>
        ) : (
          <div className="divide-y divide-[var(--color-rule)] border-t-[1.5px] border-[var(--color-rule)] max-h-72 overflow-y-auto">
            {logs.slice(0, 15).map((log) => (
              <div key={log.id} className="py-3.5 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-[var(--color-ink)] truncate">
                      {log.repositoryFullName || 'All repositories'}
                    </span>
                    <span className="font-mono-measured text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-paper-3)] border border-[var(--color-rule)] text-[var(--color-ink)] shrink-0">
                      {log.triggerType}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-medium text-[var(--color-muted)]">
                    <span className="font-mono-measured">{formatDateTime(log.startedAt)}</span>
                    <span className="font-mono-measured">{log.activitiesFound} new</span>
                    {log.errorMessage && (
                      <span className="font-bold text-[var(--color-bad)]">{log.errorMessage}</span>
                    )}
                  </div>
                </div>
                <StatusBadge
                  tone={
                    log.status === 'SUCCESS'
                      ? 'ok'
                      : log.status === 'FAILED'
                        ? 'bad'
                        : 'neutral'
                  }
                >
                  {log.status === 'SUCCESS'
                    ? 'Success'
                    : log.status === 'FAILED'
                      ? 'Failed'
                      : 'Running'}
                </StatusBadge>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(disconnectTarget)}
        title={`Disconnect @${disconnectTarget?.githubUsername ?? ''}?`}
        description="Removing this GitHub token preserves your repositories, checkpoints, and activity history. Any repositories assigned to it will need another active token."
        confirmLabel="Disconnect token"
        destructive
        loading={disconnectMutation.isPending}
        onCancel={() => setDisconnectTarget(null)}
        onConfirm={() => disconnectTarget && disconnectMutation.mutate(disconnectTarget.id)}
      />
    </div>
  );
}
