import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from '../../../utils/formStyles';
import { calculateDraftTotal, getLineSubtotal, type SaleDraft } from '../draftModels';
import { PAYMENT_METHOD_LABELS, RECEIPT_TYPE_LABELS } from '../validation';

export function SaleSummaryDialog({
  draft,
  companyName,
  locationName,
  sellerName,
  busy,
  onClose,
  onConfirm,
}: {
  draft: SaleDraft;
  companyName: string;
  locationName: string;
  sellerName: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const latest = useRef({ busy, onClose });
  useEffect(() => {
    latest.current = { busy, onClose };
  }, [busy, onClose]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const root = document.getElementById('root');
    const wasInert = root?.inert;
    if (root) root.inert = true;
    document.body.style.overflow = 'hidden';
    dialog.current?.focus();

    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!latest.current.busy) latest.current.onClose();
      }
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = overflow;
      if (root) root.inert = wasInert ?? false;
      previous?.focus();
    };
  }, []);

  const total = calculateDraftTotal(draft);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sale-summary-title"
        tabIndex={-1}
        ref={dialog}
        className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl focus:outline-none"
      >
        <h2 id="sale-summary-title" className="text-lg font-bold text-slate-900">
          Confirmar emisión de {RECEIPT_TYPE_LABELS[draft.receiptType]}
        </h2>

        <dl className="mt-3 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">Empresa emisora</dt><dd className="font-medium text-slate-900">{companyName}</dd></div>
          <div><dt className="text-xs text-slate-500">Sede / Puesto</dt><dd className="font-medium text-slate-900">{locationName}</dd></div>
          <div><dt className="text-xs text-slate-500">Cliente</dt><dd className="font-medium text-slate-900">{draft.customerName.trim() || '—'}{draft.customerDocNumber.trim() ? ` (${draft.customerDocNumber.trim()})` : ''}</dd></div>
          <div><dt className="text-xs text-slate-500">Vendedor</dt><dd className="font-medium text-slate-900">{sellerName}</dd></div>
        </dl>

        <ul className="my-4 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
          {draft.lines.map((line) => (
            <li key={line.lineId} className="flex items-start justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="text-slate-800">
                  {line.kind === 'pass' ? `${line.passBrand} ${line.passModel}` : line.label}
                  {line.kind === 'serial' ? ` (${line.serialNumber})` : ` x${line.quantity}`}
                  {line.isGift ? ' [REGALO]' : ''}
                </p>
                {line.kind !== 'pass' && line.specsSummary && (
                  <p className="mt-0.5 text-xs text-slate-500">{line.specsSummary}</p>
                )}
              </div>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900">S/ {getLineSubtotal(line).toFixed(2)}</span>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between rounded-lg bg-brand-50/70 px-3 py-2 text-sm">
          <span className="font-medium text-slate-800">Método: {PAYMENT_METHOD_LABELS[draft.paymentMethod]}</span>
          <span className="text-base font-bold tabular-nums text-slate-900">Total: S/ {total.toFixed(2)}</span>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={SECONDARY_BUTTON_CLASS} disabled={busy} onClick={onClose}>
            Volver a editar
          </button>
          <button type="button" className={PRIMARY_BUTTON_CLASS} disabled={busy} onClick={onConfirm}>
            {busy ? 'Emitiendo…' : 'Emitir comprobante'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
