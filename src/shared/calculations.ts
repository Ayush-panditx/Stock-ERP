import type {
  ComputedInvoiceItem,
  Customer,
  DiscountType,
  GstSlabSummary,
  InvoiceItemInput,
  InvoiceStatus,
  InvoiceTotals,
  TaxDisplayMode,
} from './types';

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function clampNonNegative(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

const FRACTIONAL_UNITS = new Set([
  'kg',
  'g',
  'gm',
  'grams',
  'ltr',
  'l',
  'ml',
  'mtr',
  'm',
  'cm',
  'ft',
  'sqft',
  'sq.ft',
  'hrs',
  'hr',
  'ton',
  'quintal',
]);

export interface ProductUnitPreset {
  value: string;
  label: string;
  fractional: boolean;
}

export const PRODUCT_UNIT_PRESETS: ProductUnitPreset[] = [
  { value: 'pcs', label: 'Pieces (pcs) — whole numbers', fractional: false },
  { value: 'box', label: 'Boxes (box) — whole numbers', fractional: false },
  { value: 'pack', label: 'Packs (pack) — whole numbers', fractional: false },
  { value: 'dozen', label: 'Dozen (dozen) — whole numbers', fractional: false },
  { value: 'pair', label: 'Pairs (pair) — whole numbers', fractional: false },
  { value: 'set', label: 'Sets (set) — whole numbers', fractional: false },
  { value: 'bottle', label: 'Bottles (bottle) — whole numbers', fractional: false },
  { value: 'bag', label: 'Bags (bag) — whole numbers', fractional: false },
  { value: 'roll', label: 'Rolls (roll) — whole numbers', fractional: false },
  { value: 'kg', label: 'Kilograms (kg) — decimals allowed', fractional: true },
  { value: 'g', label: 'Grams (g) — decimals allowed', fractional: true },
  { value: 'ltr', label: 'Litres (ltr) — decimals allowed', fractional: true },
  { value: 'ml', label: 'Millilitres (ml) — decimals allowed', fractional: true },
  { value: 'mtr', label: 'Meters (mtr) — decimals allowed', fractional: true },
  { value: 'ft', label: 'Feet (ft) — decimals allowed', fractional: true },
  { value: 'sqft', label: 'Square Feet (sqft) — decimals allowed', fractional: true },
  { value: 'hrs', label: 'Hours (hrs) — decimals allowed', fractional: true },
];

export function isFractionalUnit(unit: string): boolean {
  return FRACTIONAL_UNITS.has((unit || '').trim().toLowerCase());
}

export function computeLineItem(
  input: InvoiceItemInput,
  taxMode: TaxDisplayMode,
): ComputedInvoiceItem {
  const quantity = clampNonNegative(Number(input.quantity));
  const unitPrice = clampNonNegative(Number(input.unitPrice));
  const gstRate = clampNonNegative(Number(input.gstRate));
  const discountValue = clampNonNegative(Number(input.discountValue));
  const discountType: DiscountType = input.discountType === 'flat' ? 'flat' : 'percent';

  const rawGross = round2(quantity * unitPrice);

  let discountAmount = 0;
  if (discountType === 'percent') {
    discountAmount = round2((rawGross * Math.min(100, discountValue)) / 100);
  } else {
    discountAmount = round2(Math.min(rawGross, discountValue));
  }

  let taxableAmount = 0;
  let gstAmount = 0;
  let lineTotal = 0;

  if (input.taxInclusive) {
    const netInclusive = round2(Math.max(0, rawGross - discountAmount));
    taxableAmount = gstRate > 0 ? round2(netInclusive / (1 + gstRate / 100)) : netInclusive;
    gstAmount = round2(netInclusive - taxableAmount);
    lineTotal = netInclusive;
  } else {
    taxableAmount = round2(Math.max(0, rawGross - discountAmount));
    gstAmount = round2((taxableAmount * gstRate) / 100);
    lineTotal = round2(taxableAmount + gstAmount);
  }

  const cgstAmount = taxMode === 'cgst_sgst' ? round2(gstAmount / 2) : 0;
  const sgstAmount = taxMode === 'cgst_sgst' ? round2(gstAmount - cgstAmount) : 0;
  const igstAmount = taxMode === 'igst' ? gstAmount : 0;

  return {
    ...input,
    quantity,
    unitPrice,
    gstRate,
    discountType,
    discountValue,
    grossAmount: rawGross,
    discountAmount,
    taxableAmount,
    gstAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    lineTotal,
  };
}

export interface ComputeInvoiceTotalsParams {
  items: InvoiceItemInput[];
  taxMode: TaxDisplayMode;
  extraDiscountType: DiscountType;
  extraDiscountValue: number;
  extraDiscountBeforeTax: boolean;
  shippingCharge: number;
  roundOffEnabled: boolean;
}

export function computeInvoiceTotals(params: ComputeInvoiceTotalsParams): InvoiceTotals {
  const computedItems = params.items.map((item) => computeLineItem(item, params.taxMode));

  const itemsGrossTotal = round2(computedItems.reduce((sum, item) => sum + item.grossAmount, 0));
  const itemsDiscountTotal = round2(
    computedItems.reduce((sum, item) => sum + item.discountAmount, 0),
  );
  const itemsTaxableTotal = round2(
    computedItems.reduce((sum, item) => sum + item.taxableAmount, 0),
  );
  const itemsNetTotal = round2(computedItems.reduce((sum, item) => sum + item.lineTotal, 0));

  const extraDiscountValue = clampNonNegative(Number(params.extraDiscountValue));
  const shippingCharge = round2(clampNonNegative(Number(params.shippingCharge)));

  let extraDiscountAmount = 0;
  let taxableSubtotal = itemsTaxableTotal;
  let totalGst = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let subtotalAfterDiscountAndTax = 0;

  const slabMap = new Map<number, GstSlabSummary>();

  if (params.extraDiscountBeforeTax && itemsTaxableTotal > 0 && extraDiscountValue > 0) {
    extraDiscountAmount =
      params.extraDiscountType === 'percent'
        ? round2((itemsTaxableTotal * Math.min(100, extraDiscountValue)) / 100)
        : round2(Math.min(itemsTaxableTotal, extraDiscountValue));

    const factor = Math.max(0, (itemsTaxableTotal - extraDiscountAmount) / itemsTaxableTotal);
    taxableSubtotal = round2(itemsTaxableTotal - extraDiscountAmount);

    for (const item of computedItems) {
      const adjTaxable = round2(item.taxableAmount * factor);
      const adjGst = round2((adjTaxable * item.gstRate) / 100);
      const adjCgst = params.taxMode === 'cgst_sgst' ? round2(adjGst / 2) : 0;
      const adjSgst = params.taxMode === 'cgst_sgst' ? round2(adjGst - adjCgst) : 0;
      const adjIgst = params.taxMode === 'igst' ? adjGst : 0;

      const existing = slabMap.get(item.gstRate) ?? {
        gstRate: item.gstRate,
        taxableAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalGst: 0,
      };
      existing.taxableAmount = round2(existing.taxableAmount + adjTaxable);
      existing.cgstAmount = round2(existing.cgstAmount + adjCgst);
      existing.sgstAmount = round2(existing.sgstAmount + adjSgst);
      existing.igstAmount = round2(existing.igstAmount + adjIgst);
      existing.totalGst = round2(existing.totalGst + adjGst);
      slabMap.set(item.gstRate, existing);

      cgstTotal = round2(cgstTotal + adjCgst);
      sgstTotal = round2(sgstTotal + adjSgst);
      igstTotal = round2(igstTotal + adjIgst);
      totalGst = round2(totalGst + adjGst);
    }

    subtotalAfterDiscountAndTax = round2(taxableSubtotal + totalGst);
  } else {
    if (extraDiscountValue > 0 && itemsNetTotal > 0) {
      extraDiscountAmount =
        params.extraDiscountType === 'percent'
          ? round2((itemsNetTotal * Math.min(100, extraDiscountValue)) / 100)
          : round2(Math.min(itemsNetTotal, extraDiscountValue));
    }

    for (const item of computedItems) {
      const existing = slabMap.get(item.gstRate) ?? {
        gstRate: item.gstRate,
        taxableAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalGst: 0,
      };
      existing.taxableAmount = round2(existing.taxableAmount + item.taxableAmount);
      existing.cgstAmount = round2(existing.cgstAmount + item.cgstAmount);
      existing.sgstAmount = round2(existing.sgstAmount + item.sgstAmount);
      existing.igstAmount = round2(existing.igstAmount + item.igstAmount);
      existing.totalGst = round2(existing.totalGst + item.gstAmount);
      slabMap.set(item.gstRate, existing);

      cgstTotal = round2(cgstTotal + item.cgstAmount);
      sgstTotal = round2(sgstTotal + item.sgstAmount);
      igstTotal = round2(igstTotal + item.igstAmount);
      totalGst = round2(totalGst + item.gstAmount);
    }

    subtotalAfterDiscountAndTax = round2(Math.max(0, itemsNetTotal - extraDiscountAmount));
  }

  const preRoundTotal = round2(subtotalAfterDiscountAndTax + shippingCharge);
  const grandTotal = params.roundOffEnabled ? Math.round(preRoundTotal) : preRoundTotal;
  const roundOff = params.roundOffEnabled ? round2(grandTotal - preRoundTotal) : 0;

  const gstSlabs = Array.from(slabMap.values()).sort((a, b) => a.gstRate - b.gstRate);

  return {
    items: computedItems,
    gstSlabs,
    itemsGrossTotal,
    itemsDiscountTotal,
    itemsTaxableTotal,
    extraDiscountAmount,
    taxableSubtotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    totalGst,
    shippingCharge,
    roundOff,
    grandTotal,
  };
}

export function computeInvoiceStatus(grandTotal: number, paidAmount: number): InvoiceStatus {
  const paid = round2(clampNonNegative(paidAmount));
  const total = round2(clampNonNegative(grandTotal));
  if (total === 0 || paid >= total - 0.009) return 'paid';
  if (paid > 0) return 'partial';
  return 'unpaid';
}

export function formatCurrency(amount: number, symbol = '₹'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const absFormatted = Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-${symbol}${absFormatted}` : `${symbol}${absFormatted}`;
}

export function formatInvoiceNumberOnly(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rem > 0) parts.push(twoDigitsToWords(rem));
  return parts.join(' ');
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;

  if (crore > 0) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rest > 0) parts.push(threeDigitsToWords(rest));
  return parts.join(' ');
}

export function amountToWords(amount: number, currencyCode = 'INR'): string {
  const safe = round2(Math.max(0, Number(amount) || 0));
  const whole = Math.floor(safe);
  const paise = Math.round((safe - whole) * 100);

  const labelMap: Record<string, { major: string; minor: string }> = {
    INR: { major: 'Indian Rupees', minor: 'Paise' },
    USD: { major: 'US Dollars', minor: 'Cents' },
    EUR: { major: 'Euros', minor: 'Cents' },
    GBP: { major: 'British Pounds', minor: 'Pence' },
  };
  const labels = labelMap[currencyCode] ?? { major: currencyCode, minor: 'Cents' };

  const wholeWords = integerToIndianWords(whole);
  if (paise > 0) {
    return `${labels.major} ${wholeWords} and ${twoDigitsToWords(paise)} ${labels.minor} Only`;
  }
  return `${labels.major} ${wholeWords} Only`;
}

/** Inserts or updates an invoice line item, merging quantities on matching catalog products when adding. */
export function upsertInvoiceItem(
  prev: InvoiceItemInput[],
  saved: InvoiceItemInput,
  isEdit: boolean,
): InvoiceItemInput[] {
  const cleaned = prev.filter((r) => r.productName.trim() !== '' || r.unitPrice > 0);
  if (isEdit) {
    const exists = cleaned.some((r) => r.id === saved.id);
    return exists
      ? cleaned.map((r) => (r.id === saved.id ? saved : r))
      : [...cleaned, saved];
  }

  if (saved.productId) {
    const matchIdx = cleaned.findIndex(
      (r) =>
        r.productId === saved.productId &&
        r.unitPrice === saved.unitPrice &&
        r.discountType === saved.discountType &&
        r.discountValue === saved.discountValue &&
        r.gstRate === saved.gstRate &&
        r.taxInclusive === saved.taxInclusive,
    );
    if (matchIdx !== -1) {
      return cleaned.map((r, i) =>
        i === matchIdx ? { ...r, quantity: round2(r.quantity + saved.quantity) } : r,
      );
    }
  }
  return [...cleaned, saved];
}

/** Matches a customer against name, shop/business name, email, GSTIN, or space-tolerant mobile digits. */
export function matchesCustomerQuery(
  customer: Pick<Customer, 'name' | 'company' | 'phone' | 'email' | 'gstin'>,
  rawQuery: string,
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  const hasLetters = /[a-z]/i.test(q);
  const qDigits = q.replace(/\D/g, '');
  const phoneDigits = (customer.phone || '').replace(/\D/g, '');
  if (!hasLetters && qDigits.length >= 2 && phoneDigits.includes(qDigits)) {
    return true;
  }

  return (
    customer.name.toLowerCase().includes(q) ||
    (customer.company || '').toLowerCase().includes(q) ||
    (customer.phone || '').toLowerCase().includes(q) ||
    (customer.email || '').toLowerCase().includes(q) ||
    (customer.gstin || '').toLowerCase().includes(q)
  );
}
