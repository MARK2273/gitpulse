import { forwardRef, InputHTMLAttributes, SelectHTMLAttributes } from 'react';

const baseFieldClass =
  'h-10 min-h-10 px-3.5 rounded-[var(--radius-control)] bg-[var(--color-paper-2)] border-[1.5px] border-[#DDD3BE] text-[13px] font-medium text-[var(--color-ink)] placeholder:text-[var(--color-muted)] shadow-[inset_0_1.5px_0_rgba(30,27,75,0.03)] motion-safe:transition-[border-color,background-color,box-shadow] duration-[var(--dur-micro)] ease-[var(--ease-out)] hover:border-[var(--color-rule-2)] focus:border-[var(--color-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] disabled:bg-[var(--color-paper-3)] disabled:text-[var(--color-muted)] disabled:cursor-not-allowed';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className = '', ...props }, ref) => {
    const widthClass = /\bw-/.test(className) ? '' : 'w-full';
    return <input ref={ref} className={`${widthClass} ${baseFieldClass} ${className}`} {...props} />;
  },
);

Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className = '', children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={`h-9 px-3.5 rounded-full bg-[var(--color-paper-2)] border-[1.5px] border-[#DDD3BE] shadow-[var(--shadow-card-sm)] text-xs font-bold text-[var(--color-ink)] motion-safe:transition-[border-color,box-shadow] duration-[var(--dur-micro)] ease-[var(--ease-out)] hover:border-[var(--color-rule-2)] focus:border-[var(--color-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] cursor-pointer ${className}`}
        {...props}
      >
        {children}
      </select>
    );
  },
);

Select.displayName = 'Select';
