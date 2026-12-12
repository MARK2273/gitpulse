import { ButtonHTMLAttributes, forwardRef } from 'react';

export type ButtonVariant = 'primary' | 'ink' | 'accent' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--color-accent)] text-[var(--color-accent-ink)] border-[1.5px] border-[var(--color-accent-lip)] shadow-[var(--shadow-marigold)] hover:bg-[var(--color-accent-hover)] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-accent-lip)]',
  ink:
    'bg-[var(--color-ink)] text-[#FFFFFF] border-[1.5px] border-[var(--color-navy-lip)] shadow-[var(--shadow-navy)] hover:bg-[#2A2668] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-navy-lip)]',
  accent:
    'bg-[var(--color-ink)] text-[#FFFFFF] border-[1.5px] border-[var(--color-navy-lip)] shadow-[var(--shadow-navy)] hover:bg-[#2A2668] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-navy-lip)]',
  secondary:
    'bg-[var(--color-paper-3)] text-[var(--color-ink)] border-[1.5px] border-[var(--color-rule-2)] shadow-[var(--shadow-sand)] hover:bg-[var(--color-paper-4)] active:translate-y-[1px] active:shadow-[0_1px_0_var(--color-rule-2)]',
  ghost:
    'bg-transparent text-[var(--color-ink-2)] border-[1.5px] border-transparent hover:bg-[var(--color-paper-3)] hover:border-[var(--color-rule)] hover:text-[var(--color-ink)] active:translate-y-[1px]',
  danger:
    'bg-[var(--color-bad-soft)] text-[var(--color-bad)] border-[1.5px] border-[var(--color-danger)] shadow-[0_3px_0_var(--color-danger)] hover:bg-[#FECACA] active:translate-y-[2px] active:shadow-[0_1px_0_var(--color-danger)]',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3.5 text-xs gap-1.5 rounded-[var(--radius-control)]',
  md: 'h-10 px-4 text-[13px] gap-2 rounded-[var(--radius-control)]',
  lg: 'h-11 px-5 text-sm gap-2 rounded-full',
  icon: 'h-9 w-9 p-0 shrink-0 rounded-[var(--radius-control)]',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'secondary', size = 'md', className = '', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center justify-center font-bold tracking-[-0.01em] motion-safe:transition-[background-color,border-color,color,transform,box-shadow,opacity] duration-[var(--dur-micro)] ease-[var(--ease-out)] disabled:opacity-48 disabled:pointer-events-none disabled:shadow-none disabled:translate-y-0 select-none cursor-pointer ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
        {...props}
      />
    );
  },
);

Button.displayName = 'Button';
