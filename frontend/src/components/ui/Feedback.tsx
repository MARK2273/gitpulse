import { ReactNode } from 'react';
import { X } from 'lucide-react';

export function SkeletonRow() {
  return (
    <div className="p-4 flex items-center justify-between gap-4">
      <div className="space-y-2 flex-1 min-w-0">
        <div className="h-3.5 w-44 rounded-[var(--radius-tag)] bg-[var(--color-paper-3)]" />
        <div className="h-3 w-64 max-w-full rounded-[var(--radius-tag)] bg-[var(--color-paper-3)] opacity-70" />
      </div>
      <div className="h-7 w-20 rounded-[var(--radius-control)] bg-[var(--color-paper-3)] shrink-0" />
    </div>
  );
}

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="rounded-[var(--radius-panel)] bg-[var(--color-paper-2)] border border-[var(--color-rule)] divide-y divide-[var(--color-rule)]">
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
    <div className="rounded-[var(--radius-panel)] bg-[var(--color-paper-2)] border border-[var(--color-rule)] px-6 py-10 text-center flex flex-col items-center">
      {icon && <div className="text-[var(--color-muted)] mb-3">{icon}</div>}
      <p className="text-sm font-medium text-[var(--color-ink)]">{title}</p>
      <p className="text-xs text-[var(--color-muted)] mt-1 max-w-sm leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4 flex flex-wrap items-center justify-center gap-2">{action}</div>}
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
  info: 'bg-[var(--color-cool-soft)] border-[color-mix(in_oklab,var(--color-cool)_25%,transparent)] text-[var(--color-ink)]',
  warn: 'bg-[var(--color-warn-soft)] border-[color-mix(in_oklab,var(--color-warn)_25%,transparent)] text-[var(--color-ink)]',
  error:
    'bg-[var(--color-bad-soft)] border-[color-mix(in_oklab,var(--color-bad)_25%,transparent)] text-[var(--color-bad)]',
  ok: 'bg-[var(--color-ok-soft)] border-[color-mix(in_oklab,var(--color-ok)_25%,transparent)] text-[var(--color-ok)]',
};

export function NoticeBanner({
  tone = 'info',
  children,
  onDismiss,
  action,
}: NoticeBannerProps) {
  return (
    <div
      className={`px-3.5 py-2.5 rounded-[var(--radius-control)] border text-xs flex items-center justify-between gap-3 ${bannerTones[tone]}`}
    >
      <div className="min-w-0 leading-relaxed">{children}</div>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss message"
            className="p-1 rounded-[var(--radius-tag)] opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
