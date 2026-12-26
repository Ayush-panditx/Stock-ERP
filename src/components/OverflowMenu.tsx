import React, { useEffect, useRef, useState } from 'react';
import { MoreVertical } from 'lucide-react';

export interface OverflowMenuItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  destructive?: boolean;
}

export function OverflowMenu({
  items,
  label = 'More actions',
}: {
  items: OverflowMenuItem[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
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
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          borderColor: 'var(--erp-border)',
          backgroundColor: 'var(--erp-surface)',
          color: 'var(--erp-text-secondary)',
        }}
        className="flex size-[40px] items-center justify-center rounded-[10px] border transition-colors duration-150 hover:bg-[var(--erp-surface-secondary)] hover:text-[var(--erp-text-primary)]"
      >
        <MoreVertical className="size-[18px]" strokeWidth={1.75} />
      </button>

      {open && (
        <div
          role="menu"
          style={{
            backgroundColor: 'var(--erp-surface)',
            borderColor: 'var(--erp-border)',
            boxShadow: 'var(--erp-shadow-modal)',
          }}
          className="animate-modal-pop absolute right-0 z-30 mt-1.5 min-w-[168px] overflow-hidden rounded-[12px] border py-1"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              style={{
                color: item.destructive
                  ? 'var(--erp-text-secondary)'
                  : 'var(--erp-text-primary)',
              }}
              className="flex min-h-[42px] w-full items-center gap-2.5 px-3.5 text-left text-[13px] font-medium transition-colors hover:bg-[var(--erp-surface-secondary)]"
            >
              {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
