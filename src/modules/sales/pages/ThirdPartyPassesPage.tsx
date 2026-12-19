import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { FloatingModal } from '../../../components/feedback/FloatingModal';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Can } from '../../../components/guards/Can';
import { Notification } from '../../../components/notifications/Notification';
import { StatusIndicator } from '../../../components/status/StatusIndicator';
import { ROUTES } from '../../../router/routes';
import { asAppError, type AppError } from '../../../services/api/errors';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { formatDate } from '../../../utils/formatDate';
import { listCompanies } from '../../foundation/companies/services/companyService';
import type { Company } from '../../foundation/companies/models';
import { toEndDateIso, toStartDateIso } from '../dateRange';
import type { PaginatedResult, ThirdPartyPassItem, ThirdPartyPassQuery } from '../models';
import { SALES_MANAGEMENT_ROLES } from '../permissions';
import { listThirdPartyPasses, payThirdPartyPass } from '../services/thirdPartyPassService';

function PassesWorkspace() {
  const [query, setQuery] = useState<ThirdPartyPassQuery>({ paid: false, page: 1, limit: 20 });
  const [storeFilter, setStoreFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<PaginatedResult<ThirdPartyPassItem>>({ items: [], total: 0, page: 1, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);

  const [payingItem, setPayingItem] = useState<ThirdPartyPassItem | null>(null);
  const [agreedCost, setAgreedCost] = useState('');
  const [paidNotes, setPaidNotes] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const payLockRef = useRef(false);

  useEffect(() => {
    let active = true;
    void listCompanies({ active: true }).then((items) => { if (active) setCompanies(items); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    void listThirdPartyPasses(query, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult(data); })
      .catch((cause) => { if (!controller.signal.aborted) setError(asAppError(cause)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, revision]);

  function clearFilters() {
    setStoreFilter('');
    setFromDate('');
    setToDate('');
    setQuery({ paid: false, page: 1, limit: 20 });
  }

  const hasCustomFilters = Boolean(
    query.paid !== false ||
      query.companyId ||
      query.passOriginStore ||
      query.startDate ||
      query.endDate,
  );

  const pendingCostInPage = result.items
    .filter((i) => !i.passPaid && i.saleStatus !== 'ANULADA' && i.passAgreedCost !== null)
    .reduce((sum, i) => sum + (i.passAgreedCost ?? 0), 0);

  async function confirmPay() {
    if (!payingItem || payLockRef.current || payBusy) return;
    const cost = agreedCost.trim() ? Number(agreedCost) : undefined;
    if (cost !== undefined && (!Number.isFinite(cost) || cost < 0)) {
      setFeedback({ kind: 'error', message: 'El costo acordado debe ser mayor o igual a cero.' });
      return;
    }
    payLockRef.current = true;
    setPayBusy(true);
    setFeedback(null);
    try {
      await payThirdPartyPass(payingItem.saleItemId, {
        ...(cost !== undefined ? { passAgreedCost: cost } : {}),
        ...(paidNotes.trim() ? { passPaidNotes: paidNotes.trim() } : {}),
      });
      setFeedback({ kind: 'success', message: `Pago registrado para pase de ${payingItem.passOriginStore}.` });
      setPayingItem(null);
      setAgreedCost('');
      setPaidNotes('');
      setRevision((v) => v + 1);
    } catch (cause) {
      setFeedback({ kind: 'error', message: asAppError(cause).message });
    } finally {
      payLockRef.current = false;
      setPayBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      <header>
        <h1 className="text-xl font-bold text-slate-900">Pases de terceros por pagar</h1>
        <p className="text-sm text-slate-600">Controla y liquida los productos vendidos por pase de tiendas o puestos vecinos.</p>
      </header>

      {feedback && <Notification kind={feedback.kind}>{feedback.message}</Notification>}

      {payingItem && (
        <FloatingModal
          ariaLabel="Registrar pago de pase"
          onClose={() => setPayingItem(null)}
          busy={payBusy}
          maxWidthClass="max-w-xl"
        >
          <section className="space-y-4" aria-label="Registrar pago de pase">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-slate-900">
                Liquidar pase · {payingItem.passBrand} {payingItem.passModel} ({payingItem.passOriginStore})
              </h2>
              <span className="text-xs font-medium text-slate-600">
                Vendido en {payingItem.receiptNumber} a S/ {payingItem.subtotal.toFixed(2)}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className={LABEL_CLASS}>Costo acordado a pagar (S/)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className={TEXT_INPUT_CLASS}
                  value={agreedCost}
                  onChange={(e) => setAgreedCost(e.target.value)}
                  placeholder="Ej. 950.00"
                />
              </label>
              <label>
                <span className={LABEL_CLASS}>Notas del pago (opcional)</span>
                <input
                  className={TEXT_INPUT_CLASS}
                  value={paidNotes}
                  onChange={(e) => setPaidNotes(e.target.value)}
                  placeholder="Ej. Pagado por Yape / efectivo"
                />
              </label>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" disabled={payBusy} className={SECONDARY_BUTTON_CLASS} onClick={() => setPayingItem(null)}>
                Cancelar
              </button>
              <button type="button" disabled={payBusy} className={PRIMARY_BUTTON_CLASS} onClick={() => void confirmPay()}>
                {payBusy ? 'Guardando…' : 'Confirmar pago'}
              </button>
            </div>
          </section>
        </FloatingModal>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="min-w-0">
            <span className={LABEL_CLASS}>Estado de pago</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={query.paid === undefined ? 'all' : String(query.paid)}
              onChange={(e) => setQuery((c) => ({
                ...c,
                paid: e.target.value === 'all' ? undefined : e.target.value === 'true',
                page: 1,
              }))}
            >
              <option value="false">Pendientes</option>
              <option value="true">Pagados</option>
              <option value="all">Todos</option>
            </select>
          </label>

          <label className="min-w-0">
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

          <form
            className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery((c) => ({ ...c, passOriginStore: storeFilter.trim() || undefined, page: 1 }));
            }}
          >
            <label className="min-w-0 flex-1">
              <span className={LABEL_CLASS}>Tienda origen</span>
              <input
                type="search"
                className={TEXT_INPUT_CLASS}
                value={storeFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setStoreFilter(val);
                  if (!val.trim() && query.passOriginStore) {
                    setQuery((c) => ({ ...c, passOriginStore: undefined, page: 1 }));
                  }
                }}
                placeholder="Ej. Puesto 115"
              />
            </label>
            <button type="submit" className={`${SECONDARY_BUTTON_CLASS} w-full sm:w-auto`}>Filtrar</button>
          </form>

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
            Total registros: <strong className="text-slate-900">{result.total}</strong> · Saldo pendiente acordado en página:{' '}
            <strong className="tabular-nums text-slate-900">S/ {pendingCostInPage.toFixed(2)}</strong>
          </span>
          <div className="flex gap-2">
            {hasCustomFilters && (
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
          <LoadingState message="Cargando pases…" />
        ) : !result.items.length ? (
          <EmptyState message="No hay pases registrados con estos filtros." />
        ) : (
          <>
            <div role="region" aria-label="Listado de pases" className="overflow-x-auto">
              <table className="min-w-[56rem] divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">Comprobante / Fecha</th>
                    <th className="px-3 py-2 font-medium">Tienda origen</th>
                    <th className="px-3 py-2 font-medium">Producto</th>
                    <th className="px-3 py-2 font-medium">Venta / Costo acordado</th>
                    <th className="px-3 py-2 font-medium">Estado</th>
                    <th className="px-3 py-2 font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {result.items.map((item) => (
                    <tr key={item.saleItemId}>
                      <td className="px-3 py-2">
                        <Link className="font-mono font-semibold text-brand-700 hover:underline" to={`${ROUTES.sales}/${encodeURIComponent(item.saleId)}`}>
                          {item.receiptNumber}
                        </Link>
                        <p className="text-xs text-slate-500">{formatDate(item.saleDate)}</p>
                      </td>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.passOriginStore}</td>
                      <td className="px-3 py-2 text-slate-800">
                        <p>{item.passBrand} {item.passModel} (x{item.quantity})</p>
                        {item.serialNumber && <p className="font-mono text-xs text-slate-500">Serie: {item.serialNumber}</p>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-900">
                        <p className="text-xs text-slate-500">Venta: S/ {item.subtotal.toFixed(2)}</p>
                        <p className="font-semibold tabular-nums">
                          {item.passAgreedCost !== null ? `Costo: S/ ${item.passAgreedCost.toFixed(2)}` : 'Costo sin definir'}
                        </p>
                      </td>
                      <td className="px-3 py-2">
                        <StatusIndicator tone={item.passPaid ? 'success' : 'warning'}>
                          {item.passPaid ? 'Pagado' : 'Pendiente'}
                        </StatusIndicator>
                        {item.passPaid && item.passPaidNotes && (
                          <p className="mt-1 text-xs text-slate-500">{item.passPaidNotes}</p>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {!item.passPaid && item.saleStatus !== 'ANULADA' && (
                          <button
                            type="button"
                            className={SECONDARY_BUTTON_CLASS}
                            onClick={() => {
                              setFeedback(null);
                              setPayingItem(item);
                              setAgreedCost(item.passAgreedCost !== null ? String(item.passAgreedCost) : '');
                              setPaidNotes('');
                            }}
                          >
                            Registrar pago
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="text-slate-600">Página {result.page} · {result.total} pases</p>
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

export function ThirdPartyPassesPage() {
  return (
    <Can
      roles={SALES_MANAGEMENT_ROLES}
      fallback={<Notification kind="error">No tienes autorización para gestionar pases de terceros.</Notification>}
    >
      <PassesWorkspace />
    </Can>
  );
}
