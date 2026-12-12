import { useRef, useState, type FormEvent } from 'react';
import { Notification } from '../../../components/notifications/Notification';
import { getAccessToken } from '../../../config/authToken';
import { asAppError } from '../../../services/api/errors';
import { useAuthStore } from '../../../stores/authStore';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { Company } from '../../foundation/companies/models';
import type { QuantityStock, UpdateQuantityStockInput } from '../quantityModels';
import { updateQuantityStock } from '../services/quantityStockService';

interface QuantityStockEditorProps {
  stock: QuantityStock;
  companies: Company[];
  onSaved: (updated: QuantityStock) => void;
  onCancel: () => void;
}

export function QuantityStockEditor({ stock, companies, onSaved, onCancel }: QuantityStockEditorProps) {
  const [companyId, setCompanyId] = useState(stock.companyId ?? '');
  const [purchasePrice, setPurchasePrice] = useState(stock.purchasePrice != null ? String(stock.purchasePrice) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sendingRef = useRef(false);

  const hasCurrentCompany = Boolean(stock.companyId && companies.some((company) => company.id === stock.companyId));
  const companyChanged = Boolean(companyId && companyId !== (stock.companyId ?? ''));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendingRef.current || !['ADMIN', 'ENCARGADO_ALMACEN'].includes(useAuthStore.getState().user?.role ?? '')) return;
    setError(null);

    if (!companyId) {
      setError('Selecciona una empresa de facturación.');
      return;
    }
    const parsedPrice = purchasePrice.trim() ? Number(purchasePrice) : null;
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setError('El precio de compra debe ser un número igual o mayor que cero.');
      return;
    }

    const payload: UpdateQuantityStockInput = {};
    if (companyChanged) payload.companyId = companyId;
    if (parsedPrice !== (stock.purchasePrice ?? null)) payload.purchasePrice = parsedPrice;

    if (!Object.keys(payload).length) {
      onCancel();
      return;
    }

    const token = getAccessToken();
    const accountId = useAuthStore.getState().user?.id;
    sendingRef.current = true;
    setBusy(true);
    try {
      const updated = await updateQuantityStock(stock.id, payload);
      if (getAccessToken() !== token || useAuthStore.getState().user?.id !== accountId) return;
      onSaved(updated);
    } catch (failure) {
      if (getAccessToken() === token && useAuthStore.getState().user?.id === accountId) {
        setError(asAppError(failure).message);
      }
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="space-y-3 rounded-lg border border-brand-200 bg-slate-50/70 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">
          Editar lote por cantidad · {[stock.catalogBrand, stock.catalogModel].filter(Boolean).join(' ') || stock.catalogName || 'Producto'}
        </h4>
        <span className="text-xs font-medium text-slate-600">{stock.quantity} unidades en {stock.locationName ?? 'ubicación'}</span>
      </div>
      {error && <Notification kind="error">{error}</Notification>}
      <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor={`stock-edit-company-${stock.id}`} className={LABEL_CLASS}>Empresa de facturación *</label>
          <select
            id={`stock-edit-company-${stock.id}`}
            value={companyId}
            onChange={(event) => setCompanyId(event.target.value)}
            className={TEXT_INPUT_CLASS}
            required
          >
            <option value="">Selecciona una empresa</option>
            {stock.companyId && !hasCurrentCompany && (
              <option value={stock.companyId}>{stock.companyName ?? 'Empresa actual'}</option>
            )}
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name} · RUC {company.ruc}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor={`stock-edit-purchase-${stock.id}`} className={LABEL_CLASS}>Precio de compra (opcional)</label>
          <input
            id={`stock-edit-purchase-${stock.id}`}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={purchasePrice}
            onChange={(event) => setPurchasePrice(event.target.value)}
            className={TEXT_INPUT_CLASS}
          />
        </div>
      </fieldset>
      {companyChanged && (
        <p className="text-xs text-slate-600">
          Si ya existe stock de la empresa seleccionada en esta ubicación, ambas filas se fusionarán automáticamente sumando sus unidades.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={PRIMARY_BUTTON_CLASS}>
          {busy ? 'Guardando…' : 'Guardar cambios'}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY_BUTTON_CLASS}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
