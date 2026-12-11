import { useReducer, useState } from 'react';
import { Link } from 'react-router-dom';
import { Can } from '../../../components/guards/Can';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Notification } from '../../../components/notifications/Notification';
import { ROUTES } from '../../../router/routes';
import { useAuthStore } from '../../../stores/authStore';
import { useLocationStore } from '../../../stores/locationStore';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { SaleLinesList } from '../components/SaleLinesList';
import { SaleOwnItemPicker } from '../components/SaleOwnItemPicker';
import { SalePassItemForm } from '../components/SalePassItemForm';
import { SalePaymentPanel } from '../components/SalePaymentPanel';
import { SaleSummaryDialog } from '../components/SaleSummaryDialog';
import {
  calculateDraftTotal,
  emptySaleDraft,
  getOwnCompanyIds,
  saleDraftReducer,
} from '../draftModels';
import { useCreateSale } from '../hooks/useCreateSale';
import { useSaleBootstrap } from '../hooks/useSaleResources';
import type { CustomerDocType, ReceiptType } from '../models';
import { SALES_REGISTER_ROLES } from '../permissions';
import { CUSTOMER_DOC_LABELS, RECEIPT_TYPE_LABELS, validateSaleDraft } from '../validation';

function SalePosWorkspace() {
  const user = useAuthStore((state) => state.user);
  const activeLocation = useLocationStore((state) => state.activeLocation);
  const { locations, companies, sellers, loading, error: loadError } = useSaleBootstrap();
  const [draft, dispatch] = useReducer(
    saleDraftReducer,
    emptySaleDraft({
      locationId: activeLocation?.id || user?.locationId || '',
      sellerUserId: user?.id ?? '',
    }),
  );
  const [reviewOpen, setReviewOpen] = useState(false);
  const [validationError, setValidationError] = useState('');
  const creator = useCreateSale();

  if (loading) return <LoadingState message="Cargando recursos del punto de venta…" />;
  if (loadError) return <ErrorState error={loadError} />;

  if (creator.phase === 'completed' && creator.sale) {
    return (
      <section className="mx-auto max-w-3xl space-y-4 rounded-xl border border-emerald-200 bg-white p-5" aria-label="Venta emitida">
        <Notification kind="success">
          Comprobante <strong>{creator.sale.receiptNumber}</strong> emitido por S/ {creator.sale.totalAmount.toFixed(2)}.
        </Notification>
        <div className="flex flex-wrap gap-2">
          <Link to={`${ROUTES.sales}/${encodeURIComponent(creator.sale.id)}`} className={PRIMARY_BUTTON_CLASS}>
            Ver e imprimir comprobante
          </Link>
          <button
            type="button"
            className={SECONDARY_BUTTON_CLASS}
            onClick={() => {
              creator.reset();
              dispatch({
                type: 'reset',
                defaults: {
                  locationId: activeLocation?.id || user?.locationId || '',
                  sellerUserId: user?.id ?? '',
                },
              });
            }}
          >
            Nueva venta
          </button>
          <Link to={ROUTES.sales} className={SECONDARY_BUTTON_CLASS}>
            Historial de ventas
          </Link>
        </div>
      </section>
    );
  }

  const effectiveLocationId = draft.locationId || activeLocation?.id || locations[0]?.id || '';
  const effectiveSellerId = draft.sellerUserId || user?.id || sellers[0]?.id || '';
  const effectiveDraft = {
    ...draft,
    locationId: effectiveLocationId,
    sellerUserId: effectiveSellerId,
  };

  const ownCompanies = getOwnCompanyIds(effectiveDraft.lines);
  const hasOwnLines = effectiveDraft.lines.some((line) => line.kind !== 'pass');
  const resolvedCompanyId = ownCompanies[0] ?? effectiveDraft.companyId;
  const resolvedCompanyName =
    companies.find((c) => c.id === resolvedCompanyId)?.name ??
    (effectiveDraft.lines.find((line) => line.kind !== 'pass')?.companyName || 'Por definir');
  const resolvedLocationName = locations.find((l) => l.id === effectiveLocationId)?.name ?? 'Sede';
  const resolvedSellerName = sellers.find((s) => s.id === effectiveSellerId)?.name ?? user?.name ?? 'Colaborador';
  const total = calculateDraftTotal(effectiveDraft);

  function openReview() {
    setValidationError('');
    const err = validateSaleDraft(effectiveDraft);
    if (err) {
      setValidationError(err);
      return;
    }
    setReviewOpen(true);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Registrar venta (POS)</h1>
          <p className="text-sm text-slate-600">Emisión de boletas, facturas y notas de venta con descuento por sede.</p>
        </div>
        <Link to={ROUTES.sales} className={SECONDARY_BUTTON_CLASS}>Historial de ventas</Link>
      </header>

      {(validationError || creator.error || creator.phase === 'unknown') && (
        <Notification kind="error">
          {creator.phase === 'unknown'
            ? 'No se pudo confirmar si la venta se emitió. Revisa el historial antes de reintentar.'
            : (validationError || creator.error)}
        </Notification>
      )}

      <section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Datos del comprobante y cliente">
        <label>
          <span className={LABEL_CLASS}>Comprobante *</span>
          <select
            className={TEXT_INPUT_CLASS}
            value={effectiveDraft.receiptType}
            onChange={(event) => {
              const next = event.target.value as ReceiptType;
              dispatch({
                type: 'field',
                patch: {
                  receiptType: next,
                  ...(next === 'FACTURA' ? { customerDocType: 'RUC' } : {}),
                },
              });
            }}
          >
            {(Object.keys(RECEIPT_TYPE_LABELS) as ReceiptType[]).map((type) => (
              <option key={type} value={type}>{RECEIPT_TYPE_LABELS[type]}</option>
            ))}
          </select>
        </label>

        <label>
          <span className={LABEL_CLASS}>Sede de venta *</span>
          <select
            className={TEXT_INPUT_CLASS}
            value={effectiveLocationId}
            onChange={(event) => dispatch({ type: 'field', patch: { locationId: event.target.value } })}
          >
            <option value="">Selecciona sede</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>{loc.name}</option>
            ))}
          </select>
        </label>

        <label>
          <span className={LABEL_CLASS}>Vendedor *</span>
          <select
            className={TEXT_INPUT_CLASS}
            value={effectiveSellerId}
            onChange={(event) => dispatch({ type: 'field', patch: { sellerUserId: event.target.value } })}
          >
            <option value="">Selecciona colaborador</option>
            {sellers.map((seller) => (
              <option key={seller.id} value={seller.id}>{seller.name} ({seller.role})</option>
            ))}
          </select>
        </label>

        {!hasOwnLines && (
          <label>
            <span className={LABEL_CLASS}>Empresa emisora (solo pases) *</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={effectiveDraft.companyId}
              onChange={(event) => dispatch({ type: 'field', patch: { companyId: event.target.value } })}
            >
              <option value="">Selecciona empresa</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name} · {c.ruc}</option>
              ))}
            </select>
          </label>
        )}

        <label>
          <span className={LABEL_CLASS}>Tipo doc. cliente *</span>
          <select
            className={TEXT_INPUT_CLASS}
            value={effectiveDraft.customerDocType}
            onChange={(event) => dispatch({ type: 'field', patch: { customerDocType: event.target.value as CustomerDocType } })}
          >
            {(Object.keys(CUSTOMER_DOC_LABELS) as CustomerDocType[]).map((docType) => (
              <option key={docType} value={docType}>{CUSTOMER_DOC_LABELS[docType]}</option>
            ))}
          </select>
        </label>

        {effectiveDraft.customerDocType !== 'SIN_DOC' && (
          <label>
            <span className={LABEL_CLASS}>Número de documento *</span>
            <input
              className={TEXT_INPUT_CLASS}
              maxLength={effectiveDraft.customerDocType === 'RUC' ? 11 : 8}
              value={effectiveDraft.customerDocNumber}
              onChange={(event) => dispatch({ type: 'field', patch: { customerDocNumber: event.target.value } })}
              placeholder={effectiveDraft.customerDocType === 'RUC' ? '11 dígitos' : '8 dígitos'}
            />
          </label>
        )}

        <label className="sm:col-span-2">
          <span className={LABEL_CLASS}>Nombre o razón social del cliente *</span>
          <input
            className={TEXT_INPUT_CLASS}
            value={effectiveDraft.customerName}
            onChange={(event) => dispatch({ type: 'field', patch: { customerName: event.target.value } })}
            placeholder="Ej. Juan Pérez o Empresa S.A.C."
          />
        </label>

        <label className="sm:col-span-2">
          <span className={LABEL_CLASS}>Dirección del cliente (opcional)</span>
          <input
            className={TEXT_INPUT_CLASS}
            value={effectiveDraft.customerAddress}
            onChange={(event) => dispatch({ type: 'field', patch: { customerAddress: event.target.value } })}
          />
        </label>
      </section>

      <div className="grid min-w-0 gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-5 lg:col-span-7">
          <SaleOwnItemPicker
            locations={locations}
            defaultLocationId={effectiveLocationId}
            lines={effectiveDraft.lines}
            onAdd={(line) => {
              setValidationError('');
              dispatch({ type: 'addLine', line });
            }}
            scannerEnabled={!reviewOpen && creator.phase !== 'submitting'}
          />
          <SalePassItemForm
            onAdd={(line) => {
              setValidationError('');
              dispatch({ type: 'addLine', line });
            }}
          />
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-5">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
            <SaleLinesList draft={effectiveDraft} dispatch={dispatch} />

            <label className="block">
              <span className={LABEL_CLASS}>Observaciones (opcional)</span>
              <textarea
                rows={2}
                className={`${TEXT_INPUT_CLASS} h-20 resize-none`}
                value={effectiveDraft.observation}
                onChange={(event) => dispatch({ type: 'field', patch: { observation: event.target.value } })}
                placeholder="Notas internas, upgrades retirados, etc."
              />
            </label>

            <SalePaymentPanel
              paymentMethod={effectiveDraft.paymentMethod}
              paymentBreakdown={effectiveDraft.paymentBreakdown}
              total={total}
              onChangeMethod={(method) => dispatch({ type: 'field', patch: { paymentMethod: method } })}
              onChangeBreakdown={(paymentBreakdown) => dispatch({ type: 'field', patch: { paymentBreakdown } })}
            />

            <button
              type="button"
              className={`${PRIMARY_BUTTON_CLASS} w-full`}
              disabled={creator.phase === 'submitting' || creator.phase === 'unknown'}
              onClick={openReview}
            >
              Revisar comprobante
            </button>
          </div>
        </div>
      </div>

      {reviewOpen && (
        <SaleSummaryDialog
          draft={effectiveDraft}
          companyName={resolvedCompanyName}
          locationName={resolvedLocationName}
          sellerName={resolvedSellerName}
          busy={creator.phase === 'submitting'}
          onClose={() => setReviewOpen(false)}
          onConfirm={() => {
            void creator.submit(effectiveDraft).then(() => setReviewOpen(false));
          }}
        />
      )}
    </div>
  );
}

export function SaleCreatePage() {
  return (
    <Can
      roles={SALES_REGISTER_ROLES}
      fallback={<Notification kind="error">No tienes autorización para registrar ventas. Solo el Encargado de Almacén puede emitir comprobantes.</Notification>}
    >
      <SalePosWorkspace />
    </Can>
  );
}
