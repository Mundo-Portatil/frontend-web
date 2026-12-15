import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Can } from '../../../components/guards/Can';
import { Notification } from '../../../components/notifications/Notification';
import { StatusIndicator } from '../../../components/status/StatusIndicator';
import { ROUTES } from '../../../router/routes';
import { asAppError, type AppError } from '../../../services/api/errors';
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from '../../../utils/formStyles';
import { formatDate } from '../../../utils/formatDate';
import { SaleReceiptView } from '../components/SaleReceiptView';
import type { ReceiptResponse, SaleDetail } from '../models';
import { SALES_REGISTER_ROLES } from '../permissions';
import { getSaleDetail, getSaleReceipt } from '../services/salesService';

const SUNAT_STATUS_LABELS: Record<string, string> = {
  PENDIENTE_ENVIO: 'Pendiente de envío',
  ACEPTADO_SIMULADO: 'Validado',
  NO_APLICA: 'No aplica',
};

export function SaleDetailPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const companyId = searchParams.get('companyId') || undefined;
  const justCreated = Boolean((location.state as { justCreated?: boolean } | null)?.justCreated);

  const [detail, setDetail] = useState<SaleDetail | null>(null);
  const [receipt, setReceipt] = useState<ReceiptResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    void Promise.all([
      getSaleDetail(id, companyId, controller.signal),
      getSaleReceipt(id, companyId, controller.signal),
    ])
      .then(([saleDetail, saleReceipt]) => {
        if (controller.signal.aborted) return;
        setDetail(saleDetail);
        setReceipt(saleReceipt);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(asAppError(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, companyId, revision]);

  return (
    <section className="space-y-5 print:space-y-0">
      <header className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Detalle de venta</h1>
          <p className="text-sm text-slate-600">Información de la venta y comprobante para imprimir.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Can roles={SALES_REGISTER_ROLES}>
            <Link to={ROUTES.salesNew} className={PRIMARY_BUTTON_CLASS}>Nueva venta</Link>
          </Can>
          <Link to={ROUTES.sales} className={SECONDARY_BUTTON_CLASS}>Volver a ventas</Link>
        </div>
      </header>

      {justCreated && detail && (
        <div className="print:hidden">
          <Notification kind="success">
            Comprobante <strong>{detail.receiptNumber}</strong> emitido correctamente.
          </Notification>
        </div>
      )}

      {error ? (
        <ErrorState
          error={error.status === 403 ? 'No tienes acceso a esta venta.' : error}
          onRetry={error.status === 403 || error.status === 404 ? undefined : () => setRevision((v) => v + 1)}
        />
      ) : loading ? (
        <LoadingState message="Cargando comprobante…" />
      ) : (
        detail && (
          <div className="grid min-w-0 gap-5 lg:grid-cols-12 print:block">
            <section className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-6 print:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="font-mono text-lg font-bold text-slate-900">{detail.receiptNumber}</h2>
                <StatusIndicator tone={detail.status === 'EMITIDA' ? 'success' : 'danger'}>
                  {detail.status === 'EMITIDA' ? 'Emitida' : 'Anulada'}
                </StatusIndicator>
              </div>

              {detail.status === 'ANULADA' && detail.voidReason && (
                <Notification kind="warning">
                  Comprobante anulado{detail.voidedAt ? ` el ${formatDate(detail.voidedAt)}` : ''}: {detail.voidReason}
                </Notification>
              )}

              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-slate-500">Empresa</dt><dd className="font-medium text-slate-900">{detail.companyName} ({detail.companyRuc})</dd></div>
                <div><dt className="text-slate-500">Sede</dt><dd className="font-medium text-slate-900">{detail.locationName}</dd></div>
                <div><dt className="text-slate-500">Vendedor</dt><dd className="text-slate-900">{detail.sellerName}</dd></div>
                <div><dt className="text-slate-500">Registrado por</dt><dd className="text-slate-900">{detail.registeredByName}</dd></div>
                <div><dt className="text-slate-500">Estado SUNAT</dt><dd className="text-slate-900">{SUNAT_STATUS_LABELS[detail.sunatStatus] ?? detail.sunatStatus}</dd></div>
                <div><dt className="text-slate-500">Fecha</dt><dd className="text-slate-900">{formatDate(detail.createdAt)}</dd></div>
              </dl>

              <div className="border-t border-slate-100 pt-3">
                <h3 className="mb-2 text-sm font-semibold text-slate-900">Ítems y origen de stock</h3>
                <ul className="divide-y divide-slate-100 text-sm">
                  {detail.items.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-2 py-2">
                      <div>
                        <p className="font-medium text-slate-900">{item.descriptionSnapshot}</p>
                        <p className="text-xs text-slate-600">
                          {item.isThirdPartyPass
                            ? `Pase (${item.passOriginStore ?? 'Tercero'})`
                            : `Origen: ${item.sourceLocationName ?? 'Sede'}`}
                          {item.serialNumberSnapshot ? ` · Serie: ${item.serialNumberSnapshot}` : ''}
                          {item.isGift ? ' · Regalo' : ''}
                        </p>
                      </div>
                      <span className="whitespace-nowrap font-semibold tabular-nums text-slate-900">
                        {item.quantity} x S/ {item.unitPrice.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <div className="min-w-0 lg:col-span-6 print:w-full">
              {receipt && <SaleReceiptView receipt={receipt} />}
            </div>
          </div>
        )
      )}
    </section>
  );
}
