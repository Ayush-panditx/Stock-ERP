import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Eye,
  Plus,
  PlusCircle,
  Printer,
  Save,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { downloadInvoicePdf, printInvoiceDocument, shareInvoicePdf } from '../lib/nativeBridge';
import {
  computeInvoiceTotals,
  formatCurrency,
  isFractionalUnit,
  round2,
  upsertInvoiceItem,
} from '../shared/calculations';
import type {
  BusinessSettings,
  Customer,
  CustomerWithStats,
  DiscountType,
  Invoice,
  InvoiceCreatePayload,
  InvoiceItemInput,
  InvoiceThemeId,
  PaymentMethod,
  Product,
  TaxDisplayMode,
} from '../shared/types';
import { PrintableInvoice } from '../components/PrintableInvoice';
import { MobileInvoiceBuilder } from '../components/MobileInvoiceBuilder';
import { ProductAutocompleteField } from '../components/ProductAutocompleteField';
import { ItemEntryModal } from '../components/ItemEntryModal';
import { Modal } from '../components/ui';

function makeEmptyLine(defaultGstRate: number): InvoiceItemInput {
  return {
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
    gstRate: defaultGstRate,
    taxInclusive: false,
  };
}

function productToLine(p: Product): InvoiceItemInput {
  return {
    id: crypto.randomUUID(),
    productId: p.id,
    productName: p.name,
    sku: p.sku,
    hsnCode: p.hsnCode,
    unit: p.unit,
    quantity: 1,
    unitPrice: p.unitPrice,
    discountType: p.defaultDiscountType,
    discountValue: p.defaultDiscountValue,
    gstRate: p.gstRate,
    taxInclusive: p.taxInclusive,
  };
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysStr(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function InvoiceBuilderPage({
  products,
  customers,
  settings,
  editingInvoice,
  preselectedCustomer,
  preselectedProduct,
  suggestedInvoiceNumber,
  onClearPreselections,
  onQuickCreateCustomer,
  onSaveInvoice,
  onNavigate,
  darkMode = false,
  onToggleDarkMode,
  onCancel,
  onNotify,
}: {
  products: Product[];
  customers: CustomerWithStats[];
  settings: BusinessSettings;
  editingInvoice: Invoice | null;
  preselectedCustomer: CustomerWithStats | null;
  preselectedProduct: Product | null;
  suggestedInvoiceNumber: string;
  onClearPreselections: () => void;
  onQuickCreateCustomer: (
    data: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<CustomerWithStats>;
  onSaveInvoice: (
    editingId: string | null,
    payload: InvoiceCreatePayload,
    options?: { printAfter?: boolean; saveAndNew?: boolean },
  ) => Promise<void>;
  onNavigate?: (
    tab: 'dashboard' | 'products' | 'builder' | 'invoices' | 'customers' | 'settings',
  ) => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onCancel: () => void;
  onChangeTheme?: (themeId: InvoiceThemeId) => Promise<void>;
  onNotify?: (kind: 'success' | 'info' | 'error', msg: string) => void;
}) {
  const sym = settings.currencySymbol || '₹';

  const [invoiceNumber, setInvoiceNumber] = useState(suggestedInvoiceNumber);
  const [issueDate, setIssueDate] = useState(todayStr);
  const [dueDate, setDueDate] = useState(() => addDaysStr(15));
  const [taxMode, setTaxMode] = useState<TaxDisplayMode>(settings.taxDisplayMode);

  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerCompany, setCustomerCompany] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [customerState, setCustomerState] = useState('');
  const [placeOfSupply, setPlaceOfSupply] = useState('');
  const [reverseCharge, setReverseCharge] = useState(false);
  const [copyLabel, setCopyLabel] = useState(settings.invoiceCopyLabel || 'Original for Recipient');

  const [items, setItems] = useState<InvoiceItemInput[]>(() => [
    makeEmptyLine(settings.defaultGstRate),
  ]);

  const [extraDiscountType, setExtraDiscountType] = useState<DiscountType>('flat');
  const [extraDiscountValue, setExtraDiscountValue] = useState('0');
  const [extraDiscountBeforeTax, setExtraDiscountBeforeTax] = useState(false);
  const [shippingCharge, setShippingCharge] = useState('0');
  const [roundOffEnabled, setRoundOffEnabled] = useState(true);
  const [adjustStock, setAdjustStock] = useState(true);

  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState(settings.defaultTerms);

  // Upfront payment (only for new invoice)
  const [saleMode, setSaleMode] = useState<'credit' | 'cash'>('credit');
  const [initialPaidAmount, setInitialPaidAmount] = useState('');
  const [initialPayMethod, setInitialPayMethod] = useState<PaymentMethod>('UPI');
  const [initialPayRef, setInitialPayRef] = useState('');

  // Add-item modal dialog
  const [addItemModalOpen, setAddItemModalOpen] = useState(false);

  // Quick customer modal
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcCompany, setQcCompany] = useState('');
  const [qcPhone, setQcPhone] = useState('');
  const [qcAddress, setQcAddress] = useState('');
  const [qcGstin, setQcGstin] = useState('');
  const [qcStateName, setQcStateName] = useState('');
  const [qcSaving, setQcSaving] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Hydrate when editingInvoice or preselections change
  useEffect(() => {
    if (editingInvoice) {
      setInvoiceNumber(editingInvoice.invoiceNumber);
      setIssueDate(editingInvoice.issueDate);
      setDueDate(editingInvoice.dueDate);
      setTaxMode(editingInvoice.taxMode);
      setCustomerId(editingInvoice.customerId);
      setCustomerName(editingInvoice.customerName);
      setCustomerCompany(editingInvoice.customerCompany);
      setCustomerPhone(editingInvoice.customerPhone);
      setCustomerEmail(editingInvoice.customerEmail);
      setCustomerAddress(editingInvoice.customerAddress);
      setCustomerGstin(editingInvoice.customerGstin);
      setCustomerState(editingInvoice.customerState);
      setPlaceOfSupply(editingInvoice.placeOfSupply);
      setReverseCharge(editingInvoice.reverseCharge);
      setCopyLabel(editingInvoice.copyLabel || settings.invoiceCopyLabel || 'Original for Recipient');
      setItems(
        editingInvoice.items.map((item) => ({
          id: item.id || crypto.randomUUID(),
          productId: item.productId,
          productName: item.productName,
          sku: item.sku,
          hsnCode: item.hsnCode,
          unit: item.unit,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discountType: item.discountType,
          discountValue: item.discountValue,
          gstRate: item.gstRate,
          taxInclusive: item.taxInclusive,
        })),
      );
      setExtraDiscountType(editingInvoice.extraDiscountType);
      setExtraDiscountValue(String(editingInvoice.extraDiscountValue));
      setExtraDiscountBeforeTax(editingInvoice.extraDiscountBeforeTax);
      setShippingCharge(String(editingInvoice.shippingCharge));
      setRoundOffEnabled(editingInvoice.roundOffEnabled);
      setAdjustStock(editingInvoice.adjustStock);
      setNotes(editingInvoice.notes);
      setTerms(editingInvoice.terms);
      setInitialPaidAmount('');
      setError('');
      return;
    }

    setInvoiceNumber(suggestedInvoiceNumber);
    setIssueDate(todayStr());
    setDueDate(addDaysStr(15));
    setTaxMode(settings.taxDisplayMode);
    setExtraDiscountType('flat');
    setExtraDiscountValue('0');
    setExtraDiscountBeforeTax(false);
    setShippingCharge('0');
    setRoundOffEnabled(true);
    setAdjustStock(true);
    setNotes('');
    setTerms(settings.defaultTerms);
    setSaleMode('credit');
    setInitialPaidAmount('');
    setInitialPayMethod('UPI');
    setInitialPayRef('');
    setError('');

    if (preselectedCustomer) {
      setCustomerId(preselectedCustomer.id);
      setCustomerName(preselectedCustomer.name);
      setCustomerCompany(preselectedCustomer.company);
      setCustomerPhone(preselectedCustomer.phone);
      setCustomerEmail(preselectedCustomer.email);
      setCustomerAddress(preselectedCustomer.address);
      setCustomerGstin(preselectedCustomer.gstin);
      setCustomerState(preselectedCustomer.stateName);
      setPlaceOfSupply(preselectedCustomer.stateName);
    } else {
      setCustomerId(null);
      setCustomerName('');
      setCustomerCompany('');
      setCustomerPhone('');
      setCustomerEmail('');
      setCustomerAddress('');
      setCustomerGstin('');
      setCustomerState('');
      setPlaceOfSupply('');
    }
    setReverseCharge(false);
    setCopyLabel(settings.invoiceCopyLabel || 'Original for Recipient');

    if (preselectedProduct) {
      setItems([productToLine(preselectedProduct)]);
    } else {
      setItems([makeEmptyLine(settings.defaultGstRate)]);
    }

    if (preselectedCustomer || preselectedProduct) {
      onClearPreselections();
    }
  }, [
    editingInvoice,
    suggestedInvoiceNumber,
    settings.defaultGstRate,
    settings.defaultTerms,
    settings.taxDisplayMode,
    preselectedCustomer,
    preselectedProduct,
    onClearPreselections,
  ]);

  const totals = useMemo(
    () =>
      computeInvoiceTotals({
        items,
        taxMode,
        extraDiscountType,
        extraDiscountValue: Number(extraDiscountValue) || 0,
        extraDiscountBeforeTax,
        shippingCharge: Number(shippingCharge) || 0,
        roundOffEnabled,
      }),
    [
      items,
      taxMode,
      extraDiscountType,
      extraDiscountValue,
      extraDiscountBeforeTax,
      shippingCharge,
      roundOffEnabled,
    ],
  );

  const selectedCustomerObj = useMemo(
    () => customers.find((c) => c.id === customerId) ?? null,
    [customers, customerId],
  );

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const handleSelectCustomer = (id: string) => {
    if (!id) {
      setCustomerId(null);
      return;
    }
    const found = customers.find((c) => c.id === id);
    if (!found) return;
    setCustomerId(found.id);
    setCustomerName(found.name);
    setCustomerCompany(found.company);
    setCustomerPhone(found.phone);
    setCustomerEmail(found.email);
    setCustomerAddress(found.address);
    setCustomerGstin(found.gstin);
    setCustomerState(found.stateName);
    setPlaceOfSupply(found.stateName || settings.stateName);
  };

  const handleItemProductChange = (rowId: string, prodId: string) => {
    const p = productMap.get(prodId);
    if (!p) {
      setItems((prev) =>
        prev.map((row) => (row.id === rowId ? { ...row, productId: null } : row)),
      );
      return;
    }
    setItems((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              productId: p.id,
              productName: p.name,
              sku: p.sku,
              hsnCode: p.hsnCode,
              unit: p.unit,
              unitPrice: p.unitPrice,
              discountType: p.defaultDiscountType,
              discountValue: p.defaultDiscountValue,
              gstRate: p.gstRate,
              taxInclusive: p.taxInclusive,
            }
          : row,
      ),
    );
  };

  const handleItemNameTyped = (rowId: string, nextName: string) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const linked = row.productId ? productMap.get(row.productId) : null;
        const keepLink =
          linked && nextName.trim().toLowerCase() === linked.name.trim().toLowerCase();
        return {
          ...row,
          productId: keepLink ? row.productId : null,
          productName: nextName,
        };
      }),
    );
  };

  const updateItemField = <K extends keyof InvoiceItemInput>(
    rowId: string,
    field: K,
    value: InvoiceItemInput[K],
  ) => {
    setItems((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, [field]: value } : row)),
    );
  };

  const removeRow = (rowId: string) => {
    setItems((prev) => {
      const next = prev.filter((r) => r.id !== rowId);
      return next.length > 0 ? next : [makeEmptyLine(settings.defaultGstRate)];
    });
  };

  const handleQuickCustomerSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qcName.trim()) return;
    setQcSaving(true);
    try {
      const created = await onQuickCreateCustomer({
        name: qcName.trim(),
        company: qcCompany.trim(),
        phone: qcPhone.trim(),
        email: '',
        address: qcAddress.trim(),
        gstin: qcGstin.trim().toUpperCase(),
        stateName: qcStateName.trim(),
        notes: '',
      });
      setCustomerId(created.id);
      setCustomerName(created.name);
      setCustomerCompany(created.company);
      setCustomerPhone(created.phone);
      setCustomerEmail(created.email);
      setCustomerAddress(created.address);
      setCustomerGstin(created.gstin);
      setCustomerState(created.stateName);
      setPlaceOfSupply(created.stateName);
      setQcName('');
      setQcCompany('');
      setQcPhone('');
      setQcAddress('');
      setQcGstin('');
      setQcStateName('');
      setQuickCustOpen(false);
    } finally {
      setQcSaving(false);
    }
  };

  const submitInvoice = async (options?: { printAfter?: boolean; saveAndNew?: boolean }) => {
    setError('');
    if (!customerName.trim()) {
      setError('Please select a customer or enter a customer name.');
      return;
    }
    const validItems = items.filter((i) => i.productName.trim() !== '');
    if (validItems.length === 0) {
      setError('Please add at least one product or line item with a name.');
      return;
    }

    const upfrontVal = editingInvoice
      ? 0
      : saleMode === 'cash'
        ? totals.grandTotal
        : round2(Number(initialPaidAmount) || 0);
    if (!editingInvoice && upfrontVal > totals.grandTotal + 0.01) {
      setError('Upfront customer payment cannot exceed the invoice grand total.');
      return;
    }

    const payload: InvoiceCreatePayload = {
      invoiceNumber: invoiceNumber.trim(),
      customerId,
      customerName: customerName.trim(),
      customerCompany: customerCompany.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      customerAddress: customerAddress.trim(),
      customerGstin: customerGstin.trim().toUpperCase(),
      customerState: customerState.trim(),
      placeOfSupply: (placeOfSupply || customerState).trim(),
      reverseCharge,
      copyLabel: copyLabel.trim() || 'Original for Recipient',
      issueDate,
      dueDate,
      taxMode,
      items: validItems,
      extraDiscountType,
      extraDiscountValue: Math.max(0, Number(extraDiscountValue) || 0),
      extraDiscountBeforeTax,
      shippingCharge: Math.max(0, Number(shippingCharge) || 0),
      roundOffEnabled,
      notes,
      terms,
      adjustStock,
      initialPayment:
        !editingInvoice && upfrontVal > 0
          ? {
              amount: upfrontVal,
              paymentDate: issueDate,
              method: initialPayMethod,
              reference: initialPayRef.trim(),
            }
          : null,
    };

    setSaving(true);
    try {
      await onSaveInvoice(editingInvoice?.id ?? null, payload, options);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const previewInvoiceObj: Invoice = useMemo(() => {
    const paid = editingInvoice
      ? editingInvoice.paidAmount
      : saleMode === 'cash'
        ? totals.grandTotal
        : round2(Math.max(0, Number(initialPaidAmount) || 0));
    const balance = round2(Math.max(0, totals.grandTotal - paid));
    const status =
      totals.grandTotal === 0 || paid >= totals.grandTotal - 0.009
        ? 'paid'
        : paid > 0
          ? 'partial'
          : 'unpaid';
    return {
      id: editingInvoice?.id ?? 'preview',
      invoiceNumber: invoiceNumber || 'INV-DRAFT',
      customerId,
      customerName: customerName || 'Walk-in Customer',
      customerCompany,
      customerPhone,
      customerEmail,
      customerAddress,
      customerGstin,
      customerState,
      placeOfSupply: placeOfSupply || customerState,
      reverseCharge,
      copyLabel,
      issueDate,
      dueDate,
      taxMode,
      items: totals.items,
      extraDiscountType,
      extraDiscountValue: Number(extraDiscountValue) || 0,
      extraDiscountBeforeTax,
      shippingCharge: totals.shippingCharge,
      roundOffEnabled,
      itemsGrossTotal: totals.itemsGrossTotal,
      itemsDiscountTotal: totals.itemsDiscountTotal,
      itemsTaxableTotal: totals.itemsTaxableTotal,
      extraDiscountAmount: totals.extraDiscountAmount,
      taxableSubtotal: totals.taxableSubtotal,
      cgstTotal: totals.cgstTotal,
      sgstTotal: totals.sgstTotal,
      igstTotal: totals.igstTotal,
      totalGst: totals.totalGst,
      roundOff: totals.roundOff,
      grandTotal: totals.grandTotal,
      paidAmount: paid,
      balanceDue: balance,
      status,
      notes,
      terms,
      adjustStock,
      payments: editingInvoice?.payments ?? [],
      createdAt: '',
      updatedAt: '',
    };
  }, [
    editingInvoice,
    initialPaidAmount,
    totals,
    invoiceNumber,
    customerId,
    customerName,
    customerCompany,
    customerPhone,
    customerEmail,
    customerAddress,
    customerGstin,
    customerState,
    placeOfSupply,
    reverseCharge,
    copyLabel,
    issueDate,
    dueDate,
    taxMode,
    extraDiscountType,
    extraDiscountValue,
    extraDiscountBeforeTax,
    roundOffEnabled,
    notes,
    terms,
    adjustStock,
  ]);

  return (
    <>
      <div className={previewOpen ? 'no-print md:hidden' : 'md:hidden'}>
        <MobileInvoiceBuilder
          products={products}
          customers={customers}
          settings={settings}
          editingInvoice={editingInvoice}
          invoiceNumber={invoiceNumber}
          setInvoiceNumber={setInvoiceNumber}
          issueDate={issueDate}
          setIssueDate={setIssueDate}
          dueDate={dueDate}
          setDueDate={setDueDate}
          taxMode={taxMode}
          setTaxMode={setTaxMode}
          customerId={customerId}
          customerName={customerName}
          setCustomerName={setCustomerName}
          customerCompany={customerCompany}
          customerPhone={customerPhone}
          setCustomerPhone={setCustomerPhone}
          customerAddress={customerAddress}
          setCustomerAddress={setCustomerAddress}
          customerGstin={customerGstin}
          setCustomerGstin={setCustomerGstin}
          setCustomerState={setCustomerState}
          placeOfSupply={placeOfSupply}
          setPlaceOfSupply={setPlaceOfSupply}
          reverseCharge={reverseCharge}
          setReverseCharge={setReverseCharge}
          copyLabel={copyLabel}
          setCopyLabel={setCopyLabel}
          adjustStock={adjustStock}
          setAdjustStock={setAdjustStock}
          items={items}
          setItems={setItems}
          totals={totals}
          extraDiscountType={extraDiscountType}
          setExtraDiscountType={setExtraDiscountType}
          extraDiscountValue={extraDiscountValue}
          setExtraDiscountValue={setExtraDiscountValue}
          extraDiscountBeforeTax={extraDiscountBeforeTax}
          setExtraDiscountBeforeTax={setExtraDiscountBeforeTax}
          shippingCharge={shippingCharge}
          setShippingCharge={setShippingCharge}
          roundOffEnabled={roundOffEnabled}
          setRoundOffEnabled={setRoundOffEnabled}
          notes={notes}
          setNotes={setNotes}
          terms={terms}
          setTerms={setTerms}
          initialPaidAmount={initialPaidAmount}
          setInitialPaidAmount={setInitialPaidAmount}
          initialPayMethod={initialPayMethod}
          setInitialPayMethod={setInitialPayMethod}
          initialPayRef={initialPayRef}
          setInitialPayRef={setInitialPayRef}
          saleMode={saleMode}
          setSaleMode={setSaleMode}
          error={error}
          saving={saving}
          onSelectCustomer={handleSelectCustomer}
          onOpenQuickCustomer={() => setQuickCustOpen(true)}
          onOpenPreview={() => setPreviewOpen(true)}
          onSubmit={submitInvoice}
          onNavigate={onNavigate}
          darkMode={darkMode}
          onToggleDarkMode={onToggleDarkMode}
          onCancel={onCancel}
        />
      </div>

      <div className={previewOpen ? 'no-print hidden space-y-6 md:block' : 'hidden space-y-6 md:block'}>
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            aria-label="Back to invoices"
            className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              {editingInvoice
                ? `Edit Invoice ${editingInvoice.invoiceNumber}`
                : 'Sales'}
            </h1>
            <p className="text-xs text-slate-500">
              Pick products, customize per-product discounts &amp; GST, apply bill adjustments, and record any upfront payment.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Eye className="size-4" />
            Preview A4
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => submitInvoice({ printAfter: true })}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
          >
            <Printer className="size-4 text-blue-600" />
            Save &amp; Download PDF
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => submitInvoice({})}
            className="inline-flex items-center gap-2 rounded-xl erp-primary-action px-5 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:opacity-90 disabled:opacity-50"
          >
            <Save className="size-4" />
            {saving ? 'Saving...' : editingInvoice ? 'Update Invoice' : 'Save Invoice'}
          </button>
        </div>
      </div>

      {/* Customer & Invoice Metadata */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Customer Block */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">1. Customer Details</h2>
            <button
              type="button"
              onClick={() => setQuickCustOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              <UserPlus className="size-3.5" />
              Quick Add Customer
            </button>
          </div>

          <div className="mt-3">
            <label htmlFor="builder-cust-select" className="block text-xs font-semibold text-slate-600">
              Select Saved Customer (or enter details below for walk-in)
            </label>
            <select
              id="builder-cust-select"
              value={customerId ?? ''}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">-- Walk-in / Manual Customer --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.company ? ` (${c.company})` : ''}
                  {c.balanceDue > 0.009
                    ? ` — Due: ${formatCurrency(c.balanceDue, sym)}`
                    : ''}
                </option>
              ))}
            </select>
            {selectedCustomerObj && selectedCustomerObj.balanceDue > 0.009 && (
              <p className="mt-1.5 text-xs font-semibold text-amber-700">
                Note: This customer currently has{' '}
                <span className="font-mono">
                  {formatCurrency(selectedCustomerObj.balanceDue, sym)}
                </span>{' '}
                pending from previous invoices.
              </p>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="builder-cust-name" className="block text-xs font-semibold text-slate-700">
                Customer Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="builder-cust-name"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer full name"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="builder-cust-company" className="block text-xs font-semibold text-slate-700">
                Business / Shop Name
              </label>
              <input
                id="builder-cust-company"
                type="text"
                value={customerCompany}
                onChange={(e) => setCustomerCompany(e.target.value)}
                placeholder="Optional"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="builder-cust-phone" className="block text-xs font-semibold text-slate-700">
                Phone
              </label>
              <input
                id="builder-cust-phone"
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Phone number"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="builder-cust-gstin" className="block text-xs font-semibold text-slate-700">
                Customer GSTIN
              </label>
              <input
                id="builder-cust-gstin"
                type="text"
                value={customerGstin}
                onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                placeholder="Optional GSTIN"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 uppercase"
              />
            </div>
            <div>
              <label htmlFor="builder-cust-state" className="block text-xs font-semibold text-slate-700">
                Buyer State
              </label>
              <input
                id="builder-cust-state"
                type="text"
                value={customerState}
                onChange={(e) => {
                  setCustomerState(e.target.value);
                  if (!placeOfSupply) setPlaceOfSupply(e.target.value);
                }}
                placeholder="e.g., Punjab (03)"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="builder-cust-addr" className="block text-xs font-semibold text-slate-700">
                Billing Address
              </label>
              <input
                id="builder-cust-addr"
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="Street, city, PIN"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>
        </div>

        {/* Invoice Settings Block */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
          <h2 className="text-sm font-bold text-slate-900">2. Invoice Settings &amp; Tax Mode</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="builder-inv-num" className="block text-xs font-semibold text-slate-700">
                Invoice Number
              </label>
              <input
                id="builder-inv-num"
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="builder-issue" className="block text-xs font-semibold text-slate-700">
                Issue Date
              </label>
              <input
                id="builder-issue"
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="builder-due" className="block text-xs font-semibold text-slate-700">
                Due Date
              </label>
              <input
                id="builder-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <span className="block text-xs font-semibold text-slate-700">GST Tax Display</span>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTaxMode('cgst_sgst')}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    taxMode === 'cgst_sgst'
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  CGST + SGST (Intra-State)
                </button>
                <button
                  type="button"
                  onClick={() => setTaxMode('igst')}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    taxMode === 'igst'
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  IGST (Inter-State)
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="builder-pos" className="block text-xs font-semibold text-slate-700">
                Place of Supply
              </label>
              <input
                id="builder-pos"
                type="text"
                value={placeOfSupply}
                onChange={(e) => setPlaceOfSupply(e.target.value)}
                placeholder="e.g., Punjab (03)"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="builder-copylabel" className="block text-xs font-semibold text-slate-700">
                Copy Label
              </label>
              <select
                id="builder-copylabel"
                value={copyLabel}
                onChange={(e) => setCopyLabel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="Original for Recipient">Original for Recipient</option>
                <option value="Duplicate for Transporter">Duplicate for Transporter</option>
                <option value="Triplicate for Supplier">Triplicate for Supplier</option>
              </select>
            </div>
            <div className="sm:col-span-2 flex flex-col gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={reverseCharge}
                  onChange={(e) => setReverseCharge(e.target.checked)}
                  className="size-4 rounded border-slate-300 text-blue-600"
                />
                Reverse Charge Applicable (Yes / No)
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={adjustStock}
                  onChange={(e) => setAdjustStock(e.target.checked)}
                  className="size-4 rounded border-slate-300 text-blue-600"
                />
                Automatically deduct sold quantities from product stock
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Line Items Builder */}
      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              3. Products, Per-Item Discounts &amp; GST
            </h2>
            <p className="text-xs text-slate-500">
              Add products from your catalog or custom items. Set discount (% or {sym}) and GST (%) per item.
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAddItemModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl erp-primary-action px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:opacity-90"
            >
              <Plus className="size-3.5" />
              Add Item
            </button>
            <button
              type="button"
              onClick={() => setItems((prev) => [...prev, makeEmptyLine(settings.defaultGstRate)])}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Plus className="size-3.5" />
              Blank Row
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                <th className="py-2.5 pr-2 pl-2">Product / Item</th>
                <th className="w-24 px-2 py-2.5 text-right">Qty</th>
                <th className="w-28 px-2 py-2.5 text-right">Rate ({sym})</th>
                <th className="w-36 px-2 py-2.5">Discount</th>
                <th className="w-32 px-2 py-2.5">GST %</th>
                <th className="w-28 px-2 py-2.5 text-right">Taxable / GST</th>
                <th className="w-28 px-2 py-2.5 text-right">Line Total</th>
                <th className="w-10 py-2.5 pr-1 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((row, idx) => {
                const computed = totals.items[idx];
                const catalogProd = row.productId ? productMap.get(row.productId) : null;
                const stockWarning =
                  adjustStock &&
                  catalogProd &&
                  catalogProd.stockQty !== null &&
                  row.quantity > catalogProd.stockQty;

                return (
                  <tr key={row.id} className="align-top">
                    <td className="py-3 pr-2 pl-1">
                      <ProductAutocompleteField
                        products={products}
                        currencySymbol={sym}
                        value={row.productName}
                        linkedProductId={row.productId}
                        onChangeText={(next) => handleItemNameTyped(row.id, next)}
                        onSelectProduct={(p) => handleItemProductChange(row.id, p.id)}
                        placeholder="Type item name or pick from stock..."
                        ariaLabel={`Item name for row ${idx + 1}`}
                        compact
                        portalDropdown
                      />
                      <div className="mt-1.5 flex gap-2">
                        <input
                          type="text"
                          value={row.hsnCode}
                          onChange={(e) => updateItemField(row.id, 'hsnCode', e.target.value)}
                          placeholder="HSN"
                          className="w-20 rounded-md border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-600"
                        />
                        <input
                          type="text"
                          value={row.unit}
                          onChange={(e) => {
                            const nextUnit = e.target.value;
                            setItems((prev) =>
                              prev.map((r) =>
                                r.id === row.id
                                  ? {
                                      ...r,
                                      unit: nextUnit,
                                      quantity: isFractionalUnit(nextUnit)
                                        ? r.quantity
                                        : Math.round(r.quantity),
                                    }
                                  : r,
                              ),
                            );
                          }}
                          placeholder="unit"
                          className="w-16 rounded-md border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600"
                        />
                      </div>
                    </td>

                    <td className="px-2 py-3">
                      <input
                        type="number"
                        aria-label={`Quantity for row ${idx + 1}`}
                        step={isFractionalUnit(row.unit) ? 'any' : '1'}
                        min="0"
                        value={row.quantity}
                        onChange={(e) => {
                          const raw = Math.max(0, Number(e.target.value) || 0);
                          updateItemField(
                            row.id,
                            'quantity',
                            isFractionalUnit(row.unit) ? raw : Math.round(raw),
                          );
                        }}
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-right font-mono text-xs font-semibold text-slate-900"
                      />
                      {stockWarning && catalogProd && (
                        <p className="mt-1 text-[10px] font-semibold text-amber-700">
                          Stock: {catalogProd.stockQty}
                        </p>
                      )}
                    </td>

                    <td className="px-2 py-3">
                      <input
                        type="number"
                        aria-label={`Unit price for row ${idx + 1}`}
                        step="1"
                        min="0"
                        value={row.unitPrice}
                        onChange={(e) =>
                          updateItemField(
                            row.id,
                            'unitPrice',
                            Math.max(0, Number(e.target.value)),
                          )
                        }
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-right font-mono text-xs font-semibold text-slate-900"
                      />
                    </td>

                    <td className="px-2 py-3">
                      <div className="flex">
                        <input
                          type="number"
                          aria-label={`Discount for row ${idx + 1}`}
                          step="1"
                          min="0"
                          value={row.discountValue}
                          onChange={(e) =>
                            updateItemField(
                              row.id,
                              'discountValue',
                              Math.max(0, Number(e.target.value)),
                            )
                          }
                          className="w-full rounded-l-lg border border-r-0 border-slate-300 px-2 py-1.5 text-right font-mono text-xs text-slate-900"
                        />
                        <select
                          aria-label={`Discount type for row ${idx + 1}`}
                          value={row.discountType}
                          onChange={(e) =>
                            updateItemField(
                              row.id,
                              'discountType',
                              e.target.value as DiscountType,
                            )
                          }
                          className="rounded-r-lg border border-slate-300 bg-slate-100 px-1.5 py-1.5 text-[11px] font-bold text-slate-700"
                        >
                          <option value="percent">%</option>
                          <option value="flat">{sym}</option>
                        </select>
                      </div>
                      {computed.discountAmount > 0 && (
                        <p className="mt-1 font-mono text-[10px] text-emerald-700">
                          -{formatCurrency(computed.discountAmount, sym)}
                        </p>
                      )}
                    </td>

                    <td className="px-2 py-3">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          aria-label={`GST rate for row ${idx + 1}`}
                          step="1"
                          min="0"
                          max="100"
                          value={row.gstRate}
                          onChange={(e) =>
                            updateItemField(
                              row.id,
                              'gstRate',
                              Math.max(0, Number(e.target.value)),
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-right font-mono text-xs font-semibold text-slate-900"
                        />
                        <span className="text-[11px] text-slate-500">%</span>
                      </div>
                      <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1 text-[10px] text-slate-600">
                        <input
                          type="checkbox"
                          checked={row.taxInclusive}
                          onChange={(e) =>
                            updateItemField(row.id, 'taxInclusive', e.target.checked)
                          }
                          className="size-3 rounded border-slate-300"
                        />
                        Tax Incl.
                      </label>
                    </td>

                    <td className="px-2 py-3 text-right font-mono tabular-nums">
                      <div className="text-slate-700">
                        {formatCurrency(computed.taxableAmount, sym)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        +{formatCurrency(computed.gstAmount, sym)}
                      </div>
                    </td>

                    <td className="px-2 py-3 text-right font-mono text-sm font-bold tabular-nums text-slate-900">
                      {formatCurrency(computed.lineTotal, sym)}
                    </td>

                    <td className="py-3 pr-1 text-right">
                      <button
                        type="button"
                        onClick={() => removeRow(row.id)}
                        aria-label={`Remove item row ${idx + 1}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Summary, Extra Discounts, Upfront Payment & Notes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          {/* Bill-level Extras */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">
              4. Bill-Level Discount, Charges &amp; Notes
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="builder-extra-disc" className="block text-xs font-semibold text-slate-700">
                  Additional Bill Discount
                </label>
                <div className="mt-1 flex">
                  <input
                    id="builder-extra-disc"
                    type="number"
                    step="1"
                    min="0"
                    value={extraDiscountValue}
                    onChange={(e) => setExtraDiscountValue(e.target.value)}
                    className="w-full rounded-l-xl border border-r-0 border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                  <select
                    aria-label="Additional discount type"
                    value={extraDiscountType}
                    onChange={(e) =>
                      setExtraDiscountType(e.target.value as DiscountType)
                    }
                    className="rounded-r-xl border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700"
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
                  Deduct extra discount proportionally before GST
                </label>
              </div>

              <div>
                <label htmlFor="builder-shipping" className="block text-xs font-semibold text-slate-700">
                  Shipping / Packaging / Other Fee ({sym})
                </label>
                <input
                  id="builder-shipping"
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
                  Auto round off grand total to nearest whole number
                </label>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="builder-notes" className="block text-xs font-semibold text-slate-700">
                  Notes (Optional)
                </label>
                <textarea
                  id="builder-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery note, PO reference..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="builder-terms" className="block text-xs font-semibold text-slate-700">
                  Payment Terms
                </label>
                <textarea
                  id="builder-terms"
                  rows={2}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Initial / Upfront Customer Payment (only on new invoice) */}
          {!editingInvoice && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    5. Customer Payment Received Now (Optional)
                  </h2>
                  <p className="text-xs text-slate-600">
                    If the customer paid an advance or partial/full amount right now, enter it here.
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setInitialPaidAmount('0')}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Unpaid
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInitialPaidAmount(String(round2(totals.grandTotal * 0.5)))
                    }
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => setInitialPaidAmount(String(totals.grandTotal))}
                    className="rounded-lg border border-emerald-300 bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Paid Full
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="init-pay-amt" className="block text-xs font-semibold text-slate-700">
                    Amount Paid ({sym})
                  </label>
                  <input
                    id="init-pay-amt"
                    type="number"
                    step="1"
                    min="0"
                    value={initialPaidAmount}
                    onChange={(e) => setInitialPaidAmount(e.target.value)}
                    placeholder="0.00"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="init-pay-method" className="block text-xs font-semibold text-slate-700">
                    Method
                  </label>
                  <select
                    id="init-pay-method"
                    value={initialPayMethod}
                    onChange={(e) =>
                      setInitialPayMethod(e.target.value as PaymentMethod)
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Card">Card</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="init-pay-ref" className="block text-xs font-semibold text-slate-700">
                    Reference
                  </label>
                  <input
                    id="init-pay-ref"
                    type="text"
                    value={initialPayRef}
                    onChange={(e) => setInitialPayRef(e.target.value)}
                    placeholder="UPI / Txn ID"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Live Totals Card */}
        <div className="lg:col-span-5">
          <div className="sticky top-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900">Invoice Totals Summary</h2>

            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Items Gross Amount</dt>
                <dd className="font-mono tabular-nums">
                  {formatCurrency(totals.itemsGrossTotal, sym)}
                </dd>
              </div>
              {totals.itemsDiscountTotal > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Product Discounts</dt>
                  <dd className="font-mono tabular-nums">
                    -{formatCurrency(totals.itemsDiscountTotal, sym)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between text-slate-700">
                <dt>Taxable Value</dt>
                <dd className="font-mono font-semibold tabular-nums">
                  {formatCurrency(totals.taxableSubtotal, sym)}
                </dd>
              </div>

              {taxMode === 'cgst_sgst' ? (
                <>
                  <div className="flex justify-between text-slate-600">
                    <dt>CGST</dt>
                    <dd className="font-mono tabular-nums">
                      {formatCurrency(totals.cgstTotal, sym)}
                    </dd>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <dt>SGST</dt>
                    <dd className="font-mono tabular-nums">
                      {formatCurrency(totals.sgstTotal, sym)}
                    </dd>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-slate-600">
                  <dt>IGST</dt>
                  <dd className="font-mono tabular-nums">
                    {formatCurrency(totals.igstTotal, sym)}
                  </dd>
                </div>
              )}

              {totals.extraDiscountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Additional Bill Discount</dt>
                  <dd className="font-mono tabular-nums">
                    -{formatCurrency(totals.extraDiscountAmount, sym)}
                  </dd>
                </div>
              )}

              {totals.shippingCharge > 0 && (
                <div className="flex justify-between text-slate-600">
                  <dt>Shipping / Charges</dt>
                  <dd className="font-mono tabular-nums">
                    +{formatCurrency(totals.shippingCharge, sym)}
                  </dd>
                </div>
              )}

              {totals.roundOff !== 0 && (
                <div className="flex justify-between text-slate-500">
                  <dt>Round Off</dt>
                  <dd className="font-mono tabular-nums">
                    {totals.roundOff > 0 ? '+' : ''}
                    {formatCurrency(totals.roundOff, sym)}
                  </dd>
                </div>
              )}

              <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-extrabold text-slate-900">
                <dt>Grand Total</dt>
                <dd className="font-mono text-xl tabular-nums">
                  {formatCurrency(totals.grandTotal, sym)}
                </dd>
              </div>

              {!editingInvoice && (Number(initialPaidAmount) || 0) > 0 && (
                <>
                  <div className="flex justify-between text-xs font-semibold text-emerald-700">
                    <dt>Paid Upfront</dt>
                    <dd className="font-mono">
                      -{formatCurrency(Number(initialPaidAmount) || 0, sym)}
                    </dd>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-rose-700">
                    <dt>Remaining Balance Due</dt>
                    <dd className="font-mono">
                      {formatCurrency(
                        Math.max(0, totals.grandTotal - (Number(initialPaidAmount) || 0)),
                        sym,
                      )}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            {error && (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
              >
                {error}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => submitInvoice({})}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl erp-primary-action px-4 py-3 text-sm font-bold text-white shadow-xs transition-colors hover:opacity-90 disabled:opacity-50"
              >
                <Save className="size-4" />
                {saving
                  ? 'Saving Invoice...'
                  : editingInvoice
                    ? 'Save Updated Invoice'
                    : 'Save Invoice'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => submitInvoice({ printAfter: true })}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                <PlusCircle className="size-4" />
                {editingInvoice ? 'Save & Open Print View' : 'Save & View / Print'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Customer Modal */}
      <Modal
        open={quickCustOpen}
        onClose={() => setQuickCustOpen(false)}
        title="Quick Add Customer"
        subtitle="Add a new customer and automatically select them for this invoice."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleQuickCustomerSave} className="space-y-3">
          <div>
            <label htmlFor="qc-name" className="block text-xs font-semibold text-slate-700">
              Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="qc-name"
              type="text"
              required
              autoFocus
              value={qcName}
              onChange={(e) => setQcName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="qc-company" className="block text-xs font-semibold text-slate-700">
              Company / Shop
            </label>
            <input
              id="qc-company"
              type="text"
              value={qcCompany}
              onChange={(e) => setQcCompany(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="qc-phone" className="block text-xs font-semibold text-slate-700">
                Phone
              </label>
              <input
                id="qc-phone"
                type="text"
                value={qcPhone}
                onChange={(e) => setQcPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="qc-gstin" className="block text-xs font-semibold text-slate-700">
                GSTIN
              </label>
              <input
                id="qc-gstin"
                type="text"
                value={qcGstin}
                onChange={(e) => setQcGstin(e.target.value.toUpperCase())}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 uppercase"
              />
            </div>
          </div>
          <div>
            <label htmlFor="qc-state" className="block text-xs font-semibold text-slate-700">
              State (for Place of Supply)
            </label>
            <input
              id="qc-state"
              type="text"
              value={qcStateName}
              onChange={(e) => setQcStateName(e.target.value)}
              placeholder="e.g., Punjab (03)"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="qc-addr" className="block text-xs font-semibold text-slate-700">
              Address
            </label>
            <input
              id="qc-addr"
              type="text"
              value={qcAddress}
              onChange={(e) => setQcAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={() => setQuickCustOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={qcSaving}
              className="rounded-xl erp-primary-action px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              {qcSaving ? 'Adding...' : 'Save & Select'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview A4 Modal */}
      </div>
      <ItemEntryModal
        open={addItemModalOpen}
        mode="add"
        initialItem={null}
        products={products}
        currencySymbol={sym}
        defaultGstRate={settings.defaultGstRate}
        taxMode={taxMode}
        portalDropdown
        onClose={() => setAddItemModalOpen(false)}
        onSaveItem={(saved, opts) => {
          setItems((prev) => upsertInvoiceItem(prev, saved, false));
          if (!opts?.keepOpen) setAddItemModalOpen(false);
        }}
      />
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Invoice Preview"
        subtitle="Download or print your GST invoice layout."
        maxWidth="max-w-4xl"
      >
        <div className="no-print mb-4 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await downloadInvoicePdf(previewInvoiceObj, settings);
                  onNotify?.(
                    'success',
                    res.location ? `Saved PDF to ${res.location}` : `Downloaded ${res.filename}`,
                  );
                } catch (err) {
                  onNotify?.('error', (err as Error).message || 'Failed to create PDF');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Download className="size-3.5 text-blue-600" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await shareInvoicePdf(previewInvoiceObj, settings, { whatsapp: true });
                  if (res.mode === 'download_and_wa') {
                    onNotify?.(
                      'info',
                      `Downloaded ${res.filename} — attach it in the opened WhatsApp chat`,
                    );
                  } else {
                    onNotify?.('success', `Sharing ${res.filename}`);
                  }
                } catch (err) {
                  onNotify?.('error', (err as Error).message || 'Failed to share PDF');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Share2 className="size-3.5" />
              Share / WhatsApp
            </button>
            <button
              type="button"
              onClick={() => {
                const safeInv = previewInvoiceObj.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
                void printInvoiceDocument(`Invoice_${safeInv}`);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Printer className="size-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>
        <div>
          <PrintableInvoice invoice={previewInvoiceObj} settings={settings} />
        </div>
      </Modal>
    </>
  );
}
