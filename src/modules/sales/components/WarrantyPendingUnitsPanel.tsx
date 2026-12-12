import { useEffect, useRef, useState } from 'react';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Notification } from '../../../components/notifications/Notification';
import { asAppError, type AppError } from '../../../services/api/errors';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { Location } from '../../foundation/locations/models';
import { listHardwareUnits, type HardwareItem } from '../../inventory';
import type { WarrantyResolution } from '../models';
import { resolveWarrantyItem } from '../services/warrantyService';

export function WarrantyPendingUnitsPanel({
  locations,
  revisionSignal,
  onResolved,
}: {
  locations: Location[];
  revisionSignal: number;
  onResolved: () => void;
}) {
  const [units, setUnits] = useState<HardwareItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [localRevision, setLocalRevision] = useState(0);

  const [resolving, setResolving] = useState<HardwareItem | null>(null);
  const [resolution, setResolution] = useState<WarrantyResolution>('REINGRESO_STOCK');
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const resolveLockRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    void listHardwareUnits({ status: 'EN_GARANTIA', page: 1, limit: 50 }, controller.signal)
      .then((res) => { if (!controller.signal.aborted) setUnits(res.items); })
      .catch((cause) => { if (!controller.signal.aborted) setError(asAppError(cause)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revisionSignal, localRevision]);

  async function confirmResolve() {
    if (!resolving || resolveLockRef.current || busy) return;
    if (!notes.trim()) {
      setFeedback({ kind: 'error', message: 'Indica las notas de resolución.' });
      return;
    }
    if (resolution === 'REINGRESO_STOCK' && !locationId) {
      setFeedback({ kind: 'error', message: 'Selecciona la sede de reingreso.' });
      return;
    }
    resolveLockRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      await resolveWarrantyItem(resolving.id, {
        resolution,
        ...(resolution === 'REINGRESO_STOCK' ? { locationId } : {}),
        notes: notes.trim(),
      });
      setFeedback({
        kind: 'success',
        message: `Unidad ${resolving.serialNumber} resuelta (${resolution === 'REINGRESO_STOCK' ? 'reingresada a stock' : 'dada de baja'}).`,
      });
      setResolving(null);
      setNotes('');
      setLocalRevision((v) => v + 1);
      onResolved();
    } catch (cause) {
      setFeedback({ kind: 'error', message: asAppError(cause).message });
    } finally {
      resolveLockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" aria-label="Equipos en garantía pendientes de resolución">
      <h2 className="text-base font-semibold text-slate-900">Equipos en garantía por resolver</h2>

      {feedback && <Notification kind={feedback.kind}>{feedback.message}</Notification>}

      {resolving && (
        <div className="space-y-3 rounded-lg border border-brand-200 bg-brand-50/40 p-3">
          <h3 className="text-sm font-semibold text-slate-900">Resolver serie {resolving.serialNumber}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={LABEL_CLASS}>Resolución *</span>
              <select className={TEXT_INPUT_CLASS} value={resolution} onChange={(e) => setResolution(e.target.value as WarrantyResolution)}>
                <option value="REINGRESO_STOCK">Reingresar a stock (reparado / cambiado)</option>
                <option value="DE_BAJA">Dar de baja definitiva</option>
              </select>
            </label>
            {resolution === 'REINGRESO_STOCK' && (
              <label>
                <span className={LABEL_CLASS}>Sede de reingreso *</span>
                <select className={TEXT_INPUT_CLASS} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <label className="block">
            <span className={LABEL_CLASS}>Notas técnicas / proveedor *</span>
            <input className={TEXT_INPUT_CLASS} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej. Cambio de placa por garantía de fábrica" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={PRIMARY_BUTTON_CLASS} onClick={() => void confirmResolve()}>
              {busy ? 'Guardando…' : 'Confirmar resolución'}
            </button>
            <button type="button" disabled={busy} className={SECONDARY_BUTTON_CLASS} onClick={() => setResolving(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error ? (
        <ErrorState error={error} onRetry={() => setLocalRevision((v) => v + 1)} />
      ) : loading ? (
        <LoadingState message="Consultando equipos en garantía…" />
      ) : !units.length ? (
        <EmptyState message="No hay equipos pendientes en estado En garantía." />
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {units.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-mono font-semibold text-slate-900">{u.serialNumber}</p>
                <p className="text-xs text-slate-600">{u.catalogName ?? 'Equipo'} · {u.locationName ?? 'Sede'}</p>
              </div>
              <button
                type="button"
                className={SECONDARY_BUTTON_CLASS}
                onClick={() => {
                  setFeedback(null);
                  setResolving(u);
                  setLocationId(u.locationId || (locations[0]?.id ?? ''));
                }}
              >
                Resolver
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
