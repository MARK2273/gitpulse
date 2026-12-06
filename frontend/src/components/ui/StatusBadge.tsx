type StatusTone = 'ok' | 'warn' | 'bad' | 'cool' | 'neutral';

interface StatusBadgeProps {
  tone?: StatusTone;
  children: string;
}

const toneClasses: Record<StatusTone, string> = {
  ok: 'bg-[var(--color-ok-soft)] text-[var(--color-ok)] border-[color-mix(in_oklab,var(--color-ok)_22%,transparent)]',
  warn: 'bg-[var(--color-warn-soft)] text-[var(--color-warn)] border-[color-mix(in_oklab,var(--color-warn)_24%,transparent)]',
  bad: 'bg-[var(--color-bad-soft)] text-[var(--color-bad)] border-[color-mix(in_oklab,var(--color-bad)_22%,transparent)]',
  cool: 'bg-[var(--color-cool-soft)] text-[var(--color-cool)] border-[color-mix(in_oklab,var(--color-cool)_22%,transparent)]',
  neutral: 'bg-[var(--color-paper-3)] text-[var(--color-ink-2)] border-[var(--color-rule)]',
};

export function StatusBadge({ tone = 'neutral', children }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[var(--radius-tag)] border text-[11px] font-medium leading-4 whitespace-nowrap ${toneClasses[tone]}`}
    >
      {children}
    </span>
  );
}
