import { CheckboxField } from '../../../components/forms/CheckboxField';
import { SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { getLineSubtotal, type SaleDraft, type SaleDraftAction } from '../draftModels';

export function SaleLinesList({
  draft,
  dispatch,
}: {
  draft: SaleDraft;
  dispatch: (action: SaleDraftAction) => void;
}) {
  return (
    <section className="space-y-3" aria-label="Detalle de productos en la venta">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Ítems del comprobante</h2>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
          {draft.lines.length} {draft.lines.length === 1 ? 'línea' : 'líneas'}
        </span>
      </div>

      {!draft.lines.length ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500">
          Agrega equipos propios o productos por pase desde la izquierda.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {draft.lines.map((line) => {
            const title =
              line.kind === 'pass'
                ? `${line.passBrand} ${line.passModel}`
                : line.label;
            return (
              <li key={line.lineId} className="space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">{title}</p>
                    <p className="text-xs text-slate-600">
                      {line.kind === 'serial' && `Serie: ${line.serialNumber} · ${line.sourceLocationName} · ${line.companyName}`}
                      {line.kind === 'quantity' && `Cantidad (disp. ${line.available}) · ${line.sourceLocationName} · ${line.companyName}`}
                      {line.kind === 'pass' && `Pase terceros (${line.passOriginStore})${line.serialNumber ? ` · Serie: ${line.serialNumber}` : ''}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={SECONDARY_BUTTON_CLASS}
                    onClick={() => dispatch({ type: 'removeLine', lineId: line.lineId })}
                    aria-label={`Quitar ${title}`}
                  >
                    Quitar
                  </button>
                </div>

                <div className="grid gap-2 sm:grid-cols-12 sm:items-center">
                  {line.kind !== 'serial' && (
                    <label className="sm:col-span-3">
                      <span className="text-xs text-slate-600">Cantidad</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        className={TEXT_INPUT_CLASS}
                        value={line.quantity}
                        onChange={(event) =>
                          dispatch({
                            type: 'updateLine',
                            lineId: line.lineId,
                            patch: { quantity: Number(event.target.value) },
                          })
                        }
                      />
                    </label>
                  )}
                  <label className={line.kind === 'serial' ? 'sm:col-span-5' : 'sm:col-span-4'}>
                    <span className="text-xs text-slate-600">Precio unit. (S/)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={line.isGift}
                      className={TEXT_INPUT_CLASS}
                      value={line.isGift ? '0' : line.unitPrice}
                      onChange={(event) =>
                        dispatch({
                          type: 'updateLine',
                          lineId: line.lineId,
                          patch: { unitPrice: Number(event.target.value) },
                        })
                      }
                    />
                  </label>
                  <div className="sm:col-span-3">
                    <CheckboxField
                      id={`line-gift-${line.lineId}`}
                      label="Regalo"
                      checked={line.isGift}
                      onChange={(event) =>
                        dispatch({
                          type: 'updateLine',
                          lineId: line.lineId,
                          patch: { isGift: event.target.checked },
                        })
                      }
                    />
                  </div>
                  <div className="text-right font-semibold tabular-nums text-slate-900 sm:col-span-2">
                    S/ {getLineSubtotal(line).toFixed(2)}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
