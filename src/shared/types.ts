export type DiscountType = 'percent' | 'flat';
export type TaxDisplayMode = 'cgst_sgst' | 'igst';
export type PaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer' | 'Card' | 'Cheque' | 'Other';
export type InvoiceStatus = 'paid' | 'partial' | 'unpaid';
export type InvoiceThemeId =
  | 'classic_navy'
  | 'emerald_modern'
  | 'royal_indigo'
  | 'charcoal_minimal'
  | 'warm_burgundy';
export type AppUiThemeId = 'ocean_blue' | 'midnight_oled';

export interface BusinessSettings {
  businessName: string;
  proprietorName: string;
  aboutCompany?: string;
  gstin: string;
  stateName: string;
  phone: string;
  email: string;
  address: string;
  logoDataUrl: string;
  signatureDataUrl: string;
  signatoryTitle: string;
  declarationText: string;
  invoiceCopyLabel: string;
  invoiceTheme: InvoiceThemeId;
  appUiTheme?: AppUiThemeId;
  currencySymbol: string;
  currencyCode: string;
  invoicePrefix: string;
  defaultGstRate: number;
  defaultTerms: string;
  taxDisplayMode: TaxDisplayMode;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  hsnCode: string;
  category: string;
  unit: string;
  unitPrice: number;
  defaultDiscountType: DiscountType;
  defaultDiscountValue: number;
  gstRate: number;
  taxInclusive: boolean;
  stockQty: number | null;
  lowStockThreshold: number;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  stateName: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerWithStats extends Customer {
  invoiceCount: number;
  totalBilled: number;
  totalPaid: number;
  balanceDue: number;
}

export interface InvoiceItemInput {
  id: string;
  productId: string | null;
  productName: string;
  sku: string;
  hsnCode: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountType: DiscountType;
  discountValue: number;
  gstRate: number;
  taxInclusive: boolean;
}

export interface ComputedInvoiceItem extends InvoiceItemInput {
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  gstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export interface GstSlabSummary {
  gstRate: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGst: number;
}

export interface InvoiceTotals {
  items: ComputedInvoiceItem[];
  gstSlabs: GstSlabSummary[];
  itemsGrossTotal: number;
  itemsDiscountTotal: number;
  itemsTaxableTotal: number;
  extraDiscountAmount: number;
  taxableSubtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalGst: number;
  shippingCharge: number;
  roundOff: number;
  grandTotal: number;
}

export interface Payment {
  id: string;
  invoiceId: string;
  customerId: string | null;
  amount: number;
  paymentDate: string;
  method: PaymentMethod;
  reference: string;
  createdAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  customerId: string | null;
  customerName: string;
  customerCompany: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  customerGstin: string;
  customerState: string;
  placeOfSupply: string;
  reverseCharge: boolean;
  copyLabel: string;
  issueDate: string;
  dueDate: string;
  taxMode: TaxDisplayMode;
  items: ComputedInvoiceItem[];
  extraDiscountType: DiscountType;
  extraDiscountValue: number;
  extraDiscountBeforeTax: boolean;
  shippingCharge: number;
  roundOffEnabled: boolean;
  itemsGrossTotal: number;
  itemsDiscountTotal: number;
  itemsTaxableTotal: number;
  extraDiscountAmount: number;
  taxableSubtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalGst: number;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  status: InvoiceStatus;
  notes: string;
  terms: string;
  adjustStock: boolean;
  payments: Payment[];
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceCreatePayload {
  invoiceNumber?: string;
  customerId: string | null;
  customerName: string;
  customerCompany?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerAddress?: string;
  customerGstin?: string;
  customerState?: string;
  placeOfSupply?: string;
  reverseCharge?: boolean;
  copyLabel?: string;
  issueDate: string;
  dueDate: string;
  taxMode: TaxDisplayMode;
  items: InvoiceItemInput[];
  extraDiscountType: DiscountType;
  extraDiscountValue: number;
  extraDiscountBeforeTax: boolean;
  shippingCharge: number;
  roundOffEnabled: boolean;
  notes?: string;
  terms?: string;
  adjustStock?: boolean;
  initialPayment?: {
    amount: number;
    paymentDate: string;
    method: PaymentMethod;
    reference?: string;
  } | null;
}

export interface DashboardSummary {
  totalProducts: number;
  lowStockProducts: number;
  totalCustomers: number;
  totalInvoices: number;
  totalBilled: number;
  totalCollected: number;
  totalOutstanding: number;
  overdueCount: number;
  overdueAmount: number;
  recentInvoices: Invoice[];
  recentPayments: (Payment & { invoiceNumber?: string; customerName?: string })[];
}
