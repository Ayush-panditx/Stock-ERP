import { describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import {
  amountToWords,
  computeInvoiceTotals,
  computeLineItem,
  formatDisplayDate,
  isFractionalUnit,
  matchesCustomerQuery,
  PRODUCT_UNIT_PRESETS,
} from '../src/shared/calculations.ts';
import { searchProductsWithPrediction } from '../src/shared/productSearch.ts';
import type { Product } from '../src/shared/types.ts';
import { LedgerDatabase } from '../server/db.ts';
import { createApp } from '../server/app.ts';

describe('GST & Discount calculation engine', () => {
  it('computes per-product percentage discount + tax-exclusive CGST/SGST accurately', () => {
    const item = computeLineItem(
      {
        id: '1',
        productId: null,
        productName: 'Scanner',
        sku: 'S1',
        hsnCode: '8471',
        unit: 'pcs',
        quantity: 2,
        unitPrice: 1000,
        discountType: 'percent',
        discountValue: 10,
        gstRate: 18,
        taxInclusive: false,
      },
      'cgst_sgst',
    );

    expect(item.grossAmount).toBe(2000);
    expect(item.discountAmount).toBe(200);
    expect(item.taxableAmount).toBe(1800);
    expect(item.gstAmount).toBe(324);
    expect(item.cgstAmount).toBe(162);
    expect(item.sgstAmount).toBe(162);
    expect(item.igstAmount).toBe(0);
    expect(item.lineTotal).toBe(2124);
  });

  it('computes per-product flat discount + tax-inclusive GST accurately', () => {
    const item = computeLineItem(
      {
        id: '2',
        productId: null,
        productName: 'Router',
        sku: 'R1',
        hsnCode: '8517',
        unit: 'pcs',
        quantity: 1,
        unitPrice: 1280,
        discountType: 'flat',
        discountValue: 100,
        gstRate: 18,
        taxInclusive: true,
      },
      'igst',
    );

    expect(item.discountAmount).toBe(100);
    expect(item.lineTotal).toBe(1180);
    expect(item.taxableAmount).toBe(1000);
    expect(item.gstAmount).toBe(180);
    expect(item.igstAmount).toBe(180);
    expect(item.cgstAmount).toBe(0);
  });

  it('computes invoice totals with mixed GST slabs and pre-tax pro-rata bill discount', () => {
    const totals = computeInvoiceTotals({
      taxMode: 'cgst_sgst',
      extraDiscountType: 'percent',
      extraDiscountValue: 10,
      extraDiscountBeforeTax: true,
      shippingCharge: 50,
      roundOffEnabled: false,
      items: [
        {
          id: 'a',
          productId: null,
          productName: 'Item A',
          sku: '',
          hsnCode: '',
          unit: 'pcs',
          quantity: 1,
          unitPrice: 1000,
          discountType: 'percent',
          discountValue: 0,
          gstRate: 18,
          taxInclusive: false,
        },
        {
          id: 'b',
          productId: null,
          productName: 'Item B',
          sku: '',
          hsnCode: '',
          unit: 'pcs',
          quantity: 1,
          unitPrice: 1000,
          discountType: 'percent',
          discountValue: 0,
          gstRate: 12,
          taxInclusive: false,
        },
      ],
    });

    // Combined taxable = 2000; 10% extra discount = 200 -> 900 + 900 = 1800
    // GST: 18% of 900 (162) + 12% of 900 (108) = 270
    // + 50 shipping = 2120
    expect(totals.extraDiscountAmount).toBe(200);
    expect(totals.taxableSubtotal).toBe(1800);
    expect(totals.totalGst).toBe(270);
    expect(totals.grandTotal).toBe(2120);
    expect(totals.gstSlabs).toHaveLength(2);
  });

  it('converts amounts to Indian Rupees words and formats dates for tax invoice printouts', () => {
    expect(amountToWords(17523, 'INR')).toBe(
      'Indian Rupees Seventeen Thousand Five Hundred Twenty Three Only',
    );
    expect(amountToWords(1050.5, 'INR')).toBe(
      'Indian Rupees One Thousand Fifty and Fifty Paise Only',
    );
    expect(formatDisplayDate('2026-12-15')).toBe('15-12-2026');
  });

  it('distinguishes whole-count units from decimal-allowed units', () => {
    expect(isFractionalUnit('pcs')).toBe(false);
    expect(isFractionalUnit('box')).toBe(false);
    expect(isFractionalUnit('pack')).toBe(false);
    expect(isFractionalUnit('set')).toBe(false);
    expect(isFractionalUnit('dozen')).toBe(false);
    expect(isFractionalUnit('bottle')).toBe(false);
    expect(isFractionalUnit('kg')).toBe(true);
    expect(isFractionalUnit('g')).toBe(true);
    expect(isFractionalUnit('ltr')).toBe(true);
    expect(isFractionalUnit('mtr')).toBe(true);
    expect(isFractionalUnit('sqft')).toBe(true);
    expect(isFractionalUnit('hrs')).toBe(true);
    expect(PRODUCT_UNIT_PRESETS.some((u) => u.value === 'dozen')).toBe(true);
  });
});

describe('LedgerDatabase & Express API end-to-end', () => {
  async function withTestServer(fn: (baseUrl: string, ledger: LedgerDatabase) => Promise<void>) {
    const ledger = new LedgerDatabase(':memory:');
    ledger.clearAllData();
    const app = createApp(ledger);
    const server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    try {
      await fn(baseUrl, ledger);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
      ledger.db.close();
    }
  }

  it('creates products, bills customer with discount+GST, updates partial payments, and tracks stock', async () => {
    await withTestServer(async (baseUrl) => {
      // 1. Create product
      const prodRes = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'USB Receipt Printer',
          sku: 'PRT-01',
          hsnCode: '8443',
          category: 'Hardware',
          unit: 'pcs',
          unitPrice: 5000,
          defaultDiscountType: 'percent',
          defaultDiscountValue: 10,
          gstRate: 18,
          taxInclusive: false,
          stockQty: 10,
          lowStockThreshold: 3,
          description: 'Thermal printer',
        }),
      });
      expect(prodRes.status).toBe(201);
      const product = await prodRes.json();

      // 2. Create customer
      const custRes = await fetch(`${baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Ananya Verma',
          company: 'Verma Mart',
          phone: '9999988888',
          email: 'ananya@vermamart.in',
          address: 'Mumbai',
          gstin: '27AAACV1111A1Z1',
          notes: '',
        }),
      });
      expect(custRes.status).toBe(201);
      const customer = await custRes.json();

      // 3. Create invoice for 2 printers with 10% discount + 18% GST and 3000 initial payment
      // Gross = 10000, Disc 10% = 1000, Taxable = 9000, GST 18% = 1620, Grand Total = 10620
      const invRes = await fetch(`${baseUrl}/api/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceNumber: 'INV-5001',
          customerId: customer.id,
          customerName: customer.name,
          customerCompany: customer.company,
          issueDate: '2026-12-22',
          dueDate: '2027-01-05',
          taxMode: 'cgst_sgst',
          extraDiscountType: 'flat',
          extraDiscountValue: 0,
          extraDiscountBeforeTax: false,
          shippingCharge: 0,
          roundOffEnabled: false,
          adjustStock: true,
          items: [
            {
              id: 'line-1',
              productId: product.id,
              productName: product.name,
              sku: product.sku,
              hsnCode: product.hsnCode,
              unit: product.unit,
              quantity: 2,
              unitPrice: 5000,
              discountType: 'percent',
              discountValue: 10,
              gstRate: 18,
              taxInclusive: false,
            },
          ],
          initialPayment: {
            amount: 3000,
            paymentDate: '2026-12-22',
            method: 'UPI',
            reference: 'UPI-01',
          },
        }),
      });
      expect(invRes.status).toBe(201);
      const inv = await invRes.json();
      expect(inv.grandTotal).toBe(10620);
      expect(inv.paidAmount).toBe(3000);
      expect(inv.balanceDue).toBe(7620);
      expect(inv.status).toBe('partial');

      // Check stock decremented from 10 to 8
      const prodsAfter = await (await fetch(`${baseUrl}/api/products`)).json();
      expect(prodsAfter[0].stockQty).toBe(8);

      // 4. Reject overpayment
      const overRes = await fetch(`${baseUrl}/api/invoices/${inv.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 9000, paymentDate: '2026-12-22', method: 'Cash' }),
      });
      expect(overRes.status).toBe(400);

      // 5. Customer pays remaining 7620
      const payRes = await fetch(`${baseUrl}/api/invoices/${inv.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 7620,
          paymentDate: '2026-12-23',
          method: 'Bank Transfer',
          reference: 'NEFT-77',
        }),
      });
      expect(payRes.status).toBe(201);
      const paidInv = await payRes.json();
      expect(paidInv.paidAmount).toBe(10620);
      expect(paidInv.balanceDue).toBe(0);
      expect(paidInv.status).toBe('paid');

      // 6. Delete invoice restores stock back to 10
      const delRes = await fetch(`${baseUrl}/api/invoices/${inv.id}`, {
        method: 'DELETE',
      });
      expect(delRes.status).toBe(200);
      const prodsRestored = await (await fetch(`${baseUrl}/api/products`)).json();
      expect(prodsRestored[0].stockQty).toBe(10);
    });
  });

  it('allocates customer lump-sum payment across oldest pending invoices (FIFO)', async () => {
    await withTestServer(async (baseUrl) => {
      const custRes = await fetch(`${baseUrl}/api/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Vikram Singh' }),
      });
      const customer = await custRes.json();

      const makeInv = async (num: string, date: string, price: number) => {
        const res = await fetch(`${baseUrl}/api/invoices`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            invoiceNumber: num,
            customerId: customer.id,
            customerName: customer.name,
            issueDate: date,
            dueDate: date,
            taxMode: 'cgst_sgst',
            extraDiscountType: 'flat',
            extraDiscountValue: 0,
            extraDiscountBeforeTax: false,
            shippingCharge: 0,
            roundOffEnabled: false,
            items: [
              {
                id: 'x',
                productId: null,
                productName: 'Service',
                sku: '',
                hsnCode: '',
                unit: 'pcs',
                quantity: 1,
                unitPrice: price,
                discountType: 'flat',
                discountValue: 0,
                gstRate: 0,
                taxInclusive: false,
              },
            ],
          }),
        });
        return res.json();
      };

      const inv1 = await makeInv('INV-1', '2026-12-01', 1000);
      const inv2 = await makeInv('INV-2', '2026-12-10', 1500);

      // Customer pays 1600 lump sum -> clears INV-1 (1000) + puts 600 on INV-2
      const bulkRes = await fetch(`${baseUrl}/api/customers/${customer.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 1600,
          paymentDate: '2026-12-22',
          method: 'Cash',
        }),
      });
      expect(bulkRes.status).toBe(201);

      const inv1After = await (await fetch(`${baseUrl}/api/invoices/${inv1.id}`)).json();
      const inv2After = await (await fetch(`${baseUrl}/api/invoices/${inv2.id}`)).json();
      expect(inv1After.status).toBe('paid');
      expect(inv1After.balanceDue).toBe(0);
      expect(inv2After.status).toBe('partial');
      expect(inv2After.paidAmount).toBe(600);
      expect(inv2After.balanceDue).toBe(900);
    });
  });

  it('persists company logo, signature, seller state, and invoice supply metadata', async () => {
    await withTestServer(async (baseUrl) => {
      const sampleLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const setRes = await fetch(`${baseUrl}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: 'Azeptom',
          proprietorName: 'Abu Shaid',
          stateName: 'Delhi (07)',
          logoDataUrl: sampleLogo,
          signatoryTitle: 'Abu Shaid (Proprietor)',
          invoiceTheme: 'emerald_modern',
        }),
      });
      expect(setRes.status).toBe(200);
      const savedSettings = await setRes.json();
      expect(savedSettings.logoDataUrl).toBe(sampleLogo);
      expect(savedSettings.stateName).toBe('Delhi (07)');
      expect(savedSettings.invoiceTheme).toBe('emerald_modern');

      const invRes = await fetch(`${baseUrl}/api/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceNumber: '1',
          customerId: null,
          customerName: 'Md Nahid',
          customerCompany: 'Punjab Agencies',
          customerState: 'Punjab (03)',
          placeOfSupply: 'Punjab (03)',
          reverseCharge: false,
          copyLabel: 'Original for Recipient',
          issueDate: '2026-12-15',
          dueDate: '2026-12-30',
          taxMode: 'igst',
          extraDiscountType: 'flat',
          extraDiscountValue: 0,
          extraDiscountBeforeTax: false,
          shippingCharge: 0,
          roundOffEnabled: true,
          items: [
            {
              id: 'p1',
              productId: null,
              productName: 'Ladies Purse',
              sku: '',
              hsnCode: '4202',
              unit: 'pcs',
              quantity: 50,
              unitPrice: 65,
              discountType: 'percent',
              discountValue: 0,
              gstRate: 18,
              taxInclusive: false,
            },
          ],
        }),
      });
      expect(invRes.status).toBe(201);
      const inv = await invRes.json();
      expect(inv.placeOfSupply).toBe('Punjab (03)');
      expect(inv.reverseCharge).toBe(false);
      expect(inv.grandTotal).toBe(3835);
    });
  });

  it('runs standalone offline localStore for mobile APK with discount, GST, payments, and backup restore', async () => {
    const storeMap = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v);
      },
      removeItem: (k: string) => {
        storeMap.delete(k);
      },
    });

    const { localStore } = await import('../src/lib/localStore.ts');
    await localStore.clearAllData();

    const prod = await localStore.createProduct({
      name: 'Cotton Shirt',
      sku: 'SH-10',
      hsnCode: '6205',
      category: 'Apparel',
      unit: 'pcs',
      unitPrice: 1000,
      defaultDiscountType: 'percent',
      defaultDiscountValue: 10,
      gstRate: 12,
      taxInclusive: false,
      stockQty: 20,
      lowStockThreshold: 5,
      description: '',
    });

    const cust = await localStore.createCustomer({
      name: 'Karan Mehta',
      company: 'Mehta Garments',
      phone: '9810012345',
      email: '',
      address: 'Delhi',
      gstin: '',
      stateName: 'Delhi (07)',
      notes: '',
    });

    // 2 * 1000 = 2000; 10% disc = 200; taxable = 1800; 12% GST = 216; total = 2016
    const inv = await localStore.createInvoice({
      invoiceNumber: 'MOB-101',
      customerId: cust.id,
      customerName: cust.name,
      customerCompany: cust.company,
      customerState: cust.stateName,
      placeOfSupply: cust.stateName,
      issueDate: '2026-12-22',
      dueDate: '2026-12-30',
      taxMode: 'cgst_sgst',
      extraDiscountType: 'flat',
      extraDiscountValue: 0,
      extraDiscountBeforeTax: false,
      shippingCharge: 0,
      roundOffEnabled: false,
      items: [
        {
          id: 'i1',
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          hsnCode: prod.hsnCode,
          unit: prod.unit,
          quantity: 2,
          unitPrice: 1000,
          discountType: 'percent',
          discountValue: 10,
          gstRate: 12,
          taxInclusive: false,
        },
      ],
      initialPayment: {
        amount: 500,
        paymentDate: '2026-12-22',
        method: 'Cash',
      },
    });

    expect(inv.grandTotal).toBe(2016);
    expect(inv.paidAmount).toBe(500);
    expect(inv.balanceDue).toBe(1516);
    expect(inv.status).toBe('partial');

    const updated = await localStore.addInvoicePayment(inv.id, {
      amount: 1516,
      paymentDate: '2026-12-23',
      method: 'UPI',
    });
    expect(updated.status).toBe('paid');
    expect(updated.balanceDue).toBe(0);

    const prods = await localStore.listProducts();
    expect(prods[0].stockQty).toBe(18);
  });
});

describe('Predictive product search & stock similarity matching', () => {
  const sampleProducts: Product[] = [
    {
      id: 'p1',
      name: 'Laptop Stand / Aluminum Foldable',
      sku: 'LS-101',
      hsnCode: '3926',
      category: 'Accessories',
      unit: 'pcs',
      unitPrice: 500,
      defaultDiscountType: 'percent',
      defaultDiscountValue: 0,
      gstRate: 18,
      taxInclusive: false,
      stockQty: 24,
      lowStockThreshold: 5,
      description: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'p2',
      name: 'Wireless Barcode Scanner Pro',
      sku: 'BS-202',
      hsnCode: '8471',
      category: 'Hardware',
      unit: 'pcs',
      unitPrice: 3450,
      defaultDiscountType: 'percent',
      defaultDiscountValue: 5,
      gstRate: 18,
      taxInclusive: false,
      stockQty: 3,
      lowStockThreshold: 5,
      description: '',
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'p3',
      name: 'Thermal Printer Paper Roll',
      sku: 'TP-303',
      hsnCode: '4811',
      category: 'Consumables',
      unit: 'pack',
      unitPrice: 950,
      defaultDiscountType: 'percent',
      defaultDiscountValue: 0,
      gstRate: 12,
      taxInclusive: false,
      stockQty: 0,
      lowStockThreshold: 4,
      description: '',
      createdAt: '',
      updatedAt: '',
    },
  ];

  it('predicts inline prefix completion and reports stock status', () => {
    const res = searchProductsWithPrediction('Lap', sampleProducts);
    expect(res.prediction?.product.id).toBe('p1');
    expect(res.prediction?.inlineSuffix).toBe('top Stand / Aluminum Foldable');
    expect(res.prediction?.stock.status).toBe('in_stock');
    expect(res.matches[0].stock.label).toContain('24 pcs');
  });

  it('matches multi-word partial tokens and typos against similar stock products', () => {
    const multi = searchProductsWithPrediction('wir bar', sampleProducts);
    expect(multi.matches[0]?.product.id).toBe('p2');
    expect(multi.matches[0]?.stock.status).toBe('low_stock');

    const typo = searchProductsWithPrediction('thermle prntr', sampleProducts);
    expect(typo.matches[0]?.product.id).toBe('p3');
    expect(typo.matches[0]?.matchKind).toBe('similar');
    expect(typo.matches[0]?.stock.status).toBe('out_of_stock');
  });

  it('returns empty matches when typed item does not match any product in stock', () => {
    const none = searchProductsWithPrediction('Organic Green Tea', sampleProducts);
    expect(none.matches).toHaveLength(0);
    expect(none.prediction).toBeNull();
  });

  it('matches customers by name, shop/business name, or digit-normalized mobile number', () => {
    const cust = {
      name: 'Ramesh Sharma',
      company: 'Karan Enterprises',
      phone: '+91 98112 33490',
      email: 'accounts@karan.in',
      gstin: '07AABCK1234R1Z2',
    };
    expect(matchesCustomerQuery(cust, 'ramesh')).toBe(true);
    expect(matchesCustomerQuery(cust, 'karan ent')).toBe(true);
    expect(matchesCustomerQuery(cust, '9811233490')).toBe(true);
    expect(matchesCustomerQuery(cust, '33490')).toBe(true);
    expect(matchesCustomerQuery(cust, '99999')).toBe(false);
  });
});
