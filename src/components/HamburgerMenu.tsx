import React, { useEffect, useState } from 'react';

interface HamburgerMenuButtonProps {
  open: boolean;
  onToggle: () => void;
  className?: string;
  ariaLabel?: string;
}

/**
 * Animated 3-bar button that smoothly morphs into a crisp close (X) icon when open.
 */
export function HamburgerMenuButton({
  open,
  onToggle,
  className = 'rounded-lg border border-slate-200 p-2 text-slate-700',
  ariaLabel = 'Toggle navigation menu',
}: HamburgerMenuButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={ariaLabel}
      aria-expanded={open}
      data-open={open ? 'true' : 'false'}
      className={`hamburger-toggle transition-colors active:scale-90 ${className}`}
    >
      <span className="hamburger-bars" aria-hidden="true">
        <span className="hamburger-bar" />
        <span className="hamburger-bar" />
        <span className="hamburger-bar" />
      </span>
    </button>
  );
}

interface HamburgerMenuDrawerProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}

const CLOSE_UNMOUNT_DELAY_MS = 250;

/**
 * Slide-down accordion drawer that animates smoothly on both open and close,
 * then unmounts cleanly when fully collapsed so closed nav buttons leave the DOM.
 */
export function HamburgerMenuDrawer({ open, children, className = '' }: HamburgerMenuDrawerProps) {
  const [mounted, setMounted] = useState(open);
  const [expanded, setExpanded] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setExpanded(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      };
    }

    setExpanded(false);
    const timer = window.setTimeout(() => setMounted(false), CLOSE_UNMOUNT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!mounted) return null;

  return (
    <div data-open={expanded ? 'true' : 'false'} className={`hamburger-drawer ${className}`}>
      <div className="hamburger-drawer-inner">{children}</div>
    </div>
  );
}
