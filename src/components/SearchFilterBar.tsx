import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface SearchFilterOption<T extends string> {
  value: T;
  label: string;
}

export function SearchFilterBar<T extends string>({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  filterValue,
  onFilterChange,
  filterOptions,
  filterAriaLabel,
}: {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  searchAriaLabel?: string;
  filterValue: T;
  onFilterChange: (value: T) => void;
  filterOptions: SearchFilterOption<T>[];
  filterAriaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const selectedOption =
    filterOptions.find((opt) => opt.value === filterValue) ?? filterOptions[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div
      className="grid gap-2"
      style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
    >
      {/* Search Input */}
      <div className="relative min-w-0">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          style={{ color: 'var(--erp-accent)' }}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchValue}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label={searchAriaLabel ?? searchPlaceholder}
          style={{
            backgroundColor: 'var(--erp-surface)',
            borderColor: 'var(--erp-border)',
            color: 'var(--erp-text-primary)',
          }}
          className="h-[44px] w-full min-w-0 rounded-[10px] border pr-3 pl-9 text-[13px] font-normal transition-colors focus:border-[var(--erp-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--erp-accent)]/20"
        />
      </div>

      {/* Custom Viewport-Safe Filter Dropdown */}
      <div ref={dropdownRef} className="relative min-w-0">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={filterAriaLabel ?? 'Filter results'}
          aria-haspopup="listbox"
          aria-expanded={open}
          style={{
            backgroundColor: 'var(--erp-surface)',
            borderColor: open ? 'var(--erp-accent)' : 'var(--erp-border)',
            color: 'var(--erp-text-primary)',
          }}
          className="flex h-[44px] w-full min-w-0 items-center justify-between gap-1.5 rounded-[10px] border pr-2.5 pl-3 text-left text-[13px] font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--erp-accent)]/20"
        >
          <span className="min-w-0 truncate">{selectedOption?.label}</span>
          <ChevronDown
            className={`size-4 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            style={{ color: 'var(--erp-accent)' }}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </button>

        {open && (
          <div
            role="listbox"
            aria-label={filterAriaLabel ?? 'Filter options'}
            style={{
              backgroundColor: 'var(--erp-surface)',
              borderColor: 'var(--erp-border)',
              boxShadow: 'var(--erp-shadow-modal)',
            }}
            className="animate-modal-pop absolute right-0 z-40 mt-1.5 w-full min-w-[180px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[12px] border py-1"
          >
            {filterOptions.map((opt) => {
              const active = opt.value === filterValue;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onFilterChange(opt.value);
                    setOpen(false);
                  }}
                  style={{
                    color: active ? 'var(--erp-accent)' : 'var(--erp-text-primary)',
                    backgroundColor: active ? 'var(--erp-surface-secondary)' : 'transparent',
                  }}
                  className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3.5 text-left text-[13px] font-medium transition-colors hover:bg-[var(--erp-surface-secondary)]"
                >
                  <span className="truncate">{opt.label}</span>
                  {active && (
                    <Check
                      className="size-4 shrink-0"
                      style={{ color: 'var(--erp-accent)' }}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
