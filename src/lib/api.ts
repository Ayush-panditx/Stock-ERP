import { Capacitor } from '@capacitor/core';
import type {
  BusinessSettings,
  Customer,
  CustomerWithStats,
  DashboardSummary,
  Invoice,
  InvoiceCreatePayload,
  Payment,
  PaymentMethod,
  Product,
} from '../shared/types';
import { localStore, type BackupPayload } from './localStore';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Authorization: 'Bearer ' + sessionStorage.getItem('stock.session'),
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (res.status === 401) window.dispatchEvent(new Event('stock-expired'));
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

function useLocalOffline(): boolean {
  return Capacitor.isNativePlatform();
}

export const api = {
  getDashboard: () =>
    useLocalOffline() ? localStore.getDashboard() : request<DashboardSummary>('/api/dashboard'),

  getSettings: () =>
    useLocalOffline() ? localStore.getSettings() : request<BusinessSettings>('/api/settings'),
  updateSettings: (data: Partial<BusinessSettings>) =>
    useLocalOffline()
      ? localStore.updateSettings(data)
      : request<BusinessSettings>('/api/settings', {
          method: 'PUT',
          body: JSON.stringify(data),
        }),

  resetDemoData: async () => {
    if (useLocalOffline()) {
      await localStore.resetDemoData();
      return { ok: true };
    }
    return request<{ ok: boolean }>('/api/admin/reset-demo', { method: 'POST' });
  },
  clearAllData: async () => {
    if (useLocalOffline()) {
      await localStore.clearAllData();
      return { ok: true };
    }
    return request<{ ok: boolean }>('/api/admin/clear-all', { method: 'POST' });
  },
  importBackup: async (data: BackupPayload) => {
    if (useLocalOffline()) {
      await localStore.importBackup(data);
      return { ok: true };
    }
    return request<{ ok: boolean }>('/api/admin/import-backup', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  listProducts: () =>
    useLocalOffline() ? localStore.listProducts() : request<Product[]>('/api/products'),
  createProduct: (data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>) =>
    useLocalOffline()
      ? localStore.createProduct(data)
      : request<Product>('/api/products', { method: 'POST', body: JSON.stringify(data) }),
  updateProduct: (
    id: string,
    data: Partial<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>,
  ) =>
    useLocalOffline()
      ? localStore.updateProduct(id, data)
      : request<Product>(`/api/products/${id}`, {
          method: 'PUT',
          body: JSON.stringify(data),
        }),
  deleteProduct: async (id: string) => {
    if (useLocalOffline()) {
      await localStore.deleteProduct(id);
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/products/${id}`, { method: 'DELETE' });
  },

  listCustomers: () =>
    useLocalOffline()
      ? localStore.listCustomers()
      : request<CustomerWithStats[]>('/api/customers'),
  createCustomer: (data: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>) =>
    useLocalOffline()
      ? localStore.createCustomer(data)
      : request<CustomerWithStats>('/api/customers', {
          method: 'POST',
          body: JSON.stringify(data),
        }),
  updateCustomer: (
    id: string,
    data: Partial<Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>>,
  ) =>
    useLocalOffline()
      ? localStore.updateCustomer(id, data)
      : request<CustomerWithStats>(`/api/customers/${id}`, {
          method: 'PUT',
          body: JSON.stringify(data),
        }),
  deleteCustomer: async (id: string) => {
    if (useLocalOffline()) {
      await localStore.deleteCustomer(id);
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/customers/${id}`, { method: 'DELETE' });
  },
  addCustomerPayment: (
    customerId: string,
    data: {
      amount: number;
      paymentDate: string;
      method: PaymentMethod;
      reference?: string;
      invoiceId?: string;
    },
  ) =>
    useLocalOffline()
      ? localStore.addCustomerPayment(customerId, data)
      : request<{ appliedPayments: Payment[]; updatedInvoices: Invoice[] }>(
          `/api/customers/${customerId}/payments`,
          { method: 'POST', body: JSON.stringify(data) },
        ),

  getNextInvoiceNumber: async () =>
    useLocalOffline()
      ? { invoiceNumber: await localStore.getNextInvoiceNumber() }
      : request<{ invoiceNumber: string }>('/api/invoices/next-number'),
  listInvoices: (customerId?: string) =>
    useLocalOffline()
      ? localStore.listInvoices(customerId)
      : request<Invoice[]>(
          customerId
            ? `/api/invoices?customerId=${encodeURIComponent(customerId)}`
            : '/api/invoices',
        ),
  getInvoice: (id: string) =>
    useLocalOffline() ? localStore.getInvoice(id) : request<Invoice>(`/api/invoices/${id}`),
  createInvoice: (data: InvoiceCreatePayload) =>
    useLocalOffline()
      ? localStore.createInvoice(data)
      : request<Invoice>('/api/invoices', { method: 'POST', body: JSON.stringify(data) }),
  updateInvoice: (id: string, data: InvoiceCreatePayload) =>
    useLocalOffline()
      ? localStore.updateInvoice(id, data)
      : request<Invoice>(`/api/invoices/${id}`, {
          method: 'PUT',
          body: JSON.stringify(data),
        }),
  deleteInvoice: async (id: string) => {
    if (useLocalOffline()) {
      await localStore.deleteInvoice(id);
      return { ok: true };
    }
    return request<{ ok: boolean }>(`/api/invoices/${id}`, { method: 'DELETE' });
  },

  addInvoicePayment: (
    invoiceId: string,
    data: {
      amount: number;
      paymentDate: string;
      method: PaymentMethod;
      reference?: string;
    },
  ) =>
    useLocalOffline()
      ? localStore.addInvoicePayment(invoiceId, data)
      : request<Invoice>(`/api/invoices/${invoiceId}/payments`, {
          method: 'POST',
          body: JSON.stringify(data),
        }),
  deletePayment: (paymentId: string) =>
    useLocalOffline()
      ? localStore.deletePayment(paymentId)
      : request<{ ok: boolean; invoice: Invoice | null }>(`/api/payments/${paymentId}`, {
          method: 'DELETE',
        }),
};
