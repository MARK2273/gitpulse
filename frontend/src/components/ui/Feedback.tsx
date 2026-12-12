import { ReactNode } from 'react';
import { X } from 'lucide-react';

export function SkeletonRow() {
  return (
    <div className="p-4 flex items-center justify-between gap-4">
      <div className="space-y-2 flex-1 min-w-0">
        <div className="h-3.5 w-44 rounded-full bg-[var(--color-paper-3)]" />
        <div className="h-3 w-64 max-w-full rounded-full bg-[var(--color-paper-3)] opacity-75" />
      </div>
      <div className="h-8 w-20 rounded-full bg-[var(--color-paper-3)] shrink-0" />
    </div>
  );
}

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="rounded-[var(--radius-panel)] bg-[var(--color-paper-2)] border-[1.5px] border-[var(--color-rule)] shadow-[var(--shadow-card)] divide-y divide-[var(--color-rule)]">
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonRow key={i} />
      ))}
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="rounded-[var(--radius-panel)] bg-[var(--color-paper-2)] border-[1.5px] border-[var(--color-rule)] shadow-[var(--shadow-card)] px-6 py-10 text-center flex flex-col items-center">
      {icon && (
        <div className="w-12 h-12 rounded-2xl bg-[var(--color-paper-3)] border-[1.5px] border-[var(--color-rule)] flex items-center justify-center text-[var(--color-ink)] mb-3.5">
          {icon}
        </div>
      )}
      <p className="text-[15px] font-bold text-[var(--color-ink)]">{title}</p>
      <p className="text-xs font-medium text-[var(--color-muted)] mt-1 max-w-sm leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">{action}</div>}
    </div>
  );
}

interface NoticeBannerProps {
  tone?: 'info' | 'warn' | 'error' | 'ok';
  children: ReactNode;
  onDismiss?: () => void;
  action?: ReactNode;
}

const bannerTones = {
  info: 'bg-[var(--color-pr-soft)] border-[var(--color-pr-border)] text-[var(--color-ink)] shadow-[0_2px_0_var(--color-pr-border)]',
  warn: 'bg-[var(--color-warn-soft)] border-[var(--color-warn-border)] text-[var(--color-ink)] shadow-[0_2px_0_var(--color-warn-border)]',
  error: 'bg-[var(--color-bad-soft)] border-[var(--color-bad-border)] text-[var(--color-bad)] shadow-[0_2px_0_var(--color-bad-border)]',
  ok: 'bg-[var(--color-ok-soft)] border-[var(--color-ok-border)] text-[var(--color-ok)] shadow-[0_2px_0_var(--color-ok-border)]',
};

export function NoticeBanner({
  tone = 'info',
  children,
  onDismiss,
  action,
}: NoticeBannerProps) {
  return (
    <div
      className={`px-4 py-3 rounded-[var(--radius-row)] border-[1.5px] text-xs font-semibold flex items-center justify-between gap-3 ${bannerTones[tone]}`}
    >
      <div className="min-w-0 leading-relaxed">{children}</div>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss message"
            className="p-1 rounded-full opacity-75 hover:opacity-100 hover:bg-black/5 transition-opacity cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
