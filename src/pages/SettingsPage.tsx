import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eraser,
  ImagePlus,
  Palette,
  PenTool,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { exportJsonBackupFile } from '../lib/nativeBridge';
import type { BackupPayload } from '../lib/localStore';
import { APP_UI_THEMES } from '../shared/appThemes';
import type {
  AppUiThemeId,
  BusinessSettings,
  CustomerWithStats,
  Invoice,
  Product,
  TaxDisplayMode,
} from '../shared/types';
import { ConfirmDialog, Modal } from '../components/ui';

async function fileToOptimizedDataUrl(
  file: File,
  maxWidth = 640,
  maxHeight = 280,
): Promise<string> {
  if (file.type === 'image/svg+xml') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read SVG file.'));
      reader.readAsDataURL(file);
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

const CURRENCY_CODE_MAP: Record<string, string> = {
  '₹': 'INR',
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
};

export function SettingsPage({
  settings,
  uiTheme = 'ocean_blue',
  onSelectUiTheme,
  products,
  customers,
  invoices,
  onSaveSettings,
  onResetDemo,
  onClearAll,
  onImportBackup,
}: {
  settings: BusinessSettings;
  uiTheme?: AppUiThemeId;
  onSelectUiTheme?: (themeId: AppUiThemeId) => void;
  products: Product[];
  customers: CustomerWithStats[];
  invoices: Invoice[];
  onSaveSettings: (patch: Partial<BusinessSettings>) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onImportBackup: (data: BackupPayload) => Promise<void>;
}) {
  const [form, setForm] = useState<BusinessSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [imageError, setImageError] = useState('');
  const [confirmMode, setConfirmMode] = useState<'reset' | 'clear' | null>(null);
  const [busyAdmin, setBusyAdmin] = useState(false);
  const [sigPadOpen, setSigPadOpen] = useState(false);
  const [hasSigStrokes, setHasSigStrokes] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const clearSigCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSigStrokes(false);
  };

  const handleSigPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    drawingRef.current = true;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setHasSigStrokes(true);
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleSigPointerUp = () => {
    drawingRef.current = false;
  };

  const applyDrawnSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas || !hasSigStrokes) return;
    const dataUrl = canvas.toDataURL('image/png');
    setForm((prev) => ({ ...prev, signatureDataUrl: dataUrl }));
    setSigPadOpen(false);
  };

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleImagePick = async (
    field: 'logoDataUrl' | 'signatureDataUrl',
    file: File | undefined,
  ) => {
    if (!file) return;
    setImageError('');
    try {
      const dataUrl = await fileToOptimizedDataUrl(
        file,
        field === 'logoDataUrl' ? 600 : 480,
        field === 'logoDataUrl' ? 240 : 180,
      );
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
    } catch (err) {
      setImageError((err as Error).message);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(form);
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      products,
      customers,
      invoices,
    };
    await exportJsonBackupFile(
      `stock-erp-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2),
    );
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setImageError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      await onImportBackup(parsed);
    } catch (err) {
      setImageError(`Failed to restore backup: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
          Business, Logo &amp; Tax Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Upload your company logo and signature, and configure GST seller details shown on printed invoices.
        </p>
      </div>

      {/* App UI Theme Selector */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              <span className="inline-flex items-center gap-2">
                <Palette className="size-4 text-blue-600" />
                App UI Theme
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Choose how the app interface looks—from crisp light themes to frosted dark mode and custom accents.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {APP_UI_THEMES.map((t) => {
            const active = uiTheme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-ui-theme-btn={t.id}
                onClick={() => onSelectUiTheme?.(t.id)}
                className={`relative flex flex-col rounded-2xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-blue-600 bg-blue-50/40 ring-2 ring-blue-500/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      t.isDark
                        ? 'bg-slate-800 text-slate-100'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {t.isDark ? 'Dark' : 'Light'}
                  </span>
                  {active && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      <Check className="size-3" />
                      Active
                    </span>
                  )}
                </div>

                {/* Mini Phone UI Preview Swatch */}
                <div
                  className="mt-3 w-full space-y-1.5 rounded-xl border p-2.5"
                  style={{
                    backgroundColor: t.canvasHex,
                    borderColor: t.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.1)',
                  }}
                >
                  <div
                    className="h-3.5 w-full rounded-md"
                    style={{ backgroundColor: t.cardHex }}
                  />
                  <div className="flex items-center gap-1.5">
                    <div
                      className="h-4 flex-1 rounded-md"
                      style={{ backgroundColor: t.softHex }}
                    />
                    <div
                      className="h-4 w-8 rounded-md"
                      style={{ backgroundColor: t.accentHex }}
                    />
                  </div>
                  <div
                    className="mx-auto h-2.5 w-3/4 rounded-full"
                    style={{
                      backgroundColor: t.isDark ? 'rgba(255,255,255,0.15)' : 'rgba(15,23,42,0.1)',
                    }}
                  />
                </div>

                <div className="mt-2.5 text-sm font-bold text-slate-900">{t.name}</div>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{t.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        {/* Company Logo & Signature Section */}
        <h2 className="text-base font-bold text-slate-900">
          Company Logo &amp; Authorised Signature
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          These appear on the top-left and bottom-right of every printed tax invoice.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {/* Logo Upload */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-slate-600 uppercase">
                Company Logo
              </span>
              {form.logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, logoDataUrl: '' })}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
                >
                  <X className="size-3.5" />
                  Remove
                </button>
              )}
            </div>

            <div
              className="mt-3 flex h-28 items-center justify-center rounded-xl border border-dashed border-slate-300 p-3"
              style={{ backgroundColor: '#ffffff' }}
            >
              {form.logoDataUrl ? (
                <img
                  src={form.logoDataUrl}
                  alt="Company logo preview"
                  className="max-h-22 max-w-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">No logo uploaded yet</span>
              )}
            </div>

            <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100">
              <ImagePlus className="size-4 text-blue-600" />
              <span>{form.logoDataUrl ? 'Change Company Logo' : 'Upload Company Logo'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="sr-only"
                onChange={(e) => handleImagePick('logoDataUrl', e.target.files?.[0])}
              />
            </label>
          </div>

          {/* Signature Upload */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-slate-600 uppercase">
                Authorised Signature (Optional)
              </span>
              {form.signatureDataUrl && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, signatureDataUrl: '' })}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
                >
                  <X className="size-3.5" />
                  Remove
                </button>
              )}
            </div>

            <div
              className="mt-3 flex h-28 items-center justify-center rounded-xl border border-dashed border-slate-300 p-3"
              style={{ backgroundColor: '#ffffff' }}
            >
              {form.signatureDataUrl ? (
                <img
                  src={form.signatureDataUrl}
                  alt="Authorised signature preview"
                  className="max-h-20 max-w-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">No signature image uploaded</span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setHasSigStrokes(false);
                  setSigPadOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
              >
                <PenTool className="size-4" />
                <span>Draw Signature</span>
              </button>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100">
                <Upload className="size-4 text-blue-600" />
                <span>
                  {form.signatureDataUrl ? 'Upload New Image' : 'Upload Signature Image'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="sr-only"
                  onChange={(e) => handleImagePick('signatureDataUrl', e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
        </div>

        {imageError && (
          <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            {imageError}
          </p>
        )}

        {/* Seller Profile */}
        <h2 className="mt-8 border-t border-slate-200 pt-6 text-base font-bold text-slate-900">
          About My Company &amp; Seller Profile (Billed From on Invoices)
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="set-bname" className="block text-xs font-semibold text-slate-700">
              Business / Company Name
            </label>
            <input
              id="set-bname"
              type="text"
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="set-prop" className="block text-xs font-semibold text-slate-700">
              Proprietor / Contact Name
            </label>
            <input
              id="set-prop"
              type="text"
              value={form.proprietorName}
              onChange={(e) => setForm({ ...form, proprietorName: e.target.value })}
              placeholder="e.g., Abu Shaid"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="set-about" className="block text-xs font-semibold text-slate-700">
              About Company / Business Tagline
            </label>
            <input
              id="set-about"
              type="text"
              value={form.aboutCompany ?? ''}
              onChange={(e) => setForm({ ...form, aboutCompany: e.target.value })}
              placeholder="e.g., Wholesale Electronics, Hardware & GST Supply since 2018"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="set-gstin" className="block text-xs font-semibold text-slate-700">
              Seller GSTIN
            </label>
            <input
              id="set-gstin"
              type="text"
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 uppercase"
            />
          </div>
          <div>
            <label htmlFor="set-state" className="block text-xs font-semibold text-slate-700">
              Seller State (with Code)
            </label>
            <input
              id="set-state"
              type="text"
              value={form.stateName}
              onChange={(e) => setForm({ ...form, stateName: e.target.value })}
              placeholder="e.g., Delhi (07)"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="set-phone" className="block text-xs font-semibold text-slate-700">
              Phone
            </label>
            <input
              id="set-phone"
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="set-email" className="block text-xs font-semibold text-slate-700">
              Email
            </label>
            <input
              id="set-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="set-addr" className="block text-xs font-semibold text-slate-700">
              Registered Business Address
            </label>
            <textarea
              id="set-addr"
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        {/* Invoicing, Declaration & Signatory */}
        <h2 className="mt-8 border-t border-slate-200 pt-6 text-base font-bold text-slate-900">
          Invoicing, Declaration &amp; GST Defaults
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="set-curr" className="block text-xs font-semibold text-slate-700">
              Currency Symbol
            </label>
            <select
              id="set-curr"
              value={form.currencySymbol}
              onChange={(e) => {
                const sym = e.target.value;
                setForm({
                  ...form,
                  currencySymbol: sym,
                  currencyCode: CURRENCY_CODE_MAP[sym] ?? 'INR',
                });
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="₹">₹ (INR / Rs.)</option>
              <option value="$">$ (USD)</option>
              <option value="€">€ (EUR)</option>
              <option value="£">£ (GBP)</option>
            </select>
          </div>
          <div>
            <label htmlFor="set-prefix" className="block text-xs font-semibold text-slate-700">
              Invoice Prefix
            </label>
            <input
              id="set-prefix"
              type="text"
              value={form.invoicePrefix}
              onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="set-gst" className="block text-xs font-semibold text-slate-700">
              Default GST Rate (%)
            </label>
            <input
              id="set-gst"
              type="number"
              step="1"
              min="0"
              max="100"
              value={form.defaultGstRate}
              onChange={(e) =>
                setForm({ ...form, defaultGstRate: Number(e.target.value) || 0 })
              }
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="set-taxmode" className="block text-xs font-semibold text-slate-700">
              Default Supply Type
            </label>
            <select
              id="set-taxmode"
              value={form.taxDisplayMode}
              onChange={(e) =>
                setForm({ ...form, taxDisplayMode: e.target.value as TaxDisplayMode })
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="cgst_sgst">Intra-State (CGST + SGST)</option>
              <option value="igst">Inter-State (IGST)</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="set-sigtitle" className="block text-xs font-semibold text-slate-700">
              Authorised Signatory Name / Title
            </label>
            <input
              id="set-sigtitle"
              type="text"
              value={form.signatoryTitle}
              onChange={(e) => setForm({ ...form, signatoryTitle: e.target.value })}
              placeholder="e.g., Abu Shaid (Proprietor)"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="set-copylabel" className="block text-xs font-semibold text-slate-700">
              Default Copy Label
            </label>
            <input
              id="set-copylabel"
              type="text"
              value={form.invoiceCopyLabel}
              onChange={(e) => setForm({ ...form, invoiceCopyLabel: e.target.value })}
              placeholder="Original for Recipient"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="set-decl" className="block text-xs font-semibold text-slate-700">
              Invoice Declaration Text
            </label>
            <textarea
              id="set-decl"
              rows={2}
              value={form.declarationText}
              onChange={(e) => setForm({ ...form, declarationText: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="set-terms" className="block text-xs font-semibold text-slate-700">
              Default Invoice Terms
            </label>
            <input
              id="set-terms"
              type="text"
              value={form.defaultTerms}
              onChange={(e) => setForm({ ...form, defaultTerms: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="size-4" />
            {saving ? 'Saving...' : 'Save Settings & Branding'}
          </button>
        </div>
      </form>

      {/* Data Management */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-bold text-slate-900">Data Backup &amp; Workspace Reset</h2>
        <p className="mt-1 text-xs text-slate-500">
          Export your records anytime or reset sample demo entries when you are ready to enter real business data.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="size-4" />
            Export JSON Backup
          </button>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-100">
            <Upload className="size-4" />
            <span>Import JSON Backup</span>
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                void handleImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setConfirmMode('reset')}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-100"
          >
            <RotateCcw className="size-4" />
            Reset to Sample Demo Data
          </button>
          <button
            type="button"
            onClick={() => setConfirmMode('clear')}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
          >
            <Trash2 className="size-4" />
            Clear All Data (Start Fresh)
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmMode !== null}
        onClose={() => setConfirmMode(null)}
        title={confirmMode === 'clear' ? 'Clear All Data?' : 'Reset to Sample Demo Data?'}
        message={
          confirmMode === 'clear'
            ? 'This will permanently erase all products, customers, invoices, and payments so you can start completely fresh.'
            : 'This will replace all current products, customers, invoices, and payments with the initial sample dataset.'
        }
        confirmLabel={confirmMode === 'clear' ? 'Clear Everything' : 'Reset Demo Data'}
        loading={busyAdmin}
        onConfirm={async () => {
          setBusyAdmin(true);
          try {
            if (confirmMode === 'clear') await onClearAll();
            else if (confirmMode === 'reset') await onResetDemo();
            setConfirmMode(null);
          } finally {
            setBusyAdmin(false);
          }
        }}
      />

      <Modal
        open={sigPadOpen}
        onClose={() => setSigPadOpen(false)}
        title="Draw Authorised Signature"
        subtitle="Sign inside the white box using your finger or mouse, then tap Use Signature."
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div
            className="overflow-hidden rounded-xl border border-slate-300 shadow-inner"
            style={{ backgroundColor: '#ffffff' }}
          >
            <canvas
              ref={sigCanvasRef}
              width={480}
              height={180}
              onPointerDown={handleSigPointerDown}
              onPointerMove={handleSigPointerMove}
              onPointerUp={handleSigPointerUp}
              onPointerCancel={handleSigPointerUp}
              style={{ touchAction: 'none', backgroundColor: '#ffffff' }}
              className="block aspect-[8/3] w-full cursor-crosshair"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={clearSigCanvas}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Eraser className="size-3.5" />
              Clear
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSigPadOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!hasSigStrokes}
                onClick={applyDrawnSignature}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Check className="size-3.5" />
                Use Signature
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
