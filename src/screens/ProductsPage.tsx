import { MetricGrid } from '../components/MetricGrid';
import React, { useMemo, useState } from 'react';
import {
  Boxes,
  PackageMinus,
  PackageX,
  Copy,
  FilePlus2,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  computeLineItem,
  formatCurrency,
  isFractionalUnit,
  PRODUCT_UNIT_PRESETS,
} from '../shared/calculations';
import type { BusinessSettings, DiscountType, Product } from '../shared/types';
import { ConfirmDialog, EmptyState, Modal } from '../components/ui';

interface ProductFormState {
  name: string;
  sku: string;
  hsnCode: string;
  category: string;
  unit: string;
  unitPrice: string;
  defaultDiscountType: DiscountType;
  defaultDiscountValue: string;
  gstRate: string;
  taxInclusive: boolean;
  trackStock: boolean;
  stockQty: string;
  lowStockThreshold: string;
  description: string;
}

const GST_SLABS = [0, 5, 12, 18, 28];
const PRESET_UNIT_VALUES = new Set(PRODUCT_UNIT_PRESETS.map((u) => u.value));

function toFormState(product?: Product | null, defaultGst = 18): ProductFormState {
  if (!product) {
    return {
      name: '',
      sku: '',
      hsnCode: '',
      category: 'General',
      unit: 'pcs',
      unitPrice: '',
      defaultDiscountType: 'percent',
      defaultDiscountValue: '0',
      gstRate: String(defaultGst),
      taxInclusive: false,
      trackStock: true,
      stockQty: '10',
      lowStockThreshold: '5',
      description: '',
    };
  }
  return {
    name: product.name,
    sku: product.sku,
    hsnCode: product.hsnCode,
    category: product.category,
    unit: product.unit,
    unitPrice: String(product.unitPrice),
    defaultDiscountType: product.defaultDiscountType,
    defaultDiscountValue: String(product.defaultDiscountValue),
    gstRate: String(product.gstRate),
    taxInclusive: product.taxInclusive,
    trackStock: product.stockQty !== null,
    stockQty: product.stockQty === null ? '' : String(product.stockQty),
    lowStockThreshold: String(product.lowStockThreshold),
    description: product.description,
  };
}

const needsRestock = (p: Product) => p.stockQty !== null && p.stockQty <= p.lowStockThreshold;
const outOfStock = (p: Product) => p.stockQty !== null && p.stockQty <= 0;

export function ProductsPage({
  products,
  settings,
  openCreateSignal,
  onClearCreateSignal,
  openLowStockSignal = false,
  onClearLowStockSignal,
  onSaveProduct,
  onDeleteProduct,
  onCreateInvoiceWithProduct,
}: {
  products: Product[];
  settings: BusinessSettings;
  openCreateSignal: boolean;
  onClearCreateSignal: () => void;
  openLowStockSignal?: boolean;
  onClearLowStockSignal?: () => void;
  onSaveProduct: (
    editingId: string | null,
    data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  onCreateInvoiceWithProduct: (product: Product) => void;
}) {
  const sym = settings.currencySymbol || '₹';
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const stockCounts = useMemo(() => ({
    low: products.filter(needsRestock).length,
    out: products.filter(outOfStock).length,
  }), [products]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProductFormState>(() =>
    toFormState(null, settings.defaultGstRate),
  );
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Quick Edit Stock Modal
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [stockTrack, setStockTrack] = useState(true);
  const [stockValue, setStockValue] = useState('0');
  const [stockLowValue, setStockLowValue] = useState('5');
  const [stockError, setStockError] = useState('');
  const [stockSaving, setStockSaving] = useState(false);

  const openStockModal = (p: Product) => {
    setStockTarget(p);
    setStockTrack(p.stockQty !== null);
    setStockValue(p.stockQty === null ? '10' : String(p.stockQty));
    setStockLowValue(String(p.lowStockThreshold ?? 5));
    setStockError('');
  };

  const handleSaveStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    setStockError('');

    const allowDec = isFractionalUnit(stockTarget.unit);
    const nextQty = stockTrack ? Math.max(0, Number(stockValue) || 0) : null;
    const nextLow = stockTrack ? Math.max(0, Number(stockLowValue) || 0) : 0;

    if (stockTrack && !allowDec) {
      if (nextQty !== null && !Number.isInteger(nextQty)) {
        setStockError(`Stock quantity for "${stockTarget.unit}" must be a whole number.`);
        return;
      }
      if (!Number.isInteger(nextLow)) {
        setStockError(`Low stock alert for "${stockTarget.unit}" must be a whole number.`);
        return;
      }
    }

    setStockSaving(true);
    try {
      await onSaveProduct(stockTarget.id, {
        name: stockTarget.name,
        sku: stockTarget.sku,
        hsnCode: stockTarget.hsnCode,
        category: stockTarget.category,
        unit: stockTarget.unit,
        unitPrice: stockTarget.unitPrice,
        defaultDiscountType: stockTarget.defaultDiscountType,
        defaultDiscountValue: stockTarget.defaultDiscountValue,
        gstRate: stockTarget.gstRate,
        taxInclusive: stockTarget.taxInclusive,
        stockQty: nextQty,
        lowStockThreshold: nextLow,
        description: stockTarget.description,
      });
      setStockTarget(null);
    } catch (err) {
      setStockError((err as Error).message);
    } finally {
      setStockSaving(false);
    }
  };

  React.useEffect(() => {
    if (openCreateSignal) {
      setEditingId(null);
      setForm(toFormState(null, settings.defaultGstRate));
      setFormError('');
      setModalOpen(true);
      onClearCreateSignal();
    }
  }, [openCreateSignal, onClearCreateSignal, settings.defaultGstRate]);

  React.useEffect(() => {
    if (openLowStockSignal) {
      setStockFilter('low');
      setCategoryFilter('All');
      onClearLowStockSignal?.();
    }
  }, [openLowStockSignal, onClearLowStockSignal]);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set);
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (stockFilter === 'low' && !needsRestock(p)) return false;
      if (stockFilter === 'out' && !outOfStock(p)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter, stockFilter]);

  const previewCalc = useMemo(() => {
    return computeLineItem(
      {
        id: 'preview',
        productId: null,
        productName: form.name || 'Item',
        sku: form.sku,
        hsnCode: form.hsnCode,
        unit: form.unit || 'pcs',
        quantity: 1,
        unitPrice: Number(form.unitPrice) || 0,
        discountType: form.defaultDiscountType,
        discountValue: Number(form.defaultDiscountValue) || 0,
        gstRate: Number(form.gstRate) || 0,
        taxInclusive: form.taxInclusive,
      },
      settings.taxDisplayMode,
    );
  }, [form, settings.taxDisplayMode]);

  const openNew = () => {
    setEditingId(null);
    setForm(toFormState(null, settings.defaultGstRate));
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditingId(p.id);
    setForm(toFormState(p, settings.defaultGstRate));
    setFormError('');
    setModalOpen(true);
  };

  const openDuplicate = (p: Product) => {
    setEditingId(null);
    const cloned = toFormState(p, settings.defaultGstRate);
    cloned.name = `${p.name} (Copy)`;
    cloned.sku = p.sku ? `${p.sku}-COPY` : '';
    setForm(cloned);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim()) {
      setFormError('Product name is required.');
      return;
    }
    const price = Number(form.unitPrice);
    if (!Number.isFinite(price) || price < 0) {
      setFormError('Enter a valid amount per product.');
      return;
    }

    const allowDecimalsForUnit = isFractionalUnit(form.unit);
    const stockVal = form.trackStock ? Math.max(0, Number(form.stockQty) || 0) : null;
    const lowStockVal = form.trackStock
      ? Math.max(0, Number(form.lowStockThreshold) || 0)
      : 0;

    if (form.trackStock && !allowDecimalsForUnit) {
      if (stockVal !== null && !Number.isInteger(stockVal)) {
        setFormError(
          `Stock quantity for "${form.unit}" must be a whole number (decimals are supported for kg, ltr, mtr, hrs).`,
        );
        return;
      }
      if (!Number.isInteger(lowStockVal)) {
        setFormError(`Low stock threshold for "${form.unit}" must be a whole number.`);
        return;
      }
    }

    setSaving(true);
    try {
      await onSaveProduct(editingId, {
        name: form.name.trim(),
        sku: form.sku.trim(),
        hsnCode: form.hsnCode.trim(),
        category: form.category.trim() || 'General',
        unit: form.unit.trim() || 'pcs',
        unitPrice: price,
        defaultDiscountType: form.defaultDiscountType,
        defaultDiscountValue: Math.max(0, Number(form.defaultDiscountValue) || 0),
        gstRate: Math.max(0, Number(form.gstRate) || 0),
        taxInclusive: form.taxInclusive,
        stockQty: stockVal,
        lowStockThreshold: lowStockVal,
        description: form.description.trim(),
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
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Products
          </h1>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-xl erp-primary-action px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:opacity-90"
        >
          <Plus className="size-4" />
          Add Product
        </button>
      </div>

      <MetricGrid metrics={[
        { label: 'All products', value: products.length, icon: Boxes,
          selected: stockFilter === 'all', open: () => setStockFilter('all') },
        { label: 'Stock alerts', value: stockCounts.low, icon: PackageMinus, tone: 'warning',
          selected: stockFilter === 'low', open: () => setStockFilter('low') },
        { label: 'Out of stock', value: stockCounts.out, icon: PackageX, tone: 'overdue',
          selected: stockFilter === 'out', open: () => setStockFilter('out') },
      ]} />

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white erp-card-pad shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products, SKU or HSN"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                categoryFilter === cat
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Products List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="size-6" />}
          title="No products match your filter"
          description="Add products with their unit rate, GST percentage, and default discount so you can bill customers in seconds."
          action={
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 rounded-xl erp-primary-action px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
            >
              <Plus className="size-4" />
              Add First Product
            </button>
          }
        />
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="grid gap-3 md:grid-cols-2 xl:hidden">
            {filtered.map((p) => {
              const isLow = p.stockQty !== null && p.stockQty <= p.lowStockThreshold;
              return (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 bg-white erp-card-pad shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900">{p.name}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {p.category}
                        </span>
                        {p.sku && <span className="font-mono">SKU: {p.sku}</span>}
                        {p.hsnCode && <span className="font-mono">HSN: {p.hsnCode}</span>}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-base font-extrabold tabular-nums text-slate-900">
                        {formatCurrency(p.unitPrice, sym)}
                      </div>
                      <div className="text-[11px] text-slate-500">per {p.unit}</div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-slate-600">
                      <span className="font-mono font-semibold">
                        GST {p.gstRate}% ({p.taxInclusive ? 'Incl.' : 'Excl.'})
                      </span>
                      {p.defaultDiscountValue > 0 && (
                        <span className="font-mono text-emerald-700">
                          · Disc{' '}
                          {p.defaultDiscountType === 'percent'
                            ? `${p.defaultDiscountValue}%`
                            : formatCurrency(p.defaultDiscountValue, sym)}
                        </span>
                      )}
                    </div>
                    {p.stockQty === null ? (
                      <button
                        type="button"
                        onClick={() => openStockModal(p)}
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-200"
                      >
                        Unlimited
                        <Pencil className="size-3" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openStockModal(p)}
                        aria-label={`Edit stock for ${p.name}`}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-xs font-bold transition-opacity hover:opacity-80 ${
                          p.stockQty === 0
                            ? 'border border-rose-200 bg-rose-50 text-rose-700'
                            : isLow
                              ? 'border border-amber-200 bg-amber-50 text-amber-800'
                              : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {p.stockQty} {p.unit}
                        <Pencil className="size-3" />
                      </button>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => onCreateInvoiceWithProduct(p)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700"
                    >
                      <FilePlus2 className="size-3.5" />
                      Bill Item
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                    >
                      <Pencil className="size-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => openDuplicate(p)}
                      aria-label={`Duplicate ${p.name}`}
                      className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600"
                    >
                      <Copy className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      aria-label={`Delete ${p.name}`}
                      className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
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
                  <th className="px-5 py-3.5">Product</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5 text-right">Amount / Unit</th>
                  <th className="px-4 py-3.5 text-right">Default Disc.</th>
                  <th className="px-4 py-3.5 text-right">GST</th>
                  <th className="px-4 py-3.5 text-right">Stock</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const isLow = p.stockQty !== null && p.stockQty <= p.lowStockThreshold;
                  return (
                    <tr key={p.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="mt-0.5 flex flex-wrap gap-2 text-xs text-slate-500">
                          {p.sku && <span className="font-mono">SKU: {p.sku}</span>}
                          {p.hsnCode && <span className="font-mono">HSN: {p.hsnCode}</span>}
                          {p.description && (
                            <span className="line-clamp-1 max-w-xs">{p.description}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                          {p.category}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums text-slate-900">
                        {formatCurrency(p.unitPrice, sym)}
                        <span className="ml-1 text-xs font-normal text-slate-500">
                          /{p.unit}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700">
                        {p.defaultDiscountValue > 0
                          ? p.defaultDiscountType === 'percent'
                            ? `${p.defaultDiscountValue}%`
                            : formatCurrency(p.defaultDiscountValue, sym)
                          : '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700">
                        <span className="font-semibold">{p.gstRate}%</span>
                        <span className="ml-1 text-[11px] text-slate-400">
                          {p.taxInclusive ? 'Incl.' : 'Excl.'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {p.stockQty === null ? (
                          <button
                            type="button"
                            onClick={() => openStockModal(p)}
                            title="Click to set stock"
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-200"
                          >
                            Unlimited
                            <Pencil className="size-3" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openStockModal(p)}
                            aria-label={`Edit stock for ${p.name}`}
                            title="Click to update stock"
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-xs font-bold transition-opacity hover:opacity-80 ${
                              p.stockQty === 0
                                ? 'border border-rose-200 bg-rose-50 text-rose-700'
                                : isLow
                                  ? 'border border-amber-200 bg-amber-50 text-amber-800'
                                  : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {p.stockQty} {p.unit}
                            <Pencil className="size-3" />
                          </button>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onCreateInvoiceWithProduct(p)}
                            title="Create invoice with this product"
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                          >
                            <FilePlus2 className="size-3.5" />
                            Bill
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            aria-label={`Edit ${p.name}`}
                            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openDuplicate(p)}
                            aria-label={`Duplicate ${p.name}`}
                            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Copy className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            aria-label={`Delete ${p.name}`}
                            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900"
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

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Product' : 'Add Product to Catalog'}
        subtitle="Set the amount per product, default discount, GST rate, and optional stock tracking."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="prod-name" className="block text-sm font-semibold text-slate-800">
                Product / Service Name <span className="text-slate-600">*</span>
              </label>
              <input
                id="prod-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                placeholder="e.g., Wireless Barcode Scanner Pro"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label htmlFor="prod-sku" className="block text-xs font-semibold text-slate-700">
                SKU / Item Code
              </label>
              <input
                id="prod-sku"
                type="text"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="e.g., TECH-101"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="prod-hsn" className="block text-xs font-semibold text-slate-700">
                HSN / SAC Code
              </label>
              <input
                id="prod-hsn"
                type="text"
                value={form.hsnCode}
                onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
                placeholder="e.g., 8471"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="prod-cat" className="block text-xs font-semibold text-slate-700">
                Category
              </label>
              <input
                id="prod-cat"
                type="text"
                list="category-options"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
              <datalist id="category-options">
                <option value="Electronics" />
                <option value="Consumables" />
                <option value="Hardware" />
                <option value="Services" />
                <option value="General" />
              </datalist>
            </div>

            <div>
              <label htmlFor="prod-unit" className="block text-xs font-semibold text-slate-700">
                Quantity Type / Unit
              </label>
              <select
                id="prod-unit"
                value={PRESET_UNIT_VALUES.has(form.unit) ? form.unit : '__custom__'}
                onChange={(e) => {
                  const chosen = e.target.value;
                  if (chosen === '__custom__') {
                    setForm((prev) => ({
                      ...prev,
                      unit: PRESET_UNIT_VALUES.has(prev.unit) ? '' : prev.unit,
                    }));
                    return;
                  }
                  const nextFractional = isFractionalUnit(chosen);
                  setForm((prev) => ({
                    ...prev,
                    unit: chosen,
                    stockQty:
                      !nextFractional && prev.stockQty !== ''
                        ? String(Math.round(Math.max(0, Number(prev.stockQty) || 0)))
                        : prev.stockQty,
                    lowStockThreshold:
                      !nextFractional && prev.lowStockThreshold !== ''
                        ? String(
                            Math.round(Math.max(0, Number(prev.lowStockThreshold) || 0)),
                          )
                        : prev.lowStockThreshold,
                  }));
                }}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {PRODUCT_UNIT_PRESETS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
                <option value="__custom__">Custom unit type...</option>
              </select>
              {!PRESET_UNIT_VALUES.has(form.unit) && (
                <input
                  id="prod-unit-custom"
                  type="text"
                  aria-label="Custom quantity unit"
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  placeholder="Enter custom unit (e.g. carton, strip, sheet)"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
                />
              )}
              <p className="mt-1 text-[11px] text-slate-500">
                Mode:{' '}
                <strong className="text-slate-700">
                  {isFractionalUnit(form.unit)
                    ? 'Decimal allowed (e.g. 1.5)'
                    : 'Whole numbers (1, 2, 3...)'}
                </strong>
              </p>
            </div>
          </div>

          {/* Pricing, Discount, GST */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">
              Pricing, Discount &amp; GST Configuration
            </p>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="prod-price" className="block text-xs font-semibold text-slate-700">
                  Amount per Product ({sym}) <span className="text-slate-600">*</span>
                </label>
                <input
                  id="prod-price"
                  type="number"
                  step="1"
                  min="0"
                  required
                  value={form.unitPrice}
                  onChange={(e) => setForm({ ...form, unitPrice: e.target.value })}
                  placeholder="0.00"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-bold text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="prod-disc" className="block text-xs font-semibold text-slate-700">
                  Default Discount
                </label>
                <div className="mt-1 flex">
                  <input
                    id="prod-disc"
                    type="number"
                    step="1"
                    min="0"
                    value={form.defaultDiscountValue}
                    onChange={(e) =>
                      setForm({ ...form, defaultDiscountValue: e.target.value })
                    }
                    className="w-full rounded-l-xl border border-r-0 border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                  />
                  <select
                    aria-label="Default discount type"
                    value={form.defaultDiscountType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        defaultDiscountType: e.target.value as DiscountType,
                      })
                    }
                    className="rounded-r-xl border border-slate-300 bg-slate-100 px-2.5 py-2 text-xs font-bold text-slate-700"
                  >
                    <option value="percent">%</option>
                    <option value="flat">{sym}</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="prod-gst" className="block text-xs font-semibold text-slate-700">
                  GST Rate (%)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    id="prod-gst"
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    value={form.gstRate}
                    onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900"
                  />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {GST_SLABS.map((slab) => (
                    <button
                      key={slab}
                      type="button"
                      onClick={() => setForm({ ...form, gstRate: String(slab) })}
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                        Number(form.gstRate) === slab
                          ? 'bg-blue-600 text-white'
                          : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {slab}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.taxInclusive}
                  onChange={(e) => setForm({ ...form, taxInclusive: e.target.checked })}
                  className="size-4 rounded border-slate-300 text-blue-600"
                />
                Unit amount already includes GST (Tax Inclusive)
              </label>

              <div className="text-xs text-slate-600">
                1 {form.unit || 'unit'} billed preview:{' '}
                <strong className="font-mono text-slate-900">
                  {formatCurrency(previewCalc.lineTotal, sym)}
                </strong>{' '}
                <span className="text-slate-400">
                  (Taxable {formatCurrency(previewCalc.taxableAmount, sym)} + GST{' '}
                  {formatCurrency(previewCalc.gstAmount, sym)})
                </span>
              </div>
            </div>
          </div>

          {/* Stock Tracking */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={form.trackStock}
                onChange={(e) => setForm({ ...form, trackStock: e.target.checked })}
                className="size-4 rounded border-slate-300 text-blue-600"
              />
              Track inventory stock quantity for this product
            </label>

            {form.trackStock && (
              <div className="mt-3 grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="prod-stock" className="block text-xs font-semibold text-slate-700">
                    Current Stock ({form.unit})
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    step={isFractionalUnit(form.unit) ? 'any' : '1'}
                    min="0"
                    value={form.stockQty}
                    onChange={(e) => setForm({ ...form, stockQty: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    {isFractionalUnit(form.unit)
                      ? `Decimals allowed for ${form.unit} (step +1)`
                      : `Whole numbers for ${form.unit} (step +1)`}
                  </p>
                </div>
                <div>
                  <label htmlFor="prod-low" className="block text-xs font-semibold text-slate-700">
                    Low Stock Alert Below
                  </label>
                  <input
                    id="prod-low"
                    type="number"
                    step="1"
                    min="0"
                    value={form.lowStockThreshold}
                    onChange={(e) =>
                      setForm({ ...form, lowStockThreshold: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="prod-desc" className="block text-xs font-semibold text-slate-700">
              Description / Notes (Optional)
            </label>
            <textarea
              id="prod-desc"
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Specs, warranty, or brand details..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          {formError && (
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl erp-primary-action px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Product'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        title={stockTarget ? `Edit Stock · ${stockTarget.name}` : 'Edit Stock'}
        subtitle={stockTarget ? `Quantity type: ${stockTarget.unit}` : undefined}
        maxWidth="max-w-sm"
      >
        {stockTarget && (
          <form onSubmit={handleSaveStock} noValidate className="space-y-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={stockTrack}
                onChange={(e) => setStockTrack(e.target.checked)}
                className="size-4 rounded border-slate-300 text-blue-600"
              />
              Track inventory stock quantity
            </label>

            {stockTrack && (
              <div className="space-y-3">
                <div>
                  <label htmlFor="quick-stock-qty" className="block text-xs font-semibold text-slate-700">
                    Current Stock ({stockTarget.unit})
                  </label>
                  <div className="mt-1 flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white">
                    <button
                      type="button"
                      aria-label="Decrease stock"
                      onClick={() => {
                        const curr = Number(stockValue) || 0;
                        const next = Math.max(0, curr - 1);
                        setStockValue(
                          isFractionalUnit(stockTarget.unit)
                            ? String(next)
                            : String(Math.round(next)),
                        );
                      }}
                      className="flex h-10 w-10 shrink-0 items-center justify-center border-r border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    >
                      <Minus className="size-4" />
                    </button>
                    <input
                      id="quick-stock-qty"
                      type="number"
                      step={isFractionalUnit(stockTarget.unit) ? 'any' : '1'}
                      min="0"
                      value={stockValue}
                      onChange={(e) => setStockValue(e.target.value)}
                      className="w-full min-w-0 bg-transparent px-3 py-2 text-center font-mono text-base font-bold text-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Increase stock"
                      onClick={() => {
                        const curr = Number(stockValue) || 0;
                        const next = curr + 1;
                        setStockValue(
                          isFractionalUnit(stockTarget.unit)
                            ? String(next)
                            : String(Math.round(next)),
                        );
                      }}
                      className="flex h-10 w-10 shrink-0 items-center justify-center border-l border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    >
                      <Plus className="size-4" />
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[5, 10, 25, 50].map((addN) => (
                      <button
                        key={addN}
                        type="button"
                        onClick={() =>
                          setStockValue(String(Math.max(0, (Number(stockValue) || 0) + addN)))
                        }
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        +{addN} {stockTarget.unit}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="quick-stock-low" className="block text-xs font-semibold text-slate-700">
                    Low Stock Alert Below
                  </label>
                  <input
                    id="quick-stock-low"
                    type="number"
                    step={isFractionalUnit(stockTarget.unit) ? 'any' : '1'}
                    min="0"
                    value={stockLowValue}
                    onChange={(e) => setStockLowValue(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>
            )}

            {stockError && (
              <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700">
                {stockError}
              </p>
            )}

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setStockTarget(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={stockSaving}
                className="rounded-xl erp-primary-action px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {stockSaving ? 'Saving...' : 'Save Stock'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Product?"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? Existing invoices that used this product will keep their snapshot data.`}
        confirmLabel="Delete Product"
        loading={deleting}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleting(true);
          try {
            await onDeleteProduct(deleteTarget.id);
            setDeleteTarget(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
