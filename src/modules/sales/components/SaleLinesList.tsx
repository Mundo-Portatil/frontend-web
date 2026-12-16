import { useState } from 'react';
import { SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { getLineSubtotal, type SaleDraft, type SaleDraftAction, type SaleDraftLine } from '../draftModels';

const LINE_DISPLAY_PRIORITY: Record<SaleDraftLine['kind'], number> = {
  serial: 0,
  pass: 1,
  quantity: 2,
};

function SalePriceInput({
  lineId,
  unitPrice,
  isGift,
  title,
  onChangePrice,
}: {
  lineId: string;
  unitPrice: number;
  isGift: boolean;
  title: string;
  onChangePrice: (price: number) => void;
}) {
  const [raw, setRaw] = useState(() => (unitPrice > 0 ? String(unitPrice) : ''));

  return (
    <input
      type="number"
      min="0"
      step="0.01"
      disabled={isGift}
      placeholder="0.00"
      data-line-price-id={lineId}
      aria-label={`Precio venta (S/) de ${title}`}
      className={TEXT_INPUT_CLASS}
      value={isGift ? '0' : raw}
      onChange={(event) => {
        const next = event.target.value;
        setRaw(next);
        if (next.trim() === '') {
          onChangePrice(0);
          return;
        }
        const parsed = Number(next);
        if (Number.isFinite(parsed)) {
          onChangePrice(parsed);
        }
      }}
    />
  );
}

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
          Agrega equipos o productos desde la izquierda.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {[...draft.lines]
            .sort((a, b) => LINE_DISPLAY_PRIORITY[a.kind] - LINE_DISPLAY_PRIORITY[b.kind])
            .map((line) => {
            const title =
              line.kind === 'pass'
                ? `${line.passBrand} ${line.passModel}`
                : line.label;
            return (
              <li key={line.lineId} className="space-y-2 p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">
                      {title}
                      {line.isGift && (
                        <span className="ml-2 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                          Regalo
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-600">
                      {line.kind === 'serial' && `Serie: ${line.serialNumber} · ${line.sourceLocationName} · ${line.companyName}`}
                      {line.kind === 'quantity' && `Cantidad: ${line.quantity} · ${line.sourceLocationName} · ${line.companyName}`}
                      {line.kind === 'pass' && `Cantidad: ${line.quantity} · Pase terceros (${line.passOriginStore})${line.serialNumber ? ` · Serie: ${line.serialNumber}` : ''}`}
                    </p>
                    {line.kind !== 'pass' && line.specsSummary && (
                      <p className="mt-0.5 text-xs text-slate-500">{line.specsSummary}</p>
                    )}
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

                <div className="grid gap-2 sm:grid-cols-12 sm:items-end">
                  <label
                    className={
                      line.kind === 'quantity' || line.kind === 'serial'
                        ? 'sm:col-span-6'
                        : 'sm:col-span-9'
                    }
                  >
                    <span className="text-xs text-slate-600">Precio venta (S/)</span>
                    <SalePriceInput
                      key={line.isGift ? 'gift' : 'paid'}
                      lineId={line.lineId}
                      unitPrice={line.unitPrice}
                      isGift={line.isGift}
                      title={title}
                      onChangePrice={(unitPrice) =>
                        dispatch({
                          type: 'updateLine',
                          lineId: line.lineId,
                          patch: { unitPrice },
                        })
                      }
                    />
                  </label>
                  {(line.kind === 'quantity' || line.kind === 'serial') && (
                    <div className="sm:col-span-3">
                      <label className={`inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors ${line.isGift ? 'border-emerald-400 bg-emerald-50 text-emerald-800' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-emerald-600"
                          checked={line.isGift}
                          onChange={(event) =>
                            dispatch({
                              type: 'updateLine',
                              lineId: line.lineId,
                              patch: { isGift: event.target.checked },
                            })
                          }
                        />
                        <span>Regalo</span>
                      </label>
                    </div>
                  )}
                  <div className="text-right font-semibold tabular-nums text-slate-900 sm:col-span-3 sm:pb-2">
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
