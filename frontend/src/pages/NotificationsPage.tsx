import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  GitCommitHorizontal,
  GitPullRequest,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { NotificationItem } from '../types';
import { formatRelativeTime, useTimeTick } from '../utils/time';

type NotifFilter = 'ALL' | 'UNREAD' | 'READ' | 'COMMIT' | 'PR';

export function NotificationsPage() {
  useTimeTick(15000);
  const [filter, setFilter] = useState<NotifFilter>('ALL');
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

  const notifications = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Notifications</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {unreadCount > 0 ? `${unreadCount} unread alert(s)` : 'All caught up'}
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => markAllReadMutation.mutate()}
            disabled={markAllReadMutation.isPending}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: 'ALL', label: 'All' },
            { id: 'UNREAD', label: 'Unread' },
            { id: 'READ', label: 'Read' },
            { id: 'COMMIT', label: 'Commits' },
            { id: 'PR', label: 'Pull Requests' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
              filter === item.id
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="p-6 rounded-2xl bg-white border border-slate-200/80 text-xs text-slate-500 text-center">
          Loading notifications...
        </div>
      ) : notifications.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white border border-slate-200/80 text-center space-y-2">
          <Bell className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-800">No notifications</p>
          <p className="text-xs text-slate-500">
            Alerts will appear here when qualifying commits or PRs are detected.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start gap-3 ${
                n.isRead ? 'bg-white' : 'bg-slate-50/70'
              }`}
            >
              <div
                className={`mt-0.5 p-2 rounded-xl shrink-0 ${
                  n.activityType === 'COMMIT'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-sky-50 text-sky-700'
                }`}
              >
                {n.activityType === 'COMMIT' ? (
                  <GitCommitHorizontal className="w-4 h-4" />
                ) : (
                  <GitPullRequest className="w-4 h-4" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {n.title}
                  </span>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {formatRelativeTime(n.sentAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 whitespace-pre-line break-words">
                  {n.body}
                </p>
                <div className="flex items-center justify-between pt-1">
                  <a
                    href={n.githubUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
                  >
                    <span>Open on GitHub</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => markReadMutation.mutate(n.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Mark read</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
