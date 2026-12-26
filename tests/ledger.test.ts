import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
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

    assert.equal(item.grossAmount, 2000);
    assert.equal(item.discountAmount, 200);
    assert.equal(item.taxableAmount, 1800);
    assert.equal(item.gstAmount, 324);
    assert.equal(item.cgstAmount, 162);
    assert.equal(item.sgstAmount, 162);
    assert.equal(item.igstAmount, 0);
    assert.equal(item.lineTotal, 2124);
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

    assert.equal(item.discountAmount, 100);
    assert.equal(item.lineTotal, 1180);
    assert.equal(item.taxableAmount, 1000);
    assert.equal(item.gstAmount, 180);
    assert.equal(item.igstAmount, 180);
    assert.equal(item.cgstAmount, 0);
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
    assert.equal(totals.extraDiscountAmount, 200);
    assert.equal(totals.taxableSubtotal, 1800);
    assert.equal(totals.totalGst, 270);
    assert.equal(totals.grandTotal, 2120);
    assert.equal(totals.gstSlabs.length, 2);
  });

  it('converts amounts to Indian Rupees words and formats dates for tax invoice printouts', () => {
    assert.equal(amountToWords(17523, 'INR'),
      'Indian Rupees Seventeen Thousand Five Hundred Twenty Three Only',
    );
    assert.equal(amountToWords(1050.5, 'INR'),
      'Indian Rupees One Thousand Fifty and Fifty Paise Only',
    );
    assert.equal(formatDisplayDate('2026-12-15'), '15-12-2026');
  });

  it('distinguishes whole-count units from decimal-allowed units', () => {
    assert.equal(isFractionalUnit('pcs'), false);
    assert.equal(isFractionalUnit('box'), false);
    assert.equal(isFractionalUnit('pack'), false);
    assert.equal(isFractionalUnit('set'), false);
    assert.equal(isFractionalUnit('dozen'), false);
    assert.equal(isFractionalUnit('bottle'), false);
    assert.equal(isFractionalUnit('kg'), true);
    assert.equal(isFractionalUnit('g'), true);
    assert.equal(isFractionalUnit('ltr'), true);
    assert.equal(isFractionalUnit('mtr'), true);
    assert.equal(isFractionalUnit('sqft'), true);
    assert.equal(isFractionalUnit('hrs'), true);
    assert.equal(PRODUCT_UNIT_PRESETS.some((u) => u.value === 'dozen'), true);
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
      assert.equal(prodRes.status, 201);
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
      assert.equal(custRes.status, 201);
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
      assert.equal(invRes.status, 201);
      const inv = await invRes.json();
      assert.equal(inv.grandTotal, 10620);
      assert.equal(inv.paidAmount, 3000);
      assert.equal(inv.balanceDue, 7620);
      assert.equal(inv.status, 'partial');

      // Check stock decremented from 10 to 8
      const prodsAfter = await (await fetch(`${baseUrl}/api/products`)).json();
      assert.equal(prodsAfter[0].stockQty, 8);

      // 4. Reject overpayment
      const overRes = await fetch(`${baseUrl}/api/invoices/${inv.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 9000, paymentDate: '2026-12-22', method: 'Cash' }),
      });
      assert.equal(overRes.status, 400);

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
      assert.equal(payRes.status, 201);
      const paidInv = await payRes.json();
      assert.equal(paidInv.paidAmount, 10620);
      assert.equal(paidInv.balanceDue, 0);
      assert.equal(paidInv.status, 'paid');

      // 6. Delete invoice restores stock back to 10
      const delRes = await fetch(`${baseUrl}/api/invoices/${inv.id}`, {
        method: 'DELETE',
      });
      assert.equal(delRes.status, 200);
      const prodsRestored = await (await fetch(`${baseUrl}/api/products`)).json();
      assert.equal(prodsRestored[0].stockQty, 10);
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
      assert.equal(bulkRes.status, 201);

      const inv1After = await (await fetch(`${baseUrl}/api/invoices/${inv1.id}`)).json();
      const inv2After = await (await fetch(`${baseUrl}/api/invoices/${inv2.id}`)).json();
      assert.equal(inv1After.status, 'paid');
      assert.equal(inv1After.balanceDue, 0);
      assert.equal(inv2After.status, 'partial');
      assert.equal(inv2After.paidAmount, 600);
      assert.equal(inv2After.balanceDue, 900);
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
      assert.equal(setRes.status, 200);
      const savedSettings = await setRes.json();
      assert.equal(savedSettings.logoDataUrl, sampleLogo);
      assert.equal(savedSettings.stateName, 'Delhi (07)');
      assert.equal(savedSettings.invoiceTheme, 'emerald_modern');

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
      assert.equal(invRes.status, 201);
      const inv = await invRes.json();
      assert.equal(inv.placeOfSupply, 'Punjab (03)');
      assert.equal(inv.reverseCharge, false);
      assert.equal(inv.grandTotal, 3835);
    });
  });

  it('runs standalone offline localStore for mobile APK with discount, GST, payments, and backup restore', async () => {
    const storeMap = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v);
      },
      removeItem: (k: string) => {
        storeMap.delete(k);
      },
    }});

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

    assert.equal(inv.grandTotal, 2016);
    assert.equal(inv.paidAmount, 500);
    assert.equal(inv.balanceDue, 1516);
    assert.equal(inv.status, 'partial');

    const updated = await localStore.addInvoicePayment(inv.id, {
      amount: 1516,
      paymentDate: '2026-12-23',
      method: 'UPI',
    });
    assert.equal(updated.status, 'paid');
    assert.equal(updated.balanceDue, 0);

    const prods = await localStore.listProducts();
    assert.equal(prods[0].stockQty, 18);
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
    assert.equal(res.prediction?.product.id, 'p1');
    assert.equal(res.prediction?.inlineSuffix, 'top Stand / Aluminum Foldable');
    assert.equal(res.prediction?.stock.status, 'in_stock');
    assert.ok(res.matches[0].stock.label.includes('24 pcs'));
  });

  it('matches multi-word partial tokens and typos against similar stock products', () => {
    const multi = searchProductsWithPrediction('wir bar', sampleProducts);
    assert.equal(multi.matches[0]?.product.id, 'p2');
    assert.equal(multi.matches[0]?.stock.status, 'low_stock');

    const typo = searchProductsWithPrediction('thermle prntr', sampleProducts);
    assert.equal(typo.matches[0]?.product.id, 'p3');
    assert.equal(typo.matches[0]?.matchKind, 'similar');
    assert.equal(typo.matches[0]?.stock.status, 'out_of_stock');
  });

  it('returns empty matches when typed item does not match any product in stock', () => {
    const none = searchProductsWithPrediction('Organic Green Tea', sampleProducts);
    assert.equal(none.matches.length, 0);
    assert.equal(none.prediction, null);
  });

  it('matches customers by name, shop/business name, or digit-normalized mobile number', () => {
    const cust = {
      name: 'Ramesh Sharma',
      company: 'Karan Enterprises',
      phone: '+91 98112 33490',
      email: 'accounts@karan.in',
      gstin: '07AABCK1234R1Z2',
    };
    assert.equal(matchesCustomerQuery(cust, 'ramesh'), true);
    assert.equal(matchesCustomerQuery(cust, 'karan ent'), true);
    assert.equal(matchesCustomerQuery(cust, '9811233490'), true);
    assert.equal(matchesCustomerQuery(cust, '33490'), true);
    assert.equal(matchesCustomerQuery(cust, '99999'), false);
  });
});
