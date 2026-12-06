import { ButtonHTMLAttributes, forwardRef } from 'react';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--color-ink)] text-[var(--color-paper-2)] border border-[var(--color-ink)] hover:bg-[var(--color-ink-2)] hover:border-[var(--color-ink-2)]',
  accent:
    'bg-[var(--color-accent)] text-[var(--color-accent-ink)] border border-[var(--color-accent)] hover:bg-[var(--color-accent-hover)] hover:border-[var(--color-accent-hover)]',
  secondary:
    'bg-[var(--color-paper-2)] text-[var(--color-ink)] border border-[var(--color-rule-2)] hover:bg-[var(--color-paper-3)]',
  ghost:
    'bg-transparent text-[var(--color-ink-2)] border border-transparent hover:bg-[var(--color-paper-3)] hover:text-[var(--color-ink)]',
  danger:
    'bg-[var(--color-bad)] text-[var(--color-accent-ink)] border border-[var(--color-bad)] hover:opacity-90',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-[13px] gap-2',
  lg: 'h-10 px-4 text-sm gap-2',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'secondary', size = 'md', className = '', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center justify-center font-medium rounded-[var(--radius-control)] transition-[background-color,border-color,color,transform,opacity] duration-[var(--dur-micro)] ease-[var(--ease-out)] active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none select-none cursor-pointer ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
        {...props}
      />
    );
  },
);

Button.displayName = 'Button';
