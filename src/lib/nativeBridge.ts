import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { formatInvoiceNumberOnly } from '../shared/calculations';
import type { BusinessSettings, Invoice } from '../shared/types';
import { buildInvoicePdf } from './invoicePdf';

interface InvoicePrintPlugin {
  print(options: { jobName: string }): Promise<void>;
  savePdf(options: { filename: string; base64Data: string }): Promise<{ uri: string; location: string }>;
  sharePdf(options: {
    filename: string;
    base64Data: string;
    text: string;
    phone?: string;
    preferWhatsApp?: boolean;
  }): Promise<{ target: string }>;
}

const InvoicePrint = registerPlugin<InvoicePrintPlugin>('InvoicePrint');

export function isNativeMobile(): boolean {
  return Capacitor.isNativePlatform();
}

export async function printInvoiceDocument(jobName: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await InvoicePrint.print({ jobName });
      return;
    } catch {
      // Fall back to window.print if plugin unavailable
    }
  }

  const prevTitle = document.title;
  document.title = jobName;
  const restore = () => {
    document.title = prevTitle;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  window.print();
  setTimeout(restore, 1000);
}

function triggerBrowserDownloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function buildWhatsAppSummary(invoice: Invoice, settings: BusinessSettings): string {
  const sym = settings.currencySymbol === '₹' ? 'Rs.' : settings.currencySymbol || 'Rs.';
  const total = `${sym} ${formatInvoiceNumberOnly(invoice.grandTotal)}`;
  const due =
    invoice.balanceDue > 0.009
      ? ` | Balance Due: ${sym} ${formatInvoiceNumberOnly(invoice.balanceDue)}`
      : ' | Paid in Full';
  return `Tax Invoice ${invoice.invoiceNumber} from ${settings.businessName || 'Stock ERP'}\nTotal: ${total}${due}`;
}

function normalizePhoneDigits(phone?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

/** Downloads ONLY the generated A4 PDF invoice (no HTML files). */
export async function downloadInvoicePdf(
  invoice: Invoice,
  settings: BusinessSettings,
): Promise<{ filename: string; location?: string }> {
  const pdf = await buildInvoicePdf(invoice, settings);

  if (Capacitor.isNativePlatform()) {
    try {
      const saved = await InvoicePrint.savePdf({
        filename: pdf.filename,
        base64Data: pdf.base64,
      });
      return { filename: pdf.filename, location: saved.location };
    } catch {
      const res = await Filesystem.writeFile({
        path: pdf.filename,
        data: pdf.base64,
        directory: Directory.Documents,
      });
      return { filename: pdf.filename, location: res.uri };
    }
  }

  triggerBrowserDownloadBlob(pdf.filename, pdf.blob);
  return { filename: pdf.filename };
}

/** Generates a real PDF invoice and shares it directly to WhatsApp or the native share sheet. */
export async function shareInvoicePdf(
  invoice: Invoice,
  settings: BusinessSettings,
  options?: { whatsapp?: boolean },
): Promise<{ filename: string; mode: 'whatsapp' | 'native_share' | 'web_share' | 'download_and_wa' }> {
  const pdf = await buildInvoicePdf(invoice, settings);
  const summaryText = buildWhatsAppSummary(invoice, settings);
  const preferWhatsApp = options?.whatsapp !== false;

  if (Capacitor.isNativePlatform()) {
    try {
      const res = await InvoicePrint.sharePdf({
        filename: pdf.filename,
        base64Data: pdf.base64,
        text: summaryText,
        phone: invoice.customerPhone || '',
        preferWhatsApp,
      });
      return {
        filename: pdf.filename,
        mode: res.target === 'whatsapp' ? 'whatsapp' : 'native_share',
      };
    } catch {
      const cached = await Filesystem.writeFile({
        path: pdf.filename,
        data: pdf.base64,
        directory: Directory.Cache,
      });
      await Share.share({
        title: `Invoice ${invoice.invoiceNumber}`,
        text: summaryText,
        url: cached.uri,
        dialogTitle: `Share ${pdf.filename}`,
      });
      return { filename: pdf.filename, mode: 'native_share' };
    }
  }

  // Mobile/modern browsers supporting native file sharing (attaches real PDF to WhatsApp / Share sheet)
  if (typeof File !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
    try {
      const pdfFile = new File([pdf.blob], pdf.filename, { type: 'application/pdf' });
      if (navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          title: `Invoice ${invoice.invoiceNumber}`,
          text: summaryText,
          files: [pdfFile],
        });
        return { filename: pdf.filename, mode: 'web_share' };
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { filename: pdf.filename, mode: 'web_share' };
      }
    }
  }

  // Desktop fallback: download the PDF and open WhatsApp Web/App with bill summary ready to attach PDF
  triggerBrowserDownloadBlob(pdf.filename, pdf.blob);
  const digits = normalizePhoneDigits(invoice.customerPhone);
  const waUrl = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(summaryText)}`
    : `https://wa.me/?text=${encodeURIComponent(summaryText)}`;
  try {
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  } catch {
    // Ignore popup blocks in automated browsers
  }
  return { filename: pdf.filename, mode: 'download_and_wa' };
}

export async function exportJsonBackupFile(
  filename: string,
  jsonContent: string,
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const result = await Filesystem.writeFile({
      path: filename,
      data: jsonContent,
      directory: Directory.Cache,
    });
    await Share.share({
      title: 'Stock ERP Backup',
      text: 'Stock ERP inventory, customers, and invoices backup',
      url: result.uri,
      dialogTitle: 'Save or Share Stock ERP Backup',
    });
    return;
  }

  triggerBrowserDownloadBlob(filename, new Blob([jsonContent], { type: 'application/json' }));
}
