import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  computeInvoiceStatus,
  computeInvoiceTotals,
  round2,
} from '../src/shared/calculations.ts';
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
} from '../src/shared/types.ts';

export const DEFAULT_SETTINGS: BusinessSettings = {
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

export class LedgerDatabase {
  public db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.migrate();
    this.seedIfFresh();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        sku TEXT NOT NULL DEFAULT '',
        hsn_code TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'General',
        unit TEXT NOT NULL DEFAULT 'pcs',
        unit_price REAL NOT NULL DEFAULT 0,
        default_discount_type TEXT NOT NULL DEFAULT 'percent',
        default_discount_value REAL NOT NULL DEFAULT 0,
        gst_rate REAL NOT NULL DEFAULT 18,
        tax_inclusive INTEGER NOT NULL DEFAULT 0,
        stock_qty REAL,
        low_stock_threshold REAL NOT NULL DEFAULT 5,
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        company TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        gstin TEXT NOT NULL DEFAULT '',
        state_name TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        invoice_number TEXT NOT NULL UNIQUE,
        customer_id TEXT,
        customer_name TEXT NOT NULL,
        customer_company TEXT NOT NULL DEFAULT '',
        customer_phone TEXT NOT NULL DEFAULT '',
        customer_email TEXT NOT NULL DEFAULT '',
        customer_address TEXT NOT NULL DEFAULT '',
        customer_gstin TEXT NOT NULL DEFAULT '',
        customer_state TEXT NOT NULL DEFAULT '',
        place_of_supply TEXT NOT NULL DEFAULT '',
        reverse_charge INTEGER NOT NULL DEFAULT 0,
        copy_label TEXT NOT NULL DEFAULT 'Original for Recipient',
        issue_date TEXT NOT NULL,
        due_date TEXT NOT NULL,
        tax_mode TEXT NOT NULL DEFAULT 'cgst_sgst',
        items_json TEXT NOT NULL,
        extra_discount_type TEXT NOT NULL DEFAULT 'flat',
        extra_discount_value REAL NOT NULL DEFAULT 0,
        extra_discount_before_tax INTEGER NOT NULL DEFAULT 0,
        shipping_charge REAL NOT NULL DEFAULT 0,
        round_off_enabled INTEGER NOT NULL DEFAULT 0,
        items_gross_total REAL NOT NULL DEFAULT 0,
        items_discount_total REAL NOT NULL DEFAULT 0,
        items_taxable_total REAL NOT NULL DEFAULT 0,
        extra_discount_amount REAL NOT NULL DEFAULT 0,
        taxable_subtotal REAL NOT NULL DEFAULT 0,
        cgst_total REAL NOT NULL DEFAULT 0,
        sgst_total REAL NOT NULL DEFAULT 0,
        igst_total REAL NOT NULL DEFAULT 0,
        total_gst REAL NOT NULL DEFAULT 0,
        round_off REAL NOT NULL DEFAULT 0,
        grand_total REAL NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        terms TEXT NOT NULL DEFAULT '',
        adjust_stock INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        invoice_id TEXT NOT NULL,
        customer_id TEXT,
        amount REAL NOT NULL,
        payment_date TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT 'Cash',
        reference TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
      );
    `);

    this.ensureColumn('customers', 'state_name', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('invoices', 'customer_state', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('invoices', 'place_of_supply', "TEXT NOT NULL DEFAULT ''");
    this.ensureColumn('invoices', 'reverse_charge', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('invoices', 'copy_label', "TEXT NOT NULL DEFAULT 'Original for Recipient'");
  }

  private ensureColumn(table: string, column: string, definition: string): void {
    const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  private seedIfFresh(): void {
    const initialized = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('initialized') as { value: string } | undefined;

    if (initialized) return;

    this.setSettings(DEFAULT_SETTINGS);
    this.seedSampleData();
    this.db
      .prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
      .run('initialized', '1');
  }

  public seedSampleData(): void {
    const today = todayDate();
    const d1 = addDays(today, -12);
    const d2 = addDays(today, -5);
    const d3 = addDays(today, -2);

    const p1 = this.createProduct({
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

    const p2 = this.createProduct({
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

    const p3 = this.createProduct({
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

    const p4 = this.createProduct({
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

    const c1 = this.createCustomer({
      name: 'Rohan Sharma',
      company: 'FreshMart Superstore',
      phone: '+91 98112 33490',
      email: 'accounts@freshmart.in',
      address: '14 Link Road, Indiranagar, Bengaluru - 560038',
      gstin: '29AABCF1234M1Z5',
      stateName: 'Karnataka (29)',
      notes: 'Preferred UPI or NEFT settlement.',
    });

    const c2 = this.createCustomer({
      name: 'Meera Nair',
      company: 'GreenLeaf Pharmacy',
      phone: '+91 99450 88210',
      email: 'meera@greenleafpharma.co.in',
      address: '72 Station Road, Ernakulam, Kochi - 682011',
      gstin: '32AAACG8891K1Z2',
      stateName: 'Kerala (32)',
      notes: 'Monthly recurring paper roll buyer.',
    });

    const c3 = this.createCustomer({
      name: 'Arjun Patel',
      company: 'Urban Brew Cafe',
      phone: '+91 97250 19822',
      email: 'arjun@urbanbrew.in',
      address: 'Shop 9, CG Road, Ahmedabad - 380009',
      gstin: '',
      stateName: 'Gujarat (24)',
      notes: 'Walk-in retail customer.',
    });

    this.createInvoice({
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
          id: crypto.randomUUID(),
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
          id: crypto.randomUUID(),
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
      terms: DEFAULT_SETTINGS.defaultTerms,
      adjustStock: true,
      initialPayment: {
        amount: 8000,
        paymentDate: d1,
        method: 'UPI',
        reference: 'UPI-4291087712',
      },
    });

    const inv2 = this.createInvoice({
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
          id: crypto.randomUUID(),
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
          id: crypto.randomUUID(),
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
      terms: DEFAULT_SETTINGS.defaultTerms,
      adjustStock: true,
      initialPayment: null,
    });
    this.addInvoicePayment(inv2.id, {
      amount: inv2.grandTotal,
      paymentDate: d2,
      method: 'Bank Transfer',
      reference: 'NEFT-901283',
    });

    this.createInvoice({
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
          id: crypto.randomUUID(),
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
          id: crypto.randomUUID(),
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
      terms: DEFAULT_SETTINGS.defaultTerms,
      adjustStock: true,
      initialPayment: null,
    });
  }

  public clearAllData(): void {
    this.db.exec('BEGIN');
    try {
      this.db.exec('DELETE FROM payments; DELETE FROM invoices; DELETE FROM products; DELETE FROM customers;');
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public importBackup(backup: {
    settings?: Partial<BusinessSettings>;
    products?: Product[];
    customers?: Customer[];
    invoices?: Invoice[];
  }): void {
    this.db.exec('BEGIN');
    try {
      this.db.exec(
        'DELETE FROM payments; DELETE FROM invoices; DELETE FROM products; DELETE FROM customers;',
      );

      if (backup.settings) {
        this.setSettings(backup.settings);
      }

      if (Array.isArray(backup.products)) {
        const insProd = this.db.prepare(
          `INSERT INTO products (
            id, name, sku, hsn_code, category, unit, unit_price,
            default_discount_type, default_discount_value, gst_rate, tax_inclusive,
            stock_qty, low_stock_threshold, description, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const p of backup.products) {
          insProd.run(
            p.id || crypto.randomUUID(),
            String(p.name || ''),
            String(p.sku ?? ''),
            String(p.hsnCode ?? ''),
            String(p.category ?? 'General'),
            String(p.unit ?? 'pcs'),
            Number(p.unitPrice ?? 0),
            p.defaultDiscountType === 'flat' ? 'flat' : 'percent',
            Number(p.defaultDiscountValue ?? 0),
            Number(p.gstRate ?? 0),
            p.taxInclusive ? 1 : 0,
            p.stockQty === null || p.stockQty === undefined ? null : Number(p.stockQty),
            Number(p.lowStockThreshold ?? 5),
            String(p.description ?? ''),
            p.createdAt || nowIso(),
            p.updatedAt || nowIso(),
          );
        }
      }

      const custIds = new Set<string>();
      if (Array.isArray(backup.customers)) {
        const insCust = this.db.prepare(
          `INSERT INTO customers (id, name, company, phone, email, address, gstin, state_name, notes, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const c of backup.customers) {
          const cid = c.id || crypto.randomUUID();
          custIds.add(cid);
          insCust.run(
            cid,
            String(c.name || ''),
            String(c.company ?? ''),
            String(c.phone ?? ''),
            String(c.email ?? ''),
            String(c.address ?? ''),
            String(c.gstin ?? ''),
            String(c.stateName ?? ''),
            String(c.notes ?? ''),
            c.createdAt || nowIso(),
            c.updatedAt || nowIso(),
          );
        }
      }

      if (Array.isArray(backup.invoices)) {
        const insInv = this.db.prepare(
          `INSERT INTO invoices (
            id, invoice_number, customer_id, customer_name, customer_company,
            customer_phone, customer_email, customer_address, customer_gstin,
            customer_state, place_of_supply, reverse_charge, copy_label,
            issue_date, due_date, tax_mode, items_json,
            extra_discount_type, extra_discount_value, extra_discount_before_tax,
            shipping_charge, round_off_enabled,
            items_gross_total, items_discount_total, items_taxable_total,
            extra_discount_amount, taxable_subtotal,
            cgst_total, sgst_total, igst_total, total_gst, round_off, grand_total,
            notes, terms, adjust_stock, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        const insPay = this.db.prepare(
          `INSERT INTO payments (id, invoice_id, customer_id, amount, payment_date, method, reference, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        );

        for (const inv of backup.invoices) {
          const iid = inv.id || crypto.randomUUID();
          const cid = inv.customerId && custIds.has(inv.customerId) ? inv.customerId : null;
          insInv.run(
            iid,
            String(inv.invoiceNumber),
            cid,
            String(inv.customerName),
            String(inv.customerCompany ?? ''),
            String(inv.customerPhone ?? ''),
            String(inv.customerEmail ?? ''),
            String(inv.customerAddress ?? ''),
            String(inv.customerGstin ?? ''),
            String(inv.customerState ?? ''),
            String(inv.placeOfSupply ?? ''),
            inv.reverseCharge ? 1 : 0,
            String(inv.copyLabel ?? 'Original for Recipient'),
            String(inv.issueDate || todayDate()),
            String(inv.dueDate || inv.issueDate || todayDate()),
            inv.taxMode === 'igst' ? 'igst' : 'cgst_sgst',
            JSON.stringify(inv.items ?? []),
            inv.extraDiscountType === 'percent' ? 'percent' : 'flat',
            Number(inv.extraDiscountValue ?? 0),
            inv.extraDiscountBeforeTax ? 1 : 0,
            Number(inv.shippingCharge ?? 0),
            inv.roundOffEnabled ? 1 : 0,
            Number(inv.itemsGrossTotal ?? 0),
            Number(inv.itemsDiscountTotal ?? 0),
            Number(inv.itemsTaxableTotal ?? 0),
            Number(inv.extraDiscountAmount ?? 0),
            Number(inv.taxableSubtotal ?? 0),
            Number(inv.cgstTotal ?? 0),
            Number(inv.sgstTotal ?? 0),
            Number(inv.igstTotal ?? 0),
            Number(inv.totalGst ?? 0),
            Number(inv.roundOff ?? 0),
            Number(inv.grandTotal ?? 0),
            String(inv.notes ?? ''),
            String(inv.terms ?? ''),
            inv.adjustStock !== false ? 1 : 0,
            inv.createdAt || nowIso(),
            inv.updatedAt || nowIso(),
          );

          if (Array.isArray(inv.payments)) {
            for (const p of inv.payments) {
              insPay.run(
                p.id || crypto.randomUUID(),
                iid,
                cid,
                Number(p.amount ?? 0),
                String(p.paymentDate || inv.issueDate || todayDate()),
                String(p.method || 'Cash'),
                String(p.reference ?? ''),
                p.createdAt || nowIso(),
              );
            }
          }
        }
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public getSettings(): BusinessSettings {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE key = ?')
      .get('business') as { value: string } | undefined;
    if (!row) return { ...DEFAULT_SETTINGS };
    try {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(row.value) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  public setSettings(partial: Partial<BusinessSettings>): BusinessSettings {
    const merged: BusinessSettings = { ...this.getSettings(), ...partial };
    this.db
      .prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
      .run('business', JSON.stringify(merged));
    return merged;
  }

  private mapProductRow(row: Record<string, unknown>): Product {
    return {
      id: String(row.id),
      name: String(row.name),
      sku: String(row.sku ?? ''),
      hsnCode: String(row.hsn_code ?? ''),
      category: String(row.category ?? 'General'),
      unit: String(row.unit ?? 'pcs'),
      unitPrice: Number(row.unit_price ?? 0),
      defaultDiscountType: row.default_discount_type === 'flat' ? 'flat' : 'percent',
      defaultDiscountValue: Number(row.default_discount_value ?? 0),
      gstRate: Number(row.gst_rate ?? 0),
      taxInclusive: Boolean(row.tax_inclusive),
      stockQty: row.stock_qty === null || row.stock_qty === undefined ? null : Number(row.stock_qty),
      lowStockThreshold: Number(row.low_stock_threshold ?? 5),
      description: String(row.description ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  public listProducts(): Product[] {
    const rows = this.db
      .prepare('SELECT * FROM products ORDER BY updated_at DESC, name ASC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => this.mapProductRow(r));
  }

  public getProduct(id: string): Product | null {
    const row = this.db.prepare('SELECT * FROM products WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapProductRow(row) : null;
  }

  public createProduct(
    input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  ): Product {
    const id = crypto.randomUUID();
    const ts = nowIso();
    const name = String(input.name ?? '').trim();
    if (!name) throw new Error('Product name is required');

    const unitPrice = round2(Math.max(0, Number(input.unitPrice) || 0));
    const gstRate = Math.max(0, Number(input.gstRate) || 0);
    const defaultDiscountValue = Math.max(0, Number(input.defaultDiscountValue) || 0);
    const stockQty =
      input.stockQty === null || input.stockQty === undefined || String(input.stockQty) === ''
        ? null
        : Math.max(0, Number(input.stockQty) || 0);
    const lowStockThreshold = Math.max(0, Number(input.lowStockThreshold) || 0);

    this.db
      .prepare(
        `INSERT INTO products (
          id, name, sku, hsn_code, category, unit, unit_price,
          default_discount_type, default_discount_value, gst_rate, tax_inclusive,
          stock_qty, low_stock_threshold, description, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        name,
        String(input.sku ?? '').trim(),
        String(input.hsnCode ?? '').trim(),
        String(input.category ?? 'General').trim() || 'General',
        String(input.unit ?? 'pcs').trim() || 'pcs',
        unitPrice,
        input.defaultDiscountType === 'flat' ? 'flat' : 'percent',
        defaultDiscountValue,
        gstRate,
        input.taxInclusive ? 1 : 0,
        stockQty,
        lowStockThreshold,
        String(input.description ?? '').trim(),
        ts,
        ts,
      );

    return this.getProduct(id)!;
  }

  public updateProduct(
    id: string,
    patch: Partial<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>,
  ): Product | null {
    const existing = this.getProduct(id);
    if (!existing) return null;

    const merged = { ...existing, ...patch };
    const name = String(merged.name ?? '').trim();
    if (!name) throw new Error('Product name is required');

    const ts = nowIso();
    const stockQty =
      merged.stockQty === null || merged.stockQty === undefined
        ? null
        : Math.max(0, Number(merged.stockQty) || 0);

    this.db
      .prepare(
        `UPDATE products SET
          name = ?, sku = ?, hsn_code = ?, category = ?, unit = ?,
          unit_price = ?, default_discount_type = ?, default_discount_value = ?,
          gst_rate = ?, tax_inclusive = ?, stock_qty = ?, low_stock_threshold = ?,
          description = ?, updated_at = ?
        WHERE id = ?`,
      )
      .run(
        name,
        String(merged.sku ?? '').trim(),
        String(merged.hsnCode ?? '').trim(),
        String(merged.category ?? 'General').trim() || 'General',
        String(merged.unit ?? 'pcs').trim() || 'pcs',
        round2(Math.max(0, Number(merged.unitPrice) || 0)),
        merged.defaultDiscountType === 'flat' ? 'flat' : 'percent',
        Math.max(0, Number(merged.defaultDiscountValue) || 0),
        Math.max(0, Number(merged.gstRate) || 0),
        merged.taxInclusive ? 1 : 0,
        stockQty,
        Math.max(0, Number(merged.lowStockThreshold) || 0),
        String(merged.description ?? '').trim(),
        ts,
        id,
      );

    return this.getProduct(id);
  }

  public deleteProduct(id: string): boolean {
    const res = this.db.prepare('DELETE FROM products WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  private mapCustomerRow(row: Record<string, unknown>): Customer {
    return {
      id: String(row.id),
      name: String(row.name),
      company: String(row.company ?? ''),
      phone: String(row.phone ?? ''),
      email: String(row.email ?? ''),
      address: String(row.address ?? ''),
      gstin: String(row.gstin ?? ''),
      stateName: String(row.state_name ?? ''),
      notes: String(row.notes ?? ''),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  public listCustomersWithStats(): CustomerWithStats[] {
    const rows = this.db
      .prepare('SELECT * FROM customers ORDER BY name COLLATE NOCASE ASC')
      .all() as Record<string, unknown>[];

    const invStats = this.db
      .prepare(
        `SELECT
          customer_id,
          COUNT(*) as invoice_count,
          COALESCE(SUM(grand_total), 0) as total_billed
        FROM invoices
        WHERE customer_id IS NOT NULL
        GROUP BY customer_id`,
      )
      .all() as Record<string, unknown>[];

    const payStats = this.db
      .prepare(
        `SELECT
          i.customer_id,
          COALESCE(SUM(p.amount), 0) as total_paid
        FROM payments p
        JOIN invoices i ON p.invoice_id = i.id
        WHERE i.customer_id IS NOT NULL
        GROUP BY i.customer_id`,
      )
      .all() as Record<string, unknown>[];

    const invMap = new Map<string, { count: number; billed: number }>();
    for (const r of invStats) {
      invMap.set(String(r.customer_id), {
        count: Number(r.invoice_count ?? 0),
        billed: round2(Number(r.total_billed ?? 0)),
      });
    }

    const payMap = new Map<string, number>();
    for (const r of payStats) {
      payMap.set(String(r.customer_id), round2(Number(r.total_paid ?? 0)));
    }

    return rows.map((row) => {
      const cust = this.mapCustomerRow(row);
      const st = invMap.get(cust.id) ?? { count: 0, billed: 0 };
      const totalPaid = payMap.get(cust.id) ?? 0;
      const balanceDue = round2(Math.max(0, st.billed - totalPaid));
      return {
        ...cust,
        invoiceCount: st.count,
        totalBilled: st.billed,
        totalPaid,
        balanceDue,
      };
    });
  }

  public getCustomer(id: string): CustomerWithStats | null {
    const all = this.listCustomersWithStats();
    return all.find((c) => c.id === id) ?? null;
  }

  public createCustomer(
    input: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>,
  ): Customer {
    const id = crypto.randomUUID();
    const ts = nowIso();
    const name = String(input.name ?? '').trim();
    if (!name) throw new Error('Customer name is required');

    this.db
      .prepare(
        `INSERT INTO customers (id, name, company, phone, email, address, gstin, state_name, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        name,
        String(input.company ?? '').trim(),
        String(input.phone ?? '').trim(),
        String(input.email ?? '').trim(),
        String(input.address ?? '').trim(),
        String(input.gstin ?? '').trim().toUpperCase(),
        String(input.stateName ?? '').trim(),
        String(input.notes ?? '').trim(),
        ts,
        ts,
      );

    return this.mapCustomerRow(
      this.db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as Record<string, unknown>,
    );
  }

  public updateCustomer(
    id: string,
    patch: Partial<Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>>,
  ): Customer | null {
    const row = this.db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const existing = this.mapCustomerRow(row);
    const merged = { ...existing, ...patch };
    const name = String(merged.name ?? '').trim();
    if (!name) throw new Error('Customer name is required');

    const ts = nowIso();
    this.db
      .prepare(
        `UPDATE customers SET name = ?, company = ?, phone = ?, email = ?, address = ?, gstin = ?, state_name = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        name,
        String(merged.company ?? '').trim(),
        String(merged.phone ?? '').trim(),
        String(merged.email ?? '').trim(),
        String(merged.address ?? '').trim(),
        String(merged.gstin ?? '').trim().toUpperCase(),
        String(merged.stateName ?? '').trim(),
        String(merged.notes ?? '').trim(),
        ts,
        id,
      );

    return this.mapCustomerRow(
      this.db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as Record<string, unknown>,
    );
  }

  public deleteCustomer(id: string): boolean {
    const res = this.db.prepare('DELETE FROM customers WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  public nextInvoiceNumber(): string {
    const settings = this.getSettings();
    const prefix = settings.invoicePrefix || 'INV-';
    const rows = this.db
      .prepare('SELECT invoice_number FROM invoices')
      .all() as { invoice_number: string }[];

    let maxNum = 1000;
    for (const r of rows) {
      const m = r.invoice_number.match(/(\d+)$/);
      if (m) {
        const val = parseInt(m[1], 10);
        if (val > maxNum) maxNum = val;
      }
    }
    return `${prefix}${maxNum + 1}`;
  }

  private mapPaymentRow(row: Record<string, unknown>): Payment {
    return {
      id: String(row.id),
      invoiceId: String(row.invoice_id),
      customerId: row.customer_id ? String(row.customer_id) : null,
      amount: round2(Number(row.amount ?? 0)),
      paymentDate: String(row.payment_date),
      method: (String(row.method ?? 'Cash') as PaymentMethod) || 'Cash',
      reference: String(row.reference ?? ''),
      createdAt: String(row.created_at),
    };
  }

  private mapInvoiceRow(row: Record<string, unknown>, payments: Payment[]): Invoice {
    let items: ComputedInvoiceItem[] = [];
    try {
      items = JSON.parse(String(row.items_json ?? '[]'));
    } catch {
      items = [];
    }

    const grandTotal = round2(Number(row.grand_total ?? 0));
    const paidAmount = round2(payments.reduce((sum, p) => sum + p.amount, 0));
    const balanceDue = round2(Math.max(0, grandTotal - paidAmount));
    const status = computeInvoiceStatus(grandTotal, paidAmount);

    return {
      id: String(row.id),
      invoiceNumber: String(row.invoice_number),
      customerId: row.customer_id ? String(row.customer_id) : null,
      customerName: String(row.customer_name),
      customerCompany: String(row.customer_company ?? ''),
      customerPhone: String(row.customer_phone ?? ''),
      customerEmail: String(row.customer_email ?? ''),
      customerAddress: String(row.customer_address ?? ''),
      customerGstin: String(row.customer_gstin ?? ''),
      customerState: String(row.customer_state ?? ''),
      placeOfSupply: String(row.place_of_supply ?? ''),
      reverseCharge: Boolean(row.reverse_charge),
      copyLabel: String(row.copy_label ?? 'Original for Recipient') || 'Original for Recipient',
      issueDate: String(row.issue_date),
      dueDate: String(row.due_date),
      taxMode: row.tax_mode === 'igst' ? 'igst' : 'cgst_sgst',
      items,
      extraDiscountType: row.extra_discount_type === 'percent' ? 'percent' : 'flat',
      extraDiscountValue: Number(row.extra_discount_value ?? 0),
      extraDiscountBeforeTax: Boolean(row.extra_discount_before_tax),
      shippingCharge: Number(row.shipping_charge ?? 0),
      roundOffEnabled: Boolean(row.round_off_enabled),
      itemsGrossTotal: round2(Number(row.items_gross_total ?? 0)),
      itemsDiscountTotal: round2(Number(row.items_discount_total ?? 0)),
      itemsTaxableTotal: round2(Number(row.items_taxable_total ?? 0)),
      extraDiscountAmount: round2(Number(row.extra_discount_amount ?? 0)),
      taxableSubtotal: round2(Number(row.taxable_subtotal ?? 0)),
      cgstTotal: round2(Number(row.cgst_total ?? 0)),
      sgstTotal: round2(Number(row.sgst_total ?? 0)),
      igstTotal: round2(Number(row.igst_total ?? 0)),
      totalGst: round2(Number(row.total_gst ?? 0)),
      roundOff: round2(Number(row.round_off ?? 0)),
      grandTotal,
      paidAmount,
      balanceDue,
      status,
      notes: String(row.notes ?? ''),
      terms: String(row.terms ?? ''),
      adjustStock: Boolean(row.adjust_stock),
      payments,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  public listInvoices(customerId?: string): Invoice[] {
    const invoiceRows = (
      customerId
        ? this.db
            .prepare(
              'SELECT * FROM invoices WHERE customer_id = ? ORDER BY issue_date DESC, created_at DESC',
            )
            .all(customerId)
        : this.db
            .prepare('SELECT * FROM invoices ORDER BY issue_date DESC, created_at DESC')
            .all()
    ) as Record<string, unknown>[];

    const paymentRows = this.db
      .prepare('SELECT * FROM payments ORDER BY payment_date DESC, created_at DESC')
      .all() as Record<string, unknown>[];

    const payByInvoice = new Map<string, Payment[]>();
    for (const pr of paymentRows) {
      const p = this.mapPaymentRow(pr);
      const list = payByInvoice.get(p.invoiceId) ?? [];
      list.push(p);
      payByInvoice.set(p.invoiceId, list);
    }

    return invoiceRows.map((row) =>
      this.mapInvoiceRow(row, payByInvoice.get(String(row.id)) ?? []),
    );
  }

  public getInvoice(id: string): Invoice | null {
    const row = this.db.prepare('SELECT * FROM invoices WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const paymentRows = this.db
      .prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY payment_date DESC, created_at DESC')
      .all(id) as Record<string, unknown>[];
    return this.mapInvoiceRow(
      row,
      paymentRows.map((pr) => this.mapPaymentRow(pr)),
    );
  }

  private applyStockDelta(items: ComputedInvoiceItem[], direction: -1 | 1): void {
    const selectProd = this.db.prepare('SELECT id, stock_qty FROM products WHERE id = ?');
    const updateProd = this.db.prepare(
      'UPDATE products SET stock_qty = ?, updated_at = ? WHERE id = ?',
    );
    const ts = nowIso();
    for (const item of items) {
      if (!item.productId) continue;
      const prod = selectProd.get(item.productId) as
        | { id: string; stock_qty: number | null }
        | undefined;
      if (!prod || prod.stock_qty === null || prod.stock_qty === undefined) continue;
      const nextQty = Math.max(0, round2(Number(prod.stock_qty) + direction * item.quantity));
      updateProd.run(nextQty, ts, item.productId);
    }
  }

  public createInvoice(payload: InvoiceCreatePayload): Invoice {
    if (!payload.customerName || !String(payload.customerName).trim()) {
      throw new Error('Customer name is required');
    }
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      throw new Error('At least one line item is required');
    }

    const invoiceNumber =
      payload.invoiceNumber && payload.invoiceNumber.trim()
        ? payload.invoiceNumber.trim()
        : this.nextInvoiceNumber();

    const existingNum = this.db
      .prepare('SELECT id FROM invoices WHERE invoice_number = ?')
      .get(invoiceNumber);
    if (existingNum) {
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

    const id = crypto.randomUUID();
    const ts = nowIso();
    const adjustStock = payload.adjustStock !== false;
    const customerId = payload.customerId || null;

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO invoices (
            id, invoice_number, customer_id, customer_name, customer_company,
            customer_phone, customer_email, customer_address, customer_gstin,
            customer_state, place_of_supply, reverse_charge, copy_label,
            issue_date, due_date, tax_mode, items_json,
            extra_discount_type, extra_discount_value, extra_discount_before_tax,
            shipping_charge, round_off_enabled,
            items_gross_total, items_discount_total, items_taxable_total,
            extra_discount_amount, taxable_subtotal,
            cgst_total, sgst_total, igst_total, total_gst, round_off, grand_total,
            notes, terms, adjust_stock, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          invoiceNumber,
          customerId,
          String(payload.customerName).trim(),
          String(payload.customerCompany ?? '').trim(),
          String(payload.customerPhone ?? '').trim(),
          String(payload.customerEmail ?? '').trim(),
          String(payload.customerAddress ?? '').trim(),
          String(payload.customerGstin ?? '').trim().toUpperCase(),
          String(payload.customerState ?? '').trim(),
          String(payload.placeOfSupply ?? payload.customerState ?? '').trim(),
          payload.reverseCharge ? 1 : 0,
          String(payload.copyLabel ?? 'Original for Recipient').trim() || 'Original for Recipient',
          payload.issueDate || todayDate(),
          payload.dueDate || payload.issueDate || todayDate(),
          payload.taxMode === 'igst' ? 'igst' : 'cgst_sgst',
          JSON.stringify(totals.items),
          payload.extraDiscountType === 'percent' ? 'percent' : 'flat',
          Math.max(0, Number(payload.extraDiscountValue) || 0),
          payload.extraDiscountBeforeTax ? 1 : 0,
          totals.shippingCharge,
          payload.roundOffEnabled ? 1 : 0,
          totals.itemsGrossTotal,
          totals.itemsDiscountTotal,
          totals.itemsTaxableTotal,
          totals.extraDiscountAmount,
          totals.taxableSubtotal,
          totals.cgstTotal,
          totals.sgstTotal,
          totals.igstTotal,
          totals.totalGst,
          totals.roundOff,
          totals.grandTotal,
          String(payload.notes ?? '').trim(),
          String(payload.terms ?? '').trim(),
          adjustStock ? 1 : 0,
          ts,
          ts,
        );

      if (adjustStock) {
        this.applyStockDelta(totals.items, -1);
      }

      if (payload.initialPayment && Number(payload.initialPayment.amount) > 0) {
        const payAmount = round2(Number(payload.initialPayment.amount));
        if (payAmount > totals.grandTotal + 0.01) {
          throw new Error('Initial payment cannot exceed invoice grand total');
        }
        this.db
          .prepare(
            `INSERT INTO payments (id, invoice_id, customer_id, amount, payment_date, method, reference, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            crypto.randomUUID(),
            id,
            customerId,
            payAmount,
            payload.initialPayment.paymentDate || payload.issueDate || todayDate(),
            payload.initialPayment.method || 'Cash',
            String(payload.initialPayment.reference ?? '').trim(),
            ts,
          );
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getInvoice(id)!;
  }

  public updateInvoice(id: string, payload: InvoiceCreatePayload): Invoice | null {
    const existing = this.getInvoice(id);
    if (!existing) return null;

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

    const duplicate = this.db
      .prepare('SELECT id FROM invoices WHERE invoice_number = ? AND id != ?')
      .get(invoiceNumber, id);
    if (duplicate) {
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

    const ts = nowIso();
    const adjustStock = payload.adjustStock !== false;
    const customerId = payload.customerId || null;

    this.db.exec('BEGIN');
    try {
      if (existing.adjustStock) {
        this.applyStockDelta(existing.items, 1);
      }

      this.db
        .prepare(
          `UPDATE invoices SET
            invoice_number = ?, customer_id = ?, customer_name = ?, customer_company = ?,
            customer_phone = ?, customer_email = ?, customer_address = ?, customer_gstin = ?,
            customer_state = ?, place_of_supply = ?, reverse_charge = ?, copy_label = ?,
            issue_date = ?, due_date = ?, tax_mode = ?, items_json = ?,
            extra_discount_type = ?, extra_discount_value = ?, extra_discount_before_tax = ?,
            shipping_charge = ?, round_off_enabled = ?,
            items_gross_total = ?, items_discount_total = ?, items_taxable_total = ?,
            extra_discount_amount = ?, taxable_subtotal = ?,
            cgst_total = ?, sgst_total = ?, igst_total = ?, total_gst = ?, round_off = ?, grand_total = ?,
            notes = ?, terms = ?, adjust_stock = ?, updated_at = ?
          WHERE id = ?`,
        )
        .run(
          invoiceNumber,
          customerId,
          String(payload.customerName).trim(),
          String(payload.customerCompany ?? '').trim(),
          String(payload.customerPhone ?? '').trim(),
          String(payload.customerEmail ?? '').trim(),
          String(payload.customerAddress ?? '').trim(),
          String(payload.customerGstin ?? '').trim().toUpperCase(),
          String(payload.customerState ?? '').trim(),
          String(payload.placeOfSupply ?? payload.customerState ?? '').trim(),
          payload.reverseCharge ? 1 : 0,
          String(payload.copyLabel ?? existing.copyLabel ?? 'Original for Recipient').trim() ||
            'Original for Recipient',
          payload.issueDate || existing.issueDate,
          payload.dueDate || existing.dueDate,
          payload.taxMode === 'igst' ? 'igst' : 'cgst_sgst',
          JSON.stringify(totals.items),
          payload.extraDiscountType === 'percent' ? 'percent' : 'flat',
          Math.max(0, Number(payload.extraDiscountValue) || 0),
          payload.extraDiscountBeforeTax ? 1 : 0,
          totals.shippingCharge,
          payload.roundOffEnabled ? 1 : 0,
          totals.itemsGrossTotal,
          totals.itemsDiscountTotal,
          totals.itemsTaxableTotal,
          totals.extraDiscountAmount,
          totals.taxableSubtotal,
          totals.cgstTotal,
          totals.sgstTotal,
          totals.igstTotal,
          totals.totalGst,
          totals.roundOff,
          totals.grandTotal,
          String(payload.notes ?? '').trim(),
          String(payload.terms ?? '').trim(),
          adjustStock ? 1 : 0,
          ts,
          id,
        );

      // Sync customer_id on existing payments for this invoice
      this.db
        .prepare('UPDATE payments SET customer_id = ? WHERE invoice_id = ?')
        .run(customerId, id);

      if (adjustStock) {
        this.applyStockDelta(totals.items, -1);
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getInvoice(id);
  }

  public deleteInvoice(id: string): boolean {
    const existing = this.getInvoice(id);
    if (!existing) return false;

    this.db.exec('BEGIN');
    try {
      if (existing.adjustStock) {
        this.applyStockDelta(existing.items, 1);
      }
      this.db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
      this.db.exec('COMMIT');
      return true;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public addInvoicePayment(
    invoiceId: string,
    input: {
      amount: number;
      paymentDate?: string;
      method?: PaymentMethod;
      reference?: string;
    },
  ): Invoice {
    const invoice = this.getInvoice(invoiceId);
    if (!invoice) throw new Error('Invoice not found');

    const amount = round2(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Payment amount must be greater than zero');
    }
    if (amount > invoice.balanceDue + 0.01) {
      throw new Error(
        `Payment amount (${amount.toFixed(2)}) exceeds remaining balance due (${invoice.balanceDue.toFixed(2)})`,
      );
    }

    const clampedAmount = Math.min(amount, invoice.balanceDue);
    const ts = nowIso();
    this.db
      .prepare(
        `INSERT INTO payments (id, invoice_id, customer_id, amount, payment_date, method, reference, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        crypto.randomUUID(),
        invoiceId,
        invoice.customerId,
        round2(clampedAmount),
        input.paymentDate || todayDate(),
        input.method || 'Cash',
        String(input.reference ?? '').trim(),
        ts,
      );

    return this.getInvoice(invoiceId)!;
  }

  public deletePayment(paymentId: string): { deleted: boolean; invoice: Invoice | null } {
    const row = this.db
      .prepare('SELECT invoice_id FROM payments WHERE id = ?')
      .get(paymentId) as { invoice_id: string } | undefined;
    if (!row) return { deleted: false, invoice: null };

    this.db.prepare('DELETE FROM payments WHERE id = ?').run(paymentId);
    return { deleted: true, invoice: this.getInvoice(row.invoice_id) };
  }

  public addCustomerBulkPayment(
    customerId: string,
    input: {
      amount: number;
      paymentDate?: string;
      method?: PaymentMethod;
      reference?: string;
      invoiceId?: string;
    },
  ): { appliedPayments: Payment[]; updatedInvoices: Invoice[] } {
    const customer = this.getCustomer(customerId);
    if (!customer) throw new Error('Customer not found');

    const totalPayment = round2(Number(input.amount));
    if (!Number.isFinite(totalPayment) || totalPayment <= 0) {
      throw new Error('Payment amount must be greater than zero');
    }

    if (input.invoiceId) {
      const updated = this.addInvoicePayment(input.invoiceId, {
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

    const openInvoices = this.listInvoices(customerId)
      .filter((inv) => inv.balanceDue > 0.009)
      .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.createdAt.localeCompare(b.createdAt));

    const totalOpen = round2(openInvoices.reduce((sum, inv) => sum + inv.balanceDue, 0));
    if (openInvoices.length === 0) {
      throw new Error('This customer has no pending invoice balances');
    }
    if (totalPayment > totalOpen + 0.01) {
      throw new Error(
        `Payment (${totalPayment.toFixed(2)}) exceeds customer's total pending balance (${totalOpen.toFixed(2)})`,
      );
    }

    let remaining = totalPayment;
    const appliedIds: string[] = [];
    const updatedIds: string[] = [];
    const ts = nowIso();
    const payDate = input.paymentDate || todayDate();
    const method = input.method || 'Cash';
    const ref = String(input.reference ?? '').trim();

    this.db.exec('BEGIN');
    try {
      const insertStmt = this.db.prepare(
        `INSERT INTO payments (id, invoice_id, customer_id, amount, payment_date, method, reference, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const inv of openInvoices) {
        if (remaining <= 0.009) break;
        const allocate = round2(Math.min(inv.balanceDue, remaining));
        if (allocate <= 0) continue;

        const pid = crypto.randomUUID();
        insertStmt.run(pid, inv.id, customerId, allocate, payDate, method, ref, ts);
        appliedIds.push(pid);
        updatedIds.push(inv.id);
        remaining = round2(remaining - allocate);
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const appliedPayments = appliedIds
      .map((pid) => this.db.prepare('SELECT * FROM payments WHERE id = ?').get(pid))
      .filter(Boolean)
      .map((row) => this.mapPaymentRow(row as Record<string, unknown>));

    const updatedInvoices = updatedIds
      .map((iid) => this.getInvoice(iid))
      .filter((inv): inv is Invoice => inv !== null);

    return { appliedPayments, updatedInvoices };
  }

  public getDashboardSummary(): DashboardSummary {
    const products = this.listProducts();
    const customers = this.listCustomersWithStats();
    const invoices = this.listInvoices();
    const today = todayDate();

    const lowStockProducts = products.filter(
      (p) => p.stockQty !== null && p.stockQty <= p.lowStockThreshold,
    ).length;

    const totalBilled = round2(invoices.reduce((sum, i) => sum + i.grandTotal, 0));
    const totalCollected = round2(invoices.reduce((sum, i) => sum + i.paidAmount, 0));
    const totalOutstanding = round2(invoices.reduce((sum, i) => sum + i.balanceDue, 0));

    const overdueInvoices = invoices.filter(
      (i) => i.balanceDue > 0.009 && i.dueDate < today,
    );
    const overdueAmount = round2(overdueInvoices.reduce((sum, i) => sum + i.balanceDue, 0));

    const recentPayRows = this.db
      .prepare(
        `SELECT p.*, i.invoice_number, i.customer_name
         FROM payments p
         JOIN invoices i ON p.invoice_id = i.id
         ORDER BY p.payment_date DESC, p.created_at DESC
         LIMIT 8`,
      )
      .all() as Record<string, unknown>[];

    const recentPayments = recentPayRows.map((row) => ({
      ...this.mapPaymentRow(row),
      invoiceNumber: String(row.invoice_number ?? ''),
      customerName: String(row.customer_name ?? ''),
    }));

    return {
      totalProducts: products.length,
      lowStockProducts,
      totalCustomers: customers.length,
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
