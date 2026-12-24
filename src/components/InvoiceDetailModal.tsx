import { useEffect, useState } from 'react';
import { Download, ImagePlus, Pencil, PlusCircle, Printer, Share2, Trash2 } from 'lucide-react';
import { downloadInvoicePdf, printInvoiceDocument, shareInvoicePdf } from '../lib/nativeBridge';
import { formatCurrency } from '../shared/calculations';
import type { BusinessSettings, Invoice, InvoiceThemeId } from '../shared/types';
import { PrintableInvoice } from './PrintableInvoice';
import { ConfirmDialog, Modal } from './ui';

export function InvoiceDetailModal({
  invoice,
  settings,
  autoPrint = false,
  onClearAutoPrint,
  onClose,
  onRecordPayment,
  onEditInvoice,
  onDeletePayment,
  onOpenSettings,
  onNotify,
}: {
  invoice: Invoice | null;
  settings: BusinessSettings;
  autoPrint?: boolean;
  onClearAutoPrint?: () => void;
  onClose: () => void;
  onRecordPayment: (invoice: Invoice) => void;
  onEditInvoice: (invoice: Invoice) => void;
  onDeletePayment: (paymentId: string) => Promise<void>;
  onOpenSettings: () => void;
  onChangeTheme?: (themeId: InvoiceThemeId) => Promise<void>;
  onNotify?: (kind: 'success' | 'info' | 'error', msg: string) => void;
}) {
  const [confirmPayId, setConfirmPayId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyAction, setBusyAction] = useState<'download' | 'share' | null>(null);

  useEffect(() => {
    if (!invoice || !autoPrint) return;
    onClearAutoPrint?.();
    const safeInv = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
    const timer = setTimeout(() => {
      void printInvoiceDocument(`Invoice_${safeInv}`);
    }, 150);
    return () => clearTimeout(timer);
  }, [invoice, autoPrint, onClearAutoPrint]);

  if (!invoice) return null;

  const sym = settings.currencySymbol || '₹';

  const handlePrint = () => {
    const safeInv = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
    void printInvoiceDocument(`Invoice_${safeInv}`);
  };

  const handleDownloadPdf = async () => {
    setBusyAction('download');
    try {
      const res = await downloadInvoicePdf(invoice, settings);
      onNotify?.(
        'success',
        res.location ? `Saved PDF to ${res.location}` : `Downloaded ${res.filename}`,
      );
    } catch (err) {
      onNotify?.('error', (err as Error).message || 'Failed to generate PDF');
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareWhatsApp = async () => {
    setBusyAction('share');
    try {
      const res = await shareInvoicePdf(invoice, settings, { whatsapp: true });
      if (res.mode === 'download_and_wa') {
        onNotify?.('info', `Downloaded ${res.filename} — attach it in the opened WhatsApp chat`);
      } else {
        onNotify?.('success', `Sharing ${res.filename}`);
      }
    } catch (err) {
      onNotify?.('error', (err as Error).message || 'Failed to share PDF');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <>
      <Modal
        open={Boolean(invoice)}
        onClose={onClose}
        title={`Invoice ${invoice.invoiceNumber}`}
        subtitle={`Issued ${invoice.issueDate} · Due ${invoice.dueDate}`}
        maxWidth="max-w-4xl"
      >
        {/* Top Action Bar (hidden when printing) */}
        <div className="no-print mb-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {invoice.balanceDue > 0.009 && (
                <button
                  type="button"
                  onClick={() => onRecordPayment(invoice)}
                  style={{
                    backgroundColor: 'var(--erp-btn-primary)',
                    color: 'var(--erp-btn-text)',
                  }}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-[10px] px-4 text-[13px] font-semibold transition-opacity hover:opacity-90"
                >
                  <PlusCircle className="size-4" strokeWidth={1.75} />
                  Record Payment ({formatCurrency(invoice.balanceDue, sym)} due)
                </button>
              )}
              <button
                type="button"
                onClick={() => onEditInvoice(invoice)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Pencil className="size-4" />
                Edit Invoice
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                <ImagePlus className="size-4 text-blue-600" />
                {settings.logoDataUrl ? 'Change Logo / Sign' : 'Add Company Logo'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadPdf()}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
              >
                <Download className="size-4 text-blue-600" />
                {busyAction === 'download' ? 'Preparing PDF...' : 'Download PDF'}
              </button>
              <button
                type="button"
                onClick={() => void handleShareWhatsApp()}
                disabled={busyAction !== null}
                style={{
                  borderColor: 'var(--erp-border)',
                  backgroundColor: 'var(--erp-surface)',
                  color: 'var(--erp-text-primary)',
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-[10px] border px-3.5 text-[13px] font-medium transition-colors hover:bg-[var(--erp-surface-secondary)] disabled:opacity-50"
              >
                <Share2 className="size-4" style={{ color: 'var(--erp-accent)' }} strokeWidth={1.75} />
                {busyAction === 'share' ? 'Sharing...' : 'Share'}
              </button>
              <button
                type="button"
                onClick={handlePrint}
                style={{
                  backgroundColor: 'var(--erp-btn-primary)',
                  color: 'var(--erp-btn-text)',
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-[10px] px-4 text-[13px] font-semibold transition-opacity hover:opacity-90"
              >
                <Printer className="size-4" strokeWidth={1.75} />
                Print PDF
              </button>
            </div>
          </div>
        </div>

        {/* Printable Tax Invoice */}
        <div>
          <PrintableInvoice invoice={invoice} settings={settings} />
        </div>

        {/* Payment History (hidden when printing) */}
        <div className="no-print mt-6 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Customer Payment History ({invoice.payments.length})
            </h3>
            {invoice.balanceDue > 0.009 && (
              <button
                type="button"
                onClick={() => onRecordPayment(invoice)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                + Add Payment
              </button>
            )}
          </div>

          {invoice.payments.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              No payments recorded for this invoice yet.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {invoice.payments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold text-emerald-700">
                        +{formatCurrency(p.amount, sym)}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                        {p.method}
                      </span>
                      <span className="font-mono text-xs text-slate-500">{p.paymentDate}</span>
                    </div>
                    {p.reference && (
                      <p className="mt-0.5 text-xs text-slate-500">Ref: {p.reference}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmPayId(p.id)}
                    aria-label="Remove payment entry"
                    className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmPayId)}
        onClose={() => setConfirmPayId(null)}
        title="Remove Payment Entry?"
        message="This will delete this payment record and recalculate the invoice's remaining balance due."
        confirmLabel="Remove Payment"
        loading={deleting}
        onConfirm={async () => {
          if (!confirmPayId) return;
          setDeleting(true);
          try {
            await onDeletePayment(confirmPayId);
            setConfirmPayId(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </>
  );
}
