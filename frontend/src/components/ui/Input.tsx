import { forwardRef, InputHTMLAttributes, SelectHTMLAttributes } from 'react';

const baseFieldClass =
  'h-[38px] w-full px-3 rounded-[var(--radius-control)] bg-[var(--color-paper-2)] border border-[var(--color-rule)] text-[13px] text-[var(--color-ink)] placeholder:text-[var(--color-muted)] transition-[border-color,background-color] duration-[var(--dur-micro)] ease-[var(--ease-out)] hover:border-[var(--color-rule-2)] focus:border-[var(--color-ink-2)] disabled:bg-[var(--color-paper-3)] disabled:text-[var(--color-muted)] disabled:cursor-not-allowed';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className = '', ...props }, ref) => {
    return <input ref={ref} className={`${baseFieldClass} ${className}`} {...props} />;
  },
);

Input.displayName = 'Input';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className = '', children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={`h-[36px] px-3 rounded-[var(--radius-control)] bg-[var(--color-paper-2)] border border-[var(--color-rule)] text-xs text-[var(--color-ink)] transition-[border-color] duration-[var(--dur-micro)] ease-[var(--ease-out)] hover:border-[var(--color-rule-2)] focus:border-[var(--color-ink-2)] ${className}`}
        {...props}
      >
        {children}
      </select>
    );
  },
);

Select.displayName = 'Select';
