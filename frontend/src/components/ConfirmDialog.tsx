import { ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';
import { Button } from './ui/Button';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1E1B4B]/40 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-md rounded-[24px] bg-[var(--color-paper-2)] border-[1.5px] border-[var(--color-rule)] shadow-[0_5px_0_var(--color-rule),0_20px_40px_-10px_rgba(30,27,75,0.25)] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h3 id="confirm-dialog-title" className="text-lg font-extrabold text-[var(--color-ink)]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close dialog"
            className="w-8 h-8 inline-flex items-center justify-center rounded-xl bg-[var(--color-paper-3)] border-[1.5px] border-[var(--color-rule-2)] shadow-[0_2px_0_var(--color-rule-2)] text-[var(--color-ink)] hover:bg-[var(--color-paper-4)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>

        <p className="text-[13px] font-medium text-[var(--color-ink-2)] leading-relaxed">
          {description}
        </p>
        {children}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--color-rule)]">
          <Button variant="secondary" size="md" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            size="md"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Working...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
