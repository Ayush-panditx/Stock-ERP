import React from 'react';
import {
  Activity,
  FilePlus2,
  Home,
  LayoutDashboard,
  ReceiptText,
  Users,
} from 'lucide-react';

export type DockTabId =
  | 'home'
  | 'dashboard'
  | 'builder'
  | 'invoices'
  | 'customers'
  | 'operations';

interface DockItem {
  id: DockTabId;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export function MobileLiquidDock({
  activeTab,
  unpaidCount = 0,
  onSelectTab,
}: {
  activeTab: string;
  unpaidCount?: number;
  onSelectTab: (tab: DockTabId) => void;
}) {
  const items: DockItem[] = [
    {
      id: 'home',
      label: 'Home',
      icon: <Home className="size-[20px]" strokeWidth={activeTab === 'home' ? 2 : 1.65} />,
    },
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: (
        <LayoutDashboard
          className="size-[20px]"
          strokeWidth={activeTab === 'dashboard' ? 2 : 1.65}
        />
      ),
    },
    {
      id: 'builder',
      label: 'Sales',
      icon: (
        <FilePlus2 className="size-[20px]" strokeWidth={activeTab === 'builder' ? 2 : 1.65} />
      ),
    },
    {
      id: 'invoices',
      label: 'Invoices',
      badge: unpaidCount > 0 ? unpaidCount : undefined,
      icon: (
        <ReceiptText
          className="size-[20px]"
          strokeWidth={activeTab === 'invoices' ? 2 : 1.65}
        />
      ),
    },
    {
      id: 'customers',
      label: 'Customers',
      icon: <Users className="size-[20px]" strokeWidth={activeTab === 'customers' ? 2 : 1.65} />,
    },
    {
      id: 'operations',
      label: 'Operations',
      icon: (
        <Activity className="size-[20px]" strokeWidth={activeTab === 'operations' ? 2 : 1.65} />
      ),
    },
  ];

  const activeIdx = items.findIndex((it) => it.id === activeTab);

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="no-print erp-nav-bar fixed inset-x-0 bottom-0 z-40 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <div
        role="tablist"
        className="relative mx-auto grid w-full max-w-xl grid-cols-6 items-stretch"
      >
        {activeIdx >= 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 h-[2px] w-1/6"
            style={{
              transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
              transition: 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <div
              className="mx-auto h-full w-7 rounded-full"
              style={{ backgroundColor: 'var(--erp-accent)' }}
            />
          </div>
        )}

        {items.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={item.label}
              data-dock-tab={item.id}
              onClick={() => onSelectTab(item.id)}
              style={{
                color: isActive ? 'var(--erp-text-primary)' : 'var(--erp-text-secondary)',
              }}
              className="relative flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-2 text-[9px] leading-none transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--erp-accent)] min-[360px]:text-[9.5px] min-[400px]:text-[10.5px]"
            >
              <span className="relative inline-flex items-center justify-center">
                {item.icon}
                {item.badge !== undefined && (
                  <span
                    style={{
                      backgroundColor: 'var(--erp-accent)',
                      color: '#ffffff',
                    }}
                    className="absolute -top-1.5 -right-2.5 flex min-w-[15px] items-center justify-center rounded-full px-1 text-[9px] leading-[15px] font-semibold tabular-nums"
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
              <span className={`max-w-full truncate ${isActive ? 'font-semibold' : 'font-medium'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
