import { useEffect, useReducer, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Can } from '../../../components/guards/Can';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Notification } from '../../../components/notifications/Notification';
import { ROUTES } from '../../../router/routes';
import { useAuthStore } from '../../../stores/authStore';
import { useLocationStore } from '../../../stores/locationStore';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { SaleGiftKitPicker } from '../components/SaleGiftKitPicker';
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
import { CUSTOMER_DOC_LABELS, RECEIPT_TYPE_LABELS, resolveDraftCompanyId, validateSaleDraft } from '../validation';

function SalePosWorkspace() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const activeLocation = useLocationStore((state) => state.activeLocation);
  const {
    locations,
    companies,
    sellers,
    sellersRestricted,
    strictSingleCompany,
    loading,
    error: loadError,
  } = useSaleBootstrap();
  const [draft, dispatch] = useReducer(
    saleDraftReducer,
    emptySaleDraft({
      locationId: activeLocation?.id || user?.locationId || '',
      sellerUserId: user?.id ?? '',
    }),
  );
  const [entryMode, setEntryMode] = useState<'own' | 'pass' | 'kit'>('own');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [errorFocusTick, setErrorFocusTick] = useState(0);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);
  const companySelectRef = useRef<HTMLSelectElement | null>(null);
  const locationSelectRef = useRef<HTMLSelectElement | null>(null);
  const sellerSelectRef = useRef<HTMLSelectElement | null>(null);
  const docNumberInputRef = useRef<HTMLInputElement | null>(null);
  const creator = useCreateSale();

  const activeError =
    creator.phase === 'unknown'
      ? (creator.error || 'No se pudo confirmar si la venta se emitió. Revisa el historial antes de reintentar.')
      : (validationError || creator.error);

  useEffect(() => {
    if (!activeError) return;
    errorBannerRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [activeError, errorFocusTick]);

  if (loading) return <LoadingState message="Cargando datos de venta…" />;
  if (loadError) return <ErrorState error={loadError} />;

  const ownCompanies = getOwnCompanyIds(draft.lines);
  const lockedCompanyId =
    strictSingleCompany && ownCompanies.length >= 1 ? ownCompanies[0] : '';
  const effectiveLocationId = draft.locationId || activeLocation?.id || locations[0]?.id || '';
  const effectiveSellerId = draft.sellerUserId || user?.id || sellers[0]?.id || '';
  const effectiveCompanyId =
    lockedCompanyId ||
    resolveDraftCompanyId(draft) ||
    (companies.length === 1 ? companies[0].id : '');
  const effectiveDocType: CustomerDocType = draft.customerDocType;
  const effectiveDraft = {
    ...draft,
    companyId: effectiveCompanyId,
    locationId: effectiveLocationId,
    sellerUserId: effectiveSellerId,
    customerDocType: effectiveDocType,
  };
  const resolvedCompanyName =
    companies.find((c) => c.id === effectiveCompanyId)?.name ??
    (effectiveDraft.lines.find((line) => line.kind !== 'pass')?.companyName || 'Por definir');
  const resolvedLocationName = locations.find((l) => l.id === effectiveLocationId)?.name ?? 'Sede';
  const resolvedSellerName = sellers.find((s) => s.id === effectiveSellerId)?.name ?? user?.name ?? 'Colaborador';
  const total = calculateDraftTotal(effectiveDraft);

  function focusInvalidField() {
    if (!effectiveDraft.locationId) {
      locationSelectRef.current?.focus({ preventScroll: true });
      return;
    }
    if (!effectiveDraft.sellerUserId) {
      sellerSelectRef.current?.focus({ preventScroll: true });
      return;
    }
    const docNumber = effectiveDraft.customerDocNumber.trim();
    const invalidDoc =
      Boolean(docNumber) &&
      ((effectiveDraft.customerDocType === 'DNI' && !/^\d{8}$/.test(docNumber)) ||
        (effectiveDraft.customerDocType === 'RUC' && !/^\d{11}$/.test(docNumber)));
    if (invalidDoc) {
      docNumberInputRef.current?.focus({ preventScroll: true });
      return;
    }
    if (effectiveDraft.lines.length > 0 && !effectiveDraft.companyId) {
      companySelectRef.current?.focus({ preventScroll: true });
      return;
    }
    const zeroPriceLine = effectiveDraft.lines.find(
      (line) => !line.isGift && (!Number.isFinite(line.unitPrice) || line.unitPrice <= 0),
    );
    if (zeroPriceLine) {
      const priceInputs = document.querySelectorAll<HTMLInputElement>('[data-line-price-id]');
      for (const input of priceInputs) {
        if (input.dataset.linePriceId === zeroPriceLine.lineId) {
          input.focus({ preventScroll: true });
          break;
        }
      }
    }
  }

  function openReview() {
    setValidationError('');
    const err = validateSaleDraft(effectiveDraft, strictSingleCompany);
    if (err) {
      setValidationError(err);
      setErrorFocusTick((n) => n + 1);
      focusInvalidField();
      return;
    }
    setReviewOpen(true);
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Registrar venta</h1>
          <p className="text-sm text-slate-600">Emisión rápida de boletas, facturas y notas de venta.</p>
        </div>
        <Link to={ROUTES.sales} className={SECONDARY_BUTTON_CLASS}>Historial de ventas</Link>
      </header>

      {activeError && (
        <div ref={errorBannerRef} tabIndex={-1}>
          <Notification kind="error">
            {activeError}
          </Notification>
        </div>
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
                patch: { receiptType: next },
              });
            }}
          >
            {(Object.keys(RECEIPT_TYPE_LABELS) as ReceiptType[]).map((type) => (
              <option key={type} value={type}>{RECEIPT_TYPE_LABELS[type]}</option>
            ))}
          </select>
        </label>

        <div className="min-w-0">
          <label className="block">
            <span className={LABEL_CLASS}>Empresa de facturación *</span>
            <select
              ref={companySelectRef}
              className={TEXT_INPUT_CLASS}
              value={effectiveCompanyId}
              disabled={Boolean(lockedCompanyId)}
              onChange={(event) => dispatch({ type: 'field', patch: { companyId: event.target.value } })}
            >
              <option value="">Selecciona empresa de facturación</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name} · {c.ruc}</option>
              ))}
            </select>
          </label>
          {ownCompanies.length > 1 && (
            <p className="mt-1 text-[11px] text-slate-500">
              El comprobante saldrá a nombre de la empresa elegida.
            </p>
          )}
        </div>

        <label>
          <span className={LABEL_CLASS}>Sede de venta *</span>
          <select
            ref={locationSelectRef}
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

        <div className="min-w-0">
          <label className="block">
            <span className={LABEL_CLASS}>Vendedor *</span>
            <select
              ref={sellerSelectRef}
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
          {sellersRestricted && (
            <p className="mt-1 text-[11px] text-amber-700">
              Solo está disponible tu usuario para asignar como vendedor.
            </p>
          )}
        </div>

        <label>
          <span className={LABEL_CLASS}>Tipo doc. cliente (opcional)</span>
          <select
            className={TEXT_INPUT_CLASS}
            value={effectiveDocType}
            onChange={(event) => dispatch({ type: 'field', patch: { customerDocType: event.target.value as CustomerDocType } })}
          >
            {(Object.keys(CUSTOMER_DOC_LABELS) as CustomerDocType[]).map((docType) => (
              <option key={docType} value={docType}>{CUSTOMER_DOC_LABELS[docType]}</option>
            ))}
          </select>
        </label>

        {effectiveDocType !== 'SIN_DOC' && (
          <label>
            <span className={LABEL_CLASS}>Número de {effectiveDocType} (opcional)</span>
            <input
              ref={docNumberInputRef}
              className={TEXT_INPUT_CLASS}
              maxLength={effectiveDocType === 'RUC' ? 11 : 8}
              value={effectiveDraft.customerDocNumber}
              onChange={(event) => dispatch({ type: 'field', patch: { customerDocNumber: event.target.value } })}
              placeholder={effectiveDocType === 'RUC' ? '11 dígitos' : '8 dígitos'}
            />
          </label>
        )}

        <label className={effectiveDocType === 'SIN_DOC' ? 'sm:col-span-2' : ''}>
          <span className={LABEL_CLASS}>Nombre o razón social (opcional)</span>
          <input
            className={TEXT_INPUT_CLASS}
            value={effectiveDraft.customerName}
            onChange={(event) => dispatch({ type: 'field', patch: { customerName: event.target.value } })}
            placeholder="Ej. Juan Pérez o Empresa S.A.C."
          />
        </label>

        <label className={effectiveDocType === 'SIN_DOC' ? '' : 'sm:col-span-2'}>
          <span className={LABEL_CLASS}>Dirección (opcional)</span>
          <input
            className={TEXT_INPUT_CLASS}
            value={effectiveDraft.customerAddress}
            onChange={(event) => dispatch({ type: 'field', patch: { customerAddress: event.target.value } })}
          />
        </label>
      </section>

      <div className="grid min-w-0 gap-5 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1" role="tablist" aria-label="Tipo de producto a agregar">
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === 'own'}
              onClick={() => setEntryMode('own')}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${entryMode === 'own' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              Inventario propio
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === 'pass'}
              onClick={() => setEntryMode('pass')}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${entryMode === 'pass' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              Pase de terceros
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === 'kit'}
              onClick={() => setEntryMode('kit')}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${entryMode === 'kit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              Agregar Kit de Regalo
            </button>
          </div>

          {entryMode === 'own' ? (
            <SaleOwnItemPicker
              locations={locations}
              saleLocationId={effectiveLocationId}
              lines={effectiveDraft.lines}
              strictSingleCompany={strictSingleCompany}
              lockedCompanyId={lockedCompanyId}
              onAdd={(line) => {
                setValidationError('');
                dispatch({ type: 'addLine', line });
              }}
              scannerEnabled={!reviewOpen && creator.phase !== 'submitting'}
            />
          ) : entryMode === 'pass' ? (
            <SalePassItemForm
              onAdd={(line) => {
                setValidationError('');
                dispatch({ type: 'addLine', line });
              }}
            />
          ) : (
            <SaleGiftKitPicker
              locations={locations}
              saleLocationId={effectiveLocationId}
              lines={effectiveDraft.lines}
              onAddLines={(lines) => {
                setValidationError('');
                dispatch({ type: 'addLines', lines });
              }}
            />
          )}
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

            {activeError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
              >
                {activeError}
              </div>
            )}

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
            void creator.submit(effectiveDraft, strictSingleCompany).then((created) => {
              setReviewOpen(false);
              if (created) {
                navigate(`${ROUTES.sales}/${encodeURIComponent(created.id)}`, {
                  state: { justCreated: true },
                });
              }
            });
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
