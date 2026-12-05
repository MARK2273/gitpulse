import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BellRing,
  CheckCircle2,
  Github,
  Send,
  ShieldCheck,
  Sliders,
  Smartphone,
  Unlink,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GitHubProfile, PollingLog, UserSettings } from '../types';
import {
  getPushSubscriptionStatus,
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
  const [devicePushEnabled, setDevicePushEnabled] = useState(false);
  const [isTogglingPush, setIsTogglingPush] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  useEffect(() => {
    void getPushSubscriptionStatus().then(setDevicePushEnabled);
  }, []);

  const { data: ghData } = useQuery({
    queryKey: ['github', 'profile'],
    queryFn: () => apiRequest<{ profile: GitHubProfile | null }>('/github/profile'),
  });

  const { data: settingsData } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest<{ settings: UserSettings }>('/settings'),
  });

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
          setDevicePushEnabled(true);
          setPushMessage('Push notifications enabled on this device.');
          updateSettingsMutation.mutate({ pushNotificationsEnabled: true });
        } else {
          setDevicePushEnabled(false);
          setPushMessage(result.reason ?? 'Could not enable push notifications.');
        }
      } else {
        await unsubscribeFromPushNotifications();
        setDevicePushEnabled(false);
        updateSettingsMutation.mutate({ pushNotificationsEnabled: false });
        setPushMessage('Push notifications disabled for this device.');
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
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          GitHub credentials, push notifications, and polling preferences
        </p>
      </div>

      {/* GitHub Integration */}
      <section className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Github className="w-4 h-4" />
            <span>GitHub Integration</span>
          </h2>
          {profile && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium">
              <CheckCircle2 className="w-3 h-3" />
              Connected
            </span>
          )}
        </div>

        {profile ? (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/60 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {profile.avatarUrl && (
                <img
                  src={profile.avatarUrl}
                  alt={profile.githubUsername}
                  className="w-10 h-10 rounded-full border border-slate-200"
                />
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 truncate">
                  {profile.displayName || profile.githubUsername}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  @{profile.githubUsername}
                  {profile.email ? ` · ${profile.email}` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConfirmDisconnect(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-rose-200 hover:text-rose-700 text-xs font-medium text-slate-700"
            >
              <Unlink className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleConnectSubmit} className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 text-xs text-slate-600 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
              <span>
                Use a read-only fine-grained GitHub PAT (Metadata, Contents, Pull Requests). Your token is encrypted with AES-256-GCM on the server and never exposed to the browser.
              </span>
            </div>

            {ghError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {ghError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={ghUsername}
                onChange={(e) => setGhUsername(e.target.value)}
                placeholder="GitHub username (optional)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none"
              />
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Display name (optional)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none"
              />
              <input
                type="email"
                value={ghEmail}
                onChange={(e) => setGhEmail(e.target.value)}
                placeholder="Email address (optional)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none sm:col-span-2"
              />
              <input
                type="password"
                required
                value={pat}
                onChange={(e) => setPat(e.target.value)}
                placeholder="GitHub Personal Access Token (github_pat_... or ghp_...)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none sm:col-span-2"
              />
            </div>

            <button
              type="submit"
              disabled={connectMutation.isPending}
              className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              {connectMutation.isPending ? 'Validating Token...' : 'Validate & Connect GitHub'}
            </button>
          </form>
        )}
      </section>

      {/* Push Notifications */}
      <section className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <BellRing className="w-4 h-4" />
          <span>Push Notifications (iPhone &amp; Web)</span>
        </h2>

        <div className="flex items-center justify-between gap-4 py-1">
          <div>
            <div className="text-xs font-medium text-slate-900">
              Enable Push on This Device
            </div>
            <div className="text-[11px] text-slate-500">
              {isPushSupported()
                ? 'Receive instant Web Push notifications on this browser or iPhone Home Screen'
                : 'Push notifications require a supported browser or iOS Home Screen PWA (iOS 16.4+)'}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={devicePushEnabled}
            aria-label="Enable Push on This Device"
            disabled={!isPushSupported() || isTogglingPush}
            onClick={() => handleTogglePush(!devicePushEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
              devicePushEnabled ? 'bg-emerald-600' : 'bg-slate-200'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                devicePushEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => testNotificationMutation.mutate()}
            disabled={testNotificationMutation.isPending}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors shadow-2xs"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {testNotificationMutation.isPending ? 'Sending Test...' : 'Send Test Notification'}
            </span>
          </button>
        </div>

        {pushMessage && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
            {pushMessage}
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/60 text-xs text-slate-600 space-y-1.5">
          <div className="font-medium text-slate-800 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5" />
            <span>iPhone Home Screen Setup (iOS 16.4+)</span>
          </div>
          <p>
            1. Open GitPulse in <strong>Safari</strong> on your iPhone over HTTPS.
          </p>
          <p>
            2. Tap <strong>Share → Add to Home Screen</strong>.
          </p>
          <p>
            3. Launch GitPulse from your Home Screen and turn on the{' '}
            <strong>Enable Push on This Device</strong> switch above.
          </p>
        </div>
      </section>

      {/* Monitoring Preferences */}
      {settings && (
        <section className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Sliders className="w-4 h-4" />
            <span>Monitoring Preferences</span>
          </h2>

          <div className="divide-y divide-slate-100">
            <ToggleRow
              label="Automatic 30-Minute Polling"
              description="Check all active repositories every 30 minutes in the background"
              checked={settings.autoPollingEnabled}
              onChange={(v) => updateSettingsMutation.mutate({ autoPollingEnabled: v })}
            />
            <ToggleRow
              label="Monitor Commits"
              description="Detect new commits pushed by monitored developers"
              checked={settings.monitorCommits}
              onChange={(v) => updateSettingsMutation.mutate({ monitorCommits: v })}
            />
            <ToggleRow
              label="Monitor New Pull Requests"
              description="Detect newly created PRs by monitored developers"
              checked={settings.monitorNewPrs}
              onChange={(v) => updateSettingsMutation.mutate({ monitorNewPrs: v })}
            />
            <ToggleRow
              label="Monitor PR Updates (Merged / Closed / New Commits)"
              description="Send separate alerts when a PR is merged, closed, or receives new commits"
              checked={settings.monitorPrUpdates}
              onChange={(v) => updateSettingsMutation.mutate({ monitorPrUpdates: v })}
            />
            <ToggleRow
              label="Push Notifications"
              description="Deliver Web Push alerts when new qualifying activities are saved"
              checked={settings.pushNotificationsEnabled}
              onChange={(v) => updateSettingsMutation.mutate({ pushNotificationsEnabled: v })}
            />
          </div>
        </section>
      )}

      {/* Recent Polling Execution Logs */}
      <section className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Polling Execution History</h2>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-500">No polling runs recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
            {logs.slice(0, 15).map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-800 truncate">
                    {log.repositoryFullName || 'All Repositories'} · {log.triggerType}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {formatDateTime(log.startedAt)} · {log.activitiesFound} new
                    {log.errorMessage ? ` · ${log.errorMessage}` : ''}
                  </div>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    log.status === 'SUCCESS'
                      ? 'bg-emerald-50 text-emerald-700'
                      : log.status === 'FAILED'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {log.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmDisconnect}
        title="Disconnect GitHub Account?"
        description="Disconnecting your GitHub token will stop repository polling until a new token is connected."
        confirmLabel="Disconnect"
        destructive
        loading={disconnectMutation.isPending}
        onCancel={() => setConfirmDisconnect(false)}
        onConfirm={() => disconnectMutation.mutate()}
      />
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
      <div>
        <div className="text-xs font-medium text-slate-900">{label}</div>
        <div className="text-[11px] text-slate-500">{description}</div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 rounded accent-slate-900 shrink-0"
      />
    </label>
  );
}
