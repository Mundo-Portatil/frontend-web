import { PRIMARY_BUTTON_CLASS } from '../../../utils/formStyles';
import { formatDate } from '../../../utils/formatDate';
import type { WarrantyActResponse } from '../models';

export function WarrantyActView({ act }: { act: WarrantyActResponse }) {
  return (
    <article
      aria-label={`Acta de Garantía ${act.code}`}
      className="mx-auto w-full max-w-2xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-900 shadow-sm print:max-w-none print:border-0 print:p-0 print:shadow-none"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-4">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold uppercase">{act.company.name}</h2>
          <p className="font-mono">RUC: {act.company.ruc}</p>
          <p className="text-slate-600">{act.company.address}</p>
          {act.company.phone && <p className="text-slate-600">Tel: {act.company.phone}</p>}
        </div>
        <div className="rounded-lg border border-slate-300 px-3 py-2 text-right">
          <p className="text-[11px] font-bold uppercase text-slate-700">
            {act.documentTitle}
          </p>
          <p className="font-mono text-base font-bold">{act.code}</p>
          <p className="text-[11px] font-semibold text-brand-700 print:text-black">
            {act.typeLabel}
          </p>
        </div>
      </header>

      <section className="grid gap-3 rounded-lg bg-slate-50 p-3.5 sm:grid-cols-2 print:border print:border-slate-200 print:bg-transparent">
        <div className="space-y-1">
          <p>
            <span className="text-slate-500">Fecha de atención:</span>{' '}
            <strong>{formatDate(act.issuedAt)}</strong>
          </p>
          <p>
            <span className="text-slate-500">Sede de recepción:</span>{' '}
            <strong>{act.receptionLocationName}</strong>
          </p>
          <p>
            <span className="text-slate-500">Atendido por:</span>{' '}
            {act.processedByName || '—'}
          </p>
        </div>
        <div className="space-y-1">
          <p>
            <span className="text-slate-500">Comprobante original:</span>{' '}
            <strong className="font-mono">{act.originalSale.receiptNumber}</strong>{' '}
            ({formatDate(act.originalSale.issuedAt)})
          </p>
          <p>
            <span className="text-slate-500">Cliente:</span>{' '}
            <strong>{act.customer.name?.trim() || '—'}</strong>
          </p>
          {act.customer.docNumber && (
            <p>
              <span className="text-slate-500">{act.customer.docType}:</span>{' '}
              {act.customer.docNumber}
            </p>
          )}
        </div>
        <div className="border-t border-slate-200 pt-2 sm:col-span-2">
          <p>
            <span className="text-slate-500">Motivo reportado:</span>{' '}
            <strong>{act.reason}</strong>
          </p>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
          1. Productos recibidos del cliente
        </h3>
        <table className="w-full border-collapse border border-slate-200 text-left">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="border-b border-slate-200 px-3 py-1.5">Producto</th>
              <th className="border-b border-slate-200 px-3 py-1.5 text-right">
                Cant.
              </th>
              <th className="border-b border-slate-200 px-3 py-1.5">
                Condición / Destino
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {act.receivedItems.map((item, idx) => (
              <tr key={`rec-${idx}`}>
                <td className="px-3 py-2">
                  <p className="font-medium text-slate-900">
                    {item.description}
                    {item.isGift ? ' (Regalo)' : ''}
                  </p>
                  {item.serialNumber && (
                    <p className="font-mono text-[11px] text-slate-600">
                      Serie recibida: {item.serialNumber}
                    </p>
                  )}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">
                  {item.quantity}
                </td>
                <td className="px-3 py-2 text-slate-700">
                  {item.dispositionLabel}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {act.deliveredItems.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            2. Productos entregados al cliente en reemplazo
          </h3>
          <table className="w-full border-collapse border border-slate-200 text-left">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="border-b border-slate-200 px-3 py-1.5">
                  Producto entregado
                </th>
                <th className="border-b border-slate-200 px-3 py-1.5 text-right">
                  Cant.
                </th>
                <th className="border-b border-slate-200 px-3 py-1.5 text-right">
                  Importe / Valor
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {act.deliveredItems.map((item, idx) => (
                <tr key={`del-${idx}`}>
                  <td className="px-3 py-2">
                    <p className="font-medium text-slate-900">
                      {item.description}
                      {item.isGift ? ' (Bonificación / Regalo)' : ''}
                    </p>
                    {item.serialNumber && (
                      <p className="font-mono text-[11px] font-semibold text-slate-800">
                        Nueva serie entregada: {item.serialNumber}
                      </p>
                    )}
                    {item.sourceLocationName && (
                      <p className="text-[11px] text-slate-500">
                        Despachado desde: {item.sourceLocationName}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {item.referenceUnitValue != null && item.referenceUnitValue > 0
                      ? `Val. Ref. S/ ${item.referenceUnitValue.toFixed(2)} (S/ 0.00)`
                      : item.isGift
                        ? 'Canje sin cargo (S/ 0.00)'
                        : `S/ ${(item.quantity * item.unitPrice).toFixed(2)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2">
        <div className="space-y-1 text-slate-700">
          <p className="font-semibold text-slate-900">Documentos emitidos</p>
          <p>Acta interna: <span className="font-mono">{act.code}</span></p>
          {act.linkedDocuments.creditNoteNumber && (
            <p>
              Nota de Crédito:{' '}
              <span className="font-mono font-semibold">
                {act.linkedDocuments.creditNoteNumber}
              </span>
            </p>
          )}
          {act.linkedDocuments.replacementReceiptNumber && (
            <p>
              Nuevo comprobante de venta:{' '}
              <span className="font-mono font-semibold">
                {act.linkedDocuments.replacementReceiptNumber}
              </span>
            </p>
          )}
          {act.linkedDocuments.freeTransferReceiptNumber && (
            <p>
              Comprobante de transferencia gratuita:{' '}
              <span className="font-mono font-semibold">
                {act.linkedDocuments.freeTransferReceiptNumber}
              </span>
            </p>
          )}
        </div>

        <div className="space-y-1 text-right">
          <p>
            Valor pagado devuelto:{' '}
            <strong className="tabular-nums">
              S/ {act.financialSummary.returnedPaidAmount.toFixed(2)}
            </strong>
          </p>
          {act.financialSummary.replacementTotalAmount > 0 && (
            <p>
              Total nuevo comprobante:{' '}
              <strong className="tabular-nums">
                S/ {act.financialSummary.replacementTotalAmount.toFixed(2)}
              </strong>
            </p>
          )}
          {act.financialSummary.refundAmount > 0 && (
            <p className="text-sm font-bold">
              MONTO DEVUELTO AL CLIENTE:{' '}
              <span className="tabular-nums">
                S/ {act.financialSummary.refundAmount.toFixed(2)}
              </span>
            </p>
          )}
          {act.financialSummary.extraChargedAmount > 0 && (
            <p className="text-sm font-bold">
              DIFERENCIA COBRADA AL CLIENTE:{' '}
              <span className="tabular-nums">
                S/ {act.financialSummary.extraChargedAmount.toFixed(2)}
              </span>
            </p>
          )}
          {act.financialSummary.refundAmount === 0 &&
            act.financialSummary.extraChargedAmount === 0 && (
              <p className="font-semibold">
                Liquidación: S/ 0.00 (sin cobro ni reembolso)
              </p>
            )}
        </div>
      </section>

      <footer className="grid grid-cols-2 gap-8 pt-10 text-center text-[11px] text-slate-600">
        <div className="border-t border-slate-400 pt-1.5">
          Firma y DNI del Cliente (Conformidad)
        </div>
        <div className="border-t border-slate-400 pt-1.5">
          Firma y Sello de Recepción ({act.company.name})
        </div>
      </footer>

      <div className="pt-2 text-center print:hidden">
        <button
          type="button"
          className={PRIMARY_BUTTON_CLASS}
          onClick={() => window.print()}
        >
          Imprimir Acta de Garantía
        </button>
      </div>
    </article>
  );
}
