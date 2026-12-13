import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { invalidateNotificationQueries } from '../api/invalidations';
import { Button } from '../components/ui/Button';
import { EmptyState, NoticeBanner, SkeletonList } from '../components/ui/Feedback';
import { Panel } from '../components/ui/Panel';
import { NotificationItem } from '../types';
import { formatRelativeTime, useTimeTick } from '../utils/time';

type NotifFilter = 'ALL' | 'UNREAD' | 'READ' | 'COMMIT' | 'PR';

interface NotificationsResponse {
  notifications: NotificationItem[];
  unreadCount: number;
}

export function NotificationsPage() {
  useTimeTick(15000);
  const [filter, setFilter] = useState<NotifFilter>('ALL');
  const [banner, setBanner] = useState<{ tone: 'ok' | 'error'; message: string } | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['notifications', filter],
    queryFn: () => apiRequest<NotificationsResponse>(`/notifications?filter=${filter}`),
    placeholderData: keepPreviousData,
  });

  const notifMutationKey = ['notifications-read-mutation'] as const;

  const markReadMutation = useMutation({
    mutationKey: notifMutationKey,
    scope: { id: 'notifications-read' },
    mutationFn: (id: string) =>
      apiRequest(`/notifications/${id}/read`, { method: 'PATCH' }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previousQueries = queryClient.getQueriesData<NotificationsResponse>({
        queryKey: ['notifications'],
      });

      for (const [key, cached] of previousQueries) {
        if (!cached) continue;
        const queryFilter = Array.isArray(key) ? (key[1] as NotifFilter | undefined) : undefined;
        const wasUnread = cached.notifications.some((n) => n.id === id && !n.isRead);
        const nextUnreadCount = Math.max(0, cached.unreadCount - (wasUnread ? 1 : 0));

        const updatedList =
          queryFilter === 'UNREAD'
            ? cached.notifications.filter((n) => n.id !== id)
            : cached.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n));

        queryClient.setQueryData<NotificationsResponse>(key, {
          notifications: updatedList,
          unreadCount: nextUnreadCount,
        });
      }

      return { previousQueries };
    },
    onError: (err, _id, ctx) => {
      if (ctx?.previousQueries) {
        for (const [key, cached] of ctx.previousQueries) {
          queryClient.setQueryData(key, cached);
        }
      }
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to mark notification read',
      });
    },
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey: notifMutationKey }) === 1) {
        await invalidateNotificationQueries(queryClient);
      }
    },
  });

  const markAllReadMutation = useMutation({
    mutationKey: notifMutationKey,
    scope: { id: 'notifications-read' },
    mutationFn: () => apiRequest('/notifications/read-all', { method: 'PATCH' }),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });
      const previousQueries = queryClient.getQueriesData<NotificationsResponse>({
        queryKey: ['notifications'],
      });

      for (const [key, cached] of previousQueries) {
        if (!cached) continue;
        const queryFilter = Array.isArray(key) ? (key[1] as NotifFilter | undefined) : undefined;
        queryClient.setQueryData<NotificationsResponse>(key, {
          notifications:
            queryFilter === 'UNREAD'
              ? []
              : cached.notifications.map((n) => ({ ...n, isRead: true })),
          unreadCount: 0,
        });
      }

      return { previousQueries };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previousQueries) {
        for (const [key, cached] of ctx.previousQueries) {
          queryClient.setQueryData(key, cached);
        }
      }
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to mark all notifications read',
      });
    },
    onSettled: async () => {
      if (queryClient.isMutating({ mutationKey: notifMutationKey }) === 1) {
        await invalidateNotificationQueries(queryClient);
      }
    },
  });

  const testPushMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ success: boolean; message: string }>('/notifications/test', {
        method: 'POST',
      }),
    onSuccess: async (res) => {
      await invalidateNotificationQueries(queryClient);
      setBanner({ tone: 'ok', message: res.message });
      setTimeout(() => setBanner(null), 6000);
    },
    onError: (err) => {
      setBanner({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to send test push',
      });
      setTimeout(() => setBanner(null), 6000);
    },
  });

  const notifications = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  return (
    <div className="space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 pb-5 border-b-[1.5px] border-[var(--color-rule)]">
        <div>
          <h1 className="text-2xl sm:text-[30px] font-extrabold text-[var(--color-ink)] leading-tight">
            Notifications
          </h1>
          <p className="text-[13px] font-medium text-[var(--color-muted)] mt-1.5">
            {unreadCount > 0 ? (
              <>
                <span className="sticker-pill text-[11px] font-extrabold mr-1.5">
                  {unreadCount} unread
                </span>
                alert(s) waiting
              </>
            ) : (
              'All caught up'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            variant="primary"
            size="md"
            onClick={() => testPushMutation.mutate()}
            disabled={testPushMutation.isPending}
          >
            <Send className="w-3.5 h-3.5" strokeWidth={2.2} />
            <span>{testPushMutation.isPending ? 'Sending' : 'Test push'}</span>
          </Button>
          {unreadCount > 0 && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => markAllReadMutation.mutate()}
              disabled={markAllReadMutation.isPending}
            >
              <CheckCheck className="w-4 h-4" strokeWidth={2.2} />
              <span>{markAllReadMutation.isPending ? 'Marking' : 'Mark all read'}</span>
            </Button>
          )}
        </div>
      </header>

      {banner && (
        <NoticeBanner tone={banner.tone} onDismiss={() => setBanner(null)}>
          {banner.message}
        </NoticeBanner>
      )}

      {/* Segmented Filters */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="inline-flex flex-wrap bg-[var(--color-paper-3)] border-[1.5px] border-[var(--color-rule)] rounded-2xl sm:rounded-full p-1 gap-1 sm:gap-0.5">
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
              className={`h-8 px-3 sm:px-3.5 rounded-xl sm:rounded-full text-xs font-bold motion-safe:transition-[background-color,color,box-shadow] duration-[var(--dur-micro)] cursor-pointer ${
                filter === item.id
                  ? 'bg-[var(--color-paper-2)] text-[var(--color-ink)] border border-[var(--color-rule)] shadow-[0_2px_0_var(--color-rule)]'
                  : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {isFetching && !isLoading && (
          <span className="text-xs font-bold text-[var(--color-muted)] font-mono-measured">
            Updating
          </span>
        )}
      </div>

      {isLoading ? (
        <SkeletonList rows={4} />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-6 h-6" strokeWidth={1.8} />}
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
                className={`relative p-4 sm:p-5 flex items-start gap-3.5 transition-colors duration-[var(--dur-micro)] ${
                  n.isRead
                    ? 'bg-[var(--color-paper-2)] hover:bg-[var(--color-paper)]/65'
                    : 'bg-[#FFFBEB] hover:bg-[#FEF3C7]/45'
                }`}
              >
                {!n.isRead && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2.5 bottom-2.5 w-[3.5px] rounded-r-full bg-[var(--color-accent)]"
                  />
                )}
                {n.developerAvatarUrl ? (
                  <div className="relative shrink-0 mt-0.5">
                    <img
                      src={n.developerAvatarUrl}
                      alt={n.developerUsername}
                      className="w-9 h-9 rounded-xl border-[1.5px] border-[var(--color-rule)] object-cover bg-[var(--color-paper-3)]"
                    />
                    <span
                      aria-hidden="true"
                      className={`absolute -bottom-1 -right-1 w-4 h-4 rounded-full border flex items-center justify-center ${
                        isCommit
                          ? 'bg-[var(--color-ok-soft)] border-[var(--color-ok-border)] text-[var(--color-ok)]'
                          : 'bg-[var(--color-pr-soft)] border-[var(--color-pr-border)] text-[var(--color-pr)]'
                      }`}
                    >
                      {isCommit ? (
                        <GitCommitHorizontal className="w-2.5 h-2.5" strokeWidth={2.5} />
                      ) : (
                        <GitPullRequest className="w-2.5 h-2.5" strokeWidth={2.5} />
                      )}
                    </span>
                  </div>
                ) : (
                  <div
                    className={`w-9 h-9 rounded-xl border-[1.5px] flex items-center justify-center shrink-0 mt-0.5 ${
                      isCommit
                        ? 'bg-[var(--color-ok-soft)] border-[var(--color-ok-border)] text-[var(--color-ok)]'
                        : 'bg-[var(--color-pr-soft)] border-[var(--color-pr-border)] text-[var(--color-pr)]'
                    }`}
                  >
                    {isCommit ? (
                      <GitCommitHorizontal className="w-4 h-4" strokeWidth={2.2} />
                    ) : (
                      <GitPullRequest className="w-4 h-4" strokeWidth={2.2} />
                    )}
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[13px] font-bold text-[var(--color-ink)] truncate">
                      {n.title}
                    </span>
                    <span className="font-mono-measured font-semibold text-[11px] text-[var(--color-muted)] shrink-0">
                      {formatRelativeTime(n.sentAt)}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-[var(--color-ink-2)] whitespace-pre-line break-words leading-relaxed">
                    {n.body}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <a
                      href={n.githubUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--color-paper-3)] border border-[var(--color-rule)] text-[11px] font-bold text-[var(--color-ink)] hover:bg-[var(--color-paper-4)] transition-colors"
                    >
                      <span>Open on GitHub</span>
                      <ExternalLink className="w-3 h-3" strokeWidth={2} />
                    </a>
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => markReadMutation.mutate(n.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--color-accent)] border-[1.5px] border-[var(--color-accent-lip)] shadow-[0_2px_0_var(--color-accent-lip)] text-[11px] font-bold text-[var(--color-ink)] hover:bg-[var(--color-accent-hover)] active:translate-y-[1px] cursor-pointer transition-all"
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={2.3} />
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
