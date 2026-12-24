import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, ChevronDown, PackageCheck, PackageX, Plus, Sparkles } from 'lucide-react';
import { formatCurrency } from '../shared/calculations';
import {
  getProductStockInfo,
  searchProductsWithPrediction,
  type ProductMatch,
  type StockStatus,
} from '../shared/productSearch';
import type { Product } from '../shared/types';

function stockBadgeClasses(status: StockStatus): string {
  if (status === 'in_stock') return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
  if (status === 'low_stock') return 'bg-amber-50 text-amber-800 ring-1 ring-amber-200';
  if (status === 'out_of_stock') return 'bg-rose-50 text-rose-700 ring-1 ring-rose-200';
  return 'bg-slate-100 text-slate-600 ring-1 ring-slate-200';
}

function matchKindBadge(kind: ProductMatch['matchKind']): string | null {
  if (kind === 'exact') return 'Exact';
  if (kind === 'prefix' || kind === 'word') return 'Predicted';
  if (kind === 'similar') return 'Similar';
  return null;
}

function renderStockCheckBanner({
  trimmedQuery,
  linkedProduct,
  inStockCount,
  topMatch,
  hasMatches,
  onPickTop,
}: {
  trimmedQuery: string;
  linkedProduct: Product | null;
  inStockCount: number;
  topMatch: ProductMatch | null;
  hasMatches: boolean;
  onPickTop: () => void;
}) {
  if (linkedProduct) {
    const info = getProductStockInfo(linkedProduct);
    return (
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${stockBadgeClasses(
            info.status,
          )}`}
        >
          {info.status === 'out_of_stock' ? (
            <PackageX className="size-3" />
          ) : (
            <PackageCheck className="size-3" />
          )}
          {info.label}
        </span>
      </div>
    );
  }

  if (trimmedQuery.length < 2) return null;

  if (topMatch && inStockCount > 0) {
    const inStockTop = topMatch.stock.status !== 'out_of_stock';
    return (
      <button
        type="button"
        onClick={onPickTop}
        className="mt-1 flex w-full items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-left text-[11px] text-emerald-900 transition-colors hover:bg-emerald-100/80"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
          <Sparkles className="size-3 shrink-0 text-emerald-600" />
          <span className="truncate">
            {inStockTop ? 'In stock match: ' : `${inStockCount} in stock · `}
            <strong>{topMatch.product.name}</strong>
          </span>
        </span>
        <span className="shrink-0 font-bold text-emerald-700">Select</span>
      </button>
    );
  }

  if (hasMatches && topMatch) {
    return (
      <button
        type="button"
        onClick={onPickTop}
        className="mt-1 flex w-full items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-left text-[11px] text-amber-900 transition-colors hover:bg-amber-100"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
          <PackageX className="size-3 shrink-0 text-amber-700" />
          <span className="truncate">
            In catalog (out of stock): <strong>{topMatch.product.name}</strong>
          </span>
        </span>
        <span className="shrink-0 font-bold text-amber-800">Select</span>
      </button>
    );
  }

  return (
    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
      <CheckCircle2 className="size-3 shrink-0 text-slate-400" />
      <span>Not in your stock catalog (will bill as custom item)</span>
    </div>
  );
}

export function ProductAutocompleteField({
  products,
  currencySymbol,
  value,
  linkedProductId = null,
  onChangeText,
  onSelectProduct,
  onAddCustom,
  placeholder = 'Type item name or select from stock...',
  ariaLabel = 'Product or item name',
  compact = false,
  portalDropdown = false,
  showInlineStatus = true,
  inputId,
}: {
  products: Product[];
  currencySymbol: string;
  value: string;
  linkedProductId?: string | null;
  onChangeText: (nextText: string) => void;
  onSelectProduct: (product: Product) => void;
  onAddCustom?: (typedName: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  compact?: boolean;
  portalDropdown?: boolean;
  showInlineStatus?: boolean;
  inputId?: string;
}) {
  const autoId = useId();
  const fieldId = inputId ?? autoId;
  const listboxId = `${fieldId}-listbox`;

  const containerRef = useRef<HTMLDivElement>(null);
  const inputWrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [portalRect, setPortalRect] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);

  const linkedProduct = useMemo(
    () => (linkedProductId ? products.find((p) => p.id === linkedProductId) ?? null : null),
    [linkedProductId, products],
  );

  // When an already-linked product is sitting untouched in the input, still allow browsing all products when opening the dropdown arrow cleanly;
  // when typing freely, rank matches live against all stock items.
  const searchQuery =
    linkedProduct && value.trim().toLowerCase() === linkedProduct.name.trim().toLowerCase()
      ? ''
      : value;

  const searchResult = useMemo(
    () => searchProductsWithPrediction(searchQuery, products),
    [searchQuery, products],
  );

  const visibleMatches = searchResult.matches;
  const prediction = searchResult.prediction;
  const trimmed = value.trim();

  // Keep active highlight valid whenever list shrinks
  useEffect(() => {
    setActiveIdx(visibleMatches.length > 0 ? 0 : -1);
  }, [value, visibleMatches.length]);

  // Close dropdown on click outside BOTH input container and portal menu
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (containerRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  // Position portal dropdown accurately below (or above) input inside scroll containers
  useLayoutEffect(() => {
    if (!open || !portalDropdown) return;
    const updatePos = () => {
      const el = inputWrapperRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < 240 && rect.top > spaceBelow;
      setPortalRect({
        top: openUpward ? rect.top - 4 : rect.bottom + 4,
        left: rect.left,
        width: Math.max(rect.width, 290),
        openUpward,
      });
    };
    updatePos();
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [open, portalDropdown, visibleMatches.length, value]);

  const handleChooseProduct = (product: Product) => {
    onSelectProduct(product);
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' && prediction && !linkedProduct && value.trim().length > 0) {
      e.preventDefault();
      handleChooseProduct(prediction.product);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIdx(0);
      } else if (visibleMatches.length > 0) {
        setActiveIdx((prev) => (prev + 1) % visibleMatches.length);
      }
      return;
    }

    if (e.key === 'ArrowUp' && open && visibleMatches.length > 0) {
      e.preventDefault();
      setActiveIdx((prev) => (prev - 1 + visibleMatches.length) % visibleMatches.length);
      return;
    }

    if (e.key === 'Enter' && open) {
      if (activeIdx >= 0 && visibleMatches[activeIdx]) {
        e.preventDefault();
        handleChooseProduct(visibleMatches[activeIdx].product);
        return;
      }
      if (onAddCustom && trimmed) {
        e.preventDefault();
        onAddCustom(trimmed);
        setOpen(false);
      }
      return;
    }

    if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };

  const showGhostOverlay =
    focused &&
    !linkedProduct &&
    Boolean(prediction?.inlineSuffix) &&
    value.length > 0 &&
    value.length <= 36;

  const paddingClass = compact ? 'py-1.5 pr-8 pl-2.5 text-xs' : 'py-2.5 pr-9 pl-3 text-sm';

  const dropdownContent = open && (
    <div
      ref={dropdownRef}
      id={listboxId}
      role="listbox"
      aria-label="Matching stock products"
      style={
        portalDropdown && portalRect
          ? {
              position: 'fixed',
              left: `${Math.min(portalRect.left, Math.max(8, window.innerWidth - portalRect.width - 8))}px`,
              width: `${Math.min(portalRect.width, window.innerWidth - 16)}px`,
              ...(portalRect.openUpward
                ? { bottom: `${window.innerHeight - portalRect.top}px` }
                : { top: `${portalRect.top}px` }),
              zIndex: 80,
            }
          : undefined
      }
      className={`${
        portalDropdown ? '' : 'mt-1.5'
      } overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl`}
    >
      {/* Predictive Completion Header */}
      {prediction && !linkedProduct && trimmed.length > 0 && (
        <button
          type="button"
          onClick={() => handleChooseProduct(prediction.product)}
          className="flex w-full items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/90 px-3 py-2 text-left text-xs text-blue-900 hover:bg-blue-100"
        >
          <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
            <Sparkles className="size-3.5 shrink-0 text-blue-600" />
            <span className="truncate">
              {prediction.inlineSuffix ? 'Complete: ' : 'Closest stock item: '}
              <strong>{prediction.fullName}</strong>
            </span>
          </span>
          <span className="shrink-0 rounded border border-blue-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-700">
            Tab / Tap
          </span>
        </button>
      )}

      {/* Stock Similarity Summary Bar */}
      {trimmed.length > 0 && (
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600">
          <span>
            {visibleMatches.length > 0
              ? `${visibleMatches.length} similar in catalog · ${searchResult.inStockMatches.length} available in stock`
              : `No matching product found in stock`}
          </span>
        </div>
      )}

      {/* Matching Products List */}
      <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto">
        {visibleMatches.length === 0 ? (
          <div className="px-3 py-3 text-xs text-slate-500">
            No catalog product matches &ldquo;{trimmed}&rdquo;.
          </div>
        ) : (
          visibleMatches.map((m, idx) => {
            const p = m.product;
            const badge = matchKindBadge(m.matchKind);
            const highlighted = idx === activeIdx;
            const selected = p.id === linkedProductId;

            return (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => handleChooseProduct(p)}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                  selected
                    ? 'bg-blue-50'
                    : highlighted
                      ? 'bg-slate-100/90'
                      : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-bold text-slate-900">{p.name}</span>
                    {badge && (
                      <span className="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {badge}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span
                      className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${stockBadgeClasses(
                        m.stock.status,
                      )}`}
                    >
                      {m.stock.label}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-600">GST {p.gstRate}%</span>
                    {p.hsnCode && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-500">HSN {p.hsnCode}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div className="font-mono text-xs font-extrabold text-slate-900">
                    {formatCurrency(p.unitPrice, currencySymbol)}
                  </div>
                  <div className="text-[10px] text-slate-500">per {p.unit}</div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Add Custom Item Footer Option */}
      {onAddCustom && trimmed.length > 0 && (
        <button
          type="button"
          onClick={() => {
            onAddCustom(trimmed);
            setOpen(false);
          }}
          className="flex w-full items-center gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-bold text-blue-700 hover:bg-blue-50"
        >
          <Plus className="size-3.5 shrink-0" />
          <span className="truncate">Add &ldquo;{trimmed}&rdquo; as custom item</span>
        </button>
      )}
    </div>
  );

  return (
    <div ref={containerRef} className="relative min-w-0">
      <div ref={inputWrapperRef} className="relative min-w-0 rounded-lg bg-white">
        {/* Inline Predictive Word-Completion Overlay */}
        {showGhostOverlay && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent font-semibold whitespace-pre select-none ${paddingClass}`}
          >
            <span className="text-transparent">{value}</span>
            <span className="text-slate-400">{prediction?.inlineSuffix}</span>
          </div>
        )}

        <input
          ref={inputRef}
          id={fieldId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="both"
          aria-label={ariaLabel}
          autoComplete="off"
          value={value}
          onFocus={() => {
            setFocused(true);
            setOpen(true);
          }}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            onChangeText(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`relative z-10 w-full rounded-lg border border-slate-300 bg-transparent font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none ${paddingClass}`}
        />

        <button
          type="button"
          tabIndex={-1}
          aria-label="Toggle product dropdown"
          onClick={() => {
            const next = !open;
            setOpen(next);
            if (next) inputRef.current?.focus();
          }}
          className="absolute top-1/2 right-1.5 z-20 -translate-y-1/2 rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
        >
          <ChevronDown
            className={`size-4 transition-transform ${open ? 'rotate-180 text-blue-600' : ''}`}
          />
        </button>
      </div>

      {/* Quick Stock Status Check Under Field */}
      {showInlineStatus &&
        renderStockCheckBanner({
          trimmedQuery: trimmed,
          linkedProduct,
          inStockCount: searchResult.inStockMatches.length,
          topMatch: visibleMatches[0] ?? null,
          hasMatches: visibleMatches.length > 0,
          onPickTop: () => {
            if (visibleMatches[0]) handleChooseProduct(visibleMatches[0].product);
          },
        })}

      {portalDropdown ? createPortal(dropdownContent, document.body) : dropdownContent}
    </div>
  );
}
