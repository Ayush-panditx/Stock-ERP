import { useEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';

type Metric = {
  label: string;
  value: number;
  icon: LucideIcon;
  tone?: 'warning' | 'overdue' | 'success';
  selected?: boolean;
  open: () => void;
};

export function MetricGrid({ metrics }: { metrics: Metric[] }) {
  return (
    <div className="metric-grid">
      {metrics.map(({ label, value, icon: Icon, tone, selected, open }) => (
        <button key={label} type="button" onClick={open} aria-pressed={selected} className="erp-card metric"
          style={{ color: tone && value > 0 ? 'var(--erp-' + tone + ')' : 'var(--erp-text-primary)' }}>
          <span className="flex w-full items-center justify-between">
            <Icon size={19} aria-hidden="true" />
            <ArrowUpRight size={15} className="opacity-70" aria-hidden="true" />
          </span>
          <span className="metric-label">{label}</span>
          <Count value={value} />
        </button>
      ))}
    </div>
  );
}

const number = new Intl.NumberFormat('en-IN');

function Count({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const node = ref.current;
    if (!node || reduced || !value) return;
    const animation = animate(0, value, {
      duration: 0.65, ease: 'easeOut',
      onUpdate: current => { node.textContent = number.format(Math.round(current)); },
    });
    return () => { animation.stop(); node.textContent = number.format(value); };
  }, [value, reduced]);
  return <>
    <span aria-hidden="true" className="metric-value" ref={ref}>{number.format(value)}</span>
    <span className="sr-only">{number.format(value)}</span>
  </>;
}
