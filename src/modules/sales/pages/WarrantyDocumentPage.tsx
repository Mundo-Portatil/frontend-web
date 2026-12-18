import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { ROUTES } from '../../../router/routes';
import { asAppError, type AppError } from '../../../services/api/errors';
import { SECONDARY_BUTTON_CLASS } from '../../../utils/formStyles';
import { WarrantyActView } from '../components/WarrantyActView';
import type { WarrantyActResponse } from '../models';
import { getWarrantyAct } from '../services/warrantyService';

export function WarrantyDocumentPage() {
  const { id = '' } = useParams();
  const [act, setAct] = useState<WarrantyActResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);
    void getWarrantyAct(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setAct(data);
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
            Acta de Garantía
          </h1>
          <p className="text-sm text-slate-600">
            Constancia de recepción y entrega de productos por garantía.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {act?.linkedDocuments.creditNoteId && (
            <Link
              to={`${ROUTES.salesCreditNotes}/${encodeURIComponent(act.linkedDocuments.creditNoteId)}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              Ver Nota de Crédito
            </Link>
          )}
          {act?.linkedDocuments.freeTransferSaleId && (
            <Link
              to={`${ROUTES.sales}/${encodeURIComponent(act.linkedDocuments.freeTransferSaleId)}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              Ver Transferencia Gratuita
            </Link>
          )}
          {act?.originalSale.id && (
            <Link
              to={`${ROUTES.sales}/${encodeURIComponent(act.originalSale.id)}`}
              className={SECONDARY_BUTTON_CLASS}
            >
              Ver comprobante original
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
              ? 'No tienes permiso para ver esta acta de garantía.'
              : error
          }
          onRetry={
            error.status === 403 || error.status === 404
              ? undefined
              : () => setRevision((v) => v + 1)
          }
        />
      ) : loading ? (
        <LoadingState message="Cargando acta de garantía…" />
      ) : (
        act && <WarrantyActView act={act} />
      )}
    </section>
  );
}
