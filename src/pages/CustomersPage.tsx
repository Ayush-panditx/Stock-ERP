import React, { useMemo, useState } from 'react';
import {
  FilePlus2,
  Pencil,
  Plus,
  ReceiptText,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { formatCurrency, formatDisplayDate, matchesCustomerQuery } from '../shared/calculations';
import type { BusinessSettings, Customer, CustomerWithStats, Invoice } from '../shared/types';
import { ConfirmDialog, EmptyState, InvoiceStatusBadge, Modal } from '../components/ui';
import { OverflowMenu } from '../components/OverflowMenu';
import { SearchFilterBar } from '../components/SearchFilterBar';

interface CustomerFormState {
  name: string;
  company: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  stateName: string;
  notes: string;
}

function toFormState(c?: Customer | null): CustomerFormState {
  return {
    name: c?.name ?? '',
    company: c?.company ?? '',
    phone: c?.phone ?? '',
    email: c?.email ?? '',
    address: c?.address ?? '',
    gstin: c?.gstin ?? '',
    stateName: c?.stateName ?? '',
    notes: c?.notes ?? '',
  };
}

export function CustomersPage({
  customers,
  invoices,
  settings,
  openCreateSignal = false,
  onClearCreateSignal,
  unassignedOutstanding = 0,
  onViewUnassignedInvoices,
  onSaveCustomer,
  onDeleteCustomer,
  onOpenReceivePayment,
  onNewInvoiceForCustomer,
  onViewInvoice,
}: {
  customers: CustomerWithStats[];
  invoices: Invoice[];
  settings: BusinessSettings;
  openCreateSignal?: boolean;
  onClearCreateSignal?: () => void;
  unassignedOutstanding?: number;
  onViewUnassignedInvoices?: () => void;
  onSaveCustomer: (
    editingId: string | null,
    data: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onDeleteCustomer: (id: string) => Promise<void>;
  onOpenReceivePayment: (customer: CustomerWithStats) => void;
  onNewInvoiceForCustomer: (customer: CustomerWithStats) => void;
  onViewInvoice: (invoice: Invoice) => void;
}) {
  const sym = settings.currencySymbol || '₹';
  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'due' | 'settled'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CustomerFormState>(() => toFormState());
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [ledgerCustomer, setLedgerCustomer] = useState<CustomerWithStats | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomerWithStats | null>(null);
  const [deleting, setDeleting] = useState(false);

  React.useEffect(() => {
    if (openCreateSignal) {
      setEditingId(null);
      setForm(toFormState());
      setFormError('');
      setModalOpen(true);
      onClearCreateSignal?.();
    }
  }, [openCreateSignal, onClearCreateSignal]);

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      if (balanceFilter === 'due' && c.balanceDue <= 0.009) return false;
      if (balanceFilter === 'settled' && c.balanceDue > 0.009) return false;
      return matchesCustomerQuery(c, search);
    });
  }, [customers, search, balanceFilter]);

  const totalPendingAll = useMemo(
    () => customers.reduce((sum, c) => sum + c.balanceDue, 0),
    [customers],
  );

  const ledgerInvoices = useMemo(() => {
    if (!ledgerCustomer) return [];
    return invoices.filter((i) => i.customerId === ledgerCustomer.id);
  }, [invoices, ledgerCustomer]);

  const openNew = () => {
    setEditingId(null);
    setForm(toFormState());
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (c: CustomerWithStats) => {
    setEditingId(c.id);
    setForm(toFormState(c));
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim()) {
      setFormError('Customer name is required.');
      return;
    }
    setSaving(true);
    try {
      await onSaveCustomer(editingId, {
        name: form.name.trim(),
        company: form.company.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        gstin: form.gstin.trim().toUpperCase(),
        stateName: form.stateName.trim(),
        notes: form.notes.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="erp-page-stack">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-3">
        <h1
          style={{ color: 'var(--erp-text-primary)' }}
          className="text-[24px] leading-tight font-bold tracking-[-0.02em]"
        >
          Customers
        </h1>
        <button
          type="button"
          onClick={openNew}
          style={{
            backgroundColor: 'var(--erp-btn-primary)',
            color: 'var(--erp-btn-text)',
          }}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[10px] px-4 text-[14px] font-semibold transition-opacity hover:opacity-90"
        >
          <Plus className="size-4" strokeWidth={1.75} />
          Add Customer
        </button>
      </div>

      {/* Total Receivable Summary Card */}
      <div className="erp-card overflow-hidden">
        <div className="flex items-baseline justify-between gap-3 p-4">
          <div>
            <div
              style={{ color: 'var(--erp-text-secondary)' }}
              className="text-[13px] font-medium"
            >
              Total Receivable
            </div>
            <div
              style={{ color: 'var(--erp-text-tertiary)' }}
              className="mt-0.5 text-[11px]"
            >
              Assigned customer accounts
            </div>
          </div>
          <div
            style={{ color: 'var(--erp-text-primary)' }}
            className="text-[22px] font-semibold tracking-[-0.015em] tabular-nums"
          >
            {formatCurrency(totalPendingAll, sym)}
          </div>
        </div>
        {unassignedOutstanding > 0.009 && (
          <div
            style={{
              borderColor: 'var(--erp-border)',
              backgroundColor: 'var(--erp-surface-secondary)',
            }}
            className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[12px]"
          >
            <span style={{ color: 'var(--erp-text-secondary)' }}>
              Unassigned / walk-in dues:{' '}
              <strong
                style={{ color: 'var(--erp-text-primary)' }}
                className="font-semibold tabular-nums"
              >
                {formatCurrency(unassignedOutstanding, sym)}
              </strong>
            </span>
            {onViewUnassignedInvoices && (
              <button
                type="button"
                onClick={onViewUnassignedInvoices}
                style={{ color: 'var(--erp-accent)' }}
                className="font-medium hover:underline"
              >
                View Invoices
              </button>
            )}
          </div>
        )}
      </div>

      {/* Search & Filter Bar */}
      <SearchFilterBar<'all' | 'due' | 'settled'>
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search customers"
        filterValue={balanceFilter}
        onFilterChange={setBalanceFilter}
        filterAriaLabel="Filter customers by balance"
        filterOptions={[
          { value: 'all', label: 'All Customers' },
          { value: 'due', label: 'Pending Dues' },
          { value: 'settled', label: 'Settled' },
        ]}
      />

      {/* Customers List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="size-6" />}
          title="No customers found"
          description="Add your customers to track their invoices, GSTIN details, partial payments, and pending dues."
          action={
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="size-4" />
              Add Customer
            </button>
          }
        />
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="space-y-3 md:hidden">
            {filtered.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => setLedgerCustomer(c)}
                  aria-label={`View invoices for ${c.name}`}
                  className="flex w-full items-start justify-between gap-3 text-left"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900">{c.name}</div>
                    {c.company && (
                      <div className="text-xs font-medium text-slate-600">{c.company}</div>
                    )}
                    {c.phone && <div className="mt-0.5 text-xs text-slate-500">{c.phone}</div>}
                    {c.gstin && (
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        GSTIN: {c.gstin}
                      </div>
                    )}
                    <div className="mt-1 text-[11px] font-semibold text-blue-600">
                      {c.invoiceCount} invoice{c.invoiceCount === 1 ? '' : 's'} · Tap to view
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      Balance Due
                    </div>
                    <div
                      style={{
                        color:
                          c.balanceDue > 0.009
                            ? 'var(--erp-text-primary)'
                            : 'var(--erp-success)',
                      }}
                      className="text-[16px] font-semibold tabular-nums"
                    >
                      {formatCurrency(c.balanceDue, sym)}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      Billed {formatCurrency(c.totalBilled, sym)}
                    </div>
                  </div>
                </button>

                <div
                  style={{ borderColor: 'var(--erp-divider)' }}
                  className="mt-3 flex items-center gap-2 border-t pt-3"
                >
                  {c.balanceDue > 0.009 && (
                    <button
                      type="button"
                      onClick={() => onOpenReceivePayment(c)}
                      style={{
                        backgroundColor: 'var(--erp-btn-primary)',
                        color: 'var(--erp-btn-text)',
                      }}
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13px] font-medium transition-opacity hover:opacity-90"
                    >
                      <Wallet className="size-4" strokeWidth={1.75} />
                      Record Payment
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setLedgerCustomer(c)}
                    style={{
                      backgroundColor: 'var(--erp-surface)',
                      borderColor: 'var(--erp-border)',
                      color: 'var(--erp-text-primary)',
                    }}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-medium transition-colors hover:bg-[var(--erp-surface-secondary)]"
                  >
                    <ReceiptText className="size-4" strokeWidth={1.75} />
                    View Ledger
                  </button>
                  <OverflowMenu
                    label={`More actions for ${c.name}`}
                    items={[
                      {
                        label: 'New Sale',
                        icon: <FilePlus2 className="size-4" strokeWidth={1.75} />,
                        onClick: () => onNewInvoiceForCustomer(c),
                      },
                      {
                        label: 'Edit',
                        icon: <Pencil className="size-4" strokeWidth={1.75} />,
                        onClick: () => openEdit(c),
                      },
                      {
                        label: 'Delete',
                        icon: <Trash2 className="size-4" strokeWidth={1.75} />,
                        onClick: () => setDeleteTarget(c),
                        destructive: true,
                      },
                    ]}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table Layout */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <th className="px-5 py-3.5">Customer</th>
                  <th className="px-4 py-3.5">Contact</th>
                  <th className="px-4 py-3.5 text-center">Invoices</th>
                  <th className="px-4 py-3.5 text-right">Billed</th>
                  <th className="px-4 py-3.5 text-right">Paid</th>
                  <th className="px-4 py-3.5 text-right">Balance Due</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setLedgerCustomer(c)}
                        className="text-left hover:underline"
                      >
                        <div className="font-bold text-slate-900">{c.name}</div>
                      </button>
                      {c.company && (
                        <div className="text-xs font-medium text-slate-600">{c.company}</div>
                      )}
                      {c.gstin && (
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          GSTIN: {c.gstin}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {c.phone && <div>{c.phone}</div>}
                      {c.email && <div className="text-slate-500">{c.email}</div>}
                      {!c.phone && !c.email && <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => setLedgerCustomer(c)}
                        className="inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        {c.invoiceCount}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-800">
                      {formatCurrency(c.totalBilled, sym)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-emerald-700">
                      {formatCurrency(c.totalPaid, sym)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums">
                      <span
                        className={
                          c.balanceDue > 0.009 ? 'text-rose-700' : 'text-emerald-700'
                        }
                      >
                        {formatCurrency(c.balanceDue, sym)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {c.balanceDue > 0.009 && (
                          <button
                            type="button"
                            onClick={() => onOpenReceivePayment(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
                          >
                            <Wallet className="size-3.5" />
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setLedgerCustomer(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                        >
                          <ReceiptText className="size-3.5" />
                          Ledger
                        </button>
                        <button
                          type="button"
                          onClick={() => onNewInvoiceForCustomer(c)}
                          title="Create invoice for customer"
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                        >
                          <FilePlus2 className="size-3.5" />
                          Bill
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          aria-label={`Edit ${c.name}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(c)}
                          aria-label={`Delete ${c.name}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      {/* Add/Edit Customer Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Customer' : 'Add Customer'}
        subtitle="Store customer billing info and GSTIN for faster invoicing."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cust-name" className="block text-sm font-semibold text-slate-800">
                Customer Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="cust-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., Rohan Sharma"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="cust-company" className="block text-sm font-semibold text-slate-800">
                Business / Shop Name
              </label>
              <input
                id="cust-company"
                type="text"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                placeholder="e.g., FreshMart Superstore"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="cust-phone" className="block text-xs font-semibold text-slate-700">
                Phone Number
              </label>
              <input
                id="cust-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98..."
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="cust-email" className="block text-xs font-semibold text-slate-700">
                Email Address
              </label>
              <input
                id="cust-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="accounts@company.com"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="cust-gstin" className="block text-xs font-semibold text-slate-700">
                Customer GSTIN (Optional)
              </label>
              <input
                id="cust-gstin"
                type="text"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                placeholder="e.g., 29AABCF1234M1Z5"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 uppercase"
              />
            </div>

            <div>
              <label htmlFor="cust-state" className="block text-xs font-semibold text-slate-700">
                Customer State (for Place of Supply)
              </label>
              <input
                id="cust-state"
                type="text"
                value={form.stateName}
                onChange={(e) => setForm({ ...form, stateName: e.target.value })}
                placeholder="e.g., Punjab (03)"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="cust-address" className="block text-xs font-semibold text-slate-700">
                Billing Address
              </label>
              <textarea
                id="cust-address"
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="cust-notes" className="block text-xs font-semibold text-slate-700">
                Notes
              </label>
              <input
                id="cust-notes"
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              style={{
                borderColor: 'var(--erp-overdue-border)',
                backgroundColor: 'var(--erp-overdue-soft)',
                color: 'var(--erp-overdue)',
              }}
              className="rounded-[10px] border px-3.5 py-2.5 text-[12px] font-medium"
            >
              {formError}
            </p>
          )}

          <div
            style={{ borderColor: 'var(--erp-border)' }}
            className="flex justify-end gap-2.5 border-t pt-4"
          >
            <button
              type="button"
              onClick={() => setModalOpen(false)}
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
              disabled={saving}
              style={{
                backgroundColor: 'var(--erp-btn-primary)',
                color: 'var(--erp-btn-text)',
              }}
              className="min-h-[44px] rounded-[10px] px-5 text-[14px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingId ? 'Save Customer' : 'Add Customer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Ledger Bottom Sheet / Modal */}
      <Modal
        open={Boolean(ledgerCustomer)}
        onClose={() => setLedgerCustomer(null)}
        title={ledgerCustomer ? ledgerCustomer.name : 'Account Ledger'}
        subtitle={
          ledgerCustomer
            ? [ledgerCustomer.company, ledgerCustomer.phone, ledgerCustomer.gstin]
                .filter(Boolean)
                .join(' · ') || 'Account Ledger'
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {ledgerCustomer && (() => {
          const today = new Date().toISOString().slice(0, 10);
          const hasOverdue = ledgerInvoices.some(
            (i) => i.balanceDue > 0.009 && Boolean(i.dueDate && i.dueDate < today),
          );
          const hasDue = ledgerCustomer.balanceDue > 0.009;
          return (
            <div className="flex flex-col gap-5">
              {/* Executive Financial Summary Strip */}
              <div
                style={{
                  backgroundColor: 'var(--erp-surface-secondary)',
                  borderColor: 'var(--erp-border)',
                }}
                className="grid grid-cols-3 divide-x overflow-hidden rounded-[12px] border"
              >
                <div
                  style={{ borderColor: 'var(--erp-border)' }}
                  className="px-2.5 py-3.5 text-center sm:px-4"
                >
                  <p
                    style={{ color: 'var(--erp-text-secondary)' }}
                    className="text-[11px] leading-tight font-medium"
                  >
                    Total Billed
                  </p>
                  <p
                    style={{ color: 'var(--erp-text-primary)' }}
                    className="mt-1.5 text-[15px] leading-tight font-semibold break-all tabular-nums sm:text-[17px]"
                  >
                    {formatCurrency(ledgerCustomer.totalBilled, sym)}
                  </p>
                </div>

                <div
                  style={{ borderColor: 'var(--erp-border)' }}
                  className="px-2.5 py-3.5 text-center sm:px-4"
                >
                  <p
                    style={{ color: 'var(--erp-text-secondary)' }}
                    className="text-[11px] leading-tight font-medium"
                  >
                    Total Paid
                  </p>
                  <p
                    style={{ color: 'var(--erp-success)' }}
                    className="mt-1.5 text-[15px] leading-tight font-semibold break-all tabular-nums sm:text-[17px]"
                  >
                    {formatCurrency(ledgerCustomer.totalPaid, sym)}
                  </p>
                </div>

                <div className="px-2.5 py-3.5 text-center sm:px-4">
                  <p
                    style={{ color: 'var(--erp-text-secondary)' }}
                    className="text-[11px] leading-tight font-medium"
                  >
                    Balance Due
                  </p>
                  <p
                    style={{
                      color: hasOverdue
                        ? 'var(--erp-overdue)'
                        : hasDue
                          ? 'var(--erp-text-primary)'
                          : 'var(--erp-success)',
                    }}
                    className="mt-1.5 text-[15px] leading-tight font-semibold break-all tabular-nums sm:text-[17px]"
                  >
                    {formatCurrency(ledgerCustomer.balanceDue, sym)}
                  </p>
                </div>
              </div>

              {/* Primary / Secondary Ledger Actions */}
              <div className="grid grid-cols-1 gap-2.5 min-[340px]:grid-cols-2">
                {hasDue && (
                  <button
                    type="button"
                    onClick={() => {
                      const c = ledgerCustomer;
                      setLedgerCustomer(null);
                      onOpenReceivePayment(c);
                    }}
                    style={{
                      backgroundColor: 'var(--erp-btn-primary)',
                      color: 'var(--erp-btn-text)',
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[14px] font-semibold transition-opacity hover:opacity-90"
                  >
                    <Wallet className="size-4 shrink-0" strokeWidth={1.75} />
                    <span>Record Payment</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const c = ledgerCustomer;
                    setLedgerCustomer(null);
                    onNewInvoiceForCustomer(c);
                  }}
                  style={
                    hasDue
                      ? {
                          backgroundColor: 'var(--erp-surface)',
                          borderColor: 'var(--erp-border)',
                          color: 'var(--erp-text-primary)',
                        }
                      : {
                          backgroundColor: 'var(--erp-btn-primary)',
                          borderColor: 'var(--erp-btn-primary)',
                          color: 'var(--erp-btn-text)',
                        }
                  }
                  className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] border px-4 text-[14px] font-semibold transition-colors ${
                    hasDue ? 'hover:bg-[var(--erp-surface-secondary)]' : 'hover:opacity-90 min-[340px]:col-span-2'
                  }`}
                >
                  <FilePlus2 className="size-4 shrink-0" strokeWidth={1.75} />
                  <span>New Sale</span>
                </button>
              </div>

              {/* Invoice List */}
              <div>
                <h3
                  style={{ color: 'var(--erp-text-primary)' }}
                  className="mb-2.5 text-[15px] font-semibold tracking-[-0.01em]"
                >
                  Invoices ({ledgerInvoices.length})
                </h3>

                {ledgerInvoices.length === 0 ? (
                  <p
                    style={{
                      borderColor: 'var(--erp-border)',
                      color: 'var(--erp-text-secondary)',
                    }}
                    className="rounded-[12px] border border-dashed px-4 py-8 text-center text-[13px]"
                  >
                    No invoices billed to this customer yet.
                  </p>
                ) : (
                  <div
                    style={{
                      borderColor: 'var(--erp-border)',
                      backgroundColor: 'var(--erp-surface)',
                    }}
                    className="divide-y overflow-hidden rounded-[12px] border"
                  >
                    {ledgerInvoices.map((inv) => {
                      const invOverdue =
                        inv.balanceDue > 0.009 &&
                        Boolean(inv.dueDate && inv.dueDate < today);
                      return (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => {
                            setLedgerCustomer(null);
                            onViewInvoice(inv);
                          }}
                          style={{ borderColor: 'var(--erp-border)' }}
                          className="flex w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors hover:bg-[var(--erp-surface-secondary)]"
                        >
                          {/* Top row: Invoice # + Status | Grand Total */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 flex-wrap items-center gap-2">
                              <span
                                style={{ color: 'var(--erp-text-primary)' }}
                                className="text-[14px] leading-snug font-semibold tabular-nums"
                              >
                                {inv.invoiceNumber}
                              </span>
                              <InvoiceStatusBadge
                                status={inv.status}
                                dueDate={inv.dueDate}
                                balanceDue={inv.balanceDue}
                              />
                            </div>
                            <span
                              style={{ color: 'var(--erp-text-primary)' }}
                              className="shrink-0 text-right text-[14px] leading-snug font-semibold whitespace-nowrap tabular-nums"
                            >
                              {formatCurrency(inv.grandTotal, sym)}
                            </span>
                          </div>

                          {/* Bottom row: Dates | Paid / Due */}
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[12px] leading-snug tabular-nums">
                            <span style={{ color: 'var(--erp-text-secondary)' }}>
                              {formatDisplayDate(inv.issueDate)}
                              {inv.dueDate ? ` · Due ${formatDisplayDate(inv.dueDate)}` : ''}
                            </span>
                            <div className="flex items-center gap-2">
                              {inv.paidAmount > 0.009 && inv.balanceDue > 0.009 && (
                                <span style={{ color: 'var(--erp-success)' }} className="font-medium">
                                  Paid {formatCurrency(inv.paidAmount, sym)}
                                </span>
                              )}
                              {inv.balanceDue > 0.009 ? (
                                <span
                                  style={{
                                    color: invOverdue
                                      ? 'var(--erp-overdue)'
                                      : 'var(--erp-text-primary)',
                                  }}
                                  className="font-medium"
                                >
                                  Due {formatCurrency(inv.balanceDue, sym)}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--erp-success)' }} className="font-medium">
                                  Settled
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Customer?"
        message={`Remove "${deleteTarget?.name}" from your customer list? Existing invoices will retain their customer name snapshot.`}
        confirmLabel="Delete Customer"
        loading={deleting}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await onDeleteCustomer(deleteTarget.id);
            setDeleteTarget(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
