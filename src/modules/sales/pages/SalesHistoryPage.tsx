import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Can } from '../../../components/guards/Can';
import { StatusIndicator } from '../../../components/status/StatusIndicator';
import { ROUTES } from '../../../router/routes';
import { asAppError, type AppError } from '../../../services/api/errors';
import { useAuthStore } from '../../../stores/authStore';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { formatDate } from '../../../utils/formatDate';
import { listCompanies } from '../../foundation/companies/services/companyService';
import type { Company } from '../../foundation/companies/models';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import type { Location } from '../../foundation/locations/models';
import { toEndDateIso, toStartDateIso } from '../dateRange';
import type { PaginatedResult, ReceiptType, SaleListQuery, SaleStatus, SaleSummary } from '../models';
import { SALES_MANAGEMENT_ROLES, SALES_REGISTER_ROLES } from '../permissions';
import { listSales } from '../services/salesService';
import { RECEIPT_TYPE_LABELS } from '../validation';

export function SalesHistoryPage() {
  const user = useAuthStore((state) => state.user);
  const canFilterByLocation = Boolean(user && SALES_MANAGEMENT_ROLES.includes(user.role));

  const [query, setQuery] = useState<SaleListQuery>({ page: 1, limit: 20 });
  const [searchDraft, setSearchDraft] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<PaginatedResult<SaleSummary>>({ items: [], total: 0, page: 1, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);

  useEffect(() => {
    let active = true;
    void listCompanies({ active: true }).then((items) => { if (active) setCompanies(items); }).catch(() => undefined);
    if (canFilterByLocation) {
      void listActiveLocations().then((items) => { if (active) setLocations(items); }).catch(() => undefined);
    }
    return () => { active = false; };
  }, [canFilterByLocation]);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    void listSales(query, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult(data); })
      .catch((cause) => { if (!controller.signal.aborted) setError(asAppError(cause)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, revision]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setQuery((current) => ({ ...current, search: searchDraft.trim() || undefined, page: 1 }));
  }

  function clearFilters() {
    setSearchDraft('');
    setFromDate('');
    setToDate('');
    setQuery({ page: 1, limit: 20 });
  }

  const hasActiveFilters = Boolean(
    query.search ||
      query.receiptType ||
      query.status ||
      query.companyId ||
      query.locationId ||
      query.startDate ||
      query.endDate,
  );

  const pageTotalAmount = result.items
    .filter((s) => s.status !== 'ANULADA')
    .reduce((sum, s) => sum + s.totalAmount, 0);

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Historial de ventas</h1>
          <p className="text-sm text-slate-600">
            {canFilterByLocation
              ? 'Consulta comprobantes emitidos, anulaciones y reimpresiones térmicas.'
              : 'Comprobantes registrados en tu sede asignada.'}
          </p>
        </div>
        <Can roles={SALES_REGISTER_ROLES}>
          <Link to={ROUTES.salesNew} className={PRIMARY_BUTTON_CLASS}>Registrar venta</Link>
        </Can>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <form onSubmit={submitSearch} className="flex min-w-0 flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1">
              <span className={LABEL_CLASS}>Buscar comprobante, serie o cliente</span>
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
                placeholder="Ej. B001-00000001, SN-..., DNI/RUC o nombre…"
              />
            </label>
            <button type="submit" className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}>Buscar</button>
          </form>

          <label>
            <span className={LABEL_CLASS}>Comprobante</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={query.receiptType ?? ''}
              onChange={(e) => setQuery((c) => ({ ...c, receiptType: (e.target.value || undefined) as ReceiptType | undefined, page: 1 }))}
            >
              <option value="">Todos</option>
              {(Object.keys(RECEIPT_TYPE_LABELS) as ReceiptType[]).map((t) => (
                <option key={t} value={t}>{RECEIPT_TYPE_LABELS[t]}</option>
              ))}
            </select>
          </label>

          <label>
            <span className={LABEL_CLASS}>Estado</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={query.status ?? ''}
              onChange={(e) => setQuery((c) => ({ ...c, status: (e.target.value || undefined) as SaleStatus | undefined, page: 1 }))}
            >
              <option value="">Todos</option>
              <option value="EMITIDA">Emitida</option>
              <option value="DEVUELTA_PARCIAL">Devuelta parcial</option>
              <option value="ANULADA">Anulada</option>
            </select>
          </label>

          <label>
            <span className={LABEL_CLASS}>Empresa emisora</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={query.companyId ?? ''}
              onChange={(e) => setQuery((c) => ({ ...c, companyId: e.target.value || undefined, page: 1 }))}
            >
              <option value="">Todas</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>

          {canFilterByLocation && (
            <label>
              <span className={LABEL_CLASS}>Sede de venta</span>
              <select
                className={TEXT_INPUT_CLASS}
                value={query.locationId ?? ''}
                onChange={(e) => setQuery((c) => ({ ...c, locationId: e.target.value || undefined, page: 1 }))}
              >
                <option value="">Todas</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </select>
            </label>
          )}

          <label>
            <span className={LABEL_CLASS}>Desde</span>
            <input
              type="date"
              className={TEXT_INPUT_CLASS}
              value={fromDate}
              onChange={(e) => {
                const val = e.target.value;
                setFromDate(val);
                setQuery((c) => ({ ...c, startDate: toStartDateIso(val), page: 1 }));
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
                setQuery((c) => ({ ...c, endDate: toEndDateIso(val), page: 1 }));
              }}
            />
          </label>
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-y border-slate-100 py-2.5 text-xs text-slate-600">
          <span>
            Mostrando <strong className="text-slate-900">{result.items.length}</strong> de{' '}
            <strong className="text-slate-900">{result.total}</strong> ventas · Emitidas en página:{' '}
            <strong className="tabular-nums text-slate-900">S/ {pageTotalAmount.toFixed(2)}</strong>
          </span>
          <div className="flex gap-2">
            {hasActiveFilters && (
              <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={clearFilters}>
                Limpiar filtros
              </button>
            )}
            <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={() => setRevision((v) => v + 1)} disabled={loading}>
              Recargar
            </button>
          </div>
        </div>

        {error ? (
          <ErrorState error={error} onRetry={() => setRevision((v) => v + 1)} />
        ) : loading ? (
          <LoadingState message="Cargando ventas…" />
        ) : !result.items.length ? (
          <EmptyState message={hasActiveFilters ? 'No se encontraron ventas para los filtros seleccionados.' : 'Aún no hay ventas registradas.'} />
        ) : (
          <>
            <div role="region" aria-label="Listado de ventas" className="overflow-x-auto">
              <table className="min-w-[56rem] divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">Comprobante</th>
                    <th className="px-3 py-2 font-medium">Fecha</th>
                    <th className="px-3 py-2 font-medium">Cliente</th>
                    <th className="px-3 py-2 font-medium">Sede / Vendedor</th>
                    <th className="px-3 py-2 font-medium">Empresa</th>
                    <th className="px-3 py-2 font-medium">Total</th>
                    <th className="px-3 py-2 font-medium">Estado</th>
                    <th className="px-3 py-2 font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {result.items.map((sale) => (
                    <tr key={sale.id}>
                      <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold text-slate-900">
                        {sale.receiptNumber}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-700">{formatDate(sale.createdAt)}</td>
                      <td className="px-3 py-2 text-slate-900">
                        <p className="font-medium">{sale.customerName || '—'}</p>
                        {sale.customerDocNumber && (
                          <p className="text-xs text-slate-500">{sale.customerDocType}: {sale.customerDocNumber}</p>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-700">
                        <p>{sale.locationName}</p>
                        <p className="text-xs text-slate-500">{sale.sellerName}</p>
                      </td>
                      <td className="px-3 py-2 text-slate-700">{sale.companyName}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums text-slate-900">
                        S/ {sale.totalAmount.toFixed(2)}
                      </td>
                      <td className="px-3 py-2">
                        <StatusIndicator
                          tone={
                            sale.status === 'EMITIDA'
                              ? 'success'
                              : sale.status === 'DEVUELTA_PARCIAL'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {sale.status === 'EMITIDA'
                            ? 'Emitida'
                            : sale.status === 'DEVUELTA_PARCIAL'
                              ? 'Devuelta parcial'
                              : 'Anulada'}
                        </StatusIndicator>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <Link
                          to={`${ROUTES.sales}/${encodeURIComponent(sale.id)}`}
                          className={SECONDARY_BUTTON_CLASS}
                        >
                          Ver comprobante
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="text-slate-600">Página {result.page} · {result.total} ventas</p>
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
    </section>
  );
}
