import {
  computeInvoiceStatus,
  computeInvoiceTotals,
  round2,
} from '../shared/calculations';
import type {
  BusinessSettings,
  ComputedInvoiceItem,
  Customer,
  CustomerWithStats,
  DashboardSummary,
  Invoice,
  InvoiceCreatePayload,
  Payment,
  PaymentMethod,
  Product,
} from '../shared/types';

export interface BackupPayload {
  settings?: Partial<BusinessSettings>;
  products?: Product[];
  customers?: Customer[];
  invoices?: Invoice[];
}

interface StoredState {
  initialized: boolean;
  settings: BusinessSettings;
  products: Product[];
  customers: Customer[];
  invoices: StoredInvoiceRecord[];
  payments: Payment[];
}

type StoredInvoiceRecord = Omit<
  Invoice,
  'paidAmount' | 'balanceDue' | 'status' | 'payments'
>;

export const LOCAL_DEFAULT_SETTINGS: BusinessSettings = {
  businessName: 'ABS Enterprises',
  proprietorName: 'Sidharth Rao',
  aboutCompany: '',
  gstin: '27AABCU9603R1ZM',
  stateName: 'Maharashtra (27)',
  phone: '+91 98201 44510',
  email: 'billing@apexsupply.in',
  address: '402, Commerce Square, MG Road, Pune - 411001',
  logoDataUrl: '',
  signatureDataUrl: '',
  signatoryTitle: 'Sidharth Rao (Proprietor)',
  declarationText:
    'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.',
  invoiceCopyLabel: 'Original for Recipient',
  invoiceTheme: 'emerald_modern',
  appUiTheme: 'ocean_blue',
  currencySymbol: '₹',
  currencyCode: 'INR',
  invoicePrefix: 'INV-',
  defaultGstRate: 18,
  defaultTerms: 'Payment due within 15 days. Please quote invoice number with payment reference.',
  taxDisplayMode: 'cgst_sgst',
};

const IDB_NAME = 'ledgerflow_db';
const IDB_STORE = 'kv';
const IDB_KEY = 'workspace_v1';
const LS_KEY = 'ledgerflow_workspace_v1';

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readPersistedState(): Promise<StoredState | null> {
  const db = await openIdb();
  if (db) {
    try {
      const val = await new Promise<StoredState | null>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(IDB_KEY);
        req.onsuccess = () => resolve((req.result as StoredState | undefined) ?? null);
        req.onerror = () => resolve(null);
      });
      db.close();
      if (val) return val;
    } catch {
      db.close();
    }
  }

  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? (JSON.parse(raw) as StoredState) : null;
  } catch {
    return null;
  }
}

async function writePersistedState(state: StoredState): Promise<void> {
  const db = await openIdb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(state, IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return;
    } catch {
      db.close();
    }
  }

  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors on fallback
  }
}

class LocalLedgerStore {
  private state: StoredState | null = null;
  private loadingPromise: Promise<StoredState> | null = null;

  private async ensureState(): Promise<StoredState> {
    if (this.state) return this.state;
    if (!this.loadingPromise) {
      this.loadingPromise = (async () => {
        const loaded = await readPersistedState();
        if (loaded && loaded.initialized) {
          this.state = {
            ...loaded,
            settings: { ...LOCAL_DEFAULT_SETTINGS, ...loaded.settings },
            products: loaded.products ?? [],
            customers: loaded.customers ?? [],
            invoices: loaded.invoices ?? [],
            payments: loaded.payments ?? [],
          };
          return this.state;
        }
        const fresh: StoredState = {
          initialized: true,
          settings: { ...LOCAL_DEFAULT_SETTINGS },
          products: [],
          customers: [],
          invoices: [],
          payments: [],
        };
        this.state = fresh;
        await this.seedSampleData();
        return this.state;
      })();
    }
    return this.loadingPromise;
  }

  private async save(): Promise<void> {
    if (!this.state) return;
    await writePersistedState(this.state);
  }

  private hydrateInvoice(inv: StoredInvoiceRecord, payments: Payment[]): Invoice {
    const invPayments = payments
      .filter((p) => p.invoiceId === inv.id)
      .sort(
        (a, b) =>
          b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt),
      );
    const paidAmount = round2(invPayments.reduce((s, p) => s + p.amount, 0));
    const balanceDue = round2(Math.max(0, inv.grandTotal - paidAmount));
    const status = computeInvoiceStatus(inv.grandTotal, paidAmount);
    return {
      ...inv,
      paidAmount,
      balanceDue,
      status,
      payments: invPayments,
    };
  }

  private applyStockDelta(
    state: StoredState,
    items: ComputedInvoiceItem[],
    direction: -1 | 1,
  ): void {
    const ts = nowIso();
    for (const item of items) {
      if (!item.productId) continue;
      const prod = state.products.find((p) => p.id === item.productId);
      if (!prod || prod.stockQty === null || prod.stockQty === undefined) continue;
      prod.stockQty = Math.max(0, round2(prod.stockQty + direction * item.quantity));
      prod.updatedAt = ts;
    }
  }

  public async seedSampleData(): Promise<void> {
    const state = await this.ensureState();
    const today = todayDate();
    const d1 = addDays(today, -12);
    const d2 = addDays(today, -5);
    const d3 = addDays(today, -2);

    const p1 = await this.createProduct({
      name: 'Wireless Barcode Scanner Pro',
      sku: 'TECH-101',
      hsnCode: '8471',
      category: 'Electronics',
      unit: 'pcs',
      unitPrice: 3450,
      defaultDiscountType: 'percent',
      defaultDiscountValue: 5,
      gstRate: 18,
      taxInclusive: false,
      stockQty: 24,
      lowStockThreshold: 5,
      description: '2.4GHz + Bluetooth handheld laser scanner with charging cradle.',
    });

    const p2 = await this.createProduct({
      name: 'Thermal Receipt Printer 80mm',
      sku: 'TECH-204',
      hsnCode: '8443',
      category: 'Electronics',
      unit: 'pcs',
      unitPrice: 6800,
      defaultDiscountType: 'flat',
      defaultDiscountValue: 300,
      gstRate: 18,
      taxInclusive: false,
      stockQty: 9,
      lowStockThreshold: 4,
      description: 'High-speed auto-cutter POS thermal printer (USB + LAN).',
    });

    const p3 = await this.createProduct({
      name: 'Thermal Paper Rolls (Pack of 20)',
      sku: 'SUP-019',
      hsnCode: '4811',
      category: 'Consumables',
      unit: 'pack',
      unitPrice: 950,
      defaultDiscountType: 'percent',
      defaultDiscountValue: 0,
      gstRate: 12,
      taxInclusive: false,
      stockQty: 4,
      lowStockThreshold: 6,
      description: '80mm x 80mm BPA-free thermal receipt rolls.',
    });

    const p4 = await this.createProduct({
      name: 'POS Counter Setup & Configuration',
      sku: 'SRV-001',
      hsnCode: '9983',
      category: 'Services',
      unit: 'hrs',
      unitPrice: 1200,
      defaultDiscountType: 'percent',
      defaultDiscountValue: 0,
      gstRate: 18,
      taxInclusive: false,
      stockQty: null,
      lowStockThreshold: 0,
      description: 'On-site software installation, GST template setup & staff training.',
    });

    const c1 = await this.createCustomer({
      name: 'Rohan Sharma',
      company: 'FreshMart Superstore',
      phone: '+91 98112 33490',
      email: 'accounts@freshmart.in',
      address: '14 Link Road, Indiranagar, Bengaluru - 560038',
      gstin: '29AABCF1234M1Z5',
      stateName: 'Karnataka (29)',
      notes: 'Preferred UPI or NEFT settlement.',
    });

    const c2 = await this.createCustomer({
      name: 'Meera Nair',
      company: 'GreenLeaf Pharmacy',
      phone: '+91 99450 88210',
      email: 'meera@greenleafpharma.co.in',
      address: '72 Station Road, Ernakulam, Kochi - 682011',
      gstin: '32AAACG8891K1Z2',
      stateName: 'Kerala (32)',
      notes: 'Monthly recurring paper roll buyer.',
    });

    const c3 = await this.createCustomer({
      name: 'Arjun Patel',
      company: 'Urban Brew Cafe',
      phone: '+91 97250 19822',
      email: 'arjun@urbanbrew.in',
      address: 'Shop 9, CG Road, Ahmedabad - 380009',
      gstin: '',
      stateName: 'Gujarat (24)',
      notes: 'Walk-in retail customer.',
    });

    await this.createInvoice({
      invoiceNumber: 'INV-1001',
      customerId: c1.id,
      customerName: c1.name,
      customerCompany: c1.company,
      customerPhone: c1.phone,
      customerEmail: c1.email,
      customerAddress: c1.address,
      customerGstin: c1.gstin,
      customerState: c1.stateName,
      placeOfSupply: c1.stateName,
      reverseCharge: false,
      copyLabel: 'Original for Recipient',
      issueDate: d1,
      dueDate: addDays(d1, 15),
      taxMode: 'cgst_sgst',
      items: [
        {
          id: makeId(),
          productId: p1.id,
          productName: p1.name,
          sku: p1.sku,
          hsnCode: p1.hsnCode,
          unit: p1.unit,
          quantity: 2,
          unitPrice: p1.unitPrice,
          discountType: 'percent',
          discountValue: 5,
          gstRate: p1.gstRate,
          taxInclusive: false,
        },
        {
          id: makeId(),
          productId: p2.id,
          productName: p2.name,
          sku: p2.sku,
          hsnCode: p2.hsnCode,
          unit: p2.unit,
          quantity: 1,
          unitPrice: p2.unitPrice,
          discountType: 'flat',
          discountValue: 300,
          gstRate: p2.gstRate,
          taxInclusive: false,
        },
      ],
      extraDiscountType: 'flat',
      extraDiscountValue: 0,
      extraDiscountBeforeTax: false,
      shippingCharge: 0,
      roundOffEnabled: true,
      notes: 'Delivered to Indiranagar branch.',
      terms: state.settings.defaultTerms,
      adjustStock: true,
      initialPayment: {
        amount: 8000,
        paymentDate: d1,
        method: 'UPI',
        reference: 'UPI-4291087712',
      },
    });

    const inv2 = await this.createInvoice({
      invoiceNumber: 'INV-1002',
      customerId: c2.id,
      customerName: c2.name,
      customerCompany: c2.company,
      customerPhone: c2.phone,
      customerEmail: c2.email,
      customerAddress: c2.address,
      customerGstin: c2.gstin,
      customerState: c2.stateName,
      placeOfSupply: c2.stateName,
      reverseCharge: false,
      copyLabel: 'Original for Recipient',
      issueDate: d2,
      dueDate: addDays(d2, 10),
      taxMode: 'igst',
      items: [
        {
          id: makeId(),
          productId: p3.id,
          productName: p3.name,
          sku: p3.sku,
          hsnCode: p3.hsnCode,
          unit: p3.unit,
          quantity: 4,
          unitPrice: p3.unitPrice,
          discountType: 'percent',
          discountValue: 5,
          gstRate: p3.gstRate,
          taxInclusive: false,
        },
        {
          id: makeId(),
          productId: p4.id,
          productName: p4.name,
          sku: p4.sku,
          hsnCode: p4.hsnCode,
          unit: p4.unit,
          quantity: 2,
          unitPrice: p4.unitPrice,
          discountType: 'percent',
          discountValue: 0,
          gstRate: p4.gstRate,
          taxInclusive: false,
        },
      ],
      extraDiscountType: 'flat',
      extraDiscountValue: 150,
      extraDiscountBeforeTax: false,
      shippingCharge: 150,
      roundOffEnabled: true,
      notes: 'Inter-state dispatch via BlueDart.',
      terms: state.settings.defaultTerms,
      adjustStock: true,
      initialPayment: null,
    });
    await this.addInvoicePayment(inv2.id, {
      amount: inv2.grandTotal,
      paymentDate: d2,
      method: 'Bank Transfer',
      reference: 'NEFT-901283',
    });

    await this.createInvoice({
      invoiceNumber: 'INV-1003',
      customerId: c3.id,
      customerName: c3.name,
      customerCompany: c3.company,
      customerPhone: c3.phone,
      customerEmail: c3.email,
      customerAddress: c3.address,
      customerGstin: c3.gstin,
      customerState: c3.stateName,
      placeOfSupply: c3.stateName,
      reverseCharge: false,
      copyLabel: 'Original for Recipient',
      issueDate: d3,
      dueDate: addDays(d3, 7),
      taxMode: 'cgst_sgst',
      items: [
        {
          id: makeId(),
          productId: p1.id,
          productName: p1.name,
          sku: p1.sku,
          hsnCode: p1.hsnCode,
          unit: p1.unit,
          quantity: 1,
          unitPrice: p1.unitPrice,
          discountType: 'percent',
          discountValue: 0,
          gstRate: p1.gstRate,
          taxInclusive: false,
        },
        {
          id: makeId(),
          productId: p3.id,
          productName: p3.name,
          sku: p3.sku,
          hsnCode: p3.hsnCode,
          unit: p3.unit,
          quantity: 2,
          unitPrice: p3.unitPrice,
          discountType: 'flat',
          discountValue: 100,
          gstRate: p3.gstRate,
          taxInclusive: false,
        },
      ],
      extraDiscountType: 'percent',
      extraDiscountValue: 2,
      extraDiscountBeforeTax: false,
      shippingCharge: 0,
      roundOffEnabled: true,
      notes: 'Counter pickup pending settlement.',
      terms: state.settings.defaultTerms,
      adjustStock: true,
      initialPayment: null,
    });
  }

  public async clearAllData(): Promise<void> {
    const state = await this.ensureState();
    state.products = [];
    state.customers = [];
    state.invoices = [];
    state.payments = [];
    await this.save();
  }

  public async resetDemoData(): Promise<void> {
    await this.clearAllData();
    await this.seedSampleData();
  }

  public async importBackup(backup: BackupPayload): Promise<void> {
    const state = await this.ensureState();
    if (backup.settings) {
      state.settings = { ...LOCAL_DEFAULT_SETTINGS, ...backup.settings };
    }
    state.products = Array.isArray(backup.products) ? backup.products : [];
    state.customers = Array.isArray(backup.customers)
      ? backup.customers.map((c) => ({
          ...c,
          stateName: c.stateName ?? '',
        }))
      : [];

    const importedInvoices: StoredInvoiceRecord[] = [];
    const importedPayments: Payment[] = [];
    if (Array.isArray(backup.invoices)) {
      for (const inv of backup.invoices) {
        const { paidAmount: _p, balanceDue: _b, status: _s, payments, ...rest } = inv;
        importedInvoices.push({
          ...rest,
          customerState: rest.customerState ?? '',
          placeOfSupply: rest.placeOfSupply ?? '',
          reverseCharge: Boolean(rest.reverseCharge),
          copyLabel: rest.copyLabel || 'Original for Recipient',
        });
        if (Array.isArray(payments)) {
          for (const p of payments) {
            importedPayments.push(p);
          }
        }
      }
    }
    state.invoices = importedInvoices;
    state.payments = importedPayments;
    await this.save();
  }

  public async getSettings(): Promise<BusinessSettings> {
    const state = await this.ensureState();
    return { ...state.settings };
  }

  public async updateSettings(patch: Partial<BusinessSettings>): Promise<BusinessSettings> {
    const state = await this.ensureState();
    state.settings = { ...state.settings, ...patch };
    await this.save();
    return { ...state.settings };
  }

  public async listProducts(): Promise<Product[]> {
    const state = await this.ensureState();
    return [...state.products].sort(
      (a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.name.localeCompare(b.name),
    );
  }

  public async createProduct(
    input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<Product> {
    const state = await this.ensureState();
    const name = String(input.name ?? '').trim();
    if (!name) throw new Error('Product name is required');

    const ts = nowIso();
    const prod: Product = {
      id: makeId(),
      name,
      sku: String(input.sku ?? '').trim(),
      hsnCode: String(input.hsnCode ?? '').trim(),
      category: String(input.category ?? 'General').trim() || 'General',
      unit: String(input.unit ?? 'pcs').trim() || 'pcs',
      unitPrice: round2(Math.max(0, Number(input.unitPrice) || 0)),
      defaultDiscountType: input.defaultDiscountType === 'flat' ? 'flat' : 'percent',
      defaultDiscountValue: Math.max(0, Number(input.defaultDiscountValue) || 0),
      gstRate: Math.max(0, Number(input.gstRate) || 0),
      taxInclusive: Boolean(input.taxInclusive),
      stockQty:
        input.stockQty === null || input.stockQty === undefined || String(input.stockQty) === ''
          ? null
          : Math.max(0, Number(input.stockQty) || 0),
      lowStockThreshold: Math.max(0, Number(input.lowStockThreshold) || 0),
      description: String(input.description ?? '').trim(),
      createdAt: ts,
      updatedAt: ts,
    };
    state.products.push(prod);
    await this.save();
    return prod;
  }

  public async updateProduct(
    id: string,
    patch: Partial<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>,
  ): Promise<Product> {
    const state = await this.ensureState();
    const idx = state.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Product not found');
    const merged = { ...state.products[idx], ...patch };
    const name = String(merged.name ?? '').trim();
    if (!name) throw new Error('Product name is required');

    const updated: Product = {
      ...merged,
      name,
      sku: String(merged.sku ?? '').trim(),
      hsnCode: String(merged.hsnCode ?? '').trim(),
      category: String(merged.category ?? 'General').trim() || 'General',
      unit: String(merged.unit ?? 'pcs').trim() || 'pcs',
      unitPrice: round2(Math.max(0, Number(merged.unitPrice) || 0)),
      defaultDiscountType: merged.defaultDiscountType === 'flat' ? 'flat' : 'percent',
      defaultDiscountValue: Math.max(0, Number(merged.defaultDiscountValue) || 0),
      gstRate: Math.max(0, Number(merged.gstRate) || 0),
      taxInclusive: Boolean(merged.taxInclusive),
      stockQty:
        merged.stockQty === null || merged.stockQty === undefined
          ? null
          : Math.max(0, Number(merged.stockQty) || 0),
      lowStockThreshold: Math.max(0, Number(merged.lowStockThreshold) || 0),
      description: String(merged.description ?? '').trim(),
      updatedAt: nowIso(),
    };
    state.products[idx] = updated;
    await this.save();
    return updated;
  }

  public async deleteProduct(id: string): Promise<void> {
    const state = await this.ensureState();
    state.products = state.products.filter((p) => p.id !== id);
    await this.save();
  }

  public async listCustomers(): Promise<CustomerWithStats[]> {
    const state = await this.ensureState();
    const hydratedInvoices = state.invoices.map((inv) =>
      this.hydrateInvoice(inv, state.payments),
    );

    return [...state.customers]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((cust) => {
        const custInvs = hydratedInvoices.filter((i) => i.customerId === cust.id);
        const totalBilled = round2(custInvs.reduce((s, i) => s + i.grandTotal, 0));
        const totalPaid = round2(custInvs.reduce((s, i) => s + i.paidAmount, 0));
        const balanceDue = round2(Math.max(0, totalBilled - totalPaid));
        return {
          ...cust,
          invoiceCount: custInvs.length,
          totalBilled,
          totalPaid,
          balanceDue,
        };
      });
  }

  public async createCustomer(
    input: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<CustomerWithStats> {
    const state = await this.ensureState();
    const name = String(input.name ?? '').trim();
    if (!name) throw new Error('Customer name is required');
    const ts = nowIso();
    const cust: Customer = {
      id: makeId(),
      name,
      company: String(input.company ?? '').trim(),
      phone: String(input.phone ?? '').trim(),
      email: String(input.email ?? '').trim(),
      address: String(input.address ?? '').trim(),
      gstin: String(input.gstin ?? '').trim().toUpperCase(),
      stateName: String(input.stateName ?? '').trim(),
      notes: String(input.notes ?? '').trim(),
      createdAt: ts,
      updatedAt: ts,
    };
    state.customers.push(cust);
    await this.save();
    return {
      ...cust,
      invoiceCount: 0,
      totalBilled: 0,
      totalPaid: 0,
      balanceDue: 0,
    };
  }

  public async updateCustomer(
    id: string,
    patch: Partial<Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>>,
  ): Promise<CustomerWithStats> {
    const state = await this.ensureState();
    const idx = state.customers.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Customer not found');
    const merged = { ...state.customers[idx], ...patch };
    const name = String(merged.name ?? '').trim();
    if (!name) throw new Error('Customer name is required');

    state.customers[idx] = {
      ...merged,
      name,
      company: String(merged.company ?? '').trim(),
      phone: String(merged.phone ?? '').trim(),
      email: String(merged.email ?? '').trim(),
      address: String(merged.address ?? '').trim(),
      gstin: String(merged.gstin ?? '').trim().toUpperCase(),
      stateName: String(merged.stateName ?? '').trim(),
      notes: String(merged.notes ?? '').trim(),
      updatedAt: nowIso(),
    };
    await this.save();
    const all = await this.listCustomers();
    return all.find((c) => c.id === id)!;
  }

  public async deleteCustomer(id: string): Promise<void> {
    const state = await this.ensureState();
    state.customers = state.customers.filter((c) => c.id !== id);
    for (const inv of state.invoices) {
      if (inv.customerId === id) inv.customerId = null;
    }
    for (const pay of state.payments) {
      if (pay.customerId === id) pay.customerId = null;
    }
    await this.save();
  }

  public async getNextInvoiceNumber(): Promise<string> {
    const state = await this.ensureState();
    const prefix = state.settings.invoicePrefix || 'INV-';
    let maxNum = 1000;
    for (const inv of state.invoices) {
      const m = inv.invoiceNumber.match(/(\d+)$/);
      if (m) {
        const val = parseInt(m[1], 10);
        if (val > maxNum) maxNum = val;
      }
    }
    return `${prefix}${maxNum + 1}`;
  }

  public async listInvoices(customerId?: string): Promise<Invoice[]> {
    const state = await this.ensureState();
    const filtered = customerId
      ? state.invoices.filter((i) => i.customerId === customerId)
      : state.invoices;

    return filtered
      .map((inv) => this.hydrateInvoice(inv, state.payments))
      .sort(
        (a, b) =>
          b.issueDate.localeCompare(a.issueDate) || b.createdAt.localeCompare(a.createdAt),
      );
  }

  public async getInvoice(id: string): Promise<Invoice> {
    const state = await this.ensureState();
    const found = state.invoices.find((i) => i.id === id);
    if (!found) throw new Error('Invoice not found');
    return this.hydrateInvoice(found, state.payments);
  }

  public async createInvoice(payload: InvoiceCreatePayload): Promise<Invoice> {
    const state = await this.ensureState();
    if (!payload.customerName || !String(payload.customerName).trim()) {
      throw new Error('Customer name is required');
    }
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      throw new Error('At least one line item is required');
    }

    const invoiceNumber =
      payload.invoiceNumber && payload.invoiceNumber.trim()
        ? payload.invoiceNumber.trim()
        : await this.getNextInvoiceNumber();

    if (state.invoices.some((i) => i.invoiceNumber === invoiceNumber)) {
      throw new Error(`Invoice number "${invoiceNumber}" already exists`);
    }

    const totals = computeInvoiceTotals({
      items: payload.items,
      taxMode: payload.taxMode === 'igst' ? 'igst' : 'cgst_sgst',
      extraDiscountType: payload.extraDiscountType === 'percent' ? 'percent' : 'flat',
      extraDiscountValue: Number(payload.extraDiscountValue) || 0,
      extraDiscountBeforeTax: Boolean(payload.extraDiscountBeforeTax),
      shippingCharge: Number(payload.shippingCharge) || 0,
      roundOffEnabled: Boolean(payload.roundOffEnabled),
    });

    if (payload.initialPayment && Number(payload.initialPayment.amount) > 0) {
      const payAmt = round2(Number(payload.initialPayment.amount));
      if (payAmt > totals.grandTotal + 0.01) {
        throw new Error('Initial payment cannot exceed invoice grand total');
      }
    }

    const id = makeId();
    const ts = nowIso();
    const adjustStock = payload.adjustStock !== false;
    const customerId = payload.customerId || null;

    const record: StoredInvoiceRecord = {
      id,
      invoiceNumber,
      customerId,
      customerName: String(payload.customerName).trim(),
      customerCompany: String(payload.customerCompany ?? '').trim(),
      customerPhone: String(payload.customerPhone ?? '').trim(),
      customerEmail: String(payload.customerEmail ?? '').trim(),
      customerAddress: String(payload.customerAddress ?? '').trim(),
      customerGstin: String(payload.customerGstin ?? '').trim().toUpperCase(),
      customerState: String(payload.customerState ?? '').trim(),
      placeOfSupply: String(payload.placeOfSupply ?? payload.customerState ?? '').trim(),
      reverseCharge: Boolean(payload.reverseCharge),
      copyLabel:
        String(payload.copyLabel ?? 'Original for Recipient').trim() ||
        'Original for Recipient',
      issueDate: payload.issueDate || todayDate(),
      dueDate: payload.dueDate || payload.issueDate || todayDate(),
      taxMode: payload.taxMode === 'igst' ? 'igst' : 'cgst_sgst',
      items: totals.items,
      extraDiscountType: payload.extraDiscountType === 'percent' ? 'percent' : 'flat',
      extraDiscountValue: Math.max(0, Number(payload.extraDiscountValue) || 0),
      extraDiscountBeforeTax: Boolean(payload.extraDiscountBeforeTax),
      shippingCharge: totals.shippingCharge,
      roundOffEnabled: Boolean(payload.roundOffEnabled),
      itemsGrossTotal: totals.itemsGrossTotal,
      itemsDiscountTotal: totals.itemsDiscountTotal,
      itemsTaxableTotal: totals.itemsTaxableTotal,
      extraDiscountAmount: totals.extraDiscountAmount,
      taxableSubtotal: totals.taxableSubtotal,
      cgstTotal: totals.cgstTotal,
      sgstTotal: totals.sgstTotal,
      igstTotal: totals.igstTotal,
      totalGst: totals.totalGst,
      roundOff: totals.roundOff,
      grandTotal: totals.grandTotal,
      notes: String(payload.notes ?? '').trim(),
      terms: String(payload.terms ?? '').trim(),
      adjustStock,
      createdAt: ts,
      updatedAt: ts,
    };

    state.invoices.push(record);
    if (adjustStock) {
      this.applyStockDelta(state, totals.items, -1);
    }

    if (payload.initialPayment && Number(payload.initialPayment.amount) > 0) {
      state.payments.push({
        id: makeId(),
        invoiceId: id,
        customerId,
        amount: round2(Number(payload.initialPayment.amount)),
        paymentDate: payload.initialPayment.paymentDate || record.issueDate,
        method: payload.initialPayment.method || 'Cash',
        reference: String(payload.initialPayment.reference ?? '').trim(),
        createdAt: ts,
      });
    }

    await this.save();
    return this.hydrateInvoice(record, state.payments);
  }

  public async updateInvoice(id: string, payload: InvoiceCreatePayload): Promise<Invoice> {
    const state = await this.ensureState();
    const idx = state.invoices.findIndex((i) => i.id === id);
    if (idx === -1) throw new Error('Invoice not found');
    const existing = state.invoices[idx];

    if (!payload.customerName || !String(payload.customerName).trim()) {
      throw new Error('Customer name is required');
    }
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      throw new Error('At least one line item is required');
    }

    const invoiceNumber =
      payload.invoiceNumber && payload.invoiceNumber.trim()
        ? payload.invoiceNumber.trim()
        : existing.invoiceNumber;

    if (state.invoices.some((i) => i.invoiceNumber === invoiceNumber && i.id !== id)) {
      throw new Error(`Invoice number "${invoiceNumber}" already exists`);
    }

    const totals = computeInvoiceTotals({
      items: payload.items,
      taxMode: payload.taxMode === 'igst' ? 'igst' : 'cgst_sgst',
      extraDiscountType: payload.extraDiscountType === 'percent' ? 'percent' : 'flat',
      extraDiscountValue: Number(payload.extraDiscountValue) || 0,
      extraDiscountBeforeTax: Boolean(payload.extraDiscountBeforeTax),
      shippingCharge: Number(payload.shippingCharge) || 0,
      roundOffEnabled: Boolean(payload.roundOffEnabled),
    });

    if (existing.adjustStock) {
      this.applyStockDelta(state, existing.items, 1);
    }

    const adjustStock = payload.adjustStock !== false;
    const customerId = payload.customerId || null;

    const updated: StoredInvoiceRecord = {
      ...existing,
      invoiceNumber,
      customerId,
      customerName: String(payload.customerName).trim(),
      customerCompany: String(payload.customerCompany ?? '').trim(),
      customerPhone: String(payload.customerPhone ?? '').trim(),
      customerEmail: String(payload.customerEmail ?? '').trim(),
      customerAddress: String(payload.customerAddress ?? '').trim(),
      customerGstin: String(payload.customerGstin ?? '').trim().toUpperCase(),
      customerState: String(payload.customerState ?? '').trim(),
      placeOfSupply: String(payload.placeOfSupply ?? payload.customerState ?? '').trim(),
      reverseCharge: Boolean(payload.reverseCharge),
      copyLabel:
        String(payload.copyLabel ?? existing.copyLabel ?? 'Original for Recipient').trim() ||
        'Original for Recipient',
      issueDate: payload.issueDate || existing.issueDate,
      dueDate: payload.dueDate || existing.dueDate,
      taxMode: payload.taxMode === 'igst' ? 'igst' : 'cgst_sgst',
      items: totals.items,
      extraDiscountType: payload.extraDiscountType === 'percent' ? 'percent' : 'flat',
      extraDiscountValue: Math.max(0, Number(payload.extraDiscountValue) || 0),
      extraDiscountBeforeTax: Boolean(payload.extraDiscountBeforeTax),
      shippingCharge: totals.shippingCharge,
      roundOffEnabled: Boolean(payload.roundOffEnabled),
      itemsGrossTotal: totals.itemsGrossTotal,
      itemsDiscountTotal: totals.itemsDiscountTotal,
      itemsTaxableTotal: totals.itemsTaxableTotal,
      extraDiscountAmount: totals.extraDiscountAmount,
      taxableSubtotal: totals.taxableSubtotal,
      cgstTotal: totals.cgstTotal,
      sgstTotal: totals.sgstTotal,
      igstTotal: totals.igstTotal,
      totalGst: totals.totalGst,
      roundOff: totals.roundOff,
      grandTotal: totals.grandTotal,
      notes: String(payload.notes ?? '').trim(),
      terms: String(payload.terms ?? '').trim(),
      adjustStock,
      updatedAt: nowIso(),
    };

    state.invoices[idx] = updated;
    for (const p of state.payments) {
      if (p.invoiceId === id) p.customerId = customerId;
    }
    if (adjustStock) {
      this.applyStockDelta(state, totals.items, -1);
    }

    await this.save();
    return this.hydrateInvoice(updated, state.payments);
  }

  public async deleteInvoice(id: string): Promise<void> {
    const state = await this.ensureState();
    const existing = state.invoices.find((i) => i.id === id);
    if (!existing) return;
    if (existing.adjustStock) {
      this.applyStockDelta(state, existing.items, 1);
    }
    state.invoices = state.invoices.filter((i) => i.id !== id);
    state.payments = state.payments.filter((p) => p.invoiceId !== id);
    await this.save();
  }

  public async addInvoicePayment(
    invoiceId: string,
    input: {
      amount: number;
      paymentDate: string;
      method: PaymentMethod;
      reference?: string;
    },
  ): Promise<Invoice> {
    const state = await this.ensureState();
    const inv = state.invoices.find((i) => i.id === invoiceId);
    if (!inv) throw new Error('Invoice not found');
    const hydrated = this.hydrateInvoice(inv, state.payments);

    const amount = round2(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Payment amount must be greater than zero');
    }
    if (amount > hydrated.balanceDue + 0.01) {
      throw new Error(
        `Payment amount (${amount.toFixed(2)}) exceeds remaining balance due (${hydrated.balanceDue.toFixed(2)})`,
      );
    }

    const clamped = round2(Math.min(amount, hydrated.balanceDue));
    state.payments.push({
      id: makeId(),
      invoiceId,
      customerId: inv.customerId,
      amount: clamped,
      paymentDate: input.paymentDate || todayDate(),
      method: input.method || 'Cash',
      reference: String(input.reference ?? '').trim(),
      createdAt: nowIso(),
    });
    await this.save();
    return this.hydrateInvoice(inv, state.payments);
  }

  public async deletePayment(
    paymentId: string,
  ): Promise<{ ok: boolean; invoice: Invoice | null }> {
    const state = await this.ensureState();
    const target = state.payments.find((p) => p.id === paymentId);
    if (!target) return { ok: false, invoice: null };
    state.payments = state.payments.filter((p) => p.id !== paymentId);
    await this.save();
    const inv = state.invoices.find((i) => i.id === target.invoiceId);
    return {
      ok: true,
      invoice: inv ? this.hydrateInvoice(inv, state.payments) : null,
    };
  }

  public async addCustomerPayment(
    customerId: string,
    input: {
      amount: number;
      paymentDate: string;
      method: PaymentMethod;
      reference?: string;
      invoiceId?: string;
    },
  ): Promise<{ appliedPayments: Payment[]; updatedInvoices: Invoice[] }> {
    const state = await this.ensureState();
    const customer = state.customers.find((c) => c.id === customerId);
    if (!customer) throw new Error('Customer not found');

    const totalPayment = round2(Number(input.amount));
    if (!Number.isFinite(totalPayment) || totalPayment <= 0) {
      throw new Error('Payment amount must be greater than zero');
    }

    if (input.invoiceId) {
      const updated = await this.addInvoicePayment(input.invoiceId, {
        amount: totalPayment,
        paymentDate: input.paymentDate,
        method: input.method,
        reference: input.reference,
      });
      return {
        appliedPayments: updated.payments.slice(0, 1),
        updatedInvoices: [updated],
      };
    }

    const openInvoices = (await this.listInvoices(customerId))
      .filter((inv) => inv.balanceDue > 0.009)
      .sort(
        (a, b) =>
          a.issueDate.localeCompare(b.issueDate) || a.createdAt.localeCompare(b.createdAt),
      );

    const totalOpen = round2(openInvoices.reduce((s, i) => s + i.balanceDue, 0));
    if (openInvoices.length === 0) {
      throw new Error('This customer has no pending invoice balances');
    }
    if (totalPayment > totalOpen + 0.01) {
      throw new Error(
        `Payment (${totalPayment.toFixed(2)}) exceeds customer's total pending balance (${totalOpen.toFixed(2)})`,
      );
    }

    let remaining = totalPayment;
    const applied: Payment[] = [];
    const touchedIds: string[] = [];
    const ts = nowIso();
    const payDate = input.paymentDate || todayDate();

    for (const inv of openInvoices) {
      if (remaining <= 0.009) break;
      const take = round2(Math.min(inv.balanceDue, remaining));
      if (take <= 0) continue;
      const payment: Payment = {
        id: makeId(),
        invoiceId: inv.id,
        customerId,
        amount: take,
        paymentDate: payDate,
        method: input.method || 'Cash',
        reference: String(input.reference ?? '').trim(),
        createdAt: ts,
      };
      state.payments.push(payment);
      applied.push(payment);
      touchedIds.push(inv.id);
      remaining = round2(remaining - take);
    }

    await this.save();
    const updatedInvoices = touchedIds.map((iid) => {
      const rec = state.invoices.find((i) => i.id === iid)!;
      return this.hydrateInvoice(rec, state.payments);
    });

    return { appliedPayments: applied, updatedInvoices };
  }

  public async getDashboard(): Promise<DashboardSummary> {
    const state = await this.ensureState();
    const invoices = await this.listInvoices();
    const today = todayDate();

    const lowStockProducts = state.products.filter(
      (p) => p.stockQty !== null && p.stockQty <= p.lowStockThreshold,
    ).length;

    const totalBilled = round2(invoices.reduce((s, i) => s + i.grandTotal, 0));
    const totalCollected = round2(invoices.reduce((s, i) => s + i.paidAmount, 0));
    const totalOutstanding = round2(invoices.reduce((s, i) => s + i.balanceDue, 0));

    const overdueInvoices = invoices.filter(
      (i) => i.balanceDue > 0.009 && i.dueDate < today,
    );
    const overdueAmount = round2(overdueInvoices.reduce((s, i) => s + i.balanceDue, 0));

    const recentPayments = [...state.payments]
      .sort(
        (a, b) =>
          b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt),
      )
      .slice(0, 8)
      .map((p) => {
        const inv = state.invoices.find((i) => i.id === p.invoiceId);
        return {
          ...p,
          invoiceNumber: inv?.invoiceNumber ?? '',
          customerName: inv?.customerName ?? '',
        };
      });

    return {
      totalProducts: state.products.length,
      lowStockProducts,
      totalCustomers: state.customers.length,
      totalInvoices: invoices.length,
      totalBilled,
      totalCollected,
      totalOutstanding,
      overdueCount: overdueInvoices.length,
      overdueAmount,
      recentInvoices: invoices.slice(0, 6),
      recentPayments,
    };
  }
}

export const localStore = new LocalLedgerStore();
