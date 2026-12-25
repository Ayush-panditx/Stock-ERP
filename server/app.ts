import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { LedgerDatabase } from './db.ts';

export function createApp(ledger: LedgerDatabase, staticDir?: string, accounts?: express.Router): express.Express {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  if (accounts) app.use('/api', accounts);

  // Dashboard
  app.get('/api/dashboard', (_req, res) => {
    res.json(ledger.getDashboardSummary());
  });

  // Settings
  app.get('/api/settings', (_req, res) => {
    res.json(ledger.getSettings());
  });

  app.put('/api/settings', (req, res) => {
    try {
      res.json(ledger.setSettings(req.body ?? {}));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/admin/reset-demo', (_req, res) => {
    try {
      ledger.clearAllData();
      ledger.seedSampleData();
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/admin/clear-all', (_req, res) => {
    try {
      ledger.clearAllData();
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/admin/import-backup', (req, res) => {
    try {
      ledger.importBackup(req.body ?? {});
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Products
  app.get('/api/products', (_req, res) => {
    res.json(ledger.listProducts());
  });

  app.post('/api/products', (req, res) => {
    try {
      const created = ledger.createProduct(req.body);
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.put('/api/products/:id', (req, res) => {
    try {
      const updated = ledger.updateProduct(req.params.id, req.body);
      if (!updated) return res.status(404).json({ error: 'Product not found' });
      return res.json(updated);
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/products/:id', (req, res) => {
    const deleted = ledger.deleteProduct(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Product not found' });
    return res.json({ ok: true });
  });

  // Customers
  app.get('/api/customers', (_req, res) => {
    res.json(ledger.listCustomersWithStats());
  });

  app.post('/api/customers', (req, res) => {
    try {
      const created = ledger.createCustomer(req.body);
      res.status(201).json(ledger.getCustomer(created.id) ?? created);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.put('/api/customers/:id', (req, res) => {
    try {
      const updated = ledger.updateCustomer(req.params.id, req.body);
      if (!updated) return res.status(404).json({ error: 'Customer not found' });
      return res.json(ledger.getCustomer(updated.id) ?? updated);
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/customers/:id', (req, res) => {
    const deleted = ledger.deleteCustomer(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Customer not found' });
    return res.json({ ok: true });
  });

  app.post('/api/customers/:id/payments', (req, res) => {
    try {
      const result = ledger.addCustomerBulkPayment(req.params.id, req.body ?? {});
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Invoices
  app.get('/api/invoices/next-number', (_req, res) => {
    res.json({ invoiceNumber: ledger.nextInvoiceNumber() });
  });

  app.get('/api/invoices', (req, res) => {
    const customerId =
      typeof req.query.customerId === 'string' && req.query.customerId
        ? req.query.customerId
        : undefined;
    res.json(ledger.listInvoices(customerId));
  });

  app.get('/api/invoices/:id', (req, res) => {
    const invoice = ledger.getInvoice(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    return res.json(invoice);
  });

  app.post('/api/invoices', (req, res) => {
    try {
      const created = ledger.createInvoice(req.body);
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.put('/api/invoices/:id', (req, res) => {
    try {
      const updated = ledger.updateInvoice(req.params.id, req.body);
      if (!updated) return res.status(404).json({ error: 'Invoice not found' });
      return res.json(updated);
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/invoices/:id', (req, res) => {
    const deleted = ledger.deleteInvoice(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Invoice not found' });
    return res.json({ ok: true });
  });

  // Payments on invoice
  app.post('/api/invoices/:id/payments', (req, res) => {
    try {
      const updatedInvoice = ledger.addInvoicePayment(req.params.id, req.body ?? {});
      res.status(201).json(updatedInvoice);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/payments/:id', (req, res) => {
    const result = ledger.deletePayment(req.params.id);
    if (!result.deleted) return res.status(404).json({ error: 'Payment not found' });
    return res.json({ ok: true, invoice: result.invoice });
  });

  // Serve built frontend in production if present
  if (staticDir && fs.existsSync(staticDir)) {
    app.use(
      express.static(staticDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store');
          }
        },
      }),
    );
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  return app;
}
