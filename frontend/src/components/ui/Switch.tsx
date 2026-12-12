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
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-[1.5px] motion-safe:transition-[background-color,border-color,opacity,box-shadow] duration-[var(--dur-micro)] ease-[var(--ease-out)] disabled:opacity-45 disabled:cursor-not-allowed ${
        checked
          ? 'bg-[var(--color-cool-bright)] border-[#5B941F] shadow-[inset_0_2px_0_rgba(21,128,61,0.16)]'
          : 'bg-[var(--color-muted)] border-[#4D4A63] shadow-[inset_0_2px_0_rgba(15,13,41,0.22)]'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-[#FFFFFF] border-[1.5px] border-[#1E1B4B]/15 shadow-[0_1.5px_0_rgba(30,27,75,0.22)] motion-safe:transition-transform duration-[var(--dur-micro)] ease-[var(--ease-out)] motion-reduce:transition-none ${
          checked ? 'translate-x-[23px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );

  if (!label && !description) {
    return control;
  }

  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        {label && <div className="text-[13px] font-bold text-[var(--color-ink)]">{label}</div>}
        {description && (
          <div className="text-xs font-medium text-[var(--color-muted)] mt-0.5 leading-relaxed">
            {description}
          </div>
        )}
      </div>
      {control}
    </div>
  );
}
