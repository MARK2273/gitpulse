import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  GitCommitHorizontal,
  GitPullRequest,
  Send,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { Button } from '../components/ui/Button';
import { EmptyState, NoticeBanner, SkeletonList } from '../components/ui/Feedback';
import { Panel } from '../components/ui/Panel';
import { NotificationItem } from '../types';
import { formatRelativeTime, useTimeTick } from '../utils/time';

type NotifFilter = 'ALL' | 'UNREAD' | 'READ' | 'COMMIT' | 'PR';

export function NotificationsPage() {
  useTimeTick(15000);
  const [filter, setFilter] = useState<NotifFilter>('ALL');
  const [testStatus, setTestStatus] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['notifications', filter],
    queryFn: () =>
      apiRequest<{ notifications: NotificationItem[]; unreadCount: number }>(
        `/notifications?filter=${filter}`,
      ),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'PATCH' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const testPushMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ success: boolean; message: string }>('/notifications/test', {
        method: 'POST',
      }),
    onSuccess: (res) => {
      setTestStatus(res.message);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setTimeout(() => setTestStatus(null), 6000);
    },
    onError: (err) => {
      setTestStatus(err instanceof Error ? err.message : 'Failed to send test push');
      setTimeout(() => setTestStatus(null), 6000);
    },
  });

  const notifications = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-4 border-b border-[var(--color-rule)]">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-medium text-[var(--color-ink)] leading-tight">
            Notifications
          </h1>
          <p className="text-[13px] text-[var(--color-muted)] mt-1">
            {unreadCount > 0 ? `${unreadCount} unread alert(s)` : 'All caught up'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="md"
            onClick={() => testPushMutation.mutate()}
            disabled={testPushMutation.isPending}
          >
            <Send className="w-3.5 h-3.5" strokeWidth={1.6} />
            <span>{testPushMutation.isPending ? 'Sending' : 'Test push'}</span>
          </Button>
          {unreadCount > 0 && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => markAllReadMutation.mutate()}
              disabled={markAllReadMutation.isPending}
            >
              <CheckCheck className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>Mark all read</span>
            </Button>
          )}
        </div>
      </header>

      {testStatus && (
        <NoticeBanner tone="ok" onDismiss={() => setTestStatus(null)}>
          {testStatus}
        </NoticeBanner>
      )}

      {/* Segmented Filters */}
      <div className="inline-flex flex-wrap bg-[var(--color-paper-3)] border border-[var(--color-rule)] rounded-[var(--radius-control)] p-0.5 gap-0.5">
        {(
          [
            { id: 'ALL', label: 'All' },
            { id: 'UNREAD', label: 'Unread' },
            { id: 'READ', label: 'Read' },
            { id: 'COMMIT', label: 'Commits' },
            { id: 'PR', label: 'Pull requests' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`h-8 px-3 rounded-[var(--radius-tag)] text-xs font-medium transition-[background-color,color] duration-[var(--dur-micro)] cursor-pointer ${
              filter === item.id
                ? 'bg-[var(--color-paper-2)] text-[var(--color-ink)] shadow-[var(--shadow-subtle)]'
                : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <SkeletonList rows={4} />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-7 h-7" strokeWidth={1.5} />}
          title="No notifications"
          description="Alerts will appear here when qualifying commits or pull requests are detected"
        />
      ) : (
        <Panel className="divide-y divide-[var(--color-rule)] overflow-hidden">
          {notifications.map((n) => {
            const isCommit = n.activityType === 'COMMIT';
            return (
              <div
                key={n.id}
                className={`relative p-4 flex items-start gap-3.5 transition-colors duration-[var(--dur-micro)] ${
                  n.isRead ? 'bg-[var(--color-paper-2)]' : 'bg-[var(--color-paper)]'
                }`}
              >
                {!n.isRead && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-0 bottom-0 w-0.5 bg-[var(--color-accent)]"
                  />
                )}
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
                    <span className="text-[13px] font-medium text-[var(--color-ink)] truncate">
                      {n.title}
                    </span>
                    <span className="font-mono-measured text-[11px] text-[var(--color-muted)] shrink-0">
                      {formatRelativeTime(n.sentAt)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--color-ink-2)] whitespace-pre-line break-words leading-relaxed">
                    {n.body}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <a
                      href={n.githubUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-ink-2)] hover:text-[var(--color-ink)]"
                    >
                      <span>Open on GitHub</span>
                      <ExternalLink className="w-3 h-3" strokeWidth={1.6} />
                    </a>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => markReadMutation.mutate(n.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={1.6} />
                        <span>Mark read</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </Panel>
      )}
    </div>
  );
}
