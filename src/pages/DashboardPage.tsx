import { ChevronRight, PackagePlus } from 'lucide-react';
import { IdentityCard } from '../components/IdentityCard';
import { formatCurrency } from '../shared/calculations';
import type { BusinessSettings, DashboardSummary } from '../shared/types';
import type { AppTabId } from './HomePage';

export function DashboardPage({
  summary,
  settings,
  onNavigate,
  onOpenInvoicesFiltered,
  onNewInvoice,
  onAddProduct,
}: {
  summary: DashboardSummary;
  settings: BusinessSettings;
  onNavigate: (tab: AppTabId) => void;
  onOpenInvoicesFiltered?: (filter: 'all' | 'unpaid' | 'partial' | 'paid' | 'overdue') => void;
  onNewInvoice: () => void;
  onAddProduct: () => void;
}) {
  const sym = settings.currencySymbol || '₹';
  const rawBiz = (settings.businessName || '').trim();
  const companyName =
    rawBiz && rawBiz !== 'Apex Retail & Supply Co.' ? rawBiz : 'ABS Enterprises';
  const collectionPct =
    summary.totalBilled > 0
      ? Math.min(100, Math.round((summary.totalCollected / summary.totalBilled) * 100))
      : 0;

  return (
    <div className="erp-page-stack">
      {/* Reusable Business Identity Header Card */}
      <IdentityCard companyName={companyName} title="Dashboard" />

      {/* Financial KPIs */}
      <div className="flex flex-col gap-3">
        {/* Prominent Midnight-Charcoal Total Billed Card */}
        <section className="erp-hero">
          <div className="flex items-baseline justify-between gap-2">
            <span
              style={{ color: 'var(--erp-hero-muted)' }}
              className="text-[13px] font-medium"
            >
              Total Billed
            </span>
            <span
              style={{ color: 'var(--erp-hero-muted)' }}
              className="text-[12px] font-medium tabular-nums"
            >
              {collectionPct}% collected
            </span>
          </div>

          <div className="mt-2.5 text-[30px] leading-[1.1] font-bold tracking-[-0.025em] tabular-nums sm:text-[32px]">
            {formatCurrency(summary.totalBilled, sym)}
          </div>

          <div
            role="progressbar"
            aria-valuenow={collectionPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Payment collection progress"
            className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-white/15"
          >
            <div
              style={{
                width: `${collectionPct}%`,
                backgroundColor: '#3FA688',
                transition: 'width 240ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="h-full rounded-full"
            />
          </div>
        </section>

        {/* Collected Amount */}
        <button
          type="button"
          onClick={() => (onOpenInvoicesFiltered ? onOpenInvoicesFiltered('paid') : onNavigate('invoices'))}
          className="erp-card flex w-full items-center justify-between gap-3 p-4 text-left transition-colors duration-150 hover:bg-[var(--erp-surface-secondary)]"
        >
          <div className="min-w-0">
            <span
              style={{ color: 'var(--erp-text-secondary)' }}
              className="text-[13px] font-medium"
            >
              Collected Amount
            </span>
            <div
              style={{ color: 'var(--erp-success)' }}
              className="mt-1 text-[22px] leading-tight font-semibold tracking-[-0.02em] tabular-nums sm:text-[24px]"
            >
              {formatCurrency(summary.totalCollected, sym)}
            </div>
          </div>
          <ChevronRight
            style={{ color: 'var(--erp-text-tertiary)' }}
            className="size-4 shrink-0"
            strokeWidth={1.75}
          />
        </button>

        {/* Pending Dues (All Invoices) */}
        <button
          type="button"
          onClick={() =>
            onOpenInvoicesFiltered
              ? onOpenInvoicesFiltered(summary.overdueCount > 0 ? 'overdue' : 'unpaid')
              : onNavigate('invoices')
          }
          className="erp-card flex w-full items-center justify-between gap-3 p-4 text-left transition-colors duration-150 hover:bg-[var(--erp-surface-secondary)]"
        >
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span
                style={{ color: 'var(--erp-text-secondary)' }}
                className="text-[13px] font-medium"
              >
                Pending Dues
              </span>
              <span
                style={{ color: 'var(--erp-text-tertiary)' }}
                className="text-[11px]"
              >
                All invoices
              </span>
            </div>
            <div
              style={{
                color:
                  summary.overdueCount > 0
                    ? 'var(--erp-overdue)'
                    : 'var(--erp-text-primary)',
              }}
              className="mt-1 text-[22px] leading-tight font-semibold tracking-[-0.02em] tabular-nums sm:text-[24px]"
            >
              {formatCurrency(summary.totalOutstanding, sym)}
            </div>
            {summary.overdueCount > 0 && (
              <p
                style={{ color: 'var(--erp-overdue)' }}
                className="mt-1 text-[12px] font-medium tabular-nums"
              >
                {summary.overdueCount} overdue · {formatCurrency(summary.overdueAmount, sym)}
              </p>
            )}
          </div>
          <ChevronRight
            style={{ color: 'var(--erp-text-tertiary)' }}
            className="size-4 shrink-0"
            strokeWidth={1.75}
          />
        </button>
      </div>

      {/* Business Summary */}
      <section>
        <h2
          style={{ color: 'var(--erp-text-primary)' }}
          className="mb-3 text-[16px] font-semibold tracking-[-0.01em]"
        >
          Business Summary
        </h2>

        <div className="erp-card overflow-hidden">
          <div
            style={{ borderColor: 'var(--erp-divider)' }}
            className="grid grid-cols-3 divide-x"
          >
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="flex min-h-[76px] flex-col items-start justify-center px-3.5 py-3 text-left transition-colors hover:bg-[var(--erp-surface-secondary)] sm:px-4"
            >
              <span
                style={{ color: 'var(--erp-text-secondary)' }}
                className="text-[12px] font-medium"
              >
                Products
              </span>
              <span
                style={{ color: 'var(--erp-text-primary)' }}
                className="mt-1 text-[22px] leading-tight font-semibold tabular-nums"
              >
                {summary.totalProducts}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="flex min-h-[76px] flex-col items-start justify-center px-3.5 py-3 text-left transition-colors hover:bg-[var(--erp-surface-secondary)] sm:px-4"
            >
              <span
                style={{ color: 'var(--erp-text-secondary)' }}
                className="text-[12px] font-medium"
              >
                Customers
              </span>
              <span
                style={{ color: 'var(--erp-text-primary)' }}
                className="mt-1 text-[22px] leading-tight font-semibold tabular-nums"
              >
                {summary.totalCustomers}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('operations')}
              className="flex min-h-[76px] flex-col items-start justify-center px-3.5 py-3 text-left transition-colors hover:bg-[var(--erp-surface-secondary)] sm:px-4"
            >
              <span
                style={{ color: 'var(--erp-text-secondary)' }}
                className="text-[12px] font-medium"
              >
                Stock Alerts
              </span>
              <span
                style={{
                  color:
                    summary.lowStockProducts > 0
                      ? 'var(--erp-warning)'
                      : 'var(--erp-text-primary)',
                }}
                className="mt-1 text-[22px] leading-tight font-semibold tabular-nums"
              >
                {summary.lowStockProducts}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Quick Actions — naturally integrated right below Business Summary */}
      <section>
        <h2
          style={{ color: 'var(--erp-text-secondary)' }}
          className="mb-2.5 text-[12px] font-medium tracking-[0.01em]"
        >
          Quick actions
        </h2>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onAddProduct}
            style={{
              backgroundColor: 'var(--erp-surface)',
              borderColor: 'var(--erp-border)',
              color: 'var(--erp-text-primary)',
            }}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[10px] border px-3 text-[13px] font-medium transition-all duration-150 hover:bg-[var(--erp-surface-secondary)] active:scale-[0.99] sm:text-[14px]"
          >
            <PackagePlus
              className="size-[18px] shrink-0"
              style={{ color: 'var(--erp-accent)' }}
              strokeWidth={1.65}
            />
            <span>Add Product</span>
          </button>

          <button
            type="button"
            onClick={onNewInvoice}
            style={{
              backgroundColor: 'var(--erp-btn-primary)',
              color: 'var(--erp-btn-text)',
            }}
            className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold transition-opacity duration-150 hover:opacity-90 active:scale-[0.99] sm:text-[14px]"
          >
            <span>New Sale</span>
            <ChevronRight className="size-[18px] shrink-0" strokeWidth={1.75} />
          </button>
        </div>
      </section>
    </div>
  );
}
