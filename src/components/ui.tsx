import React, { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import type { InvoiceStatus } from '../shared/types';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      className="no-print fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-50 flex flex-col gap-2 sm:left-auto sm:max-w-sm lg:bottom-4"
    >
      {toasts.map((t) => {
        const icon =
          t.type === 'success' ? (
            <CheckCircle2 className="size-4 shrink-0 text-[var(--erp-success)]" />
          ) : t.type === 'error' ? (
            <AlertCircle className="size-4 shrink-0 text-[var(--erp-warning)]" />
          ) : (
            <Info className="size-4 shrink-0 text-[var(--erp-accent)]" />
          );

        return (
          <div
            key={t.id}
            role="status"
            style={{
              backgroundColor: 'var(--erp-surface)',
              borderColor: 'var(--erp-border)',
              color: 'var(--erp-text-primary)',
              boxShadow: 'var(--erp-shadow-modal)',
            }}
            className="animate-toast-in flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium transition-opacity duration-200"
          >
            {icon}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-[var(--erp-text-secondary)] transition-colors hover:bg-[var(--erp-surface-secondary)] hover:text-[var(--erp-text-primary)]"
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="animate-backdrop-fade fixed inset-0 z-50 flex items-end justify-center bg-[#171D29]/45 p-0 sm:items-center sm:p-4 print:static print:block print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          backgroundColor: 'var(--erp-surface)',
          borderColor: 'var(--erp-border)',
          boxShadow: 'var(--erp-shadow-modal)',
        }}
        className={`animate-modal-pop flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t sm:rounded-2xl sm:border print:max-h-none print:overflow-visible print:rounded-none print:border-0 print:shadow-none ${maxWidth}`}
      >
        <div
          style={{ borderColor: 'var(--erp-divider)' }}
          className="no-print flex items-start justify-between gap-4 border-b px-5 py-4"
        >
          <div className="min-w-0">
            <h2
              style={{ color: 'var(--erp-text-primary)' }}
              className="text-[17px] font-semibold tracking-tight"
            >
              {title}
            </h2>
            {subtitle && (
              <p style={{ color: 'var(--erp-text-secondary)' }} className="mt-0.5 text-[13px]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg text-[var(--erp-text-secondary)] transition-colors hover:bg-[var(--erp-surface-secondary)] hover:text-[var(--erp-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--erp-accent)]"
          >
            <X className="size-[18px]" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] print:overflow-visible print:p-0">
          {children}
        </div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Delete',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-[var(--erp-warning)]" />
        <p style={{ color: 'var(--erp-text-secondary)' }} className="text-sm leading-relaxed">
          {message}
        </p>
      </div>
      <div className="mt-6 flex justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          style={{
            backgroundColor: 'var(--erp-surface)',
            borderColor: 'var(--erp-border)',
            color: 'var(--erp-text-primary)',
          }}
          className="min-h-[44px] rounded-[10px] border px-4 text-sm font-medium transition-colors hover:bg-[var(--erp-surface-secondary)]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          style={{ backgroundColor: 'var(--erp-action)' }}
          className="min-h-[44px] rounded-[10px] px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {loading ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function InvoiceStatusBadge({
  status,
  dueDate,
  balanceDue,
}: {
  status: InvoiceStatus;
  dueDate?: string;
  balanceDue?: number;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const isOverdue =
    status !== 'paid' && Boolean(dueDate && dueDate < today) && (balanceDue ?? 1) > 0.009;

  if (status === 'paid') {
    return (
      <span
        style={{
          color: 'var(--erp-success)',
          backgroundColor: 'var(--erp-success-soft)',
        }}
        className="inline-flex items-center gap-1 rounded-[6px] px-[7px] py-1 text-[10px] font-medium"
      >
        <span
          style={{ backgroundColor: 'var(--erp-success)' }}
          className="size-1.5 rounded-full"
          aria-hidden="true"
        />
        Paid
      </span>
    );
  }

  if (isOverdue) {
    return (
      <span
        style={{
          color: 'var(--erp-overdue)',
          backgroundColor: 'var(--erp-overdue-soft)',
        }}
        className="inline-flex items-center gap-1 rounded-[6px] px-[7px] py-1 text-[10px] font-medium"
      >
        <span
          style={{ backgroundColor: 'var(--erp-action)' }}
          className="size-1.5 rounded-full"
          aria-hidden="true"
        />
        {status === 'partial' ? 'Partial · Overdue' : 'Overdue'}
      </span>
    );
  }

  if (status === 'partial') {
    return (
      <span
        style={{
          color: 'var(--erp-text-secondary)',
          backgroundColor: 'var(--erp-surface-secondary)',
          borderColor: 'var(--erp-border)',
        }}
        className="inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 text-[11px] font-medium"
      >
        Partial
      </span>
    );
  }

  return (
    <span
      style={{
        color: 'var(--erp-text-secondary)',
        backgroundColor: 'var(--erp-surface-secondary)',
        borderColor: 'var(--erp-border)',
      }}
      className="inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 text-[11px] font-medium"
    >
      Pending
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      style={{
        backgroundColor: 'var(--erp-surface)',
        borderColor: 'var(--erp-border)',
      }}
      className="flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-12 text-center"
    >
      <div
        style={{ color: 'var(--erp-text-tertiary)' }}
        className="flex size-10 items-center justify-center"
      >
        {icon}
      </div>
      <h3
        style={{ color: 'var(--erp-text-primary)' }}
        className="mt-3 text-[15px] font-semibold"
      >
        {title}
      </h3>
      <p
        style={{ color: 'var(--erp-text-secondary)' }}
        className="mt-1 max-w-sm text-[13px]"
      >
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
