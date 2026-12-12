export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-[10px] bg-[var(--color-ink)] text-[#FFFFFF] border-[1.5px] border-[var(--color-navy-lip)] shadow-[0_2px_0_var(--color-navy-lip)] p-1 shrink-0 ${className}`}
    >
      <svg viewBox="0 0 24 24" fill="none" className="w-full h-full">
        <circle cx="6" cy="6" r="2.35" stroke="currentColor" strokeWidth="2.1" />
        <circle cx="6" cy="18" r="2.35" stroke="currentColor" strokeWidth="2.1" />
        <circle cx="18" cy="12" r="2.7" fill="var(--color-accent)" />
        <path
          d="M6 8.35V15.65M8.35 6.85L15.65 11.15M8.35 17.15L15.65 12.85"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function BrandWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-extrabold tracking-[-0.03em] text-[var(--color-ink)] select-none">
      <span className={compact ? 'text-[17px]' : 'text-[19px]'}>Git</span>
      <span className="sticker-pill text-[14px] font-extrabold">Pulse</span>
    </span>
  );
}
