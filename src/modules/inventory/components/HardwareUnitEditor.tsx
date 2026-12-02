import { useRef, useState, type FormEvent } from 'react';
import { Notification } from '../../../components/notifications/Notification';
import { getAccessToken } from '../../../config/authToken';
import { asAppError } from '../../../services/api/errors';
import { useAuthStore } from '../../../stores/authStore';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { Company } from '../../foundation/companies/models';
import type { HardwareItem, ItemStatus, UpdateHardwareItemInput } from '../hardwareModels';
import { updateHardwareItem } from '../services/hardwareItemService';
import { canonicalColorName } from './colorOptions';

const EDITABLE_STATUSES: { value: ItemStatus; label: string }[] = [
  { value: 'EN_STOCK', label: 'En stock' },
  { value: 'EN_GARANTIA', label: 'En garantía' },
  { value: 'VENDIDO', label: 'Vendido' },
  { value: 'DE_BAJA', label: 'De baja' },
];

interface HardwareUnitEditorProps {
  unit: HardwareItem;
  companies: Company[];
  onSaved: (updated: HardwareItem) => void;
  onCancel: () => void;
}

export function HardwareUnitEditor({ unit, companies, onSaved, onCancel }: HardwareUnitEditorProps) {
  const [serialNumber, setSerialNumber] = useState(unit.serialNumber);
  const [color, setColor] = useState(unit.color ?? '');
  const [companyId, setCompanyId] = useState(unit.companyId ?? '');
  const [costPrice, setCostPrice] = useState(unit.costPrice !== null && unit.costPrice !== undefined ? String(unit.costPrice) : '');
  const [salePrice, setSalePrice] = useState(unit.salePrice !== null && unit.salePrice !== undefined ? String(unit.salePrice) : '');
  const [status, setStatus] = useState<ItemStatus>(unit.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sendingRef = useRef(false);

  const hasCurrentCompany = Boolean(unit.companyId && companies.some((company) => company.id === unit.companyId));
  const statusOptions = EDITABLE_STATUSES.some((option) => option.value === unit.status)
    ? EDITABLE_STATUSES
    : [...EDITABLE_STATUSES, { value: unit.status, label: unit.status }];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendingRef.current || !['ADMIN', 'ENCARGADO_ALMACEN'].includes(useAuthStore.getState().user?.role ?? '')) return;
    setError(null);

    const normalizedSerial = serialNumber.trim().toUpperCase();
    if (!normalizedSerial) {
      setError('El número de serie es obligatorio.');
      return;
    }
    if (!companyId) {
      setError('Selecciona una empresa de facturación.');
      return;
    }

    const parsedCost = costPrice.trim() ? Number(costPrice) : null;
    if (parsedCost !== null && (!Number.isFinite(parsedCost) || parsedCost < 0)) {
      setError('El costo unitario debe ser un número igual o mayor que cero.');
      return;
    }
    const parsedSale = salePrice.trim() ? Number(salePrice) : null;
    if (parsedSale !== null && (!Number.isFinite(parsedSale) || parsedSale < 0)) {
      setError('El precio de venta debe ser un número igual o mayor que cero.');
      return;
    }

    const normalizedColor = canonicalColorName(color);
    const originalColor = canonicalColorName(unit.color ?? '');

    const payload: UpdateHardwareItemInput = {};
    if (normalizedSerial !== unit.serialNumber) payload.serialNumber = normalizedSerial;
    if (normalizedColor !== originalColor) payload.color = normalizedColor || null;
    if (companyId !== (unit.companyId ?? '')) payload.companyId = companyId;
    if (parsedCost !== (unit.costPrice ?? null)) payload.costPrice = parsedCost;
    if (parsedSale !== (unit.salePrice ?? null)) payload.salePrice = parsedSale;
    if (status !== unit.status) payload.status = status;

    if (!Object.keys(payload).length) {
      onCancel();
      return;
    }

    const token = getAccessToken();
    const accountId = useAuthStore.getState().user?.id;
    sendingRef.current = true;
    setBusy(true);
    try {
      const updated = await updateHardwareItem(unit.id, payload);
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
        <h4 className="text-sm font-semibold text-slate-900">Editar unidad · {unit.serialNumber}</h4>
      </div>
      {error && <Notification kind="error">{error}</Notification>}
      <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="min-w-0">
          <label htmlFor={`unit-edit-serial-${unit.id}`} className={LABEL_CLASS}>Número de serie *</label>
          <input
            id={`unit-edit-serial-${unit.id}`}
            value={serialNumber}
            onChange={(event) => setSerialNumber(event.target.value)}
            className={TEXT_INPUT_CLASS}
            autoComplete="off"
            spellCheck={false}
            required
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`unit-edit-color-${unit.id}`} className={LABEL_CLASS}>Color (opcional)</label>
          <input
            id={`unit-edit-color-${unit.id}`}
            type="text"
            value={color}
            onChange={(event) => setColor(event.target.value)}
            onBlur={(event) => {
              const normalized = canonicalColorName(event.target.value);
              if (normalized !== event.target.value) setColor(normalized);
            }}
            placeholder="Ej. Negro, plateado o blanco"
            maxLength={100}
            className={TEXT_INPUT_CLASS}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`unit-edit-company-${unit.id}`} className={LABEL_CLASS}>Empresa de facturación *</label>
          <select
            id={`unit-edit-company-${unit.id}`}
            value={companyId}
            onChange={(event) => setCompanyId(event.target.value)}
            className={TEXT_INPUT_CLASS}
            required
          >
            <option value="">Selecciona una empresa</option>
            {unit.companyId && !hasCurrentCompany && (
              <option value={unit.companyId}>{unit.companyName ?? 'Empresa actual'}</option>
            )}
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name} · RUC {company.ruc}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor={`unit-edit-cost-${unit.id}`} className={LABEL_CLASS}>Costo unitario (opcional)</label>
          <input
            id={`unit-edit-cost-${unit.id}`}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={costPrice}
            onChange={(event) => setCostPrice(event.target.value)}
            className={TEXT_INPUT_CLASS}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`unit-edit-sale-${unit.id}`} className={LABEL_CLASS}>Precio de venta (opcional)</label>
          <input
            id={`unit-edit-sale-${unit.id}`}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={salePrice}
            onChange={(event) => setSalePrice(event.target.value)}
            className={TEXT_INPUT_CLASS}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`unit-edit-status-${unit.id}`} className={LABEL_CLASS}>Estado</label>
          <select
            id={`unit-edit-status-${unit.id}`}
            value={status}
            onChange={(event) => setStatus(event.target.value as ItemStatus)}
            className={TEXT_INPUT_CLASS}
          >
            {statusOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={PRIMARY_BUTTON_CLASS}>
          {busy ? 'Guardando…' : 'Guardar cambios de unidad'}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY_BUTTON_CLASS}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
