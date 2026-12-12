import { ReactNode } from 'react';

interface PanelProps {
  children: ReactNode;
  className?: string;
  tone?: 'white' | 'sand';
}

export function Panel({ children, className = '', tone = 'white' }: PanelProps) {
  const surface =
    tone === 'sand'
      ? 'bg-[var(--color-paper-3)] border-[var(--color-rule-2)] shadow-[0_3px_0_var(--color-rule-2)]'
      : 'bg-[var(--color-paper-2)] border-[var(--color-rule)] shadow-[var(--shadow-card)]';

  return (
    <section
      className={`rounded-[var(--radius-panel)] border-[1.5px] ${surface} ${className}`}
    >
      {children}
    </section>
  );
}

interface SectionHeaderProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function SectionHeader({ title, description, action }: SectionHeaderProps) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-[16px] font-bold text-[var(--color-ink)] leading-snug tracking-[-0.02em]">
          {title}
        </h2>
        {description && (
          <p className="text-xs font-medium text-[var(--color-muted)] mt-0.5 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
