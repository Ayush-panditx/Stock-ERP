import { useMemo, useState } from 'react';
import type { Invoice } from '../shared/types';
import { formatCurrency } from '../shared/calculations';

const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

function dailyTotals(invoices: Invoice[], days: number, today: string) {
  const end = new Date(today + 'T12:00:00');
  const rows = Array.from({ length: days }, (_, i) => {
    const date = new Date(end);
    date.setDate(end.getDate() - days + 1 + i);
    return { key: date.toLocaleDateString('sv-SE'), label: dateLabel.format(date), Billed: 0, Collected: 0 };
  });
  const byDate = new Map(rows.map(row => [row.key, row]));
  for (const invoice of invoices) {
    const billed = byDate.get(invoice.issueDate);
    if (billed) billed.Billed += Math.round(invoice.grandTotal * 100);
    for (const payment of invoice.payments) {
      const collected = byDate.get(payment.paymentDate);
      if (collected) collected.Collected += Math.round(payment.amount * 100);
    }
  }
  return rows;
}

export function RevenueTrend({ invoices, symbol }: { invoices: Invoice[]; symbol: string }) {
  const [metric, setMetric] = useState<'Billed' | 'Collected'>('Billed');
  const [days, setDays] = useState(7);
  const today = new Date().toLocaleDateString('sv-SE');
  const rows = useMemo(() => dailyTotals(invoices, days, today), [invoices, days, today]);
  return (
    <details className="daily-totals">
      <summary>Daily breakdown</summary>
      <div className="flex flex-wrap justify-between gap-1">
        <div>
          {(['Billed', 'Collected'] as const).map(name => (
            <button key={name} type="button" aria-pressed={metric === name}
              onClick={() => setMetric(name)}>{name}</button>
          ))}
        </div>
        <div>
          {[7, 30].map(n => (
            <button type="button" key={n} aria-label={'Last ' + n + ' days'} aria-pressed={days === n}
              onClick={() => setDays(n)}>{n}D</button>
          ))}
        </div>
      </div>
      <ul className="mt-2 max-h-52 overflow-auto" aria-label={'Daily ' + metric.toLowerCase()}>
        {rows.slice().reverse().map(row => (
          <li className="flex justify-between gap-3 py-1.5" key={row.key}>
            <time dateTime={row.key}>{row.label}</time>
            <span>{formatCurrency(row[metric] / 100, symbol)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
