import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, ShieldCheck, Smartphone, Unlink } from 'lucide-react';
import { apiRequest } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Button } from '../components/ui/Button';
import { NoticeBanner } from '../components/ui/Feedback';
import { Input } from '../components/ui/Input';
import { Panel, SectionHeader } from '../components/ui/Panel';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Switch } from '../components/ui/Switch';
import { GitHubProfile, PollingLog, UserSettings } from '../types';
import {
  clearLocalPushSubscription,
  getPushSubscriptionEndpoint,
  isPushSupported,
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
} from '../utils/push';
import { formatDateTime } from '../utils/time';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const [pat, setPat] = useState('');
  const [ghUsername, setGhUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [ghEmail, setGhEmail] = useState('');
  const [ghError, setGhError] = useState<string | null>(null);
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [localEndpoint, setLocalEndpoint] = useState<string | null>(null);
  const [isTogglingPush, setIsTogglingPush] = useState(false);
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
    queryFn: () =>
      apiRequest<{ settings: UserSettings; subscribedEndpoints?: string[] }>('/settings'),
  });

  const serverAllowsPush = Boolean(settingsData?.settings?.pushNotificationsEnabled);
  const serverHasEndpoint = Boolean(
    localEndpoint && settingsData?.subscribedEndpoints?.includes(localEndpoint),
  );
  const devicePushEnabled = Boolean(localEndpoint && serverAllowsPush && serverHasEndpoint);

  // If the backend disabled push or removed this device's subscription, clean up any stale local browser subscription
  useEffect(() => {
    if (!settingsData || !localEndpoint || isTogglingPush || settingsFetching) return;
    if (!serverAllowsPush || !serverHasEndpoint) {
      void clearLocalPushSubscription().then(() => setLocalEndpoint(null));
    }
  }, [
    settingsData,
    localEndpoint,
    isTogglingPush,
    settingsFetching,
    serverAllowsPush,
    serverHasEndpoint,
  ]);

  const { data: logsData } = useQuery({
    queryKey: ['monitoring', 'logs'],
    queryFn: () => apiRequest<{ logs: PollingLog[] }>('/monitoring/logs'),
  });

  const connectMutation = useMutation({
    mutationFn: () =>
      apiRequest('/github/connect', {
        method: 'POST',
        body: JSON.stringify({
          personalAccessToken: pat,
          githubUsername: ghUsername || undefined,
          displayName: displayName || undefined,
          email: ghEmail || undefined,
        }),
      }),
    onSuccess: async () => {
      setPat('');
      setGhError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['github'] }),
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
      ]);
    },
    onError: (err) => {
      setGhError(err instanceof Error ? err.message : 'Failed to validate GitHub token');
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () => apiRequest('/github/disconnect', { method: 'DELETE' }),
    onSuccess: async () => {
      setConfirmDisconnect(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['github'] }),
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
      ]);
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: (patch: Partial<UserSettings>) =>
      apiRequest('/settings', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settings'] }),
        queryClient.invalidateQueries({ queryKey: ['monitoring'] }),
      ]);
    },
  });

  const testNotificationMutation = useMutation({
    mutationFn: () =>
      apiRequest<{
        success: boolean;
        message: string;
        deliveredCount: number;
        subscribersCount: number;
      }>('/notifications/test', { method: 'POST' }),
    onSuccess: (data) => {
      setPushMessage(data.message);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setPushMessage(err instanceof Error ? err.message : 'Failed to send test notification');
    },
  });

  async function handleTogglePush(nextEnabled: boolean) {
    if (isTogglingPush) return;
    setPushMessage(null);
    setIsTogglingPush(true);
    try {
      if (nextEnabled) {
        const result = await subscribeToPushNotifications();
        if (result.subscribed) {
          const endpoint = await getPushSubscriptionEndpoint();
          await updateSettingsMutation.mutateAsync({ pushNotificationsEnabled: true });
          await queryClient.refetchQueries({ queryKey: ['settings'] });
          setLocalEndpoint(endpoint);
          setPushMessage('Push notifications enabled on this device');
        } else {
          setLocalEndpoint(null);
          setPushMessage(result.reason ?? 'Could not enable push notifications');
        }
      } else {
        await unsubscribeFromPushNotifications();
        setLocalEndpoint(null);
        await updateSettingsMutation.mutateAsync({ pushNotificationsEnabled: false });
        await queryClient.refetchQueries({ queryKey: ['settings'] });
        setPushMessage('Push notifications disabled for this device');
      }
    } finally {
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
      <header className="pb-4 border-b border-[var(--color-rule)]">
        <h1 className="text-2xl sm:text-[28px] font-medium text-[var(--color-ink)] leading-tight">
          Settings
        </h1>
        <p className="text-[13px] text-[var(--color-muted)] mt-1">
          GitHub credentials, push notifications, and polling preferences
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* GitHub Integration */}
        <Panel className="p-4 sm:p-5 space-y-4">
          <SectionHeader
            title="GitHub integration"
            action={profile ? <StatusBadge tone="ok">Connected</StatusBadge> : undefined}
          />

          {profile ? (
            <div className="pt-3 border-t border-[var(--color-rule)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {profile.avatarUrl && (
                  <img
                    src={profile.avatarUrl}
                    alt={profile.githubUsername}
                    className="w-10 h-10 rounded-full border border-[var(--color-rule)] shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--color-ink)] truncate">
                    {profile.displayName || profile.githubUsername}
                  </div>
                  <div className="text-xs text-[var(--color-muted)] truncate">
                    @{profile.githubUsername}
                    {profile.email ? ` (${profile.email})` : ''}
                  </div>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setConfirmDisconnect(true)}
                className="hover:text-[var(--color-bad)] hover:border-[var(--color-bad)] shrink-0"
              >
                <Unlink className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>Disconnect</span>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleConnectSubmit} className="space-y-3 pt-2 border-t border-[var(--color-rule)]">
              <div className="text-xs text-[var(--color-ink-2)] flex items-start gap-2 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-[var(--color-muted)] shrink-0 mt-0.5" strokeWidth={1.6} />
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
                  onChange={(e) => setGhUsername(e.target.value)}
                  placeholder="GitHub username (optional)"
                />
                <Input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Display name (optional)"
                />
                <Input
                  type="email"
                  value={ghEmail}
                  onChange={(e) => setGhEmail(e.target.value)}
                  placeholder="Email address (optional)"
                  className="sm:col-span-2"
                />
                <Input
                  type="password"
                  required
                  value={pat}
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
        <Panel className="p-4 sm:p-5 space-y-4">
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
                <Send className="w-3.5 h-3.5" strokeWidth={1.6} />
                <span>
                  {testNotificationMutation.isPending ? 'Sending' : 'Test notification'}
                </span>
              </Button>
            }
          />

          <div className="border-t border-[var(--color-rule)]">
            <Switch
              label="Enable push on this device"
              description={
                isPushSupported()
                  ? 'Receive real-time alerts when qualifying commits or PRs are detected'
                  : 'Requires a supported browser or iOS Home Screen PWA (iOS 16.4+)'
              }
              checked={devicePushEnabled}
              disabled={!isPushSupported() || isTogglingPush}
              onChange={handleTogglePush}
            />
          </div>

          {pushMessage && (
            <NoticeBanner tone="info" onDismiss={() => setPushMessage(null)}>
              {pushMessage}
            </NoticeBanner>
          )}

          <div className="pt-3 border-t border-[var(--color-rule)] text-xs text-[var(--color-muted)] space-y-1 leading-relaxed">
            <div className="font-medium text-[var(--color-ink-2)] flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" strokeWidth={1.6} />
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
        <Panel className="p-4 sm:p-5 space-y-2">
          <SectionHeader title="Monitoring preferences" />

          <div className="divide-y divide-[var(--color-rule)] border-t border-[var(--color-rule)] mt-2">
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
      <Panel className="p-4 sm:p-5 space-y-3">
        <SectionHeader
          title="Polling execution history"
          description="Recent manual and scheduled cron runs"
        />
        {logs.length === 0 ? (
          <p className="text-xs text-[var(--color-muted)] py-4 border-t border-[var(--color-rule)]">
            No polling runs recorded yet
          </p>
        ) : (
          <div className="divide-y divide-[var(--color-rule)] border-t border-[var(--color-rule)] max-h-72 overflow-y-auto">
            {logs.slice(0, 15).map((log) => (
              <div
                key={log.id}
                className="py-3 flex items-center justify-between gap-4 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-[var(--color-ink)] truncate">
                      {log.repositoryFullName || 'All repositories'}
                    </span>
                    <span className="font-mono-measured text-[11px] px-1.5 py-0.5 rounded-[var(--radius-tag)] bg-[var(--color-paper-3)] text-[var(--color-ink-2)] shrink-0">
                      {log.triggerType}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--color-muted)]">
                    <span className="font-mono-measured">{formatDateTime(log.startedAt)}</span>
                    <span className="font-mono-measured">{log.activitiesFound} new</span>
                    {log.errorMessage && (
                      <span className="text-[var(--color-bad)]">{log.errorMessage}</span>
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
