interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  description?: string;
  ariaLabel?: string;
}

export function Switch({
  checked,
  onChange,
  disabled = false,
  label,
  description,
  ariaLabel,
}: SwitchProps) {
  const control = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel ?? label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-[background-color,border-color,opacity] duration-[var(--dur-micro)] ease-[var(--ease-out)] disabled:opacity-45 disabled:cursor-not-allowed ${
        checked
          ? 'bg-[var(--color-accent)] border-[var(--color-accent)]'
          : 'bg-[var(--color-paper-3)] border-[var(--color-rule-2)]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-[var(--color-paper-2)] shadow-[var(--shadow-subtle)] transition-transform duration-[var(--dur-micro)] ease-[var(--ease-out)] motion-reduce:transition-none ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );

  if (!label && !description) {
    return control;
  }

  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        {label && <div className="text-[13px] font-medium text-[var(--color-ink)]">{label}</div>}
        {description && (
          <div className="text-xs text-[var(--color-muted)] mt-0.5 leading-relaxed">
            {description}
          </div>
        )}
      </div>
      {control}
    </div>
  );
}
