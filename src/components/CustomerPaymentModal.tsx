import React, { useEffect, useMemo, useState } from 'react';
import { formatCurrency, round2 } from '../shared/calculations';
import type { CustomerWithStats, Invoice, PaymentMethod } from '../shared/types';
import { Modal } from './ui';

const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Card',
  'Cheque',
  'Other',
];

export function CustomerPaymentModal({
  customer,
  invoices,
  currencySymbol,
  onClose,
  onSubmit,
}: {
  customer: CustomerWithStats | null;
  invoices: Invoice[];
  currencySymbol: string;
  onClose: () => void;
  onSubmit: (
    customerId: string,
    payload: {
      amount: number;
      paymentDate: string;
      method: PaymentMethod;
      reference: string;
      invoiceId?: string;
    },
  ) => Promise<void>;
}) {
  const openInvoices = useMemo(
    () =>
      invoices
        .filter((i) => i.customerId === customer?.id && i.balanceDue > 0.009)
        .sort(
          (a, b) =>
            a.issueDate.localeCompare(b.issueDate) || a.createdAt.localeCompare(b.createdAt),
        ),
    [invoices, customer?.id],
  );

  const [targetInvoiceId, setTargetInvoiceId] = useState<string>('auto');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const maxPayable = useMemo(() => {
    if (targetInvoiceId === 'auto') {
      return round2(openInvoices.reduce((s, inv) => s + inv.balanceDue, 0));
    }
    const found = openInvoices.find((i) => i.id === targetInvoiceId);
    return found ? found.balanceDue : 0;
  }, [targetInvoiceId, openInvoices]);

  useEffect(() => {
    if (customer) {
      setTargetInvoiceId('auto');
      const totalOpen = openInvoices.reduce((s, inv) => s + inv.balanceDue, 0);
      setAmount(totalOpen > 0 ? String(round2(totalOpen)) : '');
      setPaymentDate(new Date().toISOString().slice(0, 10));
      setMethod('UPI');
      setReference('');
      setError('');
    }
  }, [customer, openInvoices]);

  const allocationPreview = useMemo(() => {
    const val = round2(Number(amount) || 0);
    if (val <= 0) return [];
    if (targetInvoiceId !== 'auto') {
      const inv = openInvoices.find((i) => i.id === targetInvoiceId);
      return inv ? [{ invoice: inv, applied: Math.min(val, inv.balanceDue) }] : [];
    }
    let rem = val;
    const rows: { invoice: Invoice; applied: number }[] = [];
    for (const inv of openInvoices) {
      if (rem <= 0.009) break;
      const take = round2(Math.min(inv.balanceDue, rem));
      if (take > 0) {
        rows.push({ invoice: inv, applied: take });
        rem = round2(rem - take);
      }
    }
    return rows;
  }, [amount, targetInvoiceId, openInvoices]);

  if (!customer) return null;

  const parsedAmount = round2(Number(amount) || 0);
  const exceeds = parsedAmount > maxPayable + 0.01;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a payment amount greater than zero.');
      return;
    }
    if (exceeds) {
      setError(
        `Amount cannot exceed pending balance (${formatCurrency(maxPayable, currencySymbol)}).`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(customer.id, {
        amount: parsedAmount,
        paymentDate,
        method,
        reference,
        invoiceId: targetInvoiceId === 'auto' ? undefined : targetInvoiceId,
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
      open={Boolean(customer)}
      onClose={onClose}
      title="Receive Customer Payment"
      subtitle={`${customer.name}${customer.company ? ` · ${customer.company}` : ''}`}
      maxWidth="max-w-lg"
    >
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <span className="text-xs font-semibold text-slate-600 uppercase">
          Total Pending Across {openInvoices.length} Invoice{openInvoices.length === 1 ? '' : 's'}
        </span>
        <span className="font-mono text-lg font-bold text-rose-700">
          {formatCurrency(
            openInvoices.reduce((s, i) => s + i.balanceDue, 0),
            currencySymbol,
          )}
        </span>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
        <div>
          <label htmlFor="cust-pay-target" className="block text-sm font-semibold text-slate-800">
            Apply Payment To
          </label>
          <select
            id="cust-pay-target"
            value={targetInvoiceId}
            onChange={(e) => {
              const nextId = e.target.value;
              setTargetInvoiceId(nextId);
              if (nextId === 'auto') {
                setAmount(
                  String(round2(openInvoices.reduce((s, inv) => s + inv.balanceDue, 0))),
                );
              } else {
                const inv = openInvoices.find((i) => i.id === nextId);
                if (inv) setAmount(String(inv.balanceDue));
              }
            }}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="auto">Auto-settle oldest unpaid invoices first (FIFO)</option>
            {openInvoices.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.invoiceNumber} ({inv.issueDate}) — Due{' '}
                {formatCurrency(inv.balanceDue, currencySymbol)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="cust-pay-amount" className="text-sm font-semibold text-slate-800">
              Payment Amount ({currencySymbol})
            </label>
            <button
              type="button"
              onClick={() => setAmount(String(maxPayable))}
              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              Max ({formatCurrency(maxPayable, currencySymbol)})
            </button>
          </div>
          <input
            id="cust-pay-amount"
            type="number"
            step="1"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-lg font-bold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="cust-pay-date" className="block text-xs font-semibold text-slate-700">
              Date
            </label>
            <input
              id="cust-pay-date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="cust-pay-method" className="block text-xs font-semibold text-slate-700">
              Method
            </label>
            <select
              id="cust-pay-method"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cust-pay-ref" className="block text-xs font-semibold text-slate-700">
              Reference / Note
            </label>
            <input
              id="cust-pay-ref"
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Optional"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        {allocationPreview.length > 0 && !exceeds && (
          <div
            style={{
              backgroundColor: 'var(--erp-surface-secondary)',
              borderColor: 'var(--erp-border)',
            }}
            className="rounded-[12px] border p-3.5"
          >
            <p
              style={{ color: 'var(--erp-text-secondary)' }}
              className="text-[11px] font-semibold tracking-[0.02em] uppercase"
            >
              Allocation Preview
            </p>
            <div className="mt-2 space-y-1.5 text-[12px]">
              {allocationPreview.map(({ invoice, applied }) => {
                const left = round2(invoice.balanceDue - applied);
                return (
                  <div key={invoice.id} className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--erp-text-primary)' }} className="font-semibold tabular-nums">
                      {invoice.invoiceNumber}
                    </span>
                    <div className="flex items-center gap-2.5 tabular-nums">
                      <span style={{ color: 'var(--erp-success)' }} className="font-medium">
                        +{formatCurrency(applied, currencySymbol)}
                      </span>
                      <span style={{ color: 'var(--erp-text-secondary)' }}>
                        (Left {formatCurrency(left, currencySymbol)})
                      </span>
                    </div>
                  </div>
                );
              })}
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
            disabled={submitting || parsedAmount <= 0 || exceeds || openInvoices.length === 0}
            style={{
              backgroundColor: 'var(--erp-btn-primary)',
              color: 'var(--erp-btn-text)',
            }}
            className="min-h-[44px] rounded-[10px] px-5 text-[14px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Applying...' : 'Confirm Payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
