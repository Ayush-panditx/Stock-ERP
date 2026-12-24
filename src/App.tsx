import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  FilePlus2,
  Home,
  LayoutDashboard,
  Moon,
  Package,
  ReceiptText,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import { api } from './lib/api';
import type { BackupPayload } from './lib/localStore';
import { downloadInvoicePdf, shareInvoicePdf } from './lib/nativeBridge';
import { DARK_APP_THEMES, getAppUiTheme } from './shared/appThemes';
import { formatCurrency } from './shared/calculations';
import type {
  AppUiThemeId,
  BusinessSettings,
  Customer,
  CustomerWithStats,
  DashboardSummary,
  Invoice,
  InvoiceCreatePayload,
  PaymentMethod,
  Product,
} from './shared/types';
import { CustomerPaymentModal } from './components/CustomerPaymentModal';
import { HamburgerMenuButton, HamburgerMenuDrawer } from './components/HamburgerMenu';
import { InvoiceDetailModal } from './components/InvoiceDetailModal';
import { MobileLiquidDock } from './components/MobileLiquidDock';
import { PaymentModal } from './components/PaymentModal';
import { ToastContainer, type ToastItem } from './components/ui';
import { CustomersPage } from './pages/CustomersPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { InvoiceBuilderPage } from './pages/InvoiceBuilderPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { OperationsPage } from './pages/OperationsPage';
import { ProductsPage } from './pages/ProductsPage';
import { SettingsPage } from './pages/SettingsPage';

type TabId =
  | 'home'
  | 'dashboard'
  | 'products'
  | 'builder'
  | 'invoices'
  | 'customers'
  | 'operations'
  | 'settings';
const VALID_TABS = new Set<TabId>([
  'home',
  'dashboard',
  'products',
  'builder',
  'invoices',
  'customers',
  'operations',
  'settings',
]);

function readTabFromHash(): TabId {
  const hash = window.location.hash.replace(/^#/, '');
  const tabPart = hash.split('&')[0] as TabId;
  return VALID_TABS.has(tabPart) ? tabPart : 'home';
}

const DEFAULT_SETTINGS_FALLBACK: BusinessSettings = {
  businessName: 'Stock ERP',
  proprietorName: '',
  aboutCompany: '',
  gstin: '',
  stateName: '',
  phone: '',
  email: '',
  address: '',
  logoDataUrl: '',
  signatureDataUrl: '',
  signatoryTitle: '',
  declarationText:
    'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
  invoiceCopyLabel: 'Original for Recipient',
  invoiceTheme: 'emerald_modern',
  appUiTheme: 'ocean_blue',
  currencySymbol: '₹',
  currencyCode: 'INR',
  invoicePrefix: 'INV-',
  defaultGstRate: 18,
  defaultTerms: '',
  taxDisplayMode: 'cgst_sgst',
};

const EMPTY_SUMMARY: DashboardSummary = {
  totalProducts: 0,
  lowStockProducts: 0,
  totalCustomers: 0,
  totalInvoices: 0,
  totalBilled: 0,
  totalCollected: 0,
  totalOutstanding: 0,
  overdueCount: 0,
  overdueAmount: 0,
  recentInvoices: [],
  recentPayments: [],
};

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>(() => readTabFromHash());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const [uiTheme, setUiTheme] = useState<AppUiThemeId>(() => {
    try {
      const saved = localStorage.getItem('ledgerflow_ui_theme') as AppUiThemeId | null;
      if (saved) return getAppUiTheme(saved).id;
      return localStorage.getItem('ledgerflow_theme') === 'dark'
        ? 'midnight_oled'
        : 'ocean_blue';
    } catch {
      return 'ocean_blue';
    }
  });
  const [lastLightTheme, setLastLightTheme] = useState<AppUiThemeId>('ocean_blue');
  const [lastDarkTheme, setLastDarkTheme] = useState<AppUiThemeId>('midnight_oled');
  const darkMode = getAppUiTheme(uiTheme).isDark;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    const cfg = getAppUiTheme(uiTheme);
    document.documentElement.setAttribute('data-ui-theme', cfg.id);
    document.documentElement.classList.toggle('dark', cfg.isDark);
    if (cfg.isDark) setLastDarkTheme(cfg.id);
    else setLastLightTheme(cfg.id);
    try {
      localStorage.setItem('ledgerflow_ui_theme', cfg.id);
      localStorage.setItem('ledgerflow_theme', cfg.isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [uiTheme]);

  const toggleDarkMode = () => {
    setUiTheme((curr) =>
      DARK_APP_THEMES.has(curr) ? lastLightTheme : lastDarkTheme,
    );
  };

  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_SETTINGS_FALLBACK);
  const [summary, setSummary] = useState<DashboardSummary>(EMPTY_SUMMARY);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<CustomerWithStats[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [nextInvoiceNumber, setNextInvoiceNumber] = useState('INV-1001');

  const [openCreateProductSignal, setOpenCreateProductSignal] = useState(false);
  const [openCreateCustomerSignal, setOpenCreateCustomerSignal] = useState(false);
  const [productsLowStockSignal, setProductsLowStockSignal] = useState(false);
  const [invoicesInitialFilter, setInvoicesInitialFilter] = useState<
    'all' | 'unpaid' | 'partial' | 'paid' | 'overdue' | null
  >(null);
  const [builderResetKey, setBuilderResetKey] = useState(0);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [preselectedCustomer, setPreselectedCustomer] = useState<CustomerWithStats | null>(null);
  const [preselectedProduct, setPreselectedProduct] = useState<Product | null>(null);

  const [detailInvoice, setDetailInvoice] = useState<Invoice | null>(null);
  const [autoPrintDetail, setAutoPrintDetail] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);
  const [paymentCustomer, setPaymentCustomer] = useState<CustomerWithStats | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const refreshAll = useCallback(async (keepDetailId?: string) => {
    try {
      const [s, dash, prods, custs, invs, nextNum] = await Promise.all([
        api.getSettings(),
        api.getDashboard(),
        api.listProducts(),
        api.listCustomers(),
        api.listInvoices(),
        api.getNextInvoiceNumber(),
      ]);
      setSettings(s);
      setSummary(dash);
      setProducts(prods);
      setCustomers(custs);
      setInvoices(invs);
      setNextInvoiceNumber(nextNum.invoiceNumber);
      setLoadError('');

      if (keepDetailId) {
        const refreshed = invs.find((i) => i.id === keepDetailId) ?? null;
        setDetailInvoice(refreshed);
      } else {
        const match = window.location.hash.match(/preview=([^&]+)/);
        if (match) {
          const targetNum = decodeURIComponent(match[1]);
          const found = invs.find((i) => i.invoiceNumber === targetNum) ?? null;
          if (found) setDetailInvoice(found);
        }
      }
    } catch (err) {
      setLoadError((err as Error).message || 'Failed to load workspace data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
    const onHashChange = () => {
      setActiveTab(readTabFromHash());
      const match = window.location.hash.match(/preview=([^&]+)/);
      if (match) {
        const targetNum = decodeURIComponent(match[1]);
        setInvoices((curr) => {
          const found = curr.find((i) => i.invoiceNumber === targetNum) ?? null;
          if (found) setDetailInvoice(found);
          return curr;
        });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [refreshAll]);

  const navigateTo = (tab: TabId) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    if (window.location.hash !== `#${tab}`) {
      window.location.hash = `#${tab}`;
    }
  };

  const openNewInvoiceBuilder = (opts?: {
    customer?: CustomerWithStats;
    product?: Product;
  }) => {
    setEditingInvoice(null);
    setPreselectedCustomer(opts?.customer ?? null);
    setPreselectedProduct(opts?.product ?? null);
    navigateTo('builder');
  };

  const openEditInvoiceBuilder = (invoice: Invoice) => {
    setDetailInvoice(null);
    setPreselectedCustomer(null);
    setPreselectedProduct(null);
    setEditingInvoice(invoice);
    navigateTo('builder');
  };

  const clearPreselections = useCallback(() => {
    setPreselectedCustomer(null);
    setPreselectedProduct(null);
  }, []);

  const handleSaveProduct = async (
    editingId: string | null,
    data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  ) => {
    if (editingId) {
      await api.updateProduct(editingId, data);
      pushToast('success', `Updated "${data.name}"`);
    } else {
      await api.createProduct(data);
      pushToast('success', `Added "${data.name}" to catalog`);
    }
    await refreshAll();
  };

  const handleDeleteProduct = async (id: string) => {
    await api.deleteProduct(id);
    pushToast('info', 'Product removed from catalog');
    await refreshAll();
  };

  const handleSaveCustomer = async (
    editingId: string | null,
    data: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>,
  ) => {
    if (editingId) {
      await api.updateCustomer(editingId, data);
      pushToast('success', `Updated customer "${data.name}"`);
    } else {
      await api.createCustomer(data);
      pushToast('success', `Added customer "${data.name}"`);
    }
    await refreshAll();
  };

  const handleQuickCreateCustomer = async (
    data: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>,
  ) => {
    const created = await api.createCustomer(data);
    pushToast('success', `Customer "${created.name}" created`);
    await refreshAll();
    return created;
  };

  const handleDeleteCustomer = async (id: string) => {
    await api.deleteCustomer(id);
    pushToast('info', 'Customer deleted');
    await refreshAll();
  };

  const handleSaveInvoice = async (
    editingId: string | null,
    payload: InvoiceCreatePayload,
    options?: { printAfter?: boolean; saveAndNew?: boolean },
  ) => {
    const saved = editingId
      ? await api.updateInvoice(editingId, payload)
      : await api.createInvoice(payload);

    if (options?.saveAndNew) {
      pushToast('success', `Saved ${saved.invoiceNumber} — ready for next invoice`);
      setEditingInvoice(null);
      setPreselectedCustomer(null);
      setPreselectedProduct(null);
      await refreshAll();
      setBuilderResetKey((k) => k + 1);
      return;
    }

    pushToast(
      'success',
      editingId
        ? `Invoice ${saved.invoiceNumber} updated`
        : `Invoice ${saved.invoiceNumber} created`,
    );
    setEditingInvoice(null);
    await refreshAll();
    navigateTo('invoices');
    if (options?.printAfter) {
      setAutoPrintDetail(true);
      setDetailInvoice(saved);
    }
  };

  const handleDeleteInvoice = async (id: string) => {
    await api.deleteInvoice(id);
    pushToast('info', 'Invoice deleted and stock restored');
    if (detailInvoice?.id === id) setDetailInvoice(null);
    await refreshAll();
  };

  const handleAddInvoicePayment = async (
    invoiceId: string,
    payload: {
      amount: number;
      paymentDate: string;
      method: PaymentMethod;
      reference: string;
    },
  ) => {
    const updated = await api.addInvoicePayment(invoiceId, payload);
    pushToast(
      'success',
      `Recorded ${formatCurrency(payload.amount, settings.currencySymbol)} on ${updated.invoiceNumber}`,
    );
    await refreshAll(detailInvoice?.id);
  };

  const handleDeletePayment = async (paymentId: string) => {
    await api.deletePayment(paymentId);
    pushToast('info', 'Payment entry removed');
    await refreshAll(detailInvoice?.id);
  };

  const handleCustomerBulkPayment = async (
    customerId: string,
    payload: {
      amount: number;
      paymentDate: string;
      method: PaymentMethod;
      reference: string;
      invoiceId?: string;
    },
  ) => {
    const result = await api.addCustomerPayment(customerId, payload);
    pushToast(
      'success',
      `Applied ${formatCurrency(payload.amount, settings.currencySymbol)} across ${result.updatedInvoices.length} invoice${result.updatedInvoices.length === 1 ? '' : 's'}`,
    );
    await refreshAll(detailInvoice?.id);
  };

  const handleSaveSettings = async (patch: Partial<BusinessSettings>) => {
    await api.updateSettings(patch);
    pushToast('success', 'Business settings saved');
    await refreshAll();
  };

  const handleResetDemo = async () => {
    await api.resetDemoData();
    pushToast('info', 'Workspace reset to sample demo data');
    await refreshAll();
  };

  const handleClearAll = async () => {
    await api.clearAllData();
    pushToast('info', 'All products, customers, and invoices cleared');
    await refreshAll();
  };

  const handleImportBackup = async (backup: BackupPayload) => {
    await api.importBackup(backup);
    pushToast('success', 'Backup restored successfully');
    await refreshAll();
  };

  const navItems: { id: TabId; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'home', label: 'Home', icon: <Home className="size-4" /> },
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="size-4" /> },
    { id: 'builder', label: 'Sales', icon: <FilePlus2 className="size-4" /> },
    {
      id: 'invoices',
      label: 'Invoices',
      icon: <ReceiptText className="size-4" />,
      badge: invoices.filter((i) => i.balanceDue > 0.009).length || undefined,
    },
    { id: 'customers', label: 'Customers', icon: <Users className="size-4" /> },
    {
      id: 'operations',
      label: 'Operations',
      icon: <Activity className="size-4" />,
      badge: summary.lowStockProducts > 0 ? summary.lowStockProducts : undefined,
    },
    { id: 'products', label: 'Inventory', icon: <Package className="size-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="size-4" /> },
  ];

  const sym = settings.currencySymbol || '₹';

  return (
    <div
      style={{
        backgroundColor: 'var(--erp-bg)',
        color: 'var(--erp-text-primary)',
      }}
      className="min-h-dvh"
    >
      {/* Main Interactive Shell (hidden when printing an invoice modal) */}
      <div className={detailInvoice ? 'no-print flex min-h-dvh' : 'flex min-h-dvh'}>
        {/* Desktop Sidebar */}
        <aside
          style={{
            backgroundColor: 'var(--erp-surface)',
            borderColor: 'var(--erp-border)',
          }}
          className="no-print hidden w-64 shrink-0 flex-col border-r lg:flex"
        >
          <div
            style={{ borderColor: 'var(--erp-divider)' }}
            className="flex items-center gap-3 border-b px-5 py-4"
          >
            <img
              src="/appicon-symbol.png"
              alt="Stock ERP"
              style={{ borderColor: 'var(--erp-border)' }}
              className="size-9 shrink-0 rounded-[10px] border bg-white object-contain p-1"
            />
            <div className="min-w-0">
              <div
                style={{ color: 'var(--erp-text-primary)' }}
                className="text-[15px] font-bold tracking-tight"
              >
                Stock ERP
              </div>
              <div
                style={{ color: 'var(--erp-text-secondary)' }}
                className="truncate text-[12px]"
              >
                {settings.businessName}
              </div>
            </div>
          </div>

          <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'builder' && activeTab !== 'builder') {
                      openNewInvoiceBuilder();
                    } else {
                      navigateTo(item.id);
                    }
                  }}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--erp-btn-primary)',
                          color: 'var(--erp-btn-text)',
                        }
                      : {
                          color: 'var(--erp-text-secondary)',
                        }
                  }
                  className={`flex min-h-[42px] w-full items-center justify-between rounded-[10px] px-3.5 text-[14px] font-medium transition-colors duration-150 ${
                    active
                      ? ''
                      : 'hover:bg-[var(--erp-surface-secondary)] hover:text-[var(--erp-text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      style={
                        active
                          ? { backgroundColor: 'rgba(255,255,255,0.18)', color: 'inherit' }
                          : {
                              backgroundColor: 'var(--erp-surface-secondary)',
                              color: 'var(--erp-text-secondary)',
                            }
                      }
                      className="rounded-[6px] px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mx-3 mb-2">
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              style={{
                borderColor: 'var(--erp-border)',
                backgroundColor: 'var(--erp-surface-secondary)',
                color: 'var(--erp-text-primary)',
              }}
              className="flex min-h-[40px] w-full items-center justify-between rounded-[10px] border px-3.5 text-[13px] font-medium transition-colors hover:opacity-90"
            >
              <span className="flex items-center gap-2">
                {darkMode ? (
                  <Sun className="size-4" strokeWidth={1.75} />
                ) : (
                  <Moon className="size-4" strokeWidth={1.75} />
                )}
                <span>{darkMode ? 'Light mode' : 'Dark mode'}</span>
              </span>
            </button>
          </div>

          <div
            style={{
              borderColor: 'var(--erp-border)',
              backgroundColor: 'var(--erp-surface-secondary)',
            }}
            className="m-3 mt-0 rounded-2xl border p-4"
          >
            <p
              style={{ color: 'var(--erp-text-secondary)' }}
              className="text-[12px] font-medium"
            >
              Pending receivables
            </p>
            <p
              style={{
                color:
                  summary.overdueCount > 0
                    ? 'var(--erp-overdue)'
                    : 'var(--erp-text-primary)',
              }}
              className="mt-1 text-[20px] font-semibold tabular-nums"
            >
              {formatCurrency(summary.totalOutstanding, sym)}
            </p>
            <button
              type="button"
              onClick={() => openNewInvoiceBuilder()}
              style={{
                backgroundColor: 'var(--erp-btn-primary)',
                color: 'var(--erp-btn-text)',
              }}
              className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[10px] px-3 text-[13px] font-medium transition-opacity hover:opacity-90"
            >
              <FilePlus2 className="size-4" strokeWidth={1.75} />
              New Sale
            </button>
          </div>
        </aside>

        {/* Right Area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile Header & Drawer (hidden below md inside Sales so MobileInvoiceBuilder stands alone) */}
          <div className={activeTab === 'builder' ? 'no-print hidden md:block lg:hidden' : 'no-print lg:hidden'}>
            <header
              data-scrolled={isScrolled ? 'true' : 'false'}
              className="erp-header sticky top-0 z-30 flex items-center justify-between pt-[max(0.5rem,env(safe-area-inset-top))] pb-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                {activeTab !== 'home' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.history.length > 1) window.history.back();
                      else navigateTo('home');
                    }}
                    aria-label="Go back"
                    style={{
                      borderColor: 'var(--erp-border)',
                      color: 'var(--erp-text-primary)',
                    }}
                    className="flex size-[40px] shrink-0 items-center justify-center rounded-[10px] border transition-colors hover:bg-[var(--erp-surface-secondary)]"
                  >
                    <ArrowLeft className="size-[18px]" strokeWidth={1.75} />
                  </button>
                )}
                <img
                  src="/appicon-symbol.png"
                  alt="Stock ERP"
                  style={{ borderColor: 'var(--erp-border)' }}
                  className="size-8 shrink-0 rounded-[8px] border bg-white object-contain p-0.5"
                />
                <span
                  style={{ color: 'var(--erp-text-primary)' }}
                  className="truncate text-[16px] font-semibold tracking-tight"
                >
                  Stock ERP
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                  style={{
                    borderColor: 'var(--erp-border)',
                    color: 'var(--erp-text-primary)',
                  }}
                  className="flex size-[44px] items-center justify-center rounded-[10px] border transition-colors hover:bg-[var(--erp-surface-secondary)]"
                >
                  {darkMode ? (
                    <Sun className="size-[18px]" strokeWidth={1.75} />
                  ) : (
                    <Moon className="size-[18px]" strokeWidth={1.75} />
                  )}
                </button>
                <HamburgerMenuButton
                  open={mobileMenuOpen}
                  onToggle={() => setMobileMenuOpen((v) => !v)}
                  className="flex size-[44px] items-center justify-center rounded-[10px] border border-[var(--erp-border)] text-[var(--erp-text-primary)] hover:bg-[var(--erp-surface-secondary)]"
                />
              </div>
            </header>

            <HamburgerMenuDrawer
              open={mobileMenuOpen}
              className="border-b border-[var(--erp-border)] bg-[var(--erp-surface)]"
            >
              <nav aria-label="Secondary navigation" className="grid grid-cols-2 gap-2 p-3">
                {navItems
                  .filter((item) => item.id === 'products' || item.id === 'settings')
                  .map((item) => {
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--erp-btn-primary)',
                                color: 'var(--erp-btn-text)',
                              }
                            : {
                                backgroundColor: 'var(--erp-surface-secondary)',
                                color: 'var(--erp-text-primary)',
                                borderColor: 'var(--erp-border)',
                              }
                        }
                        className="hamburger-item flex min-h-[44px] items-center gap-2 rounded-[10px] border px-3 text-[13px] font-medium transition-colors"
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
              </nav>
            </HamburgerMenuDrawer>
          </div>

          {/* Main Content Container */}
          <main
            className={`mx-auto w-full max-w-7xl flex-1 ${
              activeTab === 'builder'
                ? 'px-0 py-0 md:px-6 md:py-6 md:pb-24 lg:px-8 lg:pb-6'
                : activeTab === 'home'
                  ? 'erp-main-pad !pb-[max(1.5rem,env(safe-area-inset-bottom))]'
                  : 'erp-main-pad'
            }`}
          >
            {loading ? (
              <div className="space-y-4">
                <div
                  style={{ backgroundColor: 'var(--erp-border)' }}
                  className="h-28 animate-pulse rounded-2xl opacity-60"
                />
                <div
                  style={{ backgroundColor: 'var(--erp-border)' }}
                  className="h-44 animate-pulse rounded-2xl opacity-50"
                />
                <div
                  style={{ backgroundColor: 'var(--erp-border)' }}
                  className="h-20 animate-pulse rounded-2xl opacity-40"
                />
                <div
                  style={{ backgroundColor: 'var(--erp-border)' }}
                  className="h-64 animate-pulse rounded-2xl opacity-40"
                />
              </div>
            ) : loadError ? (
              <div className="erp-card p-8 text-center">
                <p
                  style={{ color: 'var(--erp-overdue)' }}
                  className="text-[16px] font-semibold"
                >
                  Unable to connect to Stock ERP API
                </p>
                <p
                  style={{ color: 'var(--erp-text-secondary)' }}
                  className="mt-1 text-[14px]"
                >
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => refreshAll()}
                  style={{
                    backgroundColor: 'var(--erp-btn-primary)',
                    color: 'var(--erp-btn-text)',
                  }}
                  className="mt-4 min-h-[44px] rounded-[10px] px-5 text-[14px] font-medium"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div key={activeTab} className="animate-tab-enter">
                {activeTab === 'home' && (
                  <HomePage
                    settings={settings}
                    userName="Sid"
                    onNavigate={navigateTo}
                    onNewSale={() => openNewInvoiceBuilder()}
                    onAddProduct={() => {
                      setOpenCreateProductSignal(true);
                      navigateTo('products');
                    }}
                    onAddCustomer={() => {
                      setOpenCreateCustomerSignal(true);
                      navigateTo('customers');
                    }}
                  />
                )}

                {activeTab === 'dashboard' && (
                  <DashboardPage
                    summary={summary}
                    settings={settings}
                    onNavigate={navigateTo}
                    onOpenInvoicesFiltered={(filter) => {
                      setInvoicesInitialFilter(filter);
                      navigateTo('invoices');
                    }}
                    onNewInvoice={() => openNewInvoiceBuilder()}
                    onAddProduct={() => {
                      setOpenCreateProductSignal(true);
                      navigateTo('products');
                    }}
                  />
                )}

                {activeTab === 'operations' && (
                  <OperationsPage
                    summary={summary}
                    invoices={invoices}
                    products={products}
                    settings={settings}
                    onNavigate={navigateTo}
                    onOpenInvoicesFiltered={(filter) => {
                      setInvoicesInitialFilter(filter);
                      navigateTo('invoices');
                    }}
                    onOpenProductsLowStock={() => {
                      setProductsLowStockSignal(true);
                      navigateTo('products');
                    }}
                    onViewInvoice={(inv) => setDetailInvoice(inv)}
                    onRecordPayment={(inv) => setPaymentInvoice(inv)}
                  />
                )}

                {activeTab === 'products' && (
                  <ProductsPage
                    products={products}
                    settings={settings}
                    openCreateSignal={openCreateProductSignal}
                    onClearCreateSignal={() => setOpenCreateProductSignal(false)}
                    openLowStockSignal={productsLowStockSignal}
                    onClearLowStockSignal={() => setProductsLowStockSignal(false)}
                    onSaveProduct={handleSaveProduct}
                    onDeleteProduct={handleDeleteProduct}
                    onCreateInvoiceWithProduct={(prod) =>
                      openNewInvoiceBuilder({ product: prod })
                    }
                  />
                )}

                {activeTab === 'builder' && (
                  <InvoiceBuilderPage
                    key={builderResetKey}
                    products={products}
                    customers={customers}
                    settings={settings}
                    editingInvoice={editingInvoice}
                    preselectedCustomer={preselectedCustomer}
                    preselectedProduct={preselectedProduct}
                    suggestedInvoiceNumber={nextInvoiceNumber}
                    onClearPreselections={clearPreselections}
                    onQuickCreateCustomer={handleQuickCreateCustomer}
                    onSaveInvoice={handleSaveInvoice}
                    onNavigate={navigateTo}
                    darkMode={darkMode}
                    onToggleDarkMode={toggleDarkMode}
                    onCancel={() => {
                      setEditingInvoice(null);
                      navigateTo('invoices');
                    }}
                    onChangeTheme={async (themeId) => {
                      await api.updateSettings({ invoiceTheme: themeId });
                      setSettings((prev) => ({ ...prev, invoiceTheme: themeId }));
                    }}
                    onNotify={pushToast}
                  />
                )}

                {activeTab === 'invoices' && (
                  <InvoicesPage
                    invoices={invoices}
                    settings={settings}
                    initialFilter={invoicesInitialFilter}
                    onClearInitialFilter={() => setInvoicesInitialFilter(null)}
                    onNewInvoice={() => openNewInvoiceBuilder()}
                    onViewInvoice={(inv) => {
                      setAutoPrintDetail(false);
                      setDetailInvoice(inv);
                    }}
                    onDownloadInvoice={async (inv) => {
                      try {
                        const res = await downloadInvoicePdf(inv, settings);
                        pushToast(
                          'success',
                          res.location ? `Saved PDF to ${res.location}` : `Downloaded ${res.filename}`,
                        );
                      } catch (err) {
                        pushToast('error', (err as Error).message || 'Failed to generate PDF');
                      }
                    }}
                    onShareInvoice={async (inv) => {
                      try {
                        const res = await shareInvoicePdf(inv, settings, { whatsapp: true });
                        if (res.mode === 'download_and_wa') {
                          pushToast(
                            'info',
                            `Downloaded ${res.filename} — attach it in the opened WhatsApp chat`,
                          );
                        } else {
                          pushToast('success', `Sharing ${res.filename}`);
                        }
                      } catch (err) {
                        pushToast('error', (err as Error).message || 'Failed to share PDF');
                      }
                    }}
                    onEditInvoice={openEditInvoiceBuilder}
                    onRecordPayment={(inv) => setPaymentInvoice(inv)}
                    onDeleteInvoice={handleDeleteInvoice}
                    onChangeTheme={async (themeId) => {
                      await api.updateSettings({ invoiceTheme: themeId });
                      setSettings((prev) => ({ ...prev, invoiceTheme: themeId }));
                      pushToast('success', 'Invoice theme updated');
                    }}
                  />
                )}

                {activeTab === 'customers' && (
                  <CustomersPage
                    customers={customers}
                    invoices={invoices}
                    settings={settings}
                    openCreateSignal={openCreateCustomerSignal}
                    onClearCreateSignal={() => setOpenCreateCustomerSignal(false)}
                    unassignedOutstanding={Math.max(
                      0,
                      summary.totalOutstanding -
                        customers.reduce((sum, c) => sum + c.balanceDue, 0),
                    )}
                    onViewUnassignedInvoices={() => {
                      setInvoicesInitialFilter('unpaid');
                      navigateTo('invoices');
                    }}
                    onSaveCustomer={handleSaveCustomer}
                    onDeleteCustomer={handleDeleteCustomer}
                    onOpenReceivePayment={(cust) => setPaymentCustomer(cust)}
                    onNewInvoiceForCustomer={(cust) =>
                      openNewInvoiceBuilder({ customer: cust })
                    }
                    onViewInvoice={(inv) => setDetailInvoice(inv)}
                  />
                )}

                {activeTab === 'settings' && (
                  <SettingsPage
                    settings={settings}
                    uiTheme={uiTheme}
                    onSelectUiTheme={(themeId) => {
                      setUiTheme(themeId);
                      void api
                        .updateSettings({ appUiTheme: themeId })
                        .then(() =>
                          setSettings((prev) => ({ ...prev, appUiTheme: themeId })),
                        )
                        .catch(() => {});
                      pushToast('success', `App theme: ${getAppUiTheme(themeId).name}`);
                    }}
                    products={products}
                    customers={customers}
                    invoices={invoices}
                    onSaveSettings={handleSaveSettings}
                    onResetDemo={handleResetDemo}
                    onClearAll={handleClearAll}
                    onImportBackup={handleImportBackup}
                  />
                )}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Modals rendered outside main shell so printing an invoice prints cleanly */}
      <InvoiceDetailModal
        invoice={detailInvoice}
        settings={settings}
        autoPrint={autoPrintDetail}
        onClearAutoPrint={() => setAutoPrintDetail(false)}
        onClose={() => {
          setAutoPrintDetail(false);
          setDetailInvoice(null);
        }}
        onRecordPayment={(inv) => setPaymentInvoice(inv)}
        onEditInvoice={openEditInvoiceBuilder}
        onDeletePayment={handleDeletePayment}
        onOpenSettings={() => {
          setDetailInvoice(null);
          navigateTo('settings');
        }}
        onChangeTheme={async (themeId) => {
          await api.updateSettings({ invoiceTheme: themeId });
          setSettings((prev) => ({ ...prev, invoiceTheme: themeId }));
        }}
        onNotify={pushToast}
      />

      <PaymentModal
        invoice={paymentInvoice}
        currencySymbol={sym}
        onClose={() => setPaymentInvoice(null)}
        onSubmit={handleAddInvoicePayment}
      />

      <CustomerPaymentModal
        customer={paymentCustomer}
        invoices={invoices}
        currencySymbol={sym}
        onClose={() => setPaymentCustomer(null)}
        onSubmit={handleCustomerBulkPayment}
      />

      {!detailInvoice && activeTab !== 'home' && (
        <MobileLiquidDock
          activeTab={activeTab}
          unpaidCount={invoices.filter((i) => i.balanceDue > 0.009).length}
          onSelectTab={(tab) => {
            if (tab === 'builder' && activeTab !== 'builder') {
              openNewInvoiceBuilder();
            } else {
              navigateTo(tab);
            }
          }}
        />
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
