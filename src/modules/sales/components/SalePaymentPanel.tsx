import { LABEL_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { PaymentBreakdownItem, PaymentMethod, SinglePaymentMethod } from '../models';
import { PAYMENT_METHOD_LABELS, SINGLE_PAYMENT_LABELS } from '../validation';

const SINGLE_METHODS = Object.keys(SINGLE_PAYMENT_LABELS) as SinglePaymentMethod[];

export function SalePaymentPanel({
  paymentMethod,
  paymentBreakdown,
  total,
  onChangeMethod,
  onChangeBreakdown,
}: {
  paymentMethod: PaymentMethod;
  paymentBreakdown: PaymentBreakdownItem[];
  total: number;
  onChangeMethod: (method: PaymentMethod) => void;
  onChangeBreakdown: (items: PaymentBreakdownItem[]) => void;
}) {
  const breakdownSum = paymentBreakdown.reduce((sum, item) => sum + (Number.isFinite(item.amount) ? item.amount : 0), 0);

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-900">Total a cobrar</span>
        <span className="text-lg font-bold tabular-nums text-slate-900">S/ {total.toFixed(2)}</span>
      </div>

      <label className="block">
        <span className={LABEL_CLASS}>Método de pago *</span>
        <select
          className={TEXT_INPUT_CLASS}
          value={paymentMethod}
          onChange={(event) => {
            const next = event.target.value as PaymentMethod;
            onChangeMethod(next);
            if (next === 'MIXTO' && !paymentBreakdown.length) {
              onChangeBreakdown([{ method: 'EFECTIVO', amount: total }]);
            }
          }}
        >
          {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((method) => (
            <option key={method} value={method}>{PAYMENT_METHOD_LABELS[method]}</option>
          ))}
        </select>
      </label>

      {paymentMethod === 'MIXTO' && (
        <div className="space-y-2 border-t border-slate-200 pt-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Desglose mixto (suma: S/ {breakdownSum.toFixed(2)})</span>
            <button
              type="button"
              className={SECONDARY_BUTTON_CLASS}
              onClick={() => onChangeBreakdown([...paymentBreakdown, { method: 'YAPE', amount: 0 }])}
            >
              Agregar medio
            </button>
          </div>
          {paymentBreakdown.map((item, index) => (
            <div key={`${item.method}-${index}`} className="flex flex-wrap items-center gap-2">
              <select
                aria-label={`Medio de pago ${index + 1}`}
                className={`${TEXT_INPUT_CLASS} flex-1`}
                value={item.method}
                onChange={(event) => {
                  const next = [...paymentBreakdown];
                  next[index] = { ...item, method: event.target.value as SinglePaymentMethod };
                  onChangeBreakdown(next);
                }}
              >
                {SINGLE_METHODS.map((m) => (
                  <option key={m} value={m}>{SINGLE_PAYMENT_LABELS[m]}</option>
                ))}
              </select>
              <input
                aria-label={`Monto ${index + 1}`}
                type="number"
                min="0"
                step="0.01"
                className={`${TEXT_INPUT_CLASS} w-28`}
                value={item.amount}
                onChange={(event) => {
                  const next = [...paymentBreakdown];
                  next[index] = { ...item, amount: Number(event.target.value) };
                  onChangeBreakdown(next);
                }}
              />
              {paymentBreakdown.length > 1 && (
                <button
                  type="button"
                  className={SECONDARY_BUTTON_CLASS}
                  onClick={() => onChangeBreakdown(paymentBreakdown.filter((_, i) => i !== index))}
                >
                  Quitar
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
