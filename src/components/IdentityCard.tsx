import React from 'react';
import { Building2 } from 'lucide-react';

export function IdentityCard({
  companyName,
  title,
  subtitle,
  right,
  titleSize = 'page',
}: {
  companyName: string;
  title: React.ReactNode;
  subtitle?: string;
  right?: React.ReactNode;
  titleSize?: 'greeting' | 'page';
}) {
  return (
    <section className="erp-identity-card flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div
          style={{ color: 'var(--erp-text-secondary)' }}
          className="inline-flex items-center gap-1.5 text-[12px] leading-none font-medium"
        >
          <span
            style={{
              backgroundColor: 'var(--erp-surface)',
              borderColor: 'var(--erp-border)',
              color: 'var(--erp-btn-primary)',
            }}
            className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] border"
          >
            <Building2 className="size-3" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="truncate">{companyName}</span>
        </div>

        <h1
          style={{ color: 'var(--erp-text-primary)' }}
          className={
            titleSize === 'greeting'
              ? 'greeting mt-2.5 text-[25px] leading-[1.16] font-bold tracking-[-0.025em] sm:text-[27px]'
              : 'mt-2 text-[24px] leading-[1.18] font-bold tracking-[-0.02em]'
          }
        >
          {title}
        </h1>

        {subtitle && (
          <p
            style={{ color: 'var(--erp-text-secondary)' }}
            className="mt-1 text-[13px] leading-snug"
          >
            {subtitle}
          </p>
        )}
      </div>

      {right && <div className="shrink-0">{right}</div>}
    </section>
  );
}
