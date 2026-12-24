import {
  amountToWords,
  computeInvoiceTotals,
  formatDisplayDate,
  formatInvoiceNumberOnly,
  round2,
} from '../shared/calculations';
import { getInvoiceTheme } from '../shared/invoiceThemes';
import type { BusinessSettings, Invoice, InvoiceThemeId } from '../shared/types';

export function PrintableInvoice({
  invoice,
  settings,
  themeId,
}: {
  invoice: Invoice;
  settings: BusinessSettings;
  themeId?: InvoiceThemeId;
}) {
  const theme = getInvoiceTheme(themeId ?? settings.invoiceTheme);
  const sym = settings.currencySymbol || '₹';
  const currLabel = sym === '₹' ? 'Rs.' : sym;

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

  const uniqueMethods = Array.from(
    new Set(invoice.payments.map((p) => p.method).filter(Boolean)),
  );
  const methodDisplay =
    uniqueMethods.length > 0
      ? uniqueMethods.join(', ')
      : invoice.balanceDue <= 0.009
        ? 'Settled'
        : 'Pending';

  const paymentStatusSentence =
    invoice.balanceDue <= 0.009
      ? uniqueMethods.length > 0
        ? `Received in ${uniqueMethods.join(', ')}`
        : 'Paid in Full'
      : invoice.paidAmount > 0
        ? `Paid ${currLabel} ${formatInvoiceNumberOnly(invoice.paidAmount)}${
            uniqueMethods.length > 0 ? ` (${uniqueMethods.join(', ')})` : ''
          } · Balance Due: ${currLabel} ${formatInvoiceNumberOnly(invoice.balanceDue)}`
        : `Payment Pending · Due by ${formatDisplayDate(invoice.dueDate)}`;

  const sellerHeaderName = settings.proprietorName
    ? `${settings.businessName} (${settings.proprietorName})`
    : settings.businessName;

  const buyerHeaderName = invoice.customerCompany
    ? `${invoice.customerCompany} (${invoice.customerName})`
    : invoice.customerName;

  const placeOfSupply =
    invoice.placeOfSupply || invoice.customerState || settings.stateName || '—';

  const declaration =
    settings.declarationText ||
    'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.';

  const signatoryLabel =
    settings.signatoryTitle ||
    (settings.proprietorName ? `${settings.proprietorName} (Proprietor)` : '');

  const cellBorder = { borderColor: theme.borderHex };

  return (
    <div className="print-only-container rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xs sm:p-8 print:p-0">
      {/* Top Header: Logo left, TAX INVOICE right */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex items-center gap-3">
          {settings.logoDataUrl ? (
            <img
              src={settings.logoDataUrl}
              alt={`${settings.businessName} logo`}
              className="max-h-20 max-w-[220px] object-contain"
            />
          ) : (
            <div className="flex items-center gap-3">
              <div
                className="flex size-12 shrink-0 items-center justify-center rounded-xl text-xl font-black text-white"
                style={{ backgroundColor: theme.primaryHex }}
              >
                {(settings.businessName || 'B').slice(0, 1).toUpperCase()}
              </div>
              <div>
                <div
                  className="text-lg font-extrabold tracking-tight"
                  style={{ color: theme.primaryHex }}
                >
                  {settings.businessName || 'Your Business'}
                </div>
                {settings.proprietorName && (
                  <div className="text-xs font-medium text-slate-500">
                    {settings.proprietorName}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="sm:text-right">
          <div
            className="text-[26px] leading-none font-extrabold tracking-tight"
            style={{ color: theme.primaryHex }}
          >
            TAX INVOICE
          </div>
          <div className="mt-1.5 text-xs font-medium text-slate-500">
            {invoice.copyLabel || settings.invoiceCopyLabel || 'Original for Recipient'}
          </div>
        </div>
      </div>

      {/* Accent divider bar */}
      <div
        className="mt-4 h-[3px] w-full rounded-full"
        style={{
          background: `linear-gradient(90deg, ${theme.accentHex}, ${theme.accentEndHex})`,
        }}
      />

      {/* Metadata Strip Box */}
      <div
        className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 border px-4 py-2.5 text-[11px] sm:grid-cols-3"
        style={{
          backgroundColor: theme.softBgHex,
          borderColor: theme.borderHex,
        }}
      >
        <div>
          <span className="font-bold text-slate-900">Invoice No: </span>
          <span className="font-mono font-semibold text-slate-800">
            {invoice.invoiceNumber}
          </span>
        </div>
        <div>
          <span className="font-bold text-slate-900">Invoice Date: </span>
          <span className="font-mono text-slate-800">
            {formatDisplayDate(invoice.issueDate)}
          </span>
        </div>
        <div>
          <span className="font-bold text-slate-900">Payment Method: </span>
          <span className="text-slate-800">{methodDisplay}</span>
        </div>
        <div>
          <span className="font-bold text-slate-900">Place of Supply: </span>
          <span className="text-slate-800">{placeOfSupply}</span>
        </div>
        <div>
          <span className="font-bold text-slate-900">Supply Type: </span>
          <span className="text-slate-800">
            {invoice.taxMode === 'igst' ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}
          </span>
        </div>
        <div>
          <span className="font-bold text-slate-900">Reverse Charge: </span>
          <span className="text-slate-800">{invoice.reverseCharge ? 'Yes' : 'No'}</span>
        </div>
      </div>

      {/* Seller & Buyer Box */}
      <div
        className="mt-3 grid grid-cols-1 border text-[11px] sm:grid-cols-2"
        style={cellBorder}
      >
        <div
          className="border-b p-3.5 sm:border-r sm:border-b-0"
          style={cellBorder}
        >
          <div
            className="font-bold tracking-wide uppercase"
            style={{ color: theme.primaryHex }}
          >
            SELLER (Billed From)
          </div>
          <div className="mt-1 font-bold text-slate-900">{sellerHeaderName}</div>
          {settings.aboutCompany && (
            <p className="mt-0.5 text-[10px] leading-snug text-slate-600">
              {settings.aboutCompany}
            </p>
          )}
          {settings.address && (
            <p className="mt-0.5 leading-relaxed whitespace-pre-line text-slate-700">
              {settings.address}
            </p>
          )}
          {settings.gstin && (
            <div className="mt-1 text-slate-800">
              <strong className="font-bold">GSTIN:</strong>{' '}
              <span className="font-mono">{settings.gstin}</span>
            </div>
          )}
          {settings.stateName && (
            <div className="text-slate-800">
              <strong className="font-bold">State:</strong> {settings.stateName}
            </div>
          )}
          {(settings.phone || settings.email) && (
            <div className="mt-0.5 text-slate-600">
              {settings.phone}
              {settings.phone && settings.email ? ' · ' : ''}
              {settings.email}
            </div>
          )}
        </div>

        <div className="p-3.5">
          <div
            className="font-bold tracking-wide uppercase"
            style={{ color: theme.primaryHex }}
          >
            BUYER (Billed To)
          </div>
          <div className="mt-1 font-bold text-slate-900">{buyerHeaderName}</div>
          {invoice.customerAddress && (
            <p className="mt-0.5 leading-relaxed whitespace-pre-line text-slate-700">
              {invoice.customerAddress}
            </p>
          )}
          {invoice.customerGstin && (
            <div className="mt-1 text-slate-800">
              <strong className="font-bold">GSTIN:</strong>{' '}
              <span className="font-mono">{invoice.customerGstin}</span>
            </div>
          )}
          {(invoice.customerState || invoice.placeOfSupply) && (
            <div className="text-slate-800">
              <strong className="font-bold">State:</strong>{' '}
              {invoice.customerState || invoice.placeOfSupply}
            </div>
          )}
          {(invoice.customerPhone || invoice.customerEmail) && (
            <div className="mt-0.5 text-slate-600">
              {invoice.customerPhone}
              {invoice.customerPhone && invoice.customerEmail ? ' · ' : ''}
              {invoice.customerEmail}
            </div>
          )}
        </div>
      </div>

      {/* Line Items Table */}
      <div className="mt-4 overflow-x-auto">
        <table
          className="w-full border-collapse border text-[11px]"
          style={cellBorder}
        >
          <thead>
            <tr
              className="text-white"
              style={{ backgroundColor: theme.primaryHex }}
            >
              <th
                className="w-10 border px-2 py-2.5 text-center font-bold"
                style={{ borderColor: theme.primaryHex }}
              >
                S.No
              </th>
              <th
                className="border px-2.5 py-2.5 text-left font-bold"
                style={{ borderColor: theme.primaryHex }}
              >
                Description of Goods
              </th>
              <th
                className="w-16 border px-2 py-2.5 text-center font-bold"
                style={{ borderColor: theme.primaryHex }}
              >
                HSN
              </th>
              <th
                className="w-16 border px-2 py-2.5 text-right font-bold"
                style={{ borderColor: theme.primaryHex }}
              >
                Qty
              </th>
              <th
                className="w-20 border px-2 py-2.5 text-right font-bold"
                style={{ borderColor: theme.primaryHex }}
              >
                Rate ({currLabel})
              </th>
              {hasAnyDiscount && (
                <th
                  className="w-20 border px-2 py-2.5 text-right font-bold"
                  style={{ borderColor: theme.primaryHex }}
                >
                  Disc. ({currLabel})
                </th>
              )}
              <th
                className="w-24 border px-2 py-2.5 text-right font-bold"
                style={{ borderColor: theme.primaryHex }}
              >
                Taxable Value ({currLabel})
              </th>
              {invoice.taxMode === 'igst' ? (
                <>
                  <th
                    className="w-14 border px-2 py-2.5 text-center font-bold"
                    style={{ borderColor: theme.primaryHex }}
                  >
                    IGST %
                  </th>
                  <th
                    className="w-24 border px-2 py-2.5 text-right font-bold"
                    style={{ borderColor: theme.primaryHex }}
                  >
                    IGST Amt ({currLabel})
                  </th>
                </>
              ) : (
                <>
                  <th
                    className="w-14 border px-2 py-2.5 text-center font-bold"
                    style={{ borderColor: theme.primaryHex }}
                  >
                    GST %
                  </th>
                  <th
                    className="w-20 border px-2 py-2.5 text-right font-bold"
                    style={{ borderColor: theme.primaryHex }}
                  >
                    CGST ({currLabel})
                  </th>
                  <th
                    className="w-20 border px-2 py-2.5 text-right font-bold"
                    style={{ borderColor: theme.primaryHex }}
                  >
                    SGST ({currLabel})
                  </th>
                </>
              )}
              <th
                className="w-24 border px-2.5 py-2.5 text-right font-bold"
                style={{ borderColor: theme.primaryHex }}
              >
                Total ({currLabel})
              </th>
            </tr>
          </thead>

          <tbody>
            {totals.items.map((item, idx) => (
              <tr
                key={item.id}
                style={{
                  backgroundColor: idx % 2 === 0 ? '#FFFFFF' : theme.altRowHex,
                }}
              >
                <td
                  className="border px-2 py-2 text-center font-mono text-slate-700"
                  style={cellBorder}
                >
                  {idx + 1}
                </td>
                <td
                  className="border px-2.5 py-2 font-medium text-slate-900"
                  style={cellBorder}
                >
                  <div>{item.productName}</div>
                  {item.taxInclusive && (
                    <div className="text-[10px] text-slate-500">Tax Inclusive Rate</div>
                  )}
                </td>
                <td
                  className="border px-2 py-2 text-center font-mono text-slate-700"
                  style={cellBorder}
                >
                  {item.hsnCode || '—'}
                </td>
                <td
                  className="border px-2 py-2 text-right font-mono tabular-nums text-slate-800"
                  style={cellBorder}
                >
                  {item.quantity}
                </td>
                <td
                  className="border px-2 py-2 text-right font-mono tabular-nums text-slate-800"
                  style={cellBorder}
                >
                  {formatInvoiceNumberOnly(item.unitPrice)}
                </td>
                {hasAnyDiscount && (
                  <td
                    className="border px-2 py-2 text-right font-mono tabular-nums text-slate-700"
                    style={cellBorder}
                  >
                    {item.discountAmount > 0 ? (
                      <span>
                        -{formatInvoiceNumberOnly(item.discountAmount)}
                        {item.discountType === 'percent' && item.discountValue > 0
                          ? ` (${item.discountValue}%)`
                          : ''}
                      </span>
                    ) : (
                      '0.00'
                    )}
                  </td>
                )}
                <td
                  className="border px-2 py-2 text-right font-mono tabular-nums text-slate-900"
                  style={cellBorder}
                >
                  {formatInvoiceNumberOnly(item.taxableAmount)}
                </td>
                {invoice.taxMode === 'igst' ? (
                  <>
                    <td
                      className="border px-2 py-2 text-center font-mono text-slate-800"
                      style={cellBorder}
                    >
                      {item.gstRate}%
                    </td>
                    <td
                      className="border px-2 py-2 text-right font-mono tabular-nums text-slate-800"
                      style={cellBorder}
                    >
                      {formatInvoiceNumberOnly(item.igstAmount)}
                    </td>
                  </>
                ) : (
                  <>
                    <td
                      className="border px-2 py-2 text-center font-mono text-slate-800"
                      style={cellBorder}
                    >
                      {item.gstRate}%
                    </td>
                    <td
                      className="border px-2 py-2 text-right font-mono tabular-nums text-slate-800"
                      style={cellBorder}
                    >
                      {formatInvoiceNumberOnly(item.cgstAmount)}
                    </td>
                    <td
                      className="border px-2 py-2 text-right font-mono tabular-nums text-slate-800"
                      style={cellBorder}
                    >
                      {formatInvoiceNumberOnly(item.sgstAmount)}
                    </td>
                  </>
                )}
                <td
                  className="border px-2.5 py-2 text-right font-mono font-semibold tabular-nums text-slate-900"
                  style={cellBorder}
                >
                  {formatInvoiceNumberOnly(item.lineTotal)}
                </td>
              </tr>
            ))}

            {/* Table Total Row */}
            <tr
              className="font-bold text-slate-900"
              style={{ backgroundColor: theme.totalRowBgHex }}
            >
              <td className="border px-2 py-2" style={cellBorder}></td>
              <td className="border px-2.5 py-2" style={cellBorder}>
                Total
              </td>
              <td className="border px-2 py-2" style={cellBorder}></td>
              <td
                className="border px-2 py-2 text-right font-mono tabular-nums"
                style={cellBorder}
              >
                {totalQty}
              </td>
              <td className="border px-2 py-2" style={cellBorder}></td>
              {hasAnyDiscount && (
                <td
                  className="border px-2 py-2 text-right font-mono tabular-nums"
                  style={cellBorder}
                >
                  {invoice.itemsDiscountTotal > 0
                    ? `-${formatInvoiceNumberOnly(invoice.itemsDiscountTotal)}`
                    : '0.00'}
                </td>
              )}
              <td
                className="border px-2 py-2 text-right font-mono tabular-nums"
                style={cellBorder}
              >
                {formatInvoiceNumberOnly(invoice.itemsTaxableTotal)}
              </td>
              {invoice.taxMode === 'igst' ? (
                <>
                  <td className="border px-2 py-2" style={cellBorder}></td>
                  <td
                    className="border px-2 py-2 text-right font-mono tabular-nums"
                    style={cellBorder}
                  >
                    {formatInvoiceNumberOnly(totals.igstTotal)}
                  </td>
                </>
              ) : (
                <>
                  <td className="border px-2 py-2" style={cellBorder}></td>
                  <td
                    className="border px-2 py-2 text-right font-mono tabular-nums"
                    style={cellBorder}
                  >
                    {formatInvoiceNumberOnly(totals.cgstTotal)}
                  </td>
                  <td
                    className="border px-2 py-2 text-right font-mono tabular-nums"
                    style={cellBorder}
                  >
                    {formatInvoiceNumberOnly(totals.sgstTotal)}
                  </td>
                </>
              )}
              <td
                className="border px-2.5 py-2 text-right font-mono tabular-nums"
                style={cellBorder}
              >
                {formatInvoiceNumberOnly(itemsNetSum)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Lower Summary Split: Amount in Words left, Tax & Totals Box right */}
      <div className="print-no-break mt-4 grid grid-cols-1 gap-6 sm:grid-cols-12">
        <div className="space-y-3 text-[11px] sm:col-span-6">
          <div>
            <div className="font-bold text-slate-900">Amount in words:</div>
            <div className="mt-0.5 leading-relaxed text-slate-700">
              {amountToWords(invoice.grandTotal, settings.currencyCode)}
            </div>
          </div>

          <div>
            <span className="font-bold text-slate-900">Payment: </span>
            <span className="text-slate-700">{paymentStatusSentence}</span>
          </div>

          {(invoice.notes || invoice.terms) && (
            <div className="space-y-1 pt-1 text-[10px] text-slate-600">
              {invoice.notes && (
                <div>
                  <strong className="text-slate-800">Notes: </strong>
                  {invoice.notes}
                </div>
              )}
              {invoice.terms && (
                <div>
                  <strong className="text-slate-800">Terms: </strong>
                  {invoice.terms}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="sm:col-span-6">
          <table
            className="w-full border-collapse border text-[11px]"
            style={cellBorder}
          >
            <tbody>
              <tr>
                <td
                  className="border px-3 py-1.5 text-slate-800"
                  style={cellBorder}
                >
                  Total Taxable Value
                </td>
                <td
                  className="border px-3 py-1.5 text-right font-mono tabular-nums text-slate-900"
                  style={cellBorder}
                >
                  {currLabel} {formatInvoiceNumberOnly(invoice.taxableSubtotal)}
                </td>
              </tr>

              {totals.gstSlabs.map((slab) =>
                invoice.taxMode === 'igst' ? (
                  <tr key={slab.gstRate}>
                    <td
                      className="border px-3 py-1.5 text-slate-800"
                      style={cellBorder}
                    >
                      IGST @ {slab.gstRate}%
                    </td>
                    <td
                      className="border px-3 py-1.5 text-right font-mono tabular-nums text-slate-900"
                      style={cellBorder}
                    >
                      {currLabel} {formatInvoiceNumberOnly(slab.igstAmount)}
                    </td>
                  </tr>
                ) : (
                  <tr key={slab.gstRate}>
                    <td
                      className="border px-3 py-1.5 text-slate-800"
                      style={cellBorder}
                    >
                      CGST @ {slab.gstRate / 2}% + SGST @ {slab.gstRate / 2}%
                    </td>
                    <td
                      className="border px-3 py-1.5 text-right font-mono tabular-nums text-slate-900"
                      style={cellBorder}
                    >
                      {currLabel} {formatInvoiceNumberOnly(slab.totalGst)}
                    </td>
                  </tr>
                ),
              )}

              {invoice.extraDiscountAmount > 0 && (
                <tr>
                  <td
                    className="border px-3 py-1.5 text-emerald-700"
                    style={cellBorder}
                  >
                    Additional Bill Discount
                    {invoice.extraDiscountType === 'percent'
                      ? ` (${invoice.extraDiscountValue}%)`
                      : ''}
                  </td>
                  <td
                    className="border px-3 py-1.5 text-right font-mono tabular-nums text-emerald-700"
                    style={cellBorder}
                  >
                    -{currLabel} {formatInvoiceNumberOnly(invoice.extraDiscountAmount)}
                  </td>
                </tr>
              )}

              {invoice.shippingCharge > 0 && (
                <tr>
                  <td
                    className="border px-3 py-1.5 text-slate-800"
                    style={cellBorder}
                  >
                    Shipping / Extra Charges
                  </td>
                  <td
                    className="border px-3 py-1.5 text-right font-mono tabular-nums text-slate-900"
                    style={cellBorder}
                  >
                    +{currLabel} {formatInvoiceNumberOnly(invoice.shippingCharge)}
                  </td>
                </tr>
              )}

              <tr>
                <td
                  className="border px-3 py-1.5 text-slate-800"
                  style={cellBorder}
                >
                  Round Off
                </td>
                <td
                  className="border px-3 py-1.5 text-right font-mono tabular-nums text-slate-900"
                  style={cellBorder}
                >
                  {invoice.roundOff < 0 ? '-' : ''}
                  {currLabel} {formatInvoiceNumberOnly(Math.abs(invoice.roundOff))}
                </td>
              </tr>

              <tr
                className="text-xs font-extrabold text-slate-900"
                style={{ backgroundColor: theme.totalRowBgHex }}
              >
                <td className="border px-3 py-2" style={cellBorder}>
                  Grand Total
                </td>
                <td
                  className="border px-3 py-2 text-right font-mono tabular-nums"
                  style={cellBorder}
                >
                  {currLabel} {formatInvoiceNumberOnly(invoice.grandTotal)}
                </td>
              </tr>

              {invoice.balanceDue > 0.009 && (
                <>
                  <tr>
                    <td
                      className="border px-3 py-1.5 text-emerald-700"
                      style={cellBorder}
                    >
                      Amount Paid
                    </td>
                    <td
                      className="border px-3 py-1.5 text-right font-mono font-semibold tabular-nums text-emerald-700"
                      style={cellBorder}
                    >
                      {currLabel} {formatInvoiceNumberOnly(invoice.paidAmount)}
                    </td>
                  </tr>
                  <tr className="bg-rose-50/70 font-bold text-rose-700">
                    <td className="border px-3 py-1.5" style={cellBorder}>
                      Balance Due
                    </td>
                    <td
                      className="border px-3 py-1.5 text-right font-mono tabular-nums"
                      style={cellBorder}
                    >
                      {currLabel} {formatInvoiceNumberOnly(invoice.balanceDue)}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Declaration & Authorised Signatory Box */}
      <div
        className="print-no-break mt-6 flex flex-col justify-between gap-6 rounded-md border p-4 sm:flex-row"
        style={cellBorder}
      >
        <div className="max-w-md text-[11px]">
          <div className="font-bold text-slate-900">Declaration</div>
          <p className="mt-1 leading-relaxed text-slate-700">{declaration}</p>
        </div>

        <div className="flex min-w-[210px] flex-col justify-between sm:items-end sm:text-right">
          <div className="text-[11px] font-bold text-slate-900">
            For {settings.businessName || 'Your Business'}
          </div>

          <div className="my-2 flex h-14 items-center justify-end">
            {settings.signatureDataUrl && (
              <img
                src={settings.signatureDataUrl}
                alt="Authorised signatory signature"
                className="max-h-14 max-w-[180px] object-contain"
              />
            )}
          </div>

          <div className="text-[11px]">
            <div className="font-semibold text-slate-800">Authorised Signatory</div>
            {signatoryLabel && <div className="text-slate-600">{signatoryLabel}</div>}
          </div>
        </div>
      </div>

      <p className="mt-3 text-center text-[10px] text-slate-400">
        This is a computer-generated invoice.
      </p>
    </div>
  );
}
