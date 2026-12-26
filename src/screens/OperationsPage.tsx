import { Hero } from '../components/Hero';
import { MetricGrid } from '../components/MetricGrid';
import { ChevronRight, PackageX, PackageMinus, ReceiptText } from 'lucide-react';
import { formatCurrency, formatDisplayDate } from '../shared/calculations';
import type { BusinessSettings, DashboardSummary, Invoice, Product } from '../shared/types';
import { InvoiceStatusBadge } from '../components/ui';
import type { AppTabId } from './HomePage';

export function OperationsPage({
  summary,
  invoices,
  products,
  settings,
  onNavigate,
  onOpenInvoicesFiltered,
  onOpenProductsLowStock,
  onViewInvoice,
  onRecordPayment,
}: {
  summary: DashboardSummary;
  invoices: Invoice[];
  products: Product[];
  settings: BusinessSettings;
  onNavigate: (tab: AppTabId) => void;
  onOpenInvoicesFiltered?: (filter: 'all' | 'unpaid' | 'partial' | 'paid' | 'overdue') => void;
  onOpenProductsLowStock?: () => void;
  onViewInvoice: (invoice: Invoice) => void;
  onRecordPayment: (invoice: Invoice) => void;
}) {
  const sym = settings.currencySymbol || '₹';
  const today = new Date().toISOString().slice(0, 10);

  const followUps = invoices
    .filter((inv) => inv.balanceDue > 0.009)
    .sort((a, b) => {
      const aOverdue = a.dueDate && a.dueDate < today ? 0 : 1;
      const bOverdue = b.dueDate && b.dueDate < today ? 0 : 1;
      if (aOverdue !== bOverdue) return aOverdue - bOverdue;
      return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
    });

  const outOfStock = products.filter((p) => p.stockQty !== null && p.stockQty <= 0);
  const lowStock = products
    .filter(
      (p) =>
        p.stockQty !== null &&
        p.stockQty > 0 &&
        p.stockQty <= p.lowStockThreshold,
    )
    .sort((a, b) => {
      const rA = a.lowStockThreshold > 0 ? (a.stockQty ?? 0) / a.lowStockThreshold : 0;
      const rB = b.lowStockThreshold > 0 ? (b.stockQty ?? 0) / b.lowStockThreshold : 0;
      return rA - rB;
    });

  const inventoryAlerts = [
    ...outOfStock.map((item) => ({ item, isOut: true })),
    ...lowStock.map((item) => ({ item, isOut: false })),
  ];

  const openStock = () => onOpenProductsLowStock ? onOpenProductsLowStock() : onNavigate('products');
  const sectionHeaderClass =
    'flex min-h-[48px] items-center justify-between border-b erp-row-px py-2.5';
  const viewAllClass =
    'inline-flex min-h-[36px] shrink-0 items-center gap-0.5 text-[13px] font-medium whitespace-nowrap transition-opacity hover:opacity-80';

  return (
    <div className="erp-page-stack">
      {/* Page Heading */}
      <Hero type="warehouse" companyName={settings.businessName} title="Operations" />

      <MetricGrid metrics={[
        { label: 'Follow-ups', value: followUps.length, icon: ReceiptText,
          open: () => onOpenInvoicesFiltered ? onOpenInvoicesFiltered('unpaid') : onNavigate('invoices') },
        { label: 'Out of stock', value: outOfStock.length, icon: PackageX, tone: 'overdue', open: openStock },
        { label: 'Low stock', value: lowStock.length, icon: PackageMinus, tone: 'warning', open: openStock },
      ]} />

      <div className="operations-layout">
        {/* 1. Payment Follow-ups — structured two-level layout (max 3) */}
        <section className="erp-card overflow-hidden">
          <div
            style={{ borderColor: 'var(--erp-border)' }}
            className={sectionHeaderClass}
          >
            <h2
              style={{ color: 'var(--erp-text-primary)' }}
              className="text-[16px] leading-tight font-semibold tracking-[-0.01em]"
            >
              Payment Follow-ups
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              style={{ color: 'var(--erp-accent)' }}
              className={viewAllClass}
            >
              <span>View All</span>
              <ChevronRight className="size-4" strokeWidth={1.75} />
            </button>
          </div>

          {followUps.length === 0 ? (
            <div
              style={{ color: 'var(--erp-text-secondary)' }}
              className="p-4 py-6 text-center text-[14px]"
            >
              All invoices are settled.
            </div>
          ) : (
            <div style={{ borderColor: 'var(--erp-border)' }} className="divide-y">
              {followUps.slice(0, 3).map((inv) => {
                const isOverdue = Boolean(inv.dueDate && inv.dueDate < today);
                return (
                  <div
                    key={inv.id}
                    style={{ borderColor: 'var(--erp-border)' }}
                    className="flex flex-col gap-2.5 erp-row-px py-3.5"
                  >
                    {/* Top level: Invoice ID + status (left), Outstanding amount (right) */}
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onViewInvoice(inv)}
                        className="flex min-w-0 flex-wrap items-center gap-2 text-left"
                      >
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
                      </button>

                      <span
                        style={{
                          color: isOverdue ? 'var(--erp-overdue)' : 'var(--erp-text-primary)',
                        }}
                        className="shrink-0 text-right text-[15px] leading-snug font-semibold whitespace-nowrap tabular-nums"
                      >
                        {formatCurrency(inv.balanceDue, sym)}
                      </span>
                    </div>

                    {/* Bottom level: Customer name + complete due date (left), Record Payment (right) */}
                    <div className="flex items-end justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onViewInvoice(inv)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div
                          style={{ color: 'var(--erp-text-primary)' }}
                          className="text-[13px] leading-snug font-medium break-words"
                        >
                          {inv.customerName}
                        </div>
                        {inv.dueDate && (
                          <div
                            style={{
                              color: isOverdue
                                ? 'var(--erp-overdue)'
                                : 'var(--erp-text-secondary)',
                            }}
                            className="mt-0.5 text-[12px] leading-snug tabular-nums"
                          >
                            Due {formatDisplayDate(inv.dueDate)}
                          </div>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onRecordPayment(inv)}
                        className="erp-primary-action inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[10px] px-3.5 text-[13px] font-medium whitespace-nowrap transition-opacity hover:opacity-90"
                      >
                        Record Payment
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        <div className="operations-secondary">
          {/* 2. Inventory Alerts (Out of stock prioritized first, max 3) */}
          <section className="erp-card overflow-hidden">
            <div
              style={{ borderColor: 'var(--erp-border)' }}
              className={sectionHeaderClass}
            >
              <h2
                style={{ color: 'var(--erp-text-primary)' }}
                className="text-[16px] leading-tight font-semibold tracking-[-0.01em]"
              >
                Inventory Alerts
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                style={{ color: 'var(--erp-accent)' }}
                className={viewAllClass}
              >
                <span>View All</span>
                <ChevronRight className="size-4" strokeWidth={1.75} />
              </button>
            </div>

            {inventoryAlerts.length === 0 ? (
              <div
                style={{ color: 'var(--erp-text-secondary)' }}
                className="p-4 py-6 text-center text-[14px]"
              >
                All tracked products are above their stock thresholds.
              </div>
            ) : (
              <div style={{ borderColor: 'var(--erp-border)' }} className="divide-y">
                {inventoryAlerts.slice(0, 3).map(({ item, isOut }) => (
                  <div
                    key={item.id}
                    style={{ borderColor: 'var(--erp-border)' }}
                    className="flex items-start justify-between gap-3 erp-row-px py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        style={{ color: 'var(--erp-text-primary)' }}
                        className="text-[14px] leading-snug font-medium break-words"
                      >
                        {item.name}
                      </p>
                      <p
                        style={{ color: 'var(--erp-text-secondary)' }}
                        className="mt-1 text-[12px] leading-snug tabular-nums"
                      >
                        {item.sku ? `${item.sku} · ` : ''}
                        Threshold {item.lowStockThreshold} {item.unit}
                      </p>
                    </div>
                    <span
                      style={{
                        color: isOut ? 'var(--erp-overdue)' : 'var(--erp-warning)',
                        backgroundColor: isOut
                          ? 'var(--erp-overdue-soft)'
                          : 'var(--erp-warning-soft)',
                      }}
                      className="mt-0.5 shrink-0 rounded-[6px] px-2.5 py-1 text-[11px] leading-none font-medium whitespace-nowrap tabular-nums"
                    >
                      {isOut ? 'Out of stock' : `${item.stockQty} ${item.unit} left`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 3. Recent Payments (max 3) */}
          <section className="erp-card overflow-hidden">
            <div
              style={{ borderColor: 'var(--erp-border)' }}
              className={sectionHeaderClass}
            >
              <h2
                style={{ color: 'var(--erp-text-primary)' }}
                className="text-[16px] leading-tight font-semibold tracking-[-0.01em]"
              >
                Recent Payments
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                style={{ color: 'var(--erp-accent)' }}
                className={viewAllClass}
              >
                <span>View All</span>
                <ChevronRight className="size-4" strokeWidth={1.75} />
              </button>
            </div>

            {summary.recentPayments.length === 0 ? (
              <div
                style={{ color: 'var(--erp-text-secondary)' }}
                className="p-4 py-6 text-center text-[14px]"
              >
                No payments recorded yet.
              </div>
            ) : (
              <div style={{ borderColor: 'var(--erp-border)' }} className="divide-y">
                {summary.recentPayments.slice(0, 3).map((p) => (
                  <div
                    key={p.id}
                    style={{ borderColor: 'var(--erp-border)' }}
                    className="flex items-start justify-between gap-3 erp-row-px py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        style={{ color: 'var(--erp-text-primary)' }}
                        className="text-[14px] leading-snug font-medium break-words"
                      >
                        {p.customerName || 'Customer'}
                      </p>
                      <p
                        style={{ color: 'var(--erp-text-secondary)' }}
                        className="mt-1 text-[12px] leading-snug tabular-nums"
                      >
                        {p.invoiceNumber} · {p.method} · {formatDisplayDate(p.paymentDate)}
                      </p>
                    </div>
                    <span
                      style={{ color: 'var(--erp-success)' }}
                      className="shrink-0 text-right text-[14px] leading-snug font-semibold whitespace-nowrap tabular-nums"
                    >
                      +{formatCurrency(p.amount, sym)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
