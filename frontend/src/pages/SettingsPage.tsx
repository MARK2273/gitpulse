import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, ShieldCheck, Smartphone, Unlink } from 'lucide-react';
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
  const [pat, setPat] = useState('');
  const [ghUsername, setGhUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [ghEmail, setGhEmail] = useState('');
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
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  useEffect(() => {
    void getPushSubscriptionEndpoint().then(setLocalEndpoint);
  }, []);

  const { data: ghData } = useQuery({
    queryKey: ['github', 'profile'],
    queryFn: () => apiRequest<{ profile: GitHubProfile | null }>('/github/profile'),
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
      apiRequest<{ profile: GitHubProfile }>('/github/connect', {
        method: 'POST',
        body: JSON.stringify({
          personalAccessToken: pat,
          githubUsername: ghUsername || undefined,
          displayName: displayName || undefined,
          email: ghEmail || undefined,
        }),
      }),
    onSuccess: async (res) => {
      setPat('');
      setGhError(null);
      await invalidateGitHubQueries(queryClient);
      setGhSuccess(`Connected @${res.profile.githubUsername}`);
    },
    onError: (err) => {
      setGhSuccess(null);
      setGhError(err instanceof Error ? err.message : 'Failed to validate GitHub token');
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () => apiRequest('/github/disconnect', { method: 'DELETE' }),
    onSuccess: async () => {
      setConfirmDisconnect(false);
      setGhError(null);
      await invalidateGitHubQueries(queryClient);
      setGhSuccess('Disconnected GitHub account');
    },
    onError: (err) => {
      setConfirmDisconnect(false);
      setGhError(err instanceof Error ? err.message : 'Failed to disconnect GitHub account');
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

  const profile = ghData?.profile;
  const settings = settingsData?.settings;
  const logs = logsData?.logs ?? [];

  return (
    <div className="space-y-8">
      <header className="pb-5 border-b-[1.5px] border-[var(--color-rule)]">
        <h1 className="text-2xl sm:text-[30px] font-extrabold text-[var(--color-ink)] leading-tight">
          Settings
        </h1>
        <p className="text-[13px] font-medium text-[var(--color-muted)] mt-1.5">
          GitHub credentials, device push alerts, and{' '}
          <span className="sticker-pill text-[11px] font-extrabold mx-0.5">polling</span> preferences
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* GitHub Integration */}
        <Panel className="p-5 space-y-4">
          <SectionHeader
            title="GitHub integration"
            action={profile ? <StatusBadge tone="ok">Connected</StatusBadge> : undefined}
          />

          {ghSuccess && (
            <NoticeBanner tone="ok" onDismiss={() => setGhSuccess(null)}>
              {ghSuccess}
            </NoticeBanner>
          )}

          {profile ? (
            <div className="p-3.5 rounded-[14px] bg-[var(--color-paper-3)] border border-[var(--color-rule)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {profile.avatarUrl && (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.githubUsername}
                    className="w-10 h-10 rounded-full border-[1.5px] border-[var(--color-rule)] bg-[var(--color-paper-2)] shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--color-ink)] truncate">
                    {profile.displayName || profile.githubUsername}
                  </div>
                  <div className="text-xs font-medium text-[var(--color-muted)] truncate">
                    @{profile.githubUsername}
                    {profile.email ? ` (${profile.email})` : ''}
                  </div>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={disconnectMutation.isPending}
                onClick={() => setConfirmDisconnect(true)}
                className="bg-[var(--color-paper-2)] hover:text-[var(--color-bad)] hover:bg-[var(--color-bad-soft)] hover:border-[var(--color-bad-border)] shrink-0"
              >
                <Unlink className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Disconnect</span>
              </Button>
            </div>
          ) : (
            <form
              onSubmit={handleConnectSubmit}
              className="space-y-3.5 pt-3 border-t-[1.5px] border-[var(--color-rule)]"
            >
              <div className="p-3 rounded-[14px] bg-[var(--color-paper-3)] border border-[var(--color-rule)] text-xs font-medium text-[var(--color-ink-2)] flex items-start gap-2.5 leading-relaxed">
                <ShieldCheck
                  className="w-4 h-4 text-[var(--color-ink)] shrink-0 mt-0.5"
                  strokeWidth={2}
                />
                <span>
                  Use a read-only fine-grained GitHub PAT (Metadata, Contents, Pull Requests). Your token is encrypted with AES-256-GCM on the server.
                </span>
              </div>

              {ghError && (
                <NoticeBanner tone="error" onDismiss={() => setGhError(null)}>
                  {ghError}
                </NoticeBanner>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                  className="sm:col-span-2"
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

              <Button type="submit" variant="primary" size="md" disabled={connectMutation.isPending}>
                {connectMutation.isPending ? 'Validating token' : 'Validate and connect'}
              </Button>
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
        open={confirmDisconnect}
        title="Disconnect GitHub account?"
        description="Disconnecting your GitHub token stops repository polling until a new token is connected."
        confirmLabel="Disconnect"
        destructive
        loading={disconnectMutation.isPending}
        onCancel={() => setConfirmDisconnect(false)}
        onConfirm={() => disconnectMutation.mutate()}
      />
    </div>
  );
}
