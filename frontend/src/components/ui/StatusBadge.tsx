type StatusTone = 'ok' | 'warn' | 'bad' | 'cool' | 'pr' | 'neutral';

interface StatusBadgeProps {
  tone?: StatusTone;
  dot?: boolean;
  children: string;
}

const toneClasses: Record<StatusTone, string> = {
  ok: 'bg-[#DCFCE7] text-[#15803D] border-[#86EFAC]',
  warn: 'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]',
  bad: 'bg-[#FEE2E2] text-[#B91C1C] border-[#FCA5A5]',
  cool: 'bg-[#DBEAFE] text-[#1E1B4B] border-[#93C5FD]',
  pr: 'bg-[#EDE9FE] text-[#1E1B4B] border-[#C4B5FD]',
  neutral: 'bg-[var(--color-paper-3)] text-[var(--color-ink-2)] border-[var(--color-rule-2)]',
};

const dotClasses: Record<StatusTone, string> = {
  ok: 'bg-[#22C55E]',
  warn: 'bg-[#F59E0B]',
  bad: 'bg-[#EF4444]',
  cool: 'bg-[#3B82F6]',
  pr: 'bg-[#7C3AED]',
  neutral: 'bg-[var(--color-muted)]',
};

export function StatusBadge({ tone = 'neutral', dot = true, children }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold leading-4 whitespace-nowrap ${toneClasses[tone]}`}
    >
      {dot && <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClasses[tone]}`} />}
      <span>{children}</span>
    </span>
  );
}
