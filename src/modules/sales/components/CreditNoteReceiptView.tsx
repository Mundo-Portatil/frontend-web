import { PRIMARY_BUTTON_CLASS } from '../../../utils/formStyles';
import { formatDate } from '../../../utils/formatDate';
import type { CreditNoteReceipt } from '../models';

export function CreditNoteReceiptView({
  receipt,
}: {
  receipt: CreditNoteReceipt;
}) {
  return (
    <article
      aria-label={`Nota de Crédito ${receipt.creditNoteNumber}`}
      className="mx-auto w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-5 font-mono text-xs text-slate-900 shadow-sm print:border-0 print:p-0 print:shadow-none"
    >
      <header className="space-y-1 border-b border-dashed border-slate-300 pb-3 text-center">
        <h2 className="text-sm font-bold uppercase">{receipt.company.name}</h2>
        <p>RUC: {receipt.company.ruc}</p>
        <p className="font-sans text-[11px] text-slate-700">
          {receipt.company.address}
        </p>
        {receipt.company.phone && <p>Tel: {receipt.company.phone}</p>}
        <div className="mt-2 rounded border border-slate-300 px-2 py-1">
          <p className="font-bold">{receipt.documentTitle}</p>
          <p className="text-sm font-bold">{receipt.creditNoteNumber}</p>
        </div>
      </header>

      <section className="space-y-1 border-b border-dashed border-slate-300 pb-3 font-sans text-xs">
        <p>
          <span className="text-slate-500">Fecha emisión:</span>{' '}
          {formatDate(receipt.issuedAt)}
        </p>
        <p>
          <span className="text-slate-500">Doc. que modifica:</span>{' '}
          <span className="font-mono font-semibold">
            {receipt.originalSale.receiptNumber}
          </span>{' '}
          ({formatDate(receipt.originalSale.issuedAt)})
        </p>
        <p>
          <span className="text-slate-500">Tipo NC SUNAT:</span> Cód.{' '}
          <strong>{receipt.sunatReasonCode}</strong> — {receipt.reasonLabel}
        </p>
        <p>
          <span className="text-slate-500">Sustento:</span>{' '}
          {receipt.reasonDescription}
        </p>
        {receipt.warrantyCode && (
          <p>
            <span className="text-slate-500">Acta de garantía:</span>{' '}
            <span className="font-mono">{receipt.warrantyCode}</span>
          </p>
        )}
        <p>
          <span className="text-slate-500">Cliente:</span>{' '}
          {receipt.customer.name?.trim() || '—'}
        </p>
        {receipt.customer.docNumber && (
          <p>
            <span className="text-slate-500">{receipt.customer.docType}:</span>{' '}
            {receipt.customer.docNumber}
          </p>
        )}
        <p>
          <span className="text-slate-500">Emitido por:</span>{' '}
          {receipt.issuedByName || '—'}
        </p>
      </section>

      <table className="w-full border-collapse text-left text-[11px]">
        <thead>
          <tr className="border-b border-slate-300 text-slate-600">
            <th className="py-1">Producto devuelto</th>
            <th className="py-1 text-right">Cant</th>
            <th className="py-1 text-right">Importe</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {receipt.items.map((item, idx) => (
            <tr key={`${item.description}-${idx}`}>
              <td className="py-1.5 pr-2 font-sans">
                <p className="font-medium text-slate-900">{item.description}</p>
                {item.serialNumber && (
                  <p className="font-mono text-[10px] text-slate-600">
                    SERIE: {item.serialNumber}
                  </p>
                )}
              </td>
              <td className="py-1.5 text-right align-top tabular-nums">
                {item.quantity} {item.unitMeasure}
              </td>
              <td className="py-1.5 text-right align-top font-semibold tabular-nums">
                S/ {item.subtotal.toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="space-y-1 border-t border-dashed border-slate-300 pt-3 text-right">
        <p>
          OP. GRAVADAS:{' '}
          <span className="tabular-nums">
            S/ {receipt.taxableAmount.toFixed(2)}
          </span>
        </p>
        <p>
          IGV (18%):{' '}
          <span className="tabular-nums">S/ {receipt.igvAmount.toFixed(2)}</span>
        </p>
        <p className="text-sm font-bold">
          TOTAL ACREDITADO:{' '}
          <span className="tabular-nums">
            S/ {receipt.totalAmount.toFixed(2)}
          </span>
        </p>
      </section>

      <section className="space-y-1 border-t border-dashed border-slate-300 pt-3 font-sans text-[11px] text-slate-700">
        <p className="font-semibold">SON: {receipt.amountInWords}</p>
      </section>

      <footer className="space-y-1 border-t border-dashed border-slate-300 pt-3 text-center text-[10px] text-slate-600">
        <p className="break-all rounded bg-slate-50 p-1.5 font-mono print:bg-transparent print:p-0">
          QR SUNAT: {receipt.qrPayload}
        </p>
        <p className="break-all">Consulta CPE: {receipt.consultationUrl}</p>
      </footer>

      <div className="pt-2 text-center print:hidden">
        <button
          type="button"
          className={PRIMARY_BUTTON_CLASS}
          onClick={() => window.print()}
        >
          Imprimir Nota de Crédito
        </button>
      </div>
    </article>
  );
}
