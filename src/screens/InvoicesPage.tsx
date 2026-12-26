import { Hero } from '../components/Hero';
import { MetricGrid } from '../components/MetricGrid';
import { useEffect, useMemo, useState } from 'react';
import {
  Files,
  CircleCheck,
  ClockAlert,
  Download,
  Eye,
  FilePlus2,
  Pencil,
  PlusCircle,
  ReceiptText,
  Share2,
  Trash2,
} from 'lucide-react';
import { formatCurrency } from '../shared/calculations';
import type { BusinessSettings, Invoice, InvoiceThemeId } from '../shared/types';
import { ConfirmDialog, EmptyState, InvoiceStatusBadge } from '../components/ui';
import { OverflowMenu } from '../components/OverflowMenu';
import { SearchFilterBar } from '../components/SearchFilterBar';

type FilterTab = 'all' | 'unpaid' | 'partial' | 'paid' | 'overdue';

export function InvoicesPage({
  invoices,
  settings,
  initialFilter,
  onClearInitialFilter,
  onNewInvoice,
  onViewInvoice,
  onDownloadInvoice,
  onShareInvoice,
  onEditInvoice,
  onRecordPayment,
  onDeleteInvoice,
}: {
  invoices: Invoice[];
  settings: BusinessSettings;
  initialFilter?: FilterTab | null;
  onClearInitialFilter?: () => void;
  onNewInvoice: () => void;
  onViewInvoice: (invoice: Invoice) => void;
  onDownloadInvoice: (invoice: Invoice) => void;
  onShareInvoice: (invoice: Invoice) => void;
  onEditInvoice: (invoice: Invoice) => void;
  onRecordPayment: (invoice: Invoice) => void;
  onDeleteInvoice: (id: string) => Promise<void>;
  onChangeTheme?: (themeId: InvoiceThemeId) => Promise<void>;
}) {
  const sym = settings.currencySymbol || '₹';
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (initialFilter) {
      setTab(initialFilter);
      onClearInitialFilter?.();
    }
  }, [initialFilter, onClearInitialFilter]);

  const today = new Date().toISOString().slice(0, 10);

  const counts = useMemo(() => {
    let unpaid = 0;
    let partial = 0;
    let paid = 0;
    let overdue = 0;
    for (const inv of invoices) {
      if (inv.status === 'paid') paid++;
      else if (inv.status === 'partial') partial++;
      else unpaid++;

      if (inv.balanceDue > 0.009 && inv.dueDate < today) overdue++;
    }
    return { all: invoices.length, unpaid, partial, paid, overdue };
  }, [invoices, today]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (tab === 'unpaid' && inv.status !== 'unpaid') return false;
      if (tab === 'partial' && inv.status !== 'partial') return false;
      if (tab === 'paid' && inv.status !== 'paid') return false;
      if (tab === 'overdue' && !(inv.balanceDue > 0.009 && inv.dueDate < today)) {
        return false;
      }
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.customerCompany.toLowerCase().includes(q) ||
        inv.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [invoices, tab, search, today]);

  return (
    <div className="erp-page-stack">
      <Hero type="documents" companyName={settings.businessName} title="Invoices" />
      {/* Compact Header — PDF Theme lives in Settings & Invoice Preview */}
      <div className="flex items-center justify-between gap-3">
        <span className="record-count">{invoices.length} {invoices.length === 1 ? 'invoice' : 'invoices'}</span>
        <button
          type="button"
          onClick={onNewInvoice}
          className="erp-primary-action inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[10px] px-4 text-[14px] font-semibold transition-opacity hover:opacity-90"
        >
          <FilePlus2 className="size-4" strokeWidth={1.75} />
          New Sale
        </button>
      </div>

      <MetricGrid metrics={[
        { label: 'All invoices', value: counts.all, icon: Files, selected: tab === 'all', open: () => setTab('all') },
        { label: 'Paid', value: counts.paid, icon: CircleCheck, selected: tab === 'paid', open: () => setTab('paid') },
        { label: 'Overdue', value: counts.overdue, icon: ClockAlert, tone: 'overdue',
          selected: tab === 'overdue', open: () => setTab('overdue') },
      ]} />

      {/* Search & Filter Bar */}
      <SearchFilterBar<FilterTab>
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search invoices"
        filterValue={tab}
        onFilterChange={setTab}
        filterAriaLabel="Filter invoices by status"
        filterOptions={[
          { value: 'all', label: `All Invoices (${counts.all})` },
          { value: 'unpaid', label: `Unpaid (${counts.unpaid})` },
          { value: 'partial', label: `Partial (${counts.partial})` },
          { value: 'paid', label: `Paid (${counts.paid})` },
          { value: 'overdue', label: `Overdue (${counts.overdue})` },
        ]}
      />

      {/* Invoices Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="size-6" />}
          title="No invoices found"
          description="Create your first GST invoice for a customer with per-product discounts and tax calculations."
          action={
            <button
              type="button"
              onClick={onNewInvoice}
              className="inline-flex items-center gap-2 rounded-xl erp-primary-action px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              <FilePlus2 className="size-4" />
              Create Invoice
            </button>
          }
        />
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="grid gap-2.5 md:grid-cols-2 xl:hidden">
            {filtered.map((inv) => {
              const pct =
                inv.grandTotal > 0
                  ? Math.min(100, Math.round((inv.paidAmount / inv.grandTotal) * 100))
                  : 100;
              return (
                <div
                  key={inv.id}
                  className="erp-card record-card"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onViewInvoice(inv)}
                          className="record-title text-slate-900"
                        >
                          {inv.invoiceNumber}
                        </button>
                        <InvoiceStatusBadge
                          status={inv.status}
                          dueDate={inv.dueDate}
                          balanceDue={inv.balanceDue}
                        />
                      </div>
                      <div className="mt-1 truncate font-bold text-slate-900">
                        {inv.customerName}
                      </div>
                      {inv.customerCompany && (
                        <div className="truncate text-xs text-slate-500">
                          {inv.customerCompany}
                        </div>
                      )}
                      <div className="record-date mt-1 text-slate-400">
                        {inv.issueDate} · Due {inv.dueDate}
                      </div>
                    </div>

                    <div className="min-w-0 text-right">
                      <div
                        style={{ color: 'var(--erp-text-primary)' }}
                        className="record-amount tabular-nums"
                      >
                        {formatCurrency(inv.grandTotal, sym)}
                      </div>
                      {inv.paidAmount > 0.009 && inv.balanceDue > 0.009 && (
                        <div
                          style={{ color: 'var(--erp-success)' }}
                          className="mt-0.5 text-[11px] tabular-nums"
                        >
                          Paid {formatCurrency(inv.paidAmount, sym)}
                        </div>
                      )}
                      {inv.balanceDue > 0.009 && (
                        <div
                          style={{
                            color:
                              inv.dueDate && inv.dueDate < today
                                ? 'var(--erp-overdue)'
                                : 'var(--erp-text-secondary)',
                          }}
                          className="mt-0.5 text-[12px] font-medium tabular-nums"
                        >
                          Due {formatCurrency(inv.balanceDue, sym)}
                        </div>
                      )}
                    </div>
                  </div>

                  {inv.status === 'partial' && inv.grandTotal > 0 && (
                    <div
                      style={{ backgroundColor: 'var(--erp-border)' }}
                      className="mt-3 h-1.5 w-full overflow-hidden rounded-full"
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          backgroundColor: 'var(--erp-success)',
                        }}
                        className="h-full rounded-full"
                      />
                    </div>
                  )}

                  <div
                    style={{ borderColor: 'var(--erp-divider)' }}
                    className="record-actions mt-3 flex items-center gap-2 border-t pt-[11px]"
                  >
                    {inv.balanceDue > 0.009 ? (
                      <button
                        type="button"
                        onClick={() => onRecordPayment(inv)}
                        className="erp-primary-action inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13px] font-medium transition-opacity hover:opacity-90"
                      >
                        <PlusCircle className="size-4" strokeWidth={1.75} />
                        Record Payment
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onViewInvoice(inv)}
                        style={{
                          backgroundColor: 'var(--erp-surface)',
                          borderColor: 'var(--erp-border)',
                          color: 'var(--erp-text-primary)',
                        }}
                        className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-medium transition-colors hover:bg-[var(--erp-surface-secondary)]"
                      >
                        <Eye className="size-4" strokeWidth={1.75} />
                        View PDF
                      </button>
                    )}

                    <OverflowMenu
                      label={`More actions for ${inv.invoiceNumber}`}
                      items={[
                        ...(inv.balanceDue > 0.009
                          ? [
                              {
                                label: 'View PDF',
                                icon: <Eye className="size-4" strokeWidth={1.75} />,
                                onClick: () => onViewInvoice(inv),
                              },
                            ]
                          : []),
                        {
                          label: 'Download',
                          icon: <Download className="size-4" strokeWidth={1.75} />,
                          onClick: () => onDownloadInvoice(inv),
                        },
                        {
                          label: 'Share',
                          icon: <Share2 className="size-4" strokeWidth={1.75} />,
                          onClick: () => onShareInvoice(inv),
                        },
                        {
                          label: 'Edit',
                          icon: <Pencil className="size-4" strokeWidth={1.75} />,
                          onClick: () => onEditInvoice(inv),
                        },
                        {
                          label: 'Delete',
                          icon: <Trash2 className="size-4" strokeWidth={1.75} />,
                          onClick: () => setDeleteTarget(inv),
                          destructive: true,
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table Layout */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs xl:block">
            <div className="overflow-x-auto">
              <table className="record-table w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                  <th className="px-5 py-3.5">Invoice #</th>
                  <th className="px-4 py-3.5">Customer</th>
                  <th className="px-4 py-3.5">Dates</th>
                  <th className="px-4 py-3.5 text-right">Total</th>
                  <th className="px-4 py-3.5 text-right">Paid</th>
                  <th className="px-4 py-3.5 text-right">Balance Due</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => {
                  const pct =
                    inv.grandTotal > 0
                      ? Math.min(100, Math.round((inv.paidAmount / inv.grandTotal) * 100))
                      : 100;

                  return (
                    <tr key={inv.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => onViewInvoice(inv)}
                          className="font-mono text-sm font-bold text-blue-600 hover:underline"
                        >
                          {inv.invoiceNumber}
                        </button>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {inv.items.length} item{inv.items.length === 1 ? '' : 's'} · GST{' '}
                          {formatCurrency(inv.totalGst, sym)}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="font-bold text-slate-900">{inv.customerName}</div>
                        {inv.customerCompany && (
                          <div className="text-xs text-slate-500">{inv.customerCompany}</div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                        <div>Iss: {inv.issueDate}</div>
                        <div className="text-slate-400">Due: {inv.dueDate}</div>
                      </td>

                      <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums text-slate-900">
                        {formatCurrency(inv.grandTotal, sym)}
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        <div className="font-mono text-xs font-semibold tabular-nums text-emerald-700">
                          {formatCurrency(inv.paidAmount, sym)}
                        </div>
                        <div className="mt-1 ml-auto h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums">
                        <span
                          className={
                            inv.balanceDue > 0.009 && inv.dueDate < today ? 'text-rose-700' : 'text-slate-700'
                          }
                        >
                          {formatCurrency(inv.balanceDue, sym)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <InvoiceStatusBadge
                          status={inv.status}
                          dueDate={inv.dueDate}
                          balanceDue={inv.balanceDue}
                        />
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {inv.balanceDue > 0.009 && (
                            <button
                              type="button"
                              onClick={() => onRecordPayment(inv)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100"
                            >
                              <PlusCircle className="size-3.5" />
                              Pay
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onViewInvoice(inv)}
                            aria-label={`View ${inv.invoiceNumber}`}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Eye className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadInvoice(inv)}
                            aria-label={`Download PDF ${inv.invoiceNumber}`}
                            title="Download PDF"
                            className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50 hover:text-blue-700"
                          >
                            <Download className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onShareInvoice(inv)}
                            aria-label={`Share ${inv.invoiceNumber} on WhatsApp`}
                            title="Share PDF on WhatsApp"
                            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700"
                          >
                            <Share2 className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditInvoice(inv)}
                            aria-label={`Edit ${inv.invoiceNumber}`}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(inv)}
                            aria-label={`Delete ${inv.invoiceNumber}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Invoice?"
        message={`Delete invoice "${deleteTarget?.invoiceNumber}" and its payment history? Any tracked product stock deducted by this invoice will be restored.`}
        confirmLabel="Delete Invoice"
        loading={deleting}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await onDeleteInvoice(deleteTarget.id);
            setDeleteTarget(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
