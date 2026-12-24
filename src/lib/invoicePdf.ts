import { jsPDF } from 'jspdf';
import {
  amountToWords,
  computeInvoiceTotals,
  formatDisplayDate,
  formatInvoiceNumberOnly,
  round2,
} from '../shared/calculations';
import { getInvoiceTheme } from '../shared/invoiceThemes';
import type { BusinessSettings, Invoice } from '../shared/types';

export interface GeneratedPdfResult {
  filename: string;
  blob: Blob;
  base64: string;
}

interface NormalizedImage {
  dataUrl: string;
  width: number;
  height: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [26, 35, 106];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function pdfCurrLabel(sym?: string): string {
  const s = sym || '₹';
  if (s === '₹') return 'Rs.';
  if (s === '€') return 'EUR';
  return s;
}

function stripBase64Prefix(dataUri: string): string {
  const idx = dataUri.indexOf(',');
  return idx >= 0 ? dataUri.slice(idx + 1) : dataUri;
}

async function normalizeImageToPng(dataUrl: string): Promise<NormalizedImage | null> {
  if (!dataUrl || typeof Image === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = Math.max(1, img.naturalWidth || img.width || 200);
        const h = Math.max(1, img.naturalHeight || img.height || 80);
        const maxSide = 900;
        const scale = Math.min(1, maxSide / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        resolve({ dataUrl: canvas.toDataURL('image/png'), width: cw, height: ch });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function fitDimensions(
  natW: number,
  natH: number,
  maxW: number,
  maxH: number,
): { w: number; h: number } {
  const scale = Math.min(maxW / natW, maxH / natH);
  return { w: natW * scale, h: natH * scale };
}

/** Builds a clean A4 GST Tax Invoice PDF matching the selected theme, logo, and signature. */
export async function buildInvoicePdf(
  invoice: Invoice,
  settings: BusinessSettings,
): Promise<GeneratedPdfResult> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 12;
  const contentW = pageW - margin * 2; // 186mm

  const theme = getInvoiceTheme(settings.invoiceTheme);
  const cPrimary = hexToRgb(theme.primaryHex);
  const cAccent = hexToRgb(theme.accentHex);
  const cSoft = hexToRgb(theme.softBgHex);
  const cTotalBg = hexToRgb(theme.totalRowBgHex);
  const cAlt = hexToRgb(theme.altRowHex);
  const cBorder = hexToRgb(theme.borderHex);

  const currLabel = pdfCurrLabel(settings.currencySymbol);
  const totals = computeInvoiceTotals({
    items: invoice.items,
    taxMode: invoice.taxMode,
    extraDiscountType: invoice.extraDiscountType,
    extraDiscountValue: invoice.extraDiscountValue,
    extraDiscountBeforeTax: invoice.extraDiscountBeforeTax,
    shippingCharge: invoice.shippingCharge,
    roundOffEnabled: invoice.roundOffEnabled,
  });

  const hasAnyDiscount = totals.items.some((item) => item.discountAmount > 0.001);
  const totalQty = round2(totals.items.reduce((sum, item) => sum + item.quantity, 0));
  const itemsNetSum = round2(totals.items.reduce((sum, item) => sum + item.lineTotal, 0));

  const [logoImg, sigImg] = await Promise.all([
    normalizeImageToPng(settings.logoDataUrl),
    normalizeImageToPng(settings.signatureDataUrl),
  ]);

  let y = 14;

  // --- Header: Logo/Name left, TAX INVOICE right ---
  let headerBottomY = y + 14;
  if (logoImg) {
    const fitted = fitDimensions(logoImg.width, logoImg.height, 56, 18);
    doc.addImage(logoImg.dataUrl, 'PNG', margin, y, fitted.w, fitted.h, undefined, 'FAST');
    headerBottomY = Math.max(headerBottomY, y + fitted.h + 1);
  } else {
    doc.setFillColor(...cPrimary);
    doc.roundedRect(margin, y, 11, 11, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    const mono = (settings.businessName || 'B').slice(0, 1).toUpperCase();
    doc.text(mono, margin + 5.5, y + 7.5, { align: 'center' });

    doc.setTextColor(...cPrimary);
    doc.setFontSize(13);
    doc.text(settings.businessName || 'Your Business', margin + 14, y + 5.2);
    if (settings.proprietorName) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(settings.proprietorName, margin + 14, y + 10);
    }
    headerBottomY = Math.max(headerBottomY, y + 13);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...cPrimary);
  doc.text('TAX INVOICE', pageW - margin, y + 7, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    invoice.copyLabel || settings.invoiceCopyLabel || 'Original for Recipient',
    pageW - margin,
    y + 12.2,
    { align: 'right' },
  );

  y = headerBottomY + 2;

  // Accent bar
  doc.setFillColor(...cAccent);
  doc.rect(margin, y, contentW, 1, 'F');
  y += 3.5;

  // --- Metadata strip ---
  const uniqueMethods = Array.from(
    new Set(invoice.payments.map((p) => p.method).filter(Boolean)),
  );
  const methodDisplay =
    uniqueMethods.length > 0
      ? uniqueMethods.join(', ')
      : invoice.balanceDue <= 0.009
        ? 'Settled'
        : 'Pending';
  const placeOfSupply =
    invoice.placeOfSupply || invoice.customerState || settings.stateName || '-';
  const supplyType =
    invoice.taxMode === 'igst' ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)';

  doc.setFillColor(...cSoft);
  doc.setDrawColor(...cBorder);
  doc.setLineWidth(0.25);
  doc.rect(margin, y, contentW, 14, 'FD');

  const metaCols = [margin + 3, margin + 65, margin + 127];
  const drawMetaPair = (colX: number, rowY: number, label: string, val: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(label, colX, rowY);
    const lw = doc.getTextWidth(label);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(doc.splitTextToSize(val, 58 - lw)[0] || '', colX + lw + 1, rowY);
  };
  drawMetaPair(metaCols[0], y + 5, 'Invoice No:', invoice.invoiceNumber);
  drawMetaPair(metaCols[1], y + 5, 'Invoice Date:', formatDisplayDate(invoice.issueDate));
  drawMetaPair(metaCols[2], y + 5, 'Payment:', methodDisplay);
  drawMetaPair(metaCols[0], y + 10.5, 'Place of Supply:', placeOfSupply);
  drawMetaPair(metaCols[1], y + 10.5, 'Supply Type:', supplyType);
  drawMetaPair(metaCols[2], y + 10.5, 'Reverse Charge:', invoice.reverseCharge ? 'Yes' : 'No');

  y += 16.5;

  // --- Seller & Buyer 2-Column Box ---
  const halfW = contentW / 2;
  const padX = 3.5;
  const innerW = halfW - padX * 2;

  const sellerLines: { text: string; bold?: boolean; muted?: boolean }[] = [];
  const sellerHeader = settings.proprietorName
    ? `${settings.businessName} (${settings.proprietorName})`
    : settings.businessName || 'Your Business';
  sellerLines.push({ text: sellerHeader, bold: true });
  if (settings.aboutCompany) {
    for (const l of doc.splitTextToSize(settings.aboutCompany, innerW)) {
      sellerLines.push({ text: l, muted: true });
    }
  }
  if (settings.address) {
    for (const l of doc.splitTextToSize(settings.address, innerW)) {
      sellerLines.push({ text: l });
    }
  }
  if (settings.gstin) sellerLines.push({ text: `GSTIN: ${settings.gstin}` });
  if (settings.stateName) sellerLines.push({ text: `State: ${settings.stateName}` });
  if (settings.phone || settings.email) {
    const contact = [settings.phone, settings.email].filter(Boolean).join(' · ');
    for (const l of doc.splitTextToSize(contact, innerW)) {
      sellerLines.push({ text: l, muted: true });
    }
  }

  const buyerLines: { text: string; bold?: boolean; muted?: boolean }[] = [];
  const buyerHeader = invoice.customerCompany
    ? `${invoice.customerCompany} (${invoice.customerName})`
    : invoice.customerName;
  buyerLines.push({ text: buyerHeader, bold: true });
  if (invoice.customerAddress) {
    for (const l of doc.splitTextToSize(invoice.customerAddress, innerW)) {
      buyerLines.push({ text: l });
    }
  }
  if (invoice.customerGstin) buyerLines.push({ text: `GSTIN: ${invoice.customerGstin}` });
  if (invoice.customerState || invoice.placeOfSupply) {
    buyerLines.push({ text: `State: ${invoice.customerState || invoice.placeOfSupply}` });
  }
  if (invoice.customerPhone || invoice.customerEmail) {
    const contact = [invoice.customerPhone, invoice.customerEmail].filter(Boolean).join(' · ');
    for (const l of doc.splitTextToSize(contact, innerW)) {
      buyerLines.push({ text: l, muted: true });
    }
  }

  const boxH = Math.max(24, 9 + Math.max(sellerLines.length, buyerLines.length) * 4.2);
  doc.setDrawColor(...cBorder);
  doc.rect(margin, y, contentW, boxH, 'S');
  doc.line(margin + halfW, y, margin + halfW, y + boxH);

  const renderPartyCol = (
    startX: number,
    heading: string,
    lines: { text: string; bold?: boolean; muted?: boolean }[],
  ) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...cPrimary);
    doc.text(heading, startX + padX, y + 5);

    let ly = y + 9.5;
    doc.setFontSize(8.2);
    for (const ln of lines) {
      doc.setFont('helvetica', ln.bold ? 'bold' : 'normal');
      if (ln.muted) doc.setTextColor(100, 116, 139);
      else doc.setTextColor(15, 23, 42);
      doc.text(ln.text, startX + padX, ly);
      ly += 4.2;
    }
  };

  renderPartyCol(margin, 'SELLER (BILLED FROM)', sellerLines);
  renderPartyCol(margin + halfW, 'BUYER (BILLED TO)', buyerLines);

  y += boxH + 4;

  // --- Items Table ---
  type ColDef = { key: string; label: string; w: number; align: 'left' | 'center' | 'right' };
  const cols: ColDef[] = (() => {
    if (invoice.taxMode === 'igst') {
      return hasAnyDiscount
        ? [
            { key: 'sno', label: 'S.No', w: 9, align: 'center' },
            { key: 'name', label: 'Description of Goods', w: 54, align: 'left' },
            { key: 'hsn', label: 'HSN', w: 16, align: 'center' },
            { key: 'qty', label: 'Qty', w: 15, align: 'right' },
            { key: 'rate', label: `Rate`, w: 19, align: 'right' },
            { key: 'disc', label: `Disc.`, w: 17, align: 'right' },
            { key: 'taxable', label: `Taxable`, w: 20, align: 'right' },
            { key: 'gstPct', label: 'IGST%', w: 11, align: 'center' },
            { key: 'igst', label: `IGST`, w: 13, align: 'right' },
            { key: 'total', label: `Total`, w: 12, align: 'right' },
          ]
        : [
            { key: 'sno', label: 'S.No', w: 9, align: 'center' },
            { key: 'name', label: 'Description of Goods', w: 63, align: 'left' },
            { key: 'hsn', label: 'HSN', w: 16, align: 'center' },
            { key: 'qty', label: 'Qty', w: 16, align: 'right' },
            { key: 'rate', label: `Rate (${currLabel})`, w: 21, align: 'right' },
            { key: 'taxable', label: `Taxable`, w: 22, align: 'right' },
            { key: 'gstPct', label: 'IGST%', w: 12, align: 'center' },
            { key: 'igst', label: 'IGST Amt', w: 14, align: 'right' },
            { key: 'total', label: `Total`, w: 13, align: 'right' },
          ];
    }
    return hasAnyDiscount
      ? [
          { key: 'sno', label: 'S.No', w: 8, align: 'center' },
          { key: 'name', label: 'Description of Goods', w: 46, align: 'left' },
          { key: 'hsn', label: 'HSN', w: 14, align: 'center' },
          { key: 'qty', label: 'Qty', w: 13, align: 'right' },
          { key: 'rate', label: 'Rate', w: 17, align: 'right' },
          { key: 'disc', label: 'Disc.', w: 16, align: 'right' },
          { key: 'taxable', label: 'Taxable', w: 19, align: 'right' },
          { key: 'gstPct', label: 'GST%', w: 11, align: 'center' },
          { key: 'cgst', label: 'CGST', w: 14, align: 'right' },
          { key: 'sgst', label: 'SGST', w: 14, align: 'right' },
          { key: 'total', label: 'Total', w: 14, align: 'right' },
        ]
      : [
          { key: 'sno', label: 'S.No', w: 9, align: 'center' },
          { key: 'name', label: 'Description of Goods', w: 54, align: 'left' },
          { key: 'hsn', label: 'HSN', w: 15, align: 'center' },
          { key: 'qty', label: 'Qty', w: 14, align: 'right' },
          { key: 'rate', label: 'Rate', w: 19, align: 'right' },
          { key: 'taxable', label: 'Taxable', w: 20, align: 'right' },
          { key: 'gstPct', label: 'GST%', w: 11, align: 'center' },
          { key: 'cgst', label: 'CGST', w: 14, align: 'right' },
          { key: 'sgst', label: 'SGST', w: 14, align: 'right' },
          { key: 'total', label: 'Total', w: 16, align: 'right' },
        ];
  })();

  const drawTableHeader = () => {
    const hdrH = 7.5;
    doc.setFillColor(...cPrimary);
    doc.rect(margin, y, contentW, hdrH, 'F');
    doc.setDrawColor(...cPrimary);
    doc.rect(margin, y, contentW, hdrH, 'S');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    let cx = margin;
    for (const col of cols) {
      const tx =
        col.align === 'center'
          ? cx + col.w / 2
          : col.align === 'right'
            ? cx + col.w - 1.5
            : cx + 1.8;
      doc.text(col.label, tx, y + 5, { align: col.align });
      cx += col.w;
    }
    y += hdrH;
  };

  drawTableHeader();

  const nameColW = cols.find((c) => c.key === 'name')?.w ?? 50;
  totals.items.forEach((item, idx) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    const wrappedName: string[] = doc.splitTextToSize(item.productName, nameColW - 3.5);
    if (item.taxInclusive) wrappedName.push('(Tax Inclusive Rate)');
    const rowH = Math.max(7, wrappedName.length * 3.8 + 3);

    if (y + rowH > pageH - 22) {
      doc.addPage();
      y = 14;
      drawTableHeader();
    }

    if (idx % 2 === 1) {
      doc.setFillColor(...cAlt);
      doc.rect(margin, y, contentW, rowH, 'F');
    }
    doc.setDrawColor(...cBorder);
    doc.rect(margin, y, contentW, rowH, 'S');

    let cx = margin;
    for (const col of cols) {
      if (cx > margin) doc.line(cx, y, cx, y + rowH);
      doc.setFont('helvetica', col.key === 'total' ? 'bold' : 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(15, 23, 42);

      if (col.key === 'sno') {
        doc.text(String(idx + 1), cx + col.w / 2, y + 4.6, { align: 'center' });
      } else if (col.key === 'name') {
        wrappedName.forEach((line, li) => {
          doc.text(line, cx + 1.8, y + 4.4 + li * 3.8);
        });
      } else {
        let cellText = '';
        if (col.key === 'hsn') cellText = item.hsnCode || '-';
        else if (col.key === 'qty') cellText = `${item.quantity}`;
        else if (col.key === 'rate') cellText = formatInvoiceNumberOnly(item.unitPrice);
        else if (col.key === 'disc') {
          cellText =
            item.discountAmount > 0 ? `-${formatInvoiceNumberOnly(item.discountAmount)}` : '0.00';
        } else if (col.key === 'taxable') cellText = formatInvoiceNumberOnly(item.taxableAmount);
        else if (col.key === 'gstPct') cellText = `${item.gstRate}%`;
        else if (col.key === 'cgst') cellText = formatInvoiceNumberOnly(item.cgstAmount);
        else if (col.key === 'sgst') cellText = formatInvoiceNumberOnly(item.sgstAmount);
        else if (col.key === 'igst') cellText = formatInvoiceNumberOnly(item.igstAmount);
        else if (col.key === 'total') cellText = formatInvoiceNumberOnly(item.lineTotal);

        const tx =
          col.align === 'center'
            ? cx + col.w / 2
            : col.align === 'right'
              ? cx + col.w - 1.5
              : cx + 1.8;
        doc.text(cellText, tx, y + 4.6, { align: col.align });
      }
      cx += col.w;
    }
    y += rowH;
  });

  // Table Total Row
  const totRowH = 7.5;
  if (y + totRowH > pageH - 22) {
    doc.addPage();
    y = 14;
  }
  doc.setFillColor(...cTotalBg);
  doc.rect(margin, y, contentW, totRowH, 'FD');
  let cx = margin;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  for (const col of cols) {
    if (cx > margin) doc.line(cx, y, cx, y + totRowH);
    let cellText = '';
    if (col.key === 'name') cellText = 'Total';
    else if (col.key === 'qty') cellText = `${totalQty}`;
    else if (col.key === 'disc') {
      cellText =
        invoice.itemsDiscountTotal > 0
          ? `-${formatInvoiceNumberOnly(invoice.itemsDiscountTotal)}`
          : '0.00';
    } else if (col.key === 'taxable') {
      cellText = formatInvoiceNumberOnly(invoice.itemsTaxableTotal);
    } else if (col.key === 'cgst') cellText = formatInvoiceNumberOnly(totals.cgstTotal);
    else if (col.key === 'sgst') cellText = formatInvoiceNumberOnly(totals.sgstTotal);
    else if (col.key === 'igst') cellText = formatInvoiceNumberOnly(totals.igstTotal);
    else if (col.key === 'total') cellText = formatInvoiceNumberOnly(itemsNetSum);

    if (cellText) {
      const tx =
        col.align === 'center'
          ? cx + col.w / 2
          : col.align === 'right'
            ? cx + col.w - 1.5
            : cx + 1.8;
      doc.text(cellText, tx, y + 5, { align: col.align });
    }
    cx += col.w;
  }
  y += totRowH + 5;

  // --- Lower Summary Split ---
  const summaryRows: { label: string; value: string; bold?: boolean; bg?: [number, number, number]; color?: [number, number, number] }[] = [
    {
      label: 'Total Taxable Value',
      value: `${currLabel} ${formatInvoiceNumberOnly(invoice.taxableSubtotal)}`,
    },
  ];
  for (const slab of totals.gstSlabs) {
    if (invoice.taxMode === 'igst') {
      summaryRows.push({
        label: `IGST @ ${slab.gstRate}%`,
        value: `${currLabel} ${formatInvoiceNumberOnly(slab.igstAmount)}`,
      });
    } else {
      summaryRows.push({
        label: `CGST @ ${slab.gstRate / 2}% + SGST @ ${slab.gstRate / 2}%`,
        value: `${currLabel} ${formatInvoiceNumberOnly(slab.totalGst)}`,
      });
    }
  }
  if (invoice.extraDiscountAmount > 0) {
    summaryRows.push({
      label: 'Additional Bill Discount',
      value: `-${currLabel} ${formatInvoiceNumberOnly(invoice.extraDiscountAmount)}`,
      color: [4, 120, 87],
    });
  }
  if (invoice.shippingCharge > 0) {
    summaryRows.push({
      label: 'Shipping / Extra Charges',
      value: `+${currLabel} ${formatInvoiceNumberOnly(invoice.shippingCharge)}`,
    });
  }
  summaryRows.push({
    label: 'Round Off',
    value: `${invoice.roundOff < 0 ? '-' : ''}${currLabel} ${formatInvoiceNumberOnly(Math.abs(invoice.roundOff))}`,
  });
  summaryRows.push({
    label: 'Grand Total',
    value: `${currLabel} ${formatInvoiceNumberOnly(invoice.grandTotal)}`,
    bold: true,
    bg: cTotalBg,
  });
  if (invoice.balanceDue > 0.009) {
    summaryRows.push({
      label: 'Amount Paid',
      value: `${currLabel} ${formatInvoiceNumberOnly(invoice.paidAmount)}`,
      color: [4, 120, 87],
    });
    summaryRows.push({
      label: 'Balance Due',
      value: `${currLabel} ${formatInvoiceNumberOnly(invoice.balanceDue)}`,
      bold: true,
      bg: [255, 241, 242],
      color: [190, 18, 60],
    });
  }

  const neededSummaryH = Math.max(summaryRows.length * 6.5 + 36, 56);
  if (y + neededSummaryH > pageH - 12) {
    doc.addPage();
    y = 14;
  }

  // Left: Amount in words + payment summary + notes/terms
  const leftW = 94;
  let ly = y + 3.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Amount in words:', margin, ly);
  ly += 4;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  for (const l of doc.splitTextToSize(
    amountToWords(invoice.grandTotal, settings.currencyCode),
    leftW,
  )) {
    doc.text(l, margin, ly);
    ly += 4;
  }
  ly += 2;
  const paymentSentence =
    invoice.balanceDue <= 0.009
      ? uniqueMethods.length > 0
        ? `Received in ${uniqueMethods.join(', ')}`
        : 'Paid in Full'
      : invoice.paidAmount > 0
        ? `Paid ${currLabel} ${formatInvoiceNumberOnly(invoice.paidAmount)} · Balance Due: ${currLabel} ${formatInvoiceNumberOnly(invoice.balanceDue)}`
        : `Payment Pending · Due by ${formatDisplayDate(invoice.dueDate)}`;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Payment: ', margin, ly);
  const pw = doc.getTextWidth('Payment: ');
  doc.setFont('helvetica', 'normal');
  doc.text(doc.splitTextToSize(paymentSentence, leftW - pw)[0] || '', margin + pw, ly);
  ly += 5;

  if (invoice.notes) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);
    for (const l of doc.splitTextToSize(`Notes: ${invoice.notes}`, leftW)) {
      doc.text(l, margin, ly);
      ly += 3.6;
    }
  }
  if (invoice.terms) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);
    for (const l of doc.splitTextToSize(`Terms: ${invoice.terms}`, leftW)) {
      doc.text(l, margin, ly);
      ly += 3.6;
    }
  }

  // Right: Totals Table
  const sumX = margin + 98;
  const sumW = contentW - 98; // 88mm
  const sumLabelW = 54;
  let ry = y;
  doc.setDrawColor(...cBorder);
  for (const row of summaryRows) {
    const rh = row.bold ? 7 : 6;
    if (row.bg) {
      doc.setFillColor(...row.bg);
      doc.rect(sumX, ry, sumW, rh, 'FD');
    } else {
      doc.rect(sumX, ry, sumW, rh, 'S');
    }
    doc.line(sumX + sumLabelW, ry, sumX + sumLabelW, ry + rh);
    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(row.bold ? 8.3 : 7.8);
    doc.setTextColor(...(row.color ?? [15, 23, 42]));
    doc.text(row.label, sumX + 2.5, ry + rh * 0.65);
    doc.text(row.value, sumX + sumW - 2.5, ry + rh * 0.65, { align: 'right' });
    ry += rh;
  }

  y = Math.max(ly, ry) + 6;

  // --- Bottom Declaration & Authorised Signatory Box ---
  const declText =
    settings.declarationText ||
    'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.';
  const declLines: string[] = doc.splitTextToSize(declText, 104);
  const footH = Math.max(28, 12 + declLines.length * 3.8);

  if (y + footH + 10 > pageH - 8) {
    doc.addPage();
    y = 14;
  }

  doc.setDrawColor(...cBorder);
  doc.roundedRect(margin, y, contentW, footH, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('Declaration', margin + 4, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  declLines.forEach((line, li) => {
    doc.text(line, margin + 4, y + 10 + li * 3.8);
  });

  // Right signatory block
  const sigRightX = pageW - margin - 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(`For ${settings.businessName || 'Your Business'}`, sigRightX, y + 5.5, {
    align: 'right',
  });

  if (sigImg) {
    const fitted = fitDimensions(sigImg.width, sigImg.height, 42, 12);
    doc.addImage(
      sigImg.dataUrl,
      'PNG',
      sigRightX - fitted.w,
      y + 7.5,
      fitted.w,
      fitted.h,
      undefined,
      'FAST',
    );
  }

  const sigLabel =
    settings.signatoryTitle ||
    (settings.proprietorName ? `${settings.proprietorName} (Proprietor)` : '');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(30, 41, 59);
  doc.text('Authorised Signatory', sigRightX, y + footH - (sigLabel ? 6 : 3.5), {
    align: 'right',
  });
  if (sigLabel) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(sigLabel, sigRightX, y + footH - 2.5, { align: 'right' });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(148, 163, 184);
  doc.text('This is a computer-generated invoice.', pageW / 2, y + footH + 5, {
    align: 'center',
  });

  const safeBase = (invoice.invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${safeBase}.pdf`;
  const blob = doc.output('blob');
  const dataUri = doc.output('datauristring');
  const base64 = stripBase64Prefix(dataUri);

  return { filename, blob, base64 };
}
