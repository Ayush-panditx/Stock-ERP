import type { InvoiceThemeId } from './types';

export interface InvoiceThemeConfig {
  id: InvoiceThemeId;
  name: string;
  description: string;
  primaryHex: string;
  accentHex: string;
  accentEndHex: string;
  softBgHex: string;
  totalRowBgHex: string;
  borderHex: string;
  altRowHex: string;
  badgeStyle: 'solid' | 'minimal' | 'rounded';
}

export const INVOICE_THEMES: InvoiceThemeConfig[] = [
  {
    id: 'classic_navy',
    name: 'Classic Navy & Teal',
    description: 'Reference GST invoice style with deep navy headers and teal divider.',
    primaryHex: '#1A236A',
    accentHex: '#0D9488',
    accentEndHex: '#2DD4BF',
    softBgHex: '#F8FAFC',
    totalRowBgHex: '#F1F5F9',
    borderHex: '#CBD5E1',
    altRowHex: '#F8FAFC',
    badgeStyle: 'solid',
  },
  {
    id: 'emerald_modern',
    name: 'Emerald & Mint',
    description: 'Fresh modern business layout with forest emerald headers.',
    primaryHex: '#065F46',
    accentHex: '#059669',
    accentEndHex: '#34D399',
    softBgHex: '#F0FDF4',
    totalRowBgHex: '#ECFDF5',
    borderHex: '#A7F3D0',
    altRowHex: '#F7FEF9',
    badgeStyle: 'rounded',
  },
  {
    id: 'royal_indigo',
    name: 'Royal Blue Corporate',
    description: 'Crisp blue executive header with clean structured shading.',
    primaryHex: '#1E40AF',
    accentHex: '#2563EB',
    accentEndHex: '#60A5FA',
    softBgHex: '#EFF6FF',
    totalRowBgHex: '#DBEAFE',
    borderHex: '#BFDBFE',
    altRowHex: '#F8FAFF',
    badgeStyle: 'rounded',
  },
  {
    id: 'charcoal_minimal',
    name: 'Monochrome Executive',
    description: 'High-contrast charcoal layout tuned for crisp black & white printing.',
    primaryHex: '#111827',
    accentHex: '#1F2937',
    accentEndHex: '#6B7280',
    softBgHex: '#F9FAFB',
    totalRowBgHex: '#F3F4F6',
    borderHex: '#D1D5DB',
    altRowHex: '#F9FAFB',
    badgeStyle: 'minimal',
  },
  {
    id: 'warm_burgundy',
    name: 'Heritage Burgundy & Gold',
    description: 'Rich burgundy headings paired with warm amber gold accents.',
    primaryHex: '#881337',
    accentHex: '#D97706',
    accentEndHex: '#FBBF24',
    softBgHex: '#FFFBEB',
    totalRowBgHex: '#FEF3C7',
    borderHex: '#E7E5E4',
    altRowHex: '#FAF8F5',
    badgeStyle: 'solid',
  },
];

export function getInvoiceTheme(_id?: InvoiceThemeId | string): InvoiceThemeConfig {
  return INVOICE_THEMES.find((t) => t.id === 'emerald_modern') ?? INVOICE_THEMES[1];
}
