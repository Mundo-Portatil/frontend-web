import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { ROUTES } from '../../../router/routes';
import { asAppError, type AppError } from '../../../services/api/errors';
import { SECONDARY_BUTTON_CLASS } from '../../../utils/formStyles';
import { CreditNoteReceiptView } from '../components/CreditNoteReceiptView';
import type { CreditNoteReceipt } from '../models';
import { getCreditNoteReceipt } from '../services/warrantyService';

export function CreditNoteDetailPage() {
  const { id = '' } = useParams();
  const [receipt, setReceipt] = useState<CreditNoteReceipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    void getCreditNoteReceipt(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setReceipt(data);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(asAppError(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, revision]);

  return (
    <section className="space-y-5 print:space-y-0">
      <header className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Nota de Crédito Electrónica
          </h1>
          <p className="text-sm text-slate-600">
            Vista previa e impresión térmica de la Nota de Crédito emitida.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {receipt?.originalSale.id && (
            <Link
              to={`${ROUTES.sales}/${encodeURIComponent(receipt.originalSale.id)}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              Ver comprobante modificado
            </Link>
          )}
          <Link to={ROUTES.salesWarranties} className={SECONDARY_BUTTON_CLASS}>
            Volver a garantías
          </Link>
        </div>
      </header>

      {error ? (
        <ErrorState
          error={
            error.status === 403
              ? 'No tienes permiso para consultar esta Nota de Crédito.'
              : error
          }
          onRetry={
            error.status === 403 || error.status === 404
              ? undefined
              : () => setRevision((v) => v + 1)
          }
        />
      ) : loading ? (
        <LoadingState message="Cargando Nota de Crédito…" />
      ) : (
        receipt && <CreditNoteReceiptView receipt={receipt} />
      )}
    </section>
  );
}
