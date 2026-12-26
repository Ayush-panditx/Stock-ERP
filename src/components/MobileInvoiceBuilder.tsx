import { Hero } from './Hero';
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookUser,
  Calendar,
  Check,
  ChevronDown,
  Eye,
  FileText,
  MapPin,
  Moon,
  Package,
  Pencil,
  Phone,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import {
  computeInvoiceTotals,
  formatCurrency,
  formatDisplayDate,
  matchesCustomerQuery,
  round2,
  upsertInvoiceItem,
} from '../shared/calculations';
import type {
  BusinessSettings,
  ComputedInvoiceItem,
  CustomerWithStats,
  DiscountType,
  Invoice,
  InvoiceItemInput,
  PaymentMethod,
  Product,
  TaxDisplayMode,
} from '../shared/types';
import { Modal } from './ui';
import { HamburgerMenuButton, HamburgerMenuDrawer } from './HamburgerMenu';
import { ItemEntryModal } from './ItemEntryModal';

function formatCompactMoney(amount: number, sym: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasDecimals = Math.abs(safe - Math.round(safe)) > 0.009;
  return `${sym}${safe.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function MobileInvoiceBuilder({
  products,
  customers,
  settings,
  editingInvoice,
  invoiceNumber,
  setInvoiceNumber,
  issueDate,
  setIssueDate,
  dueDate,
  setDueDate,
  taxMode,
  setTaxMode,
  customerId,
  customerName,
  setCustomerName,
  customerCompany,
  customerPhone,
  setCustomerPhone,
  customerAddress,
  setCustomerAddress,
  customerGstin,
  setCustomerGstin,
  setCustomerState,
  placeOfSupply,
  setPlaceOfSupply,
  reverseCharge,
  setReverseCharge,
  copyLabel,
  setCopyLabel,
  adjustStock,
  setAdjustStock,
  items,
  setItems,
  totals,
  extraDiscountType,
  setExtraDiscountType,
  extraDiscountValue,
  setExtraDiscountValue,
  extraDiscountBeforeTax,
  setExtraDiscountBeforeTax,
  shippingCharge,
  setShippingCharge,
  roundOffEnabled,
  setRoundOffEnabled,
  notes,
  setNotes,
  terms,
  setTerms,
  initialPaidAmount,
  setInitialPaidAmount,
  initialPayMethod,
  setInitialPayMethod,
  initialPayRef,
  setInitialPayRef,
  saleMode,
  setSaleMode,
  error,
  saving,
  onSelectCustomer,
  onOpenQuickCustomer,
  onOpenPreview,
  onSubmit,
  onNavigate,
  darkMode = false,
  onToggleDarkMode,
  onCancel,
}: {
  products: Product[];
  customers: CustomerWithStats[];
  settings: BusinessSettings;
  editingInvoice: Invoice | null;
  invoiceNumber: string;
  setInvoiceNumber: (v: string) => void;
  issueDate: string;
  setIssueDate: (v: string) => void;
  dueDate: string;
  setDueDate: (v: string) => void;
  taxMode: TaxDisplayMode;
  setTaxMode: (v: TaxDisplayMode) => void;
  customerId: string | null;
  customerName: string;
  setCustomerName: (v: string) => void;
  customerCompany: string;
  customerPhone: string;
  setCustomerPhone: (v: string) => void;
  customerAddress: string;
  setCustomerAddress: (v: string) => void;
  customerGstin: string;
  setCustomerGstin: (v: string) => void;
  setCustomerState: (v: string) => void;
  placeOfSupply: string;
  setPlaceOfSupply: (v: string) => void;
  reverseCharge: boolean;
  setReverseCharge: (v: boolean) => void;
  copyLabel: string;
  setCopyLabel: (v: string) => void;
  adjustStock: boolean;
  setAdjustStock: (v: boolean) => void;
  items: InvoiceItemInput[];
  setItems: React.Dispatch<React.SetStateAction<InvoiceItemInput[]>>;
  totals: ReturnType<typeof computeInvoiceTotals>;
  extraDiscountType: DiscountType;
  setExtraDiscountType: (v: DiscountType) => void;
  extraDiscountValue: string;
  setExtraDiscountValue: (v: string) => void;
  extraDiscountBeforeTax: boolean;
  setExtraDiscountBeforeTax: (v: boolean) => void;
  shippingCharge: string;
  setShippingCharge: (v: string) => void;
  roundOffEnabled: boolean;
  setRoundOffEnabled: (v: boolean) => void;
  notes: string;
  setNotes: (v: string) => void;
  terms: string;
  setTerms: (v: string) => void;
  initialPaidAmount: string;
  setInitialPaidAmount: (v: string) => void;
  initialPayMethod: PaymentMethod;
  setInitialPayMethod: (v: PaymentMethod) => void;
  initialPayRef: string;
  setInitialPayRef: (v: string) => void;
  saleMode: 'credit' | 'cash';
  setSaleMode: (v: 'credit' | 'cash') => void;
  error: string;
  saving: boolean;
  onSelectCustomer: (id: string) => void;
  onOpenQuickCustomer: () => void;
  onOpenPreview: () => void;
  onSubmit: (opts?: { printAfter?: boolean; saveAndNew?: boolean }) => Promise<void>;
  onNavigate?: (
    tab: 'dashboard' | 'products' | 'builder' | 'invoices' | 'customers' | 'settings',
  ) => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onCancel: () => void;
}) {
  const sym = settings.currencySymbol || '₹';

  // Sheets / modals
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [customerSheetOpen, setCustomerSheetOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [itemModalMode, setItemModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingItem, setEditingItem] = useState<InvoiceItemInput | null>(null);
  const [optionsSheetOpen, setOptionsSheetOpen] = useState(false);
  const [extrasSheetOpen, setExtrasSheetOpen] = useState(false);

  const activeRows = useMemo(() => {
    const out: { raw: InvoiceItemInput; computed: ComputedInvoiceItem; idx: number }[] = [];
    items.forEach((raw, idx) => {
      if (raw.productName.trim() !== '' || raw.unitPrice > 0) {
        out.push({ raw, computed: totals.items[idx], idx });
      }
    });
    return out;
  }, [items, totals.items]);

  const filteredCustomers = useMemo(
    () => customers.filter((c) => matchesCustomerQuery(c, customerSearch)),
    [customers, customerSearch],
  );

  const paidNow = editingInvoice
    ? editingInvoice.paidAmount
    : saleMode === 'cash'
      ? totals.grandTotal
      : round2(Math.max(0, Number(initialPaidAmount) || 0));

  const balanceDue = round2(Math.max(0, totals.grandTotal - paidNow));

  const handleSaveModalItem = (
    saved: InvoiceItemInput,
    options?: { keepOpen?: boolean },
  ) => {
    setItems((prev) => upsertInvoiceItem(prev, saved, itemModalMode === 'edit'));
    if (!options?.keepOpen) {
      setItemModalMode(null);
      setEditingItem(null);
    }
  };

  const removeItemById = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((r) => r.id !== id);
      return next.length > 0
        ? next
        : [
            {
              id: crypto.randomUUID(),
              productId: null,
              productName: '',
              sku: '',
              hsnCode: '',
              unit: 'pcs',
              quantity: 1,
              unitPrice: 0,
              discountType: 'percent',
              discountValue: 0,
              gstRate: settings.defaultGstRate,
              taxInclusive: false,
            },
          ];
    });
  };

  const selectedCustomerDisplay = customerCompany
    ? `${customerName} (${customerCompany})`
    : customerName;

  return (
    <div className="flex min-h-dvh flex-col bg-slate-100/80 lg:hidden">
      {/* Top Sticky App Bar + Hamburger Drawer */}
      <div className="sticky top-0 z-30 bg-white shadow-2xs">
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onCancel}
            aria-label="Go back"
            className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="size-5" />
          </button>
          <span className="app-name">Stock ERP</span>
        </div>
        <div className="flex items-center gap-[11px]">
          {onToggleDarkMode && <button type="button" onClick={onToggleDarkMode} aria-label="Toggle theme">
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>}
          <HamburgerMenuButton
            open={navMenuOpen}
            onToggle={() => setNavMenuOpen((v) => !v)}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100"
          />
        </div>
        </header>

        {/* Slide-down Hamburger Menu inside Sales (Products & Settings only; main 4 tabs live in bottom glass dock) */}
        <HamburgerMenuDrawer
          open={navMenuOpen}
          className="border-b border-slate-200 bg-white shadow-md"
        >
          <div className="p-3">
            <nav aria-label="Secondary menu" className="grid grid-cols-2 gap-1.5 text-xs font-semibold">
              {(
                [
                  ['products', 'Products & Stock', <Package key="p" className="size-3.5 shrink-0" />],
                  ['settings', 'Settings', <Settings key="s" className="size-3.5 shrink-0" />],
                ] as const
              ).map(([tabId, label, icon]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => {
                    setNavMenuOpen(false);
                    onNavigate?.(tabId);
                  }}
                  className="hamburger-item flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-left text-slate-700 transition-colors hover:bg-slate-100"
                >
                  {icon}
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </nav>
            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                className="hamburger-item hamburger-item-footer mt-2 flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100"
              >
                <span className="flex items-center gap-2">
                  {darkMode ? <Sun className="size-4 text-amber-500" /> : <Moon className="size-4" />}
                  <span>{darkMode ? 'Light Theme' : 'Dark Theme'}</span>
                </span>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase">
                  {darkMode ? 'Dark' : 'Light'}
                </span>
              </button>
            )}
          </div>
        </HamburgerMenuDrawer>
      </div>

      {/* Scrollable Body */}
      <div className="sales-body flex-1">
        <Hero type="documents" companyName={settings.businessName} title={editingInvoice ? `Edit ${editingInvoice.invoiceNumber}` : 'Sales'} />
        <div className="sale-controls flex items-center justify-between">
          {!editingInvoice ? (
            <div
              role="group"
              aria-label="Sale payment mode"
              style={{
                backgroundColor: 'var(--erp-surface-secondary)',
                borderColor: 'var(--erp-border)',
              }}
              className="inline-flex shrink-0 items-center rounded-[10px] border p-0.5"
            >
              <button
                type="button"
                onClick={() => {
                  setSaleMode('credit');
                  setInitialPaidAmount('');
                }}
                style={
                  saleMode === 'credit'
                    ? {
                        backgroundColor: 'var(--erp-btn-primary)',
                        color: 'var(--erp-btn-text)',
                      }
                    : { color: 'var(--erp-text-secondary)' }
                }
                className="min-h-[34px] rounded-[8px] px-3 text-[12px] font-semibold transition-colors duration-150"
              >
                Credit
              </button>
              <button
                type="button"
                onClick={() => {
                  setSaleMode('cash');
                  setInitialPaidAmount(String(totals.grandTotal));
                }}
                style={
                  saleMode === 'cash'
                    ? {
                        backgroundColor: 'var(--erp-accent)',
                        color: '#ffffff',
                      }
                    : { color: 'var(--erp-text-secondary)' }
                }
                className="min-h-[34px] rounded-[8px] px-3 text-[12px] font-semibold transition-colors duration-150"
              >
                Cash
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setOptionsSheetOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700"
            >
              <SlidersHorizontal className="size-3.5" />
              Options
            </button>
          )}
          <button
            type="button"
            onClick={onOpenPreview}
            aria-label="Preview A4 Invoice"
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 hover:bg-slate-100"
          >
            <Eye className="size-4" />
          </button>
        </div>
        {/* Invoice No & Date Card */}
        <div className="erp-card invoice-meta flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="size-4 shrink-0 text-blue-700" />
            <span className="shrink-0 text-xs text-slate-500">Invoice No.</span>
            <input
              type="text"
              aria-label="Invoice Number"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              className="w-24 min-w-0 bg-transparent font-mono text-sm font-bold text-slate-900 focus:border-b focus:border-blue-600 focus:outline-none"
            />
          </div>

          <label className="relative flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-slate-600">
            <Calendar className="size-4 text-slate-500" />
            <span>Date:</span>
            <span className="font-mono font-bold text-slate-900">
              {formatDisplayDate(issueDate).replace(/-/g, '/')}
            </span>
            <input
              type="date"
              aria-label="Invoice Date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
        </div>

        {/* Customer Card */}
        <div className="erp-card sale-fields">
          {/* Customer Name + Contact Picker */}
          <div className="flex items-center justify-between gap-2.5 py-3">
            <User className="size-4 shrink-0 text-slate-400" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-slate-500">Customer Name *</div>
              {customerCompany ? (
                <button
                  type="button"
                  onClick={() => setCustomerSheetOpen(true)}
                  className="mt-0.5 block w-full truncate text-left text-sm font-bold text-slate-900"
                >
                  {selectedCustomerDisplay}
                </button>
              ) : (
                <input
                  type="text"
                  aria-label="Customer Name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter or pick customer"
                  className="mt-0.5 w-full bg-transparent text-sm font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                />
              )}
            </div>
            <button
              type="button"
              onClick={() => setCustomerSheetOpen(true)}
              aria-label="Pick saved customer"
              className="shrink-0 rounded-lg border border-blue-100 bg-blue-50 p-2 text-blue-700 hover:bg-blue-100"
            >
              <BookUser className="size-4" />
            </button>
          </div>

          {/* Phone Number */}
          <div className="flex items-center gap-2.5 py-2.5">
            <Phone className="size-4 shrink-0 text-slate-400" />
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-slate-500">Phone Number</div>
              <input
                type="tel"
                aria-label="Phone Number"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Optional phone number"
                className="mt-0.5 w-full bg-transparent font-mono text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </div>

          {/* State of Supply */}
          <div className="flex items-center justify-between gap-2 py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <MapPin className="size-4 shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1"><div className="text-[11px] text-slate-500">State of Supply</div>
              <input
                type="text"
                aria-label="State of Supply"
                value={placeOfSupply}
                onChange={(e) => {
                  setPlaceOfSupply(e.target.value);
                  setCustomerState(e.target.value);
                }}
                placeholder="Delhi"
                className="w-full bg-transparent focus:outline-none"
              /></div>
            </div>
            <button
              type="button"
              onClick={() => setOptionsSheetOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700"
            >
              <span>{taxMode === 'igst' ? 'IGST' : 'CGST+SGST'}</span>
              <ChevronDown className="size-3" />
            </button>
          </div>
        </div>

        {/* ITEMS ADDED Section */}
        <div className="pt-1">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wide text-slate-700 uppercase">
              Items Added ({activeRows.length})
            </span>
            <button
              type="button"
              onClick={() => setOptionsSheetOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700"
            >
              <SlidersHorizontal className="size-3.5" />
              Tax &amp; Due Date
            </button>
          </div>

          <div className="space-y-2.5">
            {activeRows.map(({ raw, computed }) => (
              <div
                key={raw.id}
                className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">{raw.productName}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      {raw.hsnCode && <span className="font-mono">HSN: {raw.hsnCode}</span>}
                      {computed.discountAmount > 0 && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono font-semibold text-emerald-700">
                          Disc{' '}
                          {raw.discountType === 'percent'
                            ? `${raw.discountValue}%`
                            : `${sym}${raw.discountValue}`}{' '}
                          (-{formatCompactMoney(computed.discountAmount, sym)})
                        </span>
                      )}
                      {raw.taxInclusive && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          Tax Incl.
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-end justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <div className="grid flex-1 grid-cols-4 gap-2 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">Qty:</div>
                      <div className="mt-0.5 font-mono font-bold text-slate-900">
                        {raw.quantity}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Rate:</div>
                      <div className="mt-0.5 font-mono font-bold text-slate-900">
                        {raw.unitPrice}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">GST {raw.gstRate}%:</div>
                      <div className="mt-0.5 font-mono font-bold text-slate-900">
                        {round2(computed.gstAmount)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Subtotal:</div>
                      <div className="mt-0.5 font-mono font-extrabold text-blue-700">
                        {formatCompactMoney(computed.lineTotal, sym)}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem({ ...raw });
                        setItemModalMode('edit');
                      }}
                      aria-label={`Edit ${raw.productName}`}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Pencil className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItemById(raw.id)}
                      aria-label={`Remove ${raw.productName}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-slate-700"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setItemModalMode('add');
              }}
              className="flex sale-add w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-3 text-sm font-bold text-blue-800 shadow-2xs active:bg-slate-50"
            >
              <Plus className="size-4" />
              Add Items
            </button>
          </div>
        </div>

        {/* Payment & Totals Card */}
        <div className="erp-card payment-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-600">Payment Type:</span>
              <select
                aria-label="Payment method"
                value={initialPayMethod}
                onChange={(e) => setInitialPayMethod(e.target.value as PaymentMethod)}
                className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800 focus:outline-none"
              >
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
                <option value="Cheque">Cheque</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setExtrasSheetOpen(true)}
              className="text-xs font-semibold text-blue-700"
            >
              {totals.extraDiscountAmount > 0 || totals.shippingCharge > 0
                ? 'Edit Bill Disc / Fee'
                : '+ Discount / Fee'}
            </button>
          </div>

          {!editingInvoice && saleMode === 'credit' && (
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 py-2.5 text-xs">
              <label htmlFor="mob-paid-now" className="font-medium text-slate-600">
                Received Now ({sym}):
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setInitialPaidAmount(String(round2(totals.grandTotal * 0.5)))
                  }
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
                >
                  50%
                </button>
                <input
                  id="mob-paid-now"
                  type="number"
                  step="1"
                  min="0"
                  value={initialPaidAmount}
                  onChange={(e) => setInitialPaidAmount(e.target.value)}
                  placeholder="0"
                  className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-right font-mono text-sm font-bold text-slate-900"
                />
              </div>
            </div>
          )}

          {totals.extraDiscountAmount > 0 && (
            <div className="flex justify-between pt-2.5 text-xs text-emerald-700">
              <span>Additional Bill Discount</span>
              <span className="font-mono font-semibold">
                -{formatCurrency(totals.extraDiscountAmount, sym)}
              </span>
            </div>
          )}
          {totals.shippingCharge > 0 && (
            <div className="flex justify-between pt-1.5 text-xs text-slate-600">
              <span>Shipping / Extra Fee</span>
              <span className="font-mono font-semibold">
                +{formatCurrency(totals.shippingCharge, sym)}
              </span>
            </div>
          )}

          <div className="sale-total mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium">Total Amount:</span>
            <span className="kpi-amount text-base font-bold tabular-nums">
              {formatCurrency(totals.grandTotal, sym)}
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between text-sm">
            <span className="font-medium text-slate-700">Balance Due:</span>
            <span
              className={`font-mono text-base font-extrabold tabular-nums ${
                balanceDue > 0.009 ? 'text-slate-700' : 'text-emerald-600'
              }`}
            >
              {formatCurrency(balanceDue, sym)}
            </span>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700"
          >
            {error}
          </p>
        )}

        {/* Action Buttons inside scrollable flow above floating bottom glass dock */}
        <div className="grid grid-cols-2 gap-3 pt-1 pb-[calc(5.75rem+env(safe-area-inset-bottom))]">
          {!editingInvoice ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void onSubmit({ saveAndNew: true })}
              className="rounded-xl border border-blue-600 bg-white py-3 text-sm font-bold text-blue-700 active:bg-blue-50 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save & New'}
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={onOpenPreview}
              className="rounded-xl border border-blue-600 bg-white py-3 text-sm font-bold text-blue-700 active:bg-blue-50 disabled:opacity-50"
            >
              Preview A4
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSubmit({})}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl erp-primary-action py-3 text-sm font-bold text-white shadow-xs active:opacity-90 disabled:opacity-50"
          >
            <Check className="size-4" />
            {saving ? 'Saving...' : editingInvoice ? 'Update' : 'Save'}
          </button>
        </div>
      </div>

      {/* Customer Picker Sheet */}
      <Modal
        open={customerSheetOpen}
        onClose={() => setCustomerSheetOpen(false)}
        title="Select Customer"
        subtitle="Pick a saved customer or add a new one."
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customer..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setCustomerSheetOpen(false);
                onOpenQuickCustomer();
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl erp-primary-action px-3 py-2 text-xs font-bold text-white"
            >
              <UserPlus className="size-3.5" />
              New
            </button>
          </div>

          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
            {filteredCustomers.length === 0 ? (
              <p className="p-4 text-center text-xs text-slate-500">No customers found.</p>
            ) : (
              filteredCustomers.map((c) => {
                const selected = c.id === customerId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onSelectCustomer(c.id);
                      setCustomerSheetOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left ${
                      selected ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-slate-900">
                        {c.name}
                        {c.company ? ` (${c.company})` : ''}
                      </div>
                      <div className="text-xs text-slate-500">
                        {c.phone || 'No phone'}
                        {c.stateName ? ` · ${c.stateName}` : ''}
                      </div>
                    </div>
                    {c.balanceDue > 0.009 && (
                      <span className="shrink-0 font-mono text-xs font-bold text-slate-700">
                        Due {formatCompactMoney(c.balanceDue, sym)}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </Modal>

      {/* Add / Edit Item Box (Predictive Catalog Search + Quantity Picker) */}
      <ItemEntryModal
        open={itemModalMode !== null}
        mode={itemModalMode === 'edit' ? 'edit' : 'add'}
        initialItem={editingItem}
        products={products}
        currencySymbol={sym}
        defaultGstRate={settings.defaultGstRate}
        taxMode={taxMode}
        onClose={() => {
          setItemModalMode(null);
          setEditingItem(null);
        }}
        onSaveItem={handleSaveModalItem}
      />

      {/* Invoice Options Sheet (Tax Mode, Due Date, Reverse Charge, Stock) */}
      <Modal
        open={optionsSheetOpen}
        onClose={() => setOptionsSheetOpen(false)}
        title="Invoice & GST Options"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <div>
            <span className="block text-xs font-semibold text-slate-700">Supply Type</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTaxMode('cgst_sgst')}
                className={`rounded-xl border py-2 text-xs font-bold ${
                  taxMode === 'cgst_sgst'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                CGST + SGST
              </button>
              <button
                type="button"
                onClick={() => setTaxMode('igst')}
                className={`rounded-xl border py-2 text-xs font-bold ${
                  taxMode === 'igst'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                IGST (Inter-State)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="m-opt-due" className="block text-xs font-semibold text-slate-700">
                Due Date
              </label>
              <input
                id="m-opt-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="m-opt-copy" className="block text-xs font-semibold text-slate-700">
                Copy Label
              </label>
              <select
                id="m-opt-copy"
                value={copyLabel}
                onChange={(e) => setCopyLabel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
              >
                <option value="Original for Recipient">Original for Recipient</option>
                <option value="Duplicate for Transporter">Duplicate for Transporter</option>
                <option value="Triplicate for Supplier">Triplicate for Supplier</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="m-opt-gstin" className="block text-xs font-semibold text-slate-700">
              Buyer GSTIN
            </label>
            <input
              id="m-opt-gstin"
              type="text"
              value={customerGstin}
              onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
              placeholder="Optional GSTIN"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 uppercase"
            />
          </div>

          <div>
            <label htmlFor="m-opt-addr" className="block text-xs font-semibold text-slate-700">
              Buyer Address
            </label>
            <input
              id="m-opt-addr"
              type="text"
              value={customerAddress}
              onChange={(e) => setCustomerAddress(e.target.value)}
              placeholder="Optional billing address"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={reverseCharge}
              onChange={(e) => setReverseCharge(e.target.checked)}
              className="size-4 rounded border-slate-300"
            />
            Reverse Charge Applicable
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={adjustStock}
              onChange={(e) => setAdjustStock(e.target.checked)}
              className="size-4 rounded border-slate-300"
            />
            Deduct sold quantity from product stock
          </label>

          <button
            type="button"
            onClick={() => setOptionsSheetOpen(false)}
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white"
          >
            Apply
          </button>
        </div>
      </Modal>

      {/* Bill Discount / Shipping / Notes Sheet */}
      <Modal
        open={extrasSheetOpen}
        onClose={() => setExtrasSheetOpen(false)}
        title="Bill Discount, Shipping & Notes"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <div>
            <label htmlFor="m-ext-disc" className="block text-xs font-semibold text-slate-700">
              Additional Bill Discount
            </label>
            <div className="mt-1 flex">
              <input
                id="m-ext-disc"
                type="number"
                step="1"
                min="0"
                value={extraDiscountValue}
                onChange={(e) => setExtraDiscountValue(e.target.value)}
                className="w-full rounded-l-xl border border-r-0 border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
              />
              <select
                aria-label="Extra discount type"
                value={extraDiscountType}
                onChange={(e) => setExtraDiscountType(e.target.value as DiscountType)}
                className="rounded-r-xl border border-slate-300 bg-slate-100 px-3 text-xs font-bold text-slate-700"
              >
                <option value="flat">{sym}</option>
                <option value="percent">%</option>
              </select>
            </div>
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={extraDiscountBeforeTax}
                onChange={(e) => setExtraDiscountBeforeTax(e.target.checked)}
                className="size-3.5 rounded border-slate-300"
              />
              Apply before GST
            </label>
          </div>

          <div>
            <label htmlFor="m-ext-ship" className="block text-xs font-semibold text-slate-700">
              Shipping / Packaging Fee ({sym})
            </label>
            <input
              id="m-ext-ship"
              type="number"
              step="1"
              min="0"
              value={shippingCharge}
              onChange={(e) => setShippingCharge(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
            />
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={roundOffEnabled}
                onChange={(e) => setRoundOffEnabled(e.target.checked)}
                className="size-3.5 rounded border-slate-300"
              />
              Auto round off grand total
            </label>
          </div>

          {!editingInvoice && (
            <div>
              <label htmlFor="m-ext-ref" className="block text-xs font-semibold text-slate-700">
                Payment Reference / Txn ID
              </label>
              <input
                id="m-ext-ref"
                type="text"
                value={initialPayRef}
                onChange={(e) => setInitialPayRef(e.target.value)}
                placeholder="Optional UPI / Cheque ref"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
              />
            </div>
          )}

          <div>
            <label htmlFor="m-ext-notes" className="block text-xs font-semibold text-slate-700">
              Notes
            </label>
            <textarea
              id="m-ext-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="m-ext-terms" className="block text-xs font-semibold text-slate-700">
              Payment Terms
            </label>
            <input
              id="m-ext-terms"
              type="text"
              value={terms}
              onChange={(e) => setTerms(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
            />
          </div>

          <button
            type="button"
            onClick={() => setExtrasSheetOpen(false)}
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white"
          >
            Done
          </button>
        </div>
      </Modal>
    </div>
  );
}
