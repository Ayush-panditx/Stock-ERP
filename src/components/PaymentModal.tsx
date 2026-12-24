import React, { useEffect, useState } from 'react';
import { Banknote, CheckCircle2, CreditCard, Landmark, Smartphone, Wallet } from 'lucide-react';
import { formatCurrency, round2 } from '../shared/calculations';
import type { Invoice, PaymentMethod } from '../shared/types';
import { Modal } from './ui';

const METHODS: { value: PaymentMethod; label: string; icon: React.ReactNode }[] = [
  { value: 'Cash', label: 'Cash', icon: <Banknote className="size-4" /> },
  { value: 'UPI', label: 'UPI', icon: <Smartphone className="size-4" /> },
  { value: 'Bank Transfer', label: 'Bank', icon: <Landmark className="size-4" /> },
  { value: 'Card', label: 'Card', icon: <CreditCard className="size-4" /> },
  { value: 'Cheque', label: 'Cheque', icon: <Wallet className="size-4" /> },
];

export function PaymentModal({
  invoice,
  currencySymbol,
  onClose,
  onSubmit,
}: {
  invoice: Invoice | null;
  currencySymbol: string;
  onClose: () => void;
  onSubmit: (
    invoiceId: string,
    payload: {
      amount: number;
      paymentDate: string;
      method: PaymentMethod;
      reference: string;
    },
  ) => Promise<void>;
}) {
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (invoice) {
      setAmount(invoice.balanceDue > 0 ? String(round2(invoice.balanceDue)) : '');
      setPaymentDate(new Date().toISOString().slice(0, 10));
      setMethod('UPI');
      setReference('');
      setError('');
    }
  }, [invoice]);

  if (!invoice) return null;

  const parsedAmount = round2(Number(amount) || 0);
  const newPaid = round2(invoice.paidAmount + parsedAmount);
  const newBalance = round2(Math.max(0, invoice.balanceDue - parsedAmount));
  const exceeds = parsedAmount > invoice.balanceDue + 0.01;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a payment amount greater than zero.');
      return;
    }
    if (exceeds) {
      setError(
        `Amount cannot exceed remaining balance of ${formatCurrency(invoice.balanceDue, currencySymbol)}.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(invoice.id, {
        amount: parsedAmount,
        paymentDate,
        method,
        reference,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title="Record Customer Payment"
      subtitle={`${invoice.invoiceNumber} · ${invoice.customerName}${
        invoice.customerCompany ? ` (${invoice.customerCompany})` : ''
      }`}
      maxWidth="max-w-lg"
    >
      <div
        style={{
          backgroundColor: 'var(--erp-surface-secondary)',
          borderColor: 'var(--erp-border)',
        }}
        className="grid grid-cols-3 divide-x rounded-[12px] border text-center"
      >
        <div className="px-2 py-3" style={{ borderColor: 'var(--erp-border)' }}>
          <p style={{ color: 'var(--erp-text-secondary)' }} className="text-[11px] font-medium">
            Invoice Total
          </p>
          <p style={{ color: 'var(--erp-text-primary)' }} className="mt-1 text-[14px] font-semibold tabular-nums">
            {formatCurrency(invoice.grandTotal, currencySymbol)}
          </p>
        </div>
        <div className="px-2 py-3" style={{ borderColor: 'var(--erp-border)' }}>
          <p style={{ color: 'var(--erp-text-secondary)' }} className="text-[11px] font-medium">
            Already Paid
          </p>
          <p style={{ color: 'var(--erp-success)' }} className="mt-1 text-[14px] font-semibold tabular-nums">
            {formatCurrency(invoice.paidAmount, currencySymbol)}
          </p>
        </div>
        <div className="px-2 py-3">
          <p style={{ color: 'var(--erp-text-secondary)' }} className="text-[11px] font-medium">
            Balance Due
          </p>
          <p style={{ color: 'var(--erp-text-primary)' }} className="mt-1 text-[14px] font-semibold tabular-nums">
            {formatCurrency(invoice.balanceDue, currencySymbol)}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="pay-amount" className="text-sm font-semibold text-slate-800">
              Amount Received ({currencySymbol})
            </label>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setAmount(String(round2(invoice.balanceDue * 0.25)))}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                25%
              </button>
              <button
                type="button"
                onClick={() => setAmount(String(round2(invoice.balanceDue * 0.5)))}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                50%
              </button>
              <button
                type="button"
                onClick={() => setAmount(String(round2(invoice.balanceDue)))}
                style={{
                  borderColor: 'var(--erp-border)',
                  backgroundColor: 'var(--erp-surface-secondary)',
                  color: 'var(--erp-accent)',
                }}
                className="rounded-[8px] border px-2.5 py-1 text-[12px] font-semibold transition-colors hover:opacity-90"
              >
                Full Balance
              </button>
            </div>
          </div>
          <input
            id="pay-amount"
            type="number"
            step="1"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            autoFocus
            style={{
              backgroundColor: 'var(--erp-surface)',
              borderColor: 'var(--erp-border)',
              color: 'var(--erp-text-primary)',
            }}
            className="mt-1.5 min-h-[48px] w-full rounded-[10px] border px-3.5 text-[20px] font-semibold tabular-nums focus:border-[var(--erp-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--erp-accent)]/20"
            placeholder="0.00"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pay-date" className="block text-sm font-semibold text-slate-800">
              Payment Date
            </label>
            <input
              id="pay-date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              required
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div>
            <label htmlFor="pay-ref" className="block text-sm font-semibold text-slate-800">
              Reference / Note
            </label>
            <input
              id="pay-ref"
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g., UPI Ref, Cheque #"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
        </div>

        <div>
          <span className="block text-sm font-semibold text-slate-800">Payment Method</span>
          <div className="mt-1.5 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {METHODS.map((m) => {
              const active = method === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMethod(m.value)}
                  style={
                    active
                      ? {
                          borderColor: 'var(--erp-accent)',
                          backgroundColor: 'var(--erp-surface-secondary)',
                          color: 'var(--erp-accent)',
                        }
                      : {
                          borderColor: 'var(--erp-border)',
                          backgroundColor: 'var(--erp-surface)',
                          color: 'var(--erp-text-secondary)',
                        }
                  }
                  className="flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-[10px] border px-2 py-2 text-[12px] font-medium transition-colors"
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {parsedAmount > 0 && !exceeds && (
          <div
            style={{
              borderColor: 'var(--erp-success-border)',
              backgroundColor: 'var(--erp-success-soft)',
            }}
            className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-3 text-[12px]"
          >
            <div style={{ color: 'var(--erp-success)' }} className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" strokeWidth={1.75} />
              <span>
                Paid Total:{' '}
                <strong className="font-semibold tabular-nums">
                  {formatCurrency(newPaid, currencySymbol)}
                </strong>
              </span>
            </div>
            <div style={{ color: 'var(--erp-text-secondary)' }}>
              Remaining:{' '}
              <strong style={{ color: 'var(--erp-text-primary)' }} className="font-semibold tabular-nums">
                {formatCurrency(newBalance, currencySymbol)}
              </strong>
            </div>
          </div>
        )}

        {error && (
          <p
            role="alert"
            style={{
              borderColor: 'var(--erp-overdue-border)',
              backgroundColor: 'var(--erp-overdue-soft)',
              color: 'var(--erp-overdue)',
            }}
            className="rounded-[10px] border px-3.5 py-2.5 text-[12px] font-medium"
          >
            {error}
          </p>
        )}

        <div
          style={{ borderColor: 'var(--erp-border)' }}
          className="flex justify-end gap-2.5 border-t pt-4"
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              borderColor: 'var(--erp-border)',
              backgroundColor: 'var(--erp-surface)',
              color: 'var(--erp-text-primary)',
            }}
            className="min-h-[44px] rounded-[10px] border px-4 text-[14px] font-medium transition-colors hover:bg-[var(--erp-surface-secondary)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || parsedAmount <= 0 || exceeds}
            style={{
              backgroundColor: 'var(--erp-btn-primary)',
              color: 'var(--erp-btn-text)',
            }}
            className="min-h-[44px] rounded-[10px] px-5 text-[14px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Save Payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
