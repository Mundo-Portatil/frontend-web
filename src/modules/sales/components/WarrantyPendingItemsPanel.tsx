import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Notification } from '../../../components/notifications/Notification';
import { StatusIndicator } from '../../../components/status/StatusIndicator';
import { ROUTES } from '../../../router/routes';
import { asAppError, type AppError } from '../../../services/api/errors';
import {
  LABEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  TEXT_INPUT_CLASS,
} from '../../../utils/formStyles';
import { formatDate } from '../../../utils/formatDate';
import type { Location } from '../../foundation/locations/models';
import type {
  PaginatedResult,
  PendingWarrantyItem,
  PendingWarrantyItemsQuery,
  WarrantyResolution,
} from '../models';
import {
  listPendingWarrantyItems,
  resolveDirectWarrantyItem,
  resolvePendingWarrantyItem,
} from '../services/warrantyService';

interface ResolveFieldErrors {
  locationId?: string;
  notes?: string;
}

export function WarrantyPendingItemsPanel({
  locations,
  revisionSignal,
  onResolved,
}: {
  locations: Location[];
  revisionSignal: number;
  onResolved: () => void;
}) {
  const [query, setQuery] = useState<PendingWarrantyItemsQuery>({
    resolutionStatus: 'PENDIENTE',
    page: 1,
    limit: 20,
  });
  const [searchDraft, setSearchDraft] = useState('');
  const [result, setResult] = useState<PaginatedResult<PendingWarrantyItem>>({
    items: [],
    total: 0,
    page: 1,
    limit: 20,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [localRevision, setLocalRevision] = useState(0);

  const [resolving, setResolving] = useState<PendingWarrantyItem | null>(null);
  const [resolution, setResolution] = useState<WarrantyResolution>('REINGRESO_STOCK');
  const [locationIdState, setLocationId] = useState(locations[0]?.id ?? '');
  const locationId = locationIdState || (locations[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<ResolveFieldErrors>({});
  const [submitServerError, setSubmitServerError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const resolveLockRef = useRef(false);
  const locationFieldRef = useRef<HTMLDivElement | null>(null);
  const notesFieldRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    void listPendingWarrantyItems(query, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setResult(res);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(asAppError(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query, revisionSignal, localRevision]);

  function openResolutionDialog(
    item: PendingWarrantyItem,
    initialResolution: WarrantyResolution,
  ) {
    setSuccessMessage('');
    setFieldErrors({});
    setSubmitServerError('');
    setResolving(item);
    setResolution(initialResolution);
    setLocationId(item.location?.id || (locations[0]?.id ?? ''));
    setNotes('');
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setQuery((curr) => ({
      ...curr,
      search: searchDraft.trim() || undefined,
      page: 1,
    }));
  }

  async function confirmResolve() {
    if (!resolving || resolveLockRef.current || busy) return;

    const nextErrors: ResolveFieldErrors = {};
    if (resolution === 'REINGRESO_STOCK' && !locationId) {
      nextErrors.locationId =
        'Selecciona la sede donde reingresará el producto a stock.';
    }
    if (!notes.trim()) {
      nextErrors.notes =
        'Escribe las observaciones técnicas o respuesta del proveedor.';
    }

    if (nextErrors.locationId || nextErrors.notes) {
      setFieldErrors(nextErrors);
      setSubmitServerError('');
      const firstContainer = nextErrors.locationId
        ? locationFieldRef.current
        : notesFieldRef.current;
      firstContainer?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      const control = firstContainer?.querySelector<HTMLElement>('select, input');
      control?.focus?.({ preventScroll: true });
      return;
    }

    resolveLockRef.current = true;
    setBusy(true);
    setFieldErrors({});
    setSubmitServerError('');
    try {
      const payload = {
        resolution,
        ...(resolution === 'REINGRESO_STOCK' ? { locationId } : {}),
        notes: notes.trim(),
      };

      if (resolving.source === 'DIRECT_INVENTORY') {
        if (!resolving.hardwareItemId) {
          throw new Error('No se encontró el identificador del equipo en garantía.');
        }
        await resolveDirectWarrantyItem(resolving.hardwareItemId, payload);
      } else {
        if (!resolving.warrantyReturnItemId) {
          throw new Error('No se encontró el registro del producto en garantía.');
        }
        await resolvePendingWarrantyItem(resolving.warrantyReturnItemId, payload);
      }

      const targetLabel = resolving.serialNumber
        ? `Serie ${resolving.serialNumber}`
        : `${resolving.description} (x${resolving.quantity})`;

      setSuccessMessage(
        `${targetLabel} actualizada correctamente (${
          resolution === 'REINGRESO_STOCK' ? 'reingresada a stock' : 'dada de baja'
        }).`,
      );
      setResolving(null);
      setNotes('');
      setLocalRevision((v) => v + 1);
      onResolved();
    } catch (cause) {
      setSubmitServerError(asAppError(cause).message);
    } finally {
      resolveLockRef.current = false;
      setBusy(false);
    }
  }

  const getRowKey = (item: PendingWarrantyItem) =>
    item.warrantyReturnItemId
      ? `wri-${item.warrantyReturnItemId}`
      : `direct-${item.hardwareItemId}`;

  return (
    <section
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      aria-label="Productos en garantía"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Productos en garantía
          </h2>
          <p className="text-xs text-slate-600">
            Bandeja unificada de equipos con serie, productos por cantidad e ingresos directos sin venta.
          </p>
        </div>
        <span className="text-xs text-slate-600">
          Registros: <strong className="text-slate-900">{result.total}</strong>
        </span>
      </div>

      {successMessage && (
        <Notification kind="success">{successMessage}</Notification>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <form
          onSubmit={submitSearch}
          className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-end"
        >
          <label className="min-w-0 flex-1">
            <span className={LABEL_CLASS}>Buscar producto, serie o garantía</span>
            <input
              type="search"
              className={TEXT_INPUT_CLASS}
              value={searchDraft}
              onChange={(e) => {
                const val = e.target.value;
                setSearchDraft(val);
                if (!val.trim() && query.search) {
                  setQuery((curr) => ({ ...curr, search: undefined, page: 1 }));
                }
              }}
              placeholder="Serie, modelo, GAR-... o comprobante…"
            />
          </label>
          <button type="submit" className={`${SECONDARY_BUTTON_CLASS} sm:w-auto`}>
            Filtrar
          </button>
        </form>

        <label>
          <span className={LABEL_CLASS}>Estado de revisión</span>
          <select
            className={TEXT_INPUT_CLASS}
            value={query.resolutionStatus ?? 'PENDIENTE'}
            onChange={(e) =>
              setQuery((curr) => ({
                ...curr,
                resolutionStatus: e.target.value as
                  | 'PENDIENTE'
                  | 'REINGRESO_STOCK'
                  | 'DE_BAJA',
                page: 1,
              }))
            }
          >
            <option value="PENDIENTE">Pendientes de revisión</option>
            <option value="REINGRESO_STOCK">Reingresados a stock</option>
            <option value="DE_BAJA">Dados de baja</option>
          </select>
        </label>

        <label>
          <span className={LABEL_CLASS}>Sede</span>
          <select
            className={TEXT_INPUT_CLASS}
            value={query.locationId ?? ''}
            onChange={(e) =>
              setQuery((curr) => ({
                ...curr,
                locationId: e.target.value || undefined,
                page: 1,
              }))
            }
          >
            <option value="">Todas las sedes</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {resolving && (
        <div className="space-y-3 rounded-lg border border-brand-200 bg-brand-50/40 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              {resolution === 'REINGRESO_STOCK'
                ? 'Reingresar producto a stock'
                : 'Dar de baja producto en garantía'}
              {' — '}
              {resolving.serialNumber
                ? `Serie ${resolving.serialNumber}`
                : `${resolving.description} (x${resolving.quantity})`}
            </h3>
            <span className="text-xs font-medium text-slate-600">
              {resolving.source === 'DIRECT_INVENTORY'
                ? 'Ingreso directo (sin venta)'
                : `Garantía ${resolving.warrantyCode ?? ''}`}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={LABEL_CLASS}>Acción a realizar *</span>
              <select
                className={TEXT_INPUT_CLASS}
                value={resolution}
                disabled={busy}
                onChange={(e) => {
                  const next = e.target.value as WarrantyResolution;
                  setResolution(next);
                  setFieldErrors((curr) => ({ ...curr, locationId: undefined }));
                  setSubmitServerError('');
                }}
              >
                <option value="REINGRESO_STOCK">
                  Reingresar a stock (reparado o cambiado por proveedor)
                </option>
                <option value="DE_BAJA">Dar de baja definitiva</option>
              </select>
            </label>

            {resolution === 'REINGRESO_STOCK' && (
              <div ref={locationFieldRef}>
                <label className="block">
                  <span className={LABEL_CLASS}>Sede destino *</span>
                  <select
                    className={TEXT_INPUT_CLASS}
                    value={locationId}
                    disabled={busy}
                    onChange={(e) => {
                      setLocationId(e.target.value);
                      setFieldErrors((curr) => ({ ...curr, locationId: undefined }));
                      setSubmitServerError('');
                    }}
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </label>
                {fieldErrors.locationId && (
                  <p
                    role="alert"
                    data-warranty-error="true"
                    className="mt-1 text-xs font-medium text-red-700"
                  >
                    {fieldErrors.locationId}
                  </p>
                )}
              </div>
            )}
          </div>

          <div ref={notesFieldRef}>
            <label className="block">
              <span className={LABEL_CLASS}>Notas técnicas / proveedor *</span>
              <input
                className={TEXT_INPUT_CLASS}
                value={notes}
                disabled={busy}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setFieldErrors((curr) => ({ ...curr, notes: undefined }));
                  setSubmitServerError('');
                }}
                placeholder="Ej. Reparado por garantía de marca y probado en tienda"
              />
            </label>
            {fieldErrors.notes && (
              <p
                role="alert"
                data-warranty-error="true"
                className="mt-1 text-xs font-medium text-red-700"
              >
                {fieldErrors.notes}
              </p>
            )}
          </div>

          {submitServerError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {submitServerError}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className={PRIMARY_BUTTON_CLASS}
              onClick={() => void confirmResolve()}
            >
              {busy ? 'Guardando…' : 'Confirmar resolución'}
            </button>
            <button
              type="button"
              disabled={busy}
              className={SECONDARY_BUTTON_CLASS}
              onClick={() => {
                setResolving(null);
                setFieldErrors({});
                setSubmitServerError('');
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error ? (
        <ErrorState
          error={error}
          onRetry={() => setLocalRevision((v) => v + 1)}
        />
      ) : loading ? (
        <LoadingState message="Consultando productos en garantía…" />
      ) : !result.items.length ? (
        <EmptyState message="No hay productos en garantía para el filtro seleccionado." />
      ) : (
        <>
          <div
            role="region"
            aria-label="Tabla de productos en garantía"
            className="overflow-x-auto"
          >
            <table className="min-w-[56rem] divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Origen</th>
                  <th className="px-3 py-2 font-medium">Producto / Serie</th>
                  <th className="px-3 py-2 font-medium text-right">Cant.</th>
                  <th className="px-3 py-2 font-medium">Sede / Empresa</th>
                  <th className="px-3 py-2 font-medium">Acciones / Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {result.items.map((item) => (
                  <tr key={getRowKey(item)}>
                    <td className="px-3 py-2.5 align-top">
                      {item.source === 'DIRECT_INVENTORY' ? (
                        <StatusIndicator tone="info">
                          Ingreso directo (sin venta)
                        </StatusIndicator>
                      ) : (
                        <div className="space-y-0.5">
                          <p className="font-mono text-xs font-semibold text-slate-900">
                            {item.warrantyCode}
                          </p>
                          {item.originalSaleId && item.originalReceiptNumber && (
                            <Link
                              className="block font-mono text-xs text-brand-700 hover:underline"
                              to={`${ROUTES.sales}/${encodeURIComponent(item.originalSaleId)}`}
                            >
                              {item.originalReceiptNumber}
                            </Link>
                          )}
                        </div>
                      )}
                      <p className="mt-1 text-[11px] text-slate-500">
                        {formatDate(item.createdAt)}
                      </p>
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-900">
                          {item.description}
                        </span>
                        {item.isGift && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            Regalo
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs text-slate-600">
                        {item.serialNumber
                          ? `Serie: ${item.serialNumber}`
                          : 'Producto por cantidad'}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5 text-right align-top font-semibold tabular-nums text-slate-900">
                      {item.quantity}
                    </td>

                    <td className="px-3 py-2.5 align-top text-slate-700">
                      <p>{item.location?.name ?? '—'}</p>
                      <p className="text-xs text-slate-500">
                        {item.company?.name ?? '—'}
                      </p>
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      {item.resolutionStatus === 'PENDIENTE' ? (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            className={SECONDARY_BUTTON_CLASS}
                            onClick={() =>
                              openResolutionDialog(item, 'REINGRESO_STOCK')
                            }
                          >
                            Reingresar a stock
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            className={SECONDARY_BUTTON_CLASS}
                            onClick={() => openResolutionDialog(item, 'DE_BAJA')}
                          >
                            Dar de baja
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-0.5 text-xs">
                          <StatusIndicator
                            tone={
                              item.resolutionStatus === 'REINGRESO_STOCK'
                                ? 'success'
                                : 'danger'
                            }
                          >
                            {item.resolutionStatus === 'REINGRESO_STOCK'
                              ? 'Reingresado a stock'
                              : 'Dado de baja'}
                          </StatusIndicator>
                          {item.resolutionNotes && (
                            <p className="text-slate-600">
                              {item.resolutionNotes}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {result.total > result.limit && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-sm">
              <p className="text-slate-600">
                Página {result.page} · {result.total} productos
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={SECONDARY_BUTTON_CLASS}
                  disabled={result.page <= 1}
                  onClick={() =>
                    setQuery((curr) => ({ ...curr, page: result.page - 1 }))
                  }
                >
                  Anterior
                </button>
                <button
                  type="button"
                  className={SECONDARY_BUTTON_CLASS}
                  disabled={result.page * result.limit >= result.total}
                  onClick={() =>
                    setQuery((curr) => ({ ...curr, page: result.page + 1 }))
                  }
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
