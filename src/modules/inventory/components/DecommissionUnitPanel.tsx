import { useRef, useState } from 'react';
import { Notification } from '../../../components/notifications/Notification';
import { getAccessToken } from '../../../config/authToken';
import { asAppError } from '../../../services/api/errors';
import { useAuthStore } from '../../../stores/authStore';
import { DANGER_BUTTON_CLASS, LABEL_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { HardwareItem } from '../hardwareModels';
import { decommissionHardwareItem } from '../services/hardwareItemService';

interface DecommissionUnitPanelProps {
  unit: HardwareItem;
  onCancel: () => void;
  onSaved: (updated: HardwareItem) => void;
}

export function DecommissionUnitPanel({ unit, onCancel, onSaved }: DecommissionUnitPanelProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const pending = useRef(false);

  async function confirm() {
    if (pending.current || !['ADMIN', 'ENCARGADO_ALMACEN'].includes(useAuthStore.getState().user?.role ?? '')) return;
    const explanation = reason.trim();
    if (!explanation) {
      setError('Indica el motivo de la baja.');
      reasonInput.current?.focus();
      return;
    }
    const token = getAccessToken();
    const accountId = useAuthStore.getState().user?.id;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const updated = await decommissionHardwareItem(unit.id, explanation);
      if (getAccessToken() !== token || useAuthStore.getState().user?.id !== accountId) return;
      onSaved(updated);
    } catch (failure) {
      if (getAccessToken() === token && useAuthStore.getState().user?.id === accountId) {
        setError(asAppError(failure).message);
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <section role="region" aria-label={`Dar de baja la serie ${unit.serialNumber}`} className="space-y-3 rounded-lg border border-red-200 bg-red-50/50 p-3 sm:p-4">
      <h4 className="font-semibold text-slate-900">Dar de baja · {unit.serialNumber}</h4>
      <p className="text-sm text-slate-700">La serie quedará en el historial. Si está en stock, se descontará una unidad de esta empresa y ubicación.</p>
      {error && <Notification kind="error">{error}</Notification>}
      <div>
        <label htmlFor={`unit-decommission-reason-${unit.id}`} className={LABEL_CLASS}>Motivo de la baja *</label>
        <textarea ref={reasonInput} id={`unit-decommission-reason-${unit.id}`} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={500} required className={`${TEXT_INPUT_CLASS} h-24 resize-none overflow-y-auto`} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void confirm()} className={DANGER_BUTTON_CLASS}>{busy ? 'Dando de baja…' : 'Confirmar baja'}</button>
        <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY_BUTTON_CLASS}>Cancelar</button>
      </div>
    </section>
  );
}
