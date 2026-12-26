import { Hero } from '../components/Hero';
import { RevenueTrend } from '../components/RevenueTrend';
import { MetricGrid } from '../components/MetricGrid';
import { Wallet, Clock, Boxes, ChevronRight, PackagePlus, Users, PackageSearch } from 'lucide-react';
import { formatCurrency } from '../shared/calculations';
import type { BusinessSettings, DashboardSummary, Invoice } from '../shared/types';
import type { AppTabId } from './HomePage';

export function DashboardPage({
  invoices,
  summary,
  settings,
  onNavigate,
  onOpenInvoicesFiltered,
  onNewInvoice,
  onAddProduct,
}: {
  invoices: Invoice[];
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
      <Hero type="flow" companyName={companyName} title="Dashboard" />

      <div className="dashboard-layout">
        <div className="financial-grid">
          <section className="erp-hero billing">
            <div className="flex items-center justify-between gap-2">
              <h2>Total Billed</h2>
              <span className="collection-label">{collectionPct}% collected</span>
            </div>
            <div className="billing-total">{formatCurrency(summary.totalBilled, sym)}</div>
            <progress aria-label="Collection progress" max={100} value={collectionPct} />
            <p className="invoice-count">{summary.totalInvoices} {summary.totalInvoices === 1 ? 'invoice' : 'invoices'}</p>
            <RevenueTrend invoices={invoices} symbol={sym} />
          </section>

          {/* Collected Amount */}
          <button
            type="button"
            onClick={() => (onOpenInvoicesFiltered ? onOpenInvoicesFiltered('paid') : onNavigate('invoices'))}
            className="erp-card flex w-full items-center justify-between gap-3 erp-card-pad text-left transition-colors duration-150 hover:bg-[var(--erp-surface-secondary)]"
          >
            <span className="metric-icon"><Wallet size={19} /></span>
            <div className="min-w-0 flex-1">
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
            className="erp-card flex w-full items-center justify-between gap-3 erp-card-pad text-left transition-colors duration-150 hover:bg-[var(--erp-surface-secondary)]"
          >
            <span className="metric-icon"><Clock size={19} /></span>
            <div className="min-w-0 flex-1">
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
                  color: 'var(--erp-text-primary)',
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

          <MetricGrid metrics={[
            { label: 'Products', value: summary.totalProducts, icon: Boxes, open: () => onNavigate('products') },
            { label: 'Customers', value: summary.totalCustomers, icon: Users, open: () => onNavigate('customers') },
            { label: 'Stock alerts', value: summary.lowStockProducts, icon: PackageSearch,
              tone: 'warning', open: () => onNavigate('operations') },
          ]} />
        </section>

        {/* Quick Actions — naturally integrated right below Business Summary */}
        <section className="dashboard-actions">
          <h2
            style={{ color: 'var(--erp-text-secondary)' }}
            className="mb-2.5 text-[12px] font-medium tracking-[0.01em]"
          >
            Quick actions
          </h2>
          <div className="grid grid-cols-2 gap-(--erp-gap)">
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
              className="erp-primary-action inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13px] font-semibold transition-opacity duration-150 hover:opacity-90 active:scale-[0.99] sm:text-[14px]"
            >
              <span>New Sale</span>
              <ChevronRight className="size-[18px] shrink-0" strokeWidth={1.75} />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
