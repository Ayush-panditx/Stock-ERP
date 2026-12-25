import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Minus, Plus } from 'lucide-react';
import {
  computeLineItem,
  formatCurrency,
  isFractionalUnit,
  round2,
} from '../shared/calculations';
import type {
  DiscountType,
  InvoiceItemInput,
  Product,
  TaxDisplayMode,
} from '../shared/types';
import { Modal } from './ui';
import { ProductAutocompleteField } from './ProductAutocompleteField';

const GST_SLABS = [0, 5, 12, 18, 28];

function makeBlankDraft(defaultGstRate: number): InvoiceItemInput {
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

/** Modal dialog for adding or editing a bill line item with predictive stock lookup and quantity selection. */
export function ItemEntryModal({
  open,
  mode,
  initialItem,
  products,
  currencySymbol,
  defaultGstRate,
  taxMode,
  portalDropdown = false,
  onClose,
  onSaveItem,
}: {
  open: boolean;
  mode: 'add' | 'edit';
  initialItem: InvoiceItemInput | null;
  products: Product[];
  currencySymbol: string;
  defaultGstRate: number;
  taxMode: TaxDisplayMode;
  portalDropdown?: boolean;
  onClose: () => void;
  onSaveItem: (item: InvoiceItemInput, options?: { keepOpen?: boolean }) => void;
}) {
  const [draft, setDraft] = useState<InvoiceItemInput>(
    () => initialItem ?? makeBlankDraft(defaultGstRate),
  );
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(initialItem ? { ...initialItem } : makeBlankDraft(defaultGstRate));
    setShowAdvanced(false);
  }, [open, initialItem, defaultGstRate]);

  const linkedProduct = useMemo(
    () => (draft.productId ? products.find((p) => p.id === draft.productId) ?? null : null),
    [draft.productId, products],
  );

  const preview = useMemo(
    () => computeLineItem(draft, taxMode),
    [draft, taxMode],
  );

  const fractional = isFractionalUnit(draft.unit);
  const stepQty = (delta: number) => {
    const next = round2(Math.max(fractional ? 0.1 : 1, draft.quantity + delta));
    setDraft((prev) => ({
      ...prev,
      quantity: fractional ? next : Math.max(1, Math.round(next)),
    }));
  };

  const stockExceeded =
    linkedProduct &&
    linkedProduct.stockQty !== null &&
    draft.quantity > linkedProduct.stockQty;

  const handleSubmit = (keepOpen: boolean) => {
    if (!draft.productName.trim()) return;
    onSaveItem(
      {
        ...draft,
        id: draft.id || crypto.randomUUID(),
        quantity: draft.quantity > 0 ? draft.quantity : 1,
      },
      { keepOpen },
    );
    if (keepOpen) {
      setDraft(makeBlankDraft(defaultGstRate));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'add' ? 'Add Item' : 'Edit Item'}
      subtitle="Type to predict or pick a product from stock, then choose quantity."
      maxWidth="max-w-md"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit(false);
        }}
        noValidate
        className="space-y-4"
      >
        {/* 1. Product / Item Picker with Word Completion & Stock Similarity Check */}
        <div>
          <label
            htmlFor="item-modal-name"
            className="mb-1 block text-xs font-semibold text-slate-700"
          >
            Product / Item Name *
          </label>
          <ProductAutocompleteField
            inputId="item-modal-name"
            products={products}
            currencySymbol={currencySymbol}
            value={draft.productName}
            linkedProductId={draft.productId}
            portalDropdown={portalDropdown}
            onChangeText={(nextName) => {
              const keepLink =
                linkedProduct &&
                nextName.trim().toLowerCase() === linkedProduct.name.trim().toLowerCase();
              setDraft((prev) => ({
                ...prev,
                productId: keepLink ? prev.productId : null,
                productName: nextName,
              }));
            }}
            onSelectProduct={(p) =>
              setDraft((prev) => ({
                ...prev,
                productId: p.id,
                productName: p.name,
                sku: p.sku,
                hsnCode: p.hsnCode,
                unit: p.unit,
                quantity: prev.quantity > 0 ? prev.quantity : 1,
                unitPrice: p.unitPrice,
                discountType: p.defaultDiscountType,
                discountValue: p.defaultDiscountValue,
                gstRate: p.gstRate,
                taxInclusive: p.taxInclusive,
              }))
            }
            placeholder="Type product name or open dropdown..."
            ariaLabel="Product or Item Name"
          />
        </div>

        {/* 2. Quantity Stepper + Rate */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="item-modal-qty"
                className="block text-xs font-semibold text-slate-700"
              >
                Quantity ({draft.unit || 'pcs'})
              </label>
              {linkedProduct && linkedProduct.stockQty !== null && (
                <span
                  className={`text-[10px] font-semibold ${
                    stockExceeded ? 'text-rose-600' : 'text-slate-500'
                  }`}
                >
                  Avail: {linkedProduct.stockQty}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => stepQty(fractional ? -0.5 : -1)}
                className="flex h-9 w-9 shrink-0 items-center justify-center border-r border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200"
              >
                <Minus className="size-3.5" />
              </button>
              <input
                id="item-modal-qty"
                type="number"
                step={fractional ? 'any' : '1'}
                min="0"
                value={draft.quantity}
                onChange={(e) => {
                  const raw = Math.max(0, Number(e.target.value) || 0);
                  setDraft((prev) => ({
                    ...prev,
                    quantity: fractional ? raw : Math.round(raw),
                  }));
                }}
                className="w-full min-w-0 bg-transparent px-2 py-1.5 text-center font-mono text-sm font-bold text-slate-900 focus:outline-none"
              />
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() => stepQty(fractional ? 0.5 : 1)}
                className="flex h-9 w-9 shrink-0 items-center justify-center border-l border-slate-200 bg-slate-50 text-slate-700 active:bg-slate-200"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="item-modal-rate"
              className="block text-xs font-semibold text-slate-700"
            >
              Rate ({currencySymbol})
            </label>
            <input
              id="item-modal-rate"
              type="number"
              step="1"
              min="0"
              value={draft.unitPrice}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  unitPrice: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="mt-1 h-9 w-full rounded-xl border border-slate-300 px-3 py-1.5 font-mono text-sm font-bold text-slate-900"
            />
          </div>
        </div>

        {/* 3. Discount & GST */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="item-modal-disc"
              className="block text-xs font-semibold text-slate-700"
            >
              Discount
            </label>
            <div className="mt-1 flex">
              <input
                id="item-modal-disc"
                type="number"
                step="1"
                min="0"
                value={draft.discountValue}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    discountValue: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full rounded-l-xl border border-r-0 border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
              />
              <select
                aria-label="Item discount type"
                value={draft.discountType}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    discountType: e.target.value as DiscountType,
                  }))
                }
                className="rounded-r-xl border border-slate-300 bg-slate-100 px-2.5 text-xs font-bold text-slate-700"
              >
                <option value="percent">%</option>
                <option value="flat">{currencySymbol}</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="item-modal-gst"
              className="block text-xs font-semibold text-slate-700"
            >
              GST Rate (%)
            </label>
            <input
              id="item-modal-gst"
              type="number"
              step="1"
              min="0"
              max="100"
              value={draft.gstRate}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  gstRate: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold text-slate-900"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {GST_SLABS.map((slab) => (
              <button
                key={slab}
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, gstRate: slab }))}
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold ${
                  draft.gstRate === slab
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                {slab}% GST
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <span>HSN / Unit</span>
            <ChevronDown
              className={`size-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {showAdvanced && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="item-modal-hsn"
                  className="block text-xs font-semibold text-slate-700"
                >
                  HSN / SAC
                </label>
                <input
                  id="item-modal-hsn"
                  type="text"
                  value={draft.hsnCode}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, hsnCode: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="item-modal-unit"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Unit
                </label>
                <input
                  id="item-modal-unit"
                  type="text"
                  value={draft.unit}
                  onChange={(e) => {
                    const nextUnit = e.target.value;
                    setDraft((prev) => ({
                      ...prev,
                      unit: nextUnit,
                      quantity: isFractionalUnit(nextUnit)
                        ? prev.quantity
                        : Math.max(1, Math.round(prev.quantity)),
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={draft.taxInclusive}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, taxInclusive: e.target.checked }))
                }
                className="size-4 rounded border-slate-300"
              />
              Rate includes GST (Tax Inclusive)
            </label>
          </div>
        )}

        {/* Live Total Bar */}
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
          <span className="text-slate-600">
            Taxable {formatCurrency(preview.taxableAmount, currencySymbol)} + GST{' '}
            {formatCurrency(preview.gstAmount, currencySymbol)}
          </span>
          <span className="font-mono text-sm font-extrabold text-blue-700">
            {formatCurrency(preview.lineTotal, currencySymbol)}
          </span>
        </div>

        {/* Submit Actions */}
        {mode === 'add' ? (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!draft.productName.trim()}
              onClick={() => handleSubmit(true)}
              className="rounded-xl border border-blue-600 bg-white py-2.5 text-sm font-bold text-blue-700 disabled:opacity-40"
            >
              Add &amp; Next
            </button>
            <button
              type="submit"
              disabled={!draft.productName.trim()}
              className="rounded-xl erp-primary-action py-2.5 text-sm font-bold text-white disabled:opacity-40"
            >
              Add Item
            </button>
          </div>
        ) : (
          <button
            type="submit"
            disabled={!draft.productName.trim()}
            className="w-full rounded-xl erp-primary-action py-2.5 text-sm font-bold text-white disabled:opacity-40"
          >
            Done
          </button>
        )}
      </form>
    </Modal>
  );
}
