import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Can } from '../../../components/guards/Can';
import { Notification } from '../../../components/notifications/Notification';
import { StatusIndicator } from '../../../components/status/StatusIndicator';
import { ROUTES } from '../../../router/routes';
import { asAppError, type AppError } from '../../../services/api/errors';
import { useLocationStore } from '../../../stores/locationStore';
import {
  LABEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  TEXT_INPUT_CLASS,
} from '../../../utils/formStyles';
import { formatDate } from '../../../utils/formatDate';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import type { Location } from '../../foundation/locations/models';
import { WarrantyCreatePanel } from '../components/WarrantyCreatePanel';
import { WarrantyPendingItemsPanel } from '../components/WarrantyPendingItemsPanel';
import { toEndDateIso, toStartDateIso } from '../dateRange';
import {
  WARRANTY_TYPE_LABELS,
  type PaginatedResult,
  type WarrantyQuery,
  type WarrantyRecord,
  type WarrantyType,
} from '../models';
import { SALES_MANAGEMENT_ROLES } from '../permissions';
import { listWarranties } from '../services/warrantyService';

function resolveWarrantyTone(
  type: WarrantyType,
): 'warning' | 'info' | 'success' | 'neutral' {
  switch (type) {
    case 'DEVOLUCION_DINERO':
      return 'warning';
    case 'CAMBIO_MISMO_MODELO':
      return 'success';
    case 'CAMBIO_OTRO_MODELO':
      return 'info';
    default:
      return 'info';
  }
}

export function WarrantiesPage() {
  const activeLocation = useLocationStore((state) => state.activeLocation);
  const [locations, setLocations] = useState<Location[]>([]);
  const [query, setQuery] = useState<WarrantyQuery>({ page: 1, limit: 20 });
  const [searchDraft, setSearchDraft] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [dateError, setDateError] = useState('');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<PaginatedResult<WarrantyRecord>>({
    items: [],
    total: 0,
    page: 1,
    limit: 20,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let active = true;
    void listActiveLocations()
      .then((items) => {
        if (active) setLocations(items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    void listWarranties(query, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(asAppError(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query, revision]);

  function clearFilters() {
    setSearchDraft('');
    setFromDate('');
    setToDate('');
    setDateError('');
    setQuery({ page: 1, limit: 20 });
  }

  const hasActiveFilters = Boolean(
    query.search ||
      query.type ||
      query.locationId ||
      query.startDate ||
      query.endDate,
  );

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Garantías</h1>
          <p className="text-sm text-slate-600">
            Devoluciones, cambios de producto, notas de crédito y revisión de productos en garantía.
          </p>
        </div>
        <Can roles={SALES_MANAGEMENT_ROLES}>
          <button
            type="button"
            className={showCreate ? SECONDARY_BUTTON_CLASS : PRIMARY_BUTTON_CLASS}
            onClick={() => {
              setShowCreate((v) => !v);
              setFeedback('');
            }}
          >
            {showCreate ? 'Cerrar formulario' : 'Registrar garantía'}
          </button>
        </Can>
      </header>

      {feedback && <Notification kind="success">{feedback}</Notification>}

      <Can roles={SALES_MANAGEMENT_ROLES}>
        {showCreate && (
          <WarrantyCreatePanel
            locations={locations}
            defaultLocationId={activeLocation?.id ?? ''}
            onCancel={() => setShowCreate(false)}
            onCreated={(record) => {
              setShowCreate(false);
              setFeedback(`Garantía ${record.code} registrada correctamente.`);
              setRevision((v) => v + 1);
            }}
          />
        )}
      </Can>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <form
            className="flex min-w-0 flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-end lg:col-span-2"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery((c) => ({
                ...c,
                search: searchDraft.trim() || undefined,
                page: 1,
              }));
            }}
          >
            <label className="min-w-0 flex-1">
              <span className={LABEL_CLASS}>Buscar garantía, comprobante o serie</span>
              <input
                type="search"
                className={TEXT_INPUT_CLASS}
                value={searchDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchDraft(val);
                  if (!val.trim() && query.search) {
                    setQuery((c) => ({ ...c, search: undefined, page: 1 }));
                  }
                }}
                placeholder="GAR-..., B001-..., BC01-... o serie…"
              />
            </label>
            <button
              type="submit"
              className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}
            >
              Buscar
            </button>
          </form>

          <label>
            <span className={LABEL_CLASS}>Modalidad</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={query.type ?? ''}
              onChange={(e) =>
                setQuery((c) => ({
                  ...c,
                  type: (e.target.value || undefined) as WarrantyType | undefined,
                  page: 1,
                }))
              }
            >
              <option value="">Todas las modalidades</option>
              {(Object.keys(WARRANTY_TYPE_LABELS) as WarrantyType[]).map((key) => (
                <option key={key} value={key}>
                  {WARRANTY_TYPE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className={LABEL_CLASS}>Sede</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={query.locationId ?? ''}
              onChange={(e) =>
                setQuery((c) => ({
                  ...c,
                  locationId: e.target.value || undefined,
                  page: 1,
                }))
              }
            >
              <option value="">Todas</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>
          </label>

          <div className="sm:col-span-2 lg:col-span-1">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label>
                <span className={LABEL_CLASS}>Desde</span>
                <input
                  type="date"
                  className={TEXT_INPUT_CLASS}
                  value={fromDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFromDate(val);
                    if (val && toDate && val > toDate) {
                      setDateError('La fecha final no puede ser anterior a la fecha inicial.');
                      return;
                    }
                    setDateError('');
                    setQuery((c) => ({
                      ...c,
                      startDate: toStartDateIso(val),
                      page: 1,
                    }));
                  }}
                />
              </label>
              <label>
                <span className={LABEL_CLASS}>Hasta</span>
                <input
                  type="date"
                  className={TEXT_INPUT_CLASS}
                  value={toDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setToDate(val);
                    if (fromDate && val && val < fromDate) {
                      setDateError('La fecha final no puede ser anterior a la fecha inicial.');
                      return;
                    }
                    setDateError('');
                    setQuery((c) => ({
                      ...c,
                      endDate: toEndDateIso(val),
                      page: 1,
                    }));
                  }}
                />
              </label>
            </div>
            {dateError && (
              <p role="alert" className="mt-1 text-xs font-medium text-red-700">
                {dateError}
              </p>
            )}
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-y border-slate-100 py-2.5 text-xs text-slate-600">
          <span>
            Total garantías:{' '}
            <strong className="text-slate-900">{result.total}</strong>
          </span>
          <div className="flex gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                className={SECONDARY_BUTTON_CLASS}
                onClick={clearFilters}
              >
                Limpiar filtros
              </button>
            )}
            <button
              type="button"
              className={SECONDARY_BUTTON_CLASS}
              onClick={() => setRevision((v) => v + 1)}
              disabled={loading}
            >
              Recargar
            </button>
          </div>
        </div>

        {error ? (
          <ErrorState error={error} onRetry={() => setRevision((v) => v + 1)} />
        ) : loading ? (
          <LoadingState message="Cargando historial de garantías…" />
        ) : !result.items.length ? (
          <EmptyState
            message={
              hasActiveFilters
                ? 'No se encontraron garantías con estos filtros.'
                : 'No hay garantías registradas.'
            }
          />
        ) : (
          <>
            <div
              role="region"
              aria-label="Historial de garantías"
              className="overflow-x-auto"
            >
              <table className="min-w-[60rem] divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">Código</th>
                    <th className="px-3 py-2 font-medium">Modalidad</th>
                    <th className="px-3 py-2 font-medium">
                      Comprobante / Productos devueltos
                    </th>
                    <th className="px-3 py-2 font-medium">
                      Documentos y montos
                    </th>
                    <th className="px-3 py-2 font-medium">Sede / Fecha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {result.items.map((w) => (
                    <tr key={w.id}>
                      <td className="whitespace-nowrap px-3 py-2.5 align-top font-mono font-semibold text-slate-900">
                        {w.code}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <StatusIndicator tone={resolveWarrantyTone(w.type)}>
                          {WARRANTY_TYPE_LABELS[w.type] ?? 'Cambio por otro modelo'}
                        </StatusIndicator>
                      </td>
                      <td className="px-3 py-2.5 align-top text-slate-800">
                        <Link
                          className="font-mono font-medium text-brand-700 hover:underline"
                          to={`${ROUTES.sales}/${encodeURIComponent(w.originalSaleId)}`}
                        >
                          {w.originalReceiptNumber}
                        </Link>
                        {w.items && w.items.length > 0 ? (
                          <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                            {w.items.map((it) => (
                              <li key={it.id}>
                                {it.quantity}x {it.descriptionSnapshot}
                                {it.serialNumberSnapshot
                                  ? ` (Serie: ${it.serialNumberSnapshot})`
                                  : ''}
                                {it.replacementSerialSnapshot
                                  ? ` → Nueva serie: ${it.replacementSerialSnapshot}`
                                  : ''}
                                {it.isGift ? ' · Regalo' : ''}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          w.returnedSerialNumber && (
                            <p className="font-mono text-xs text-slate-500">
                              Serie: {w.returnedSerialNumber}
                            </p>
                          )
                        )}
                      </td>
                      <td className="space-y-1 px-3 py-2.5 align-top text-slate-700">
                        <Link
                          className="block text-xs font-medium text-brand-700 hover:underline"
                          to={`${ROUTES.salesWarranties}/${encodeURIComponent(w.id)}/act`}
                        >
                          Imprimir Acta ({w.code})
                        </Link>
                        {w.creditNoteId && w.creditNoteNumber && (
                          <Link
                            className="block font-mono text-xs font-medium text-brand-700 hover:underline"
                            to={`${ROUTES.salesCreditNotes}/${encodeURIComponent(w.creditNoteId)}`}
                          >
                            Nota de Crédito: {w.creditNoteNumber}
                          </Link>
                        )}
                        {w.replacementSaleId && w.replacementReceiptNumber && (
                          <Link
                            className="block font-mono text-xs font-medium text-brand-700 hover:underline"
                            to={`${ROUTES.sales}/${encodeURIComponent(w.replacementSaleId)}`}
                          >
                            Nueva venta: {w.replacementReceiptNumber}
                          </Link>
                        )}
                        {w.freeTransferSaleId && w.freeTransferReceiptNumber && (
                          <Link
                            className="block font-mono text-xs font-medium text-brand-700 hover:underline"
                            to={`${ROUTES.sales}/${encodeURIComponent(w.freeTransferSaleId)}`}
                          >
                            Transferencia gratuita: {w.freeTransferReceiptNumber}
                          </Link>
                        )}
                        {w.refundAmount > 0 && (
                          <p className="text-xs font-medium text-amber-900">
                            Reembolso: S/ {w.refundAmount.toFixed(2)}
                          </p>
                        )}
                        {w.extraChargedAmount > 0 && (
                          <p className="text-xs font-medium text-emerald-900">
                            Cobro extra: S/ {w.extraChargedAmount.toFixed(2)}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 align-top text-slate-700">
                        <p>{w.locationName}</p>
                        <p className="text-xs text-slate-500">
                          {formatDate(w.createdAt)}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="text-slate-600">
                Página {result.page} · {result.total} garantías
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={SECONDARY_BUTTON_CLASS}
                  disabled={result.page <= 1}
                  onClick={() => setQuery((c) => ({ ...c, page: result.page - 1 }))}
                >
                  Anterior
                </button>
                <button
                  type="button"
                  className={SECONDARY_BUTTON_CLASS}
                  disabled={result.page * result.limit >= result.total}
                  onClick={() => setQuery((c) => ({ ...c, page: result.page + 1 }))}
                >
                  Siguiente
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      <Can roles={SALES_MANAGEMENT_ROLES}>
        <WarrantyPendingItemsPanel
          locations={locations}
          revisionSignal={revision}
          onResolved={() => setRevision((v) => v + 1)}
        />
      </Can>
    </section>
  );
}
