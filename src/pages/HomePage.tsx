import {
  Activity,
  ChevronRight,
  FilePlus2,
  LayoutDashboard,
  PackagePlus,
  ReceiptText,
  UserPlus,
  Users,
} from 'lucide-react';
import { IdentityCard } from '../components/IdentityCard';
import type { BusinessSettings } from '../shared/types';

export type AppTabId =
  | 'home'
  | 'dashboard'
  | 'products'
  | 'builder'
  | 'invoices'
  | 'customers'
  | 'operations'
  | 'settings';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomePage({
  settings,
  userName = 'Sid',
  onNavigate,
  onNewSale,
  onAddProduct,
  onAddCustomer,
}: {
  settings: BusinessSettings;
  userName?: string;
  onNavigate: (tab: AppTabId) => void;
  onNewSale: () => void;
  onAddProduct: () => void;
  onAddCustomer: () => void;
}) {
  const greeting = getGreeting();
  const rawBiz = (settings.businessName || '').trim();
  const companyName =
    rawBiz && rawBiz !== 'Apex Retail & Supply Co.' ? rawBiz : 'ABS Enterprises';

  const primaryModules: {
    id: AppTabId;
    title: string;
    description: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'dashboard',
      title: 'Dashboard',
      description: 'Revenue & collections',
      icon: <LayoutDashboard className="size-6" strokeWidth={1.6} />,
    },
    {
      id: 'builder',
      title: 'Sales',
      description: 'Billing & transactions',
      icon: <FilePlus2 className="size-6" strokeWidth={1.6} />,
    },
    {
      id: 'invoices',
      title: 'Invoices',
      description: 'Records & payments',
      icon: <ReceiptText className="size-6" strokeWidth={1.6} />,
    },
    {
      id: 'customers',
      title: 'Customers',
      description: 'Accounts & ledgers',
      icon: <Users className="size-6" strokeWidth={1.6} />,
    },
  ];

  return (
    <div className="erp-page-stack">
      {/* Reusable Business Identity / Greeting Card */}
      <IdentityCard
        companyName={companyName}
        title={`${greeting}, ${userName}.`}
        subtitle="Manage your business with clarity."
        titleSize="greeting"
      />

      {/* Primary Action Panel — Create new sale */}
      <button
        type="button"
        onClick={onNewSale}
        style={{
          background: 'var(--erp-hero-bg)',
          color: 'var(--erp-hero-text)',
          borderColor: 'rgba(36, 55, 45, 0.35)',
        }}
        className="group flex min-h-[78px] w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all duration-150 hover:opacity-95 active:scale-[0.99]"
      >
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-white/10 text-white">
            <FilePlus2 className="size-6" strokeWidth={1.6} />
          </div>
          <div className="min-w-0">
            <div className="text-[16px] leading-tight font-semibold tracking-[-0.01em]">
              New Sale
            </div>
            <p
              style={{ color: 'var(--erp-hero-muted)' }}
              className="mt-1 text-[13px] leading-snug"
            >
              Start a new GST invoice
            </p>
          </div>
        </div>
        <ChevronRight
          className="size-5 shrink-0 text-white/75 transition-transform duration-150 group-hover:translate-x-0.5"
          strokeWidth={1.75}
        />
      </button>

      {/* Business Modules */}
      <section>
        <h2
          style={{ color: 'var(--erp-text-primary)' }}
          className="mb-3 text-[15px] leading-none font-semibold tracking-[-0.01em]"
        >
          Business modules
        </h2>

        <div className="grid grid-cols-1 gap-3 min-[340px]:grid-cols-2">
          {primaryModules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => {
                if (mod.id === 'builder') onNewSale();
                else onNavigate(mod.id);
              }}
              className="erp-card group flex min-h-[128px] flex-col justify-between p-4 text-left transition-all duration-150 hover:bg-[var(--erp-surface-secondary)] active:scale-[0.99]"
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  style={{
                    backgroundColor: 'var(--erp-icon-surface)',
                    color: 'var(--erp-accent)',
                  }}
                  className="flex size-10 shrink-0 items-center justify-center rounded-[10px]"
                >
                  {mod.icon}
                </div>
                <ChevronRight
                  style={{ color: 'var(--erp-text-tertiary)' }}
                  className="mt-1 size-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                  strokeWidth={1.75}
                />
              </div>

              <div className="mt-4">
                <div
                  style={{ color: 'var(--erp-text-primary)' }}
                  className="text-[15px] leading-[1.28] font-semibold tracking-[-0.01em]"
                >
                  {mod.title}
                </div>
                <p
                  style={{ color: 'var(--erp-text-secondary)' }}
                  className="mt-1 text-[12px] leading-[1.35] sm:text-[13px]"
                >
                  {mod.description}
                </p>
              </div>
            </button>
          ))}

          {/* Operations Dashboard — integrated full-width module card */}
          <button
            type="button"
            onClick={() => onNavigate('operations')}
            className="erp-card group flex min-h-[80px] items-center justify-between gap-3 p-4 text-left transition-all duration-150 hover:bg-[var(--erp-surface-secondary)] active:scale-[0.99] min-[340px]:col-span-2"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div
                style={{
                  backgroundColor: 'var(--erp-icon-surface)',
                  color: 'var(--erp-accent)',
                }}
                className="flex size-10 shrink-0 items-center justify-center rounded-[10px]"
              >
                <Activity className="size-6" strokeWidth={1.6} />
              </div>
              <div className="min-w-0">
                <div
                  style={{ color: 'var(--erp-text-primary)' }}
                  className="text-[15px] leading-[1.28] font-semibold tracking-[-0.01em]"
                >
                  Operations
                </div>
                <p
                  style={{ color: 'var(--erp-text-secondary)' }}
                  className="mt-0.5 text-[12px] leading-[1.35] sm:text-[13px]"
                >
                  Inventory, payments &amp; alerts
                </p>
              </div>
            </div>
            <ChevronRight
              style={{ color: 'var(--erp-text-tertiary)' }}
              className="size-4 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
              strokeWidth={1.75}
            />
          </button>
        </div>
      </section>

      {/* Quick Actions */}
      <section>
        <h2
          style={{ color: 'var(--erp-text-secondary)' }}
          className="mb-2.5 text-[12px] leading-none font-medium tracking-[0.01em]"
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
            <PackagePlus className="size-[18px] shrink-0" style={{ color: 'var(--erp-accent)' }} strokeWidth={1.65} />
            <span className="truncate">Add Product</span>
          </button>

          <button
            type="button"
            onClick={onAddCustomer}
            style={{
              backgroundColor: 'var(--erp-surface)',
              borderColor: 'var(--erp-border)',
              color: 'var(--erp-text-primary)',
            }}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-[10px] border px-3 text-[13px] font-medium transition-all duration-150 hover:bg-[var(--erp-surface-secondary)] active:scale-[0.99] sm:text-[14px]"
          >
            <UserPlus className="size-[18px] shrink-0" style={{ color: 'var(--erp-accent)' }} strokeWidth={1.65} />
            <span className="truncate">Add Customer</span>
          </button>
        </div>
      </section>
    </div>
  );
}
