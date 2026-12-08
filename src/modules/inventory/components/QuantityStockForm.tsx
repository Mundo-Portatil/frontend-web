import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Location } from '../../foundation/locations/models';
import type { Company } from '../../foundation/companies/models';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { useLocationStore } from '../../../stores/locationStore';
import { useAuthStore } from '../../../stores/authStore';
import { getAccessToken } from '../../../config/authToken';
import { Notification } from '../../../components/notifications/Notification';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { asAppError, type AppError } from '../../../services/api/errors';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { inboundQuantityStock, adjustQuantityStock, listQuantityStock } from '../services/quantityStockService';
import { listHardwareUnits } from '../services/hardwareReadService';
import { CatalogProductPicker } from './CatalogProductPicker';
import { HardwareUnitEditor } from './HardwareUnitEditor';
import { DecommissionUnitPanel } from './DecommissionUnitPanel';
import { QuantityStockEditor } from './QuantityStockEditor';
import type { CatalogItem } from '../catalogModels';
import type { HardwareItem, ItemStatus } from '../hardwareModels';
import type { HardwareListResult } from '../hardwareReadModels';
import type { QuantityStock } from '../quantityModels';

const STATUS_LABELS: Record<ItemStatus, string> = {
  EN_STOCK: 'En stock',
  VENDIDO: 'Vendido',
  EN_GARANTIA: 'En garantía',
  DE_BAJA: 'De baja',
};

interface QuantityStockFormProps {
  locations: Location[];
  companies?: Company[];
  onSaved: (stock: QuantityStock) => void;
  onBusyChange?: (busy: boolean) => void;
  operation?: 'inbound' | 'adjust';
}

export function QuantityStockForm({ locations, companies, onSaved, onBusyChange, operation }: QuantityStockFormProps) {
  const currentLocation = useLocationStore((state) => state.activeLocation);
  const [mode, setMode] = useState(operation ?? 'inbound');
  const [loadedCompanies, setLoadedCompanies] = useState<Company[]>(companies ?? []);
  const companyList = companies ?? loadedCompanies;
  const [catalogId, setCatalogId] = useState('');
  const [product, setProduct] = useState<CatalogItem | null>(null);
  const [locationId, setLocationId] = useState(currentLocation?.id ?? '');
  const [companyId, setCompanyId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [reason, setReason] = useState('');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reference balances & editing states for adjustment mode
  const [refRevision, setRefRevision] = useState(0);
  const [quantityRefState, setQuantityRefState] = useState<{
    key: string;
    items: QuantityStock[];
    error: AppError | null;
  } | null>(null);
  const [editingBatch, setEditingBatch] = useState<QuantityStock | null>(null);
  const [batchFeedback, setBatchFeedback] = useState<string | null>(null);

  const [serialSearch, setSerialSearch] = useState('');
  const [serialSearchDraft, setSerialSearchDraft] = useState('');
  const [unitStatus, setUnitStatus] = useState<ItemStatus | ''>('EN_STOCK');
  const [unitPage, setUnitPage] = useState(1);
  const [unitsState, setUnitsState] = useState<{
    key: string;
    result: HardwareListResult | null;
    error: AppError | null;
  } | null>(null);
  const [editingUnit, setEditingUnit] = useState<HardwareItem | null>(null);
  const [decommissioningUnit, setDecommissioningUnit] = useState<HardwareItem | null>(null);
  const [unitFeedback, setUnitFeedback] = useState<string | null>(null);

  const sendingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const reviewHeadingRef = useRef<HTMLHeadingElement>(null);
  const reviewButtonRef = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const returnToEditRef = useRef(false);

  const activeLocations = locations.filter((location) => location.active);
  const activeCompanies = companyList.filter((company) => company.active);
  const placeName = activeLocations.find((location) => location.id === locationId)?.name;
  const companyName = activeCompanies.find((company) => company.id === companyId)?.name;
  const isSerializedProduct = operation === 'adjust' && product?.isSerialized === true;
  const quantityLookupKey =
    mode === 'adjust' && catalogId && locationId && !isSerializedProduct
      ? `${catalogId}:${locationId}:${refRevision}`
      : null;
  const quantityRefLoading = Boolean(quantityLookupKey) && quantityRefState?.key !== quantityLookupKey;
  const quantityRefs = quantityLookupKey && quantityRefState?.key === quantityLookupKey ? quantityRefState.items : [];
  const quantityRefError = quantityLookupKey && quantityRefState?.key === quantityLookupKey ? quantityRefState.error : null;

  const unitsLookupKey =
    isSerializedProduct && catalogId && locationId
      ? `${catalogId}:${locationId}:${unitStatus}:${serialSearch}:${unitPage}:${refRevision}`
      : null;
  const unitsLoading = Boolean(unitsLookupKey) && unitsState?.key !== unitsLookupKey;
  const unitsResult = unitsLookupKey && unitsState?.key === unitsLookupKey ? unitsState.result : null;
  const unitsError = unitsLookupKey && unitsState?.key === unitsLookupKey ? unitsState.error : null;

  const matchingStockRow = companyId ? quantityRefs.find((row) => row.companyId === companyId) : undefined;
  const totalInLocation = quantityRefs.reduce((sum, row) => sum + row.quantity, 0);

  useEffect(() => {
    if (companies !== undefined) return;
    let active = true;
    void listCompanies({ active: true })
      .then((items) => { if (active) setLoadedCompanies(items); })
      .catch(() => { /* Caller may handle companies externally or user retries. */ });
    return () => { active = false; };
  }, [companies]);

  useEffect(() => {
    if (review) reviewHeadingRef.current?.focus();
    else if (returnToEditRef.current) {
      returnToEditRef.current = false;
      reviewButtonRef.current?.focus();
    }
  }, [review]);

  useEffect(() => {
    if (error && review) errorRef.current?.focus();
  }, [error, review]);

  // Reference balance lookup for quantity adjustments
  useEffect(() => {
    if (!quantityLookupKey || !catalogId || !locationId) return;
    const controller = new AbortController();
    void listQuantityStock({ catalogItemId: catalogId, locationId, limit: 50 }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setQuantityRefState({ key: quantityLookupKey, items: result.items, error: null });
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setQuantityRefState({ key: quantityLookupKey, items: [], error: asAppError(failure) });
        }
      });
    return () => controller.abort();
  }, [quantityLookupKey, catalogId, locationId]);

  // Serialized units lookup for serialized product corrections
  useEffect(() => {
    if (!unitsLookupKey || !catalogId || !locationId) return;
    const controller = new AbortController();
    void listHardwareUnits(
      {
        catalogItemId: catalogId,
        locationId,
        ...(unitStatus ? { status: unitStatus } : {}),
        ...(serialSearch ? { search: serialSearch } : {}),
        page: unitPage,
        limit: 50,
      },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setUnitsState({ key: unitsLookupKey, result, error: null });
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setUnitsState({ key: unitsLookupKey, result: null, error: asAppError(failure) });
        }
      });
    return () => controller.abort();
  }, [unitsLookupKey, catalogId, locationId, unitStatus, serialSearch, unitPage]);

  function handleSelectProduct(selected: CatalogItem | null) {
    setProduct(selected);
    setError(null);
    setReview(false);
    setEditingBatch(null);
    setEditingUnit(null);
    setDecommissioningUnit(null);
    setBatchFeedback(null);
    setUnitFeedback(null);
    setSerialSearch('');
    setSerialSearchDraft('');
    setUnitPage(1);
  }

  function reject(message: string, fieldId: string) {
    setError(message);
    const field = formRef.current?.querySelector<HTMLElement>(`#${fieldId}`);
    field?.closest('details')?.setAttribute('open', '');
    field?.focus();
  }

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendingRef.current || review || isSerializedProduct) return;
    setError(null);
    if (!catalogId) return reject('Selecciona un producto.', 'stock-catalog');
    if (!activeLocations.some((location) => location.id === locationId)) {
      return reject('Selecciona una ubicación activa.', 'stock-location');
    }
    if (!activeCompanies.some((company) => company.id === companyId)) {
      return reject('Selecciona una empresa de facturación activa.', 'stock-company');
    }
    const count = Number(quantity);
    if (!quantity.trim() || !Number.isSafeInteger(count) || count < (mode === 'inbound' ? 1 : 0)) {
      return reject(mode === 'inbound' ? 'Ingresa una cantidad entera mayor que cero.' : 'Ingresa el conteo total: un número entero igual o mayor que cero.', 'stock-quantity');
    }
    if (mode === 'inbound' && (!purchasePrice.trim() || !Number.isFinite(Number(purchasePrice)) || Number(purchasePrice) < 0)) {
      return reject('Indica un precio de compra válido, igual o mayor que cero.', 'stock-purchase-price');
    }
    if (mode === 'adjust' && !reason.trim()) {
      return reject('El motivo del ajuste es obligatorio.', 'stock-reason');
    }
    setReview(true);
  }

  async function confirm() {
    if (!review || sendingRef.current || !['ADMIN', 'ENCARGADO_ALMACEN'].includes(useAuthStore.getState().user?.role ?? '')) return;
    const sessionToken = getAccessToken();
    const accountId = useAuthStore.getState().user?.id;
    sendingRef.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    try {
      const result = mode === 'inbound'
        ? await inboundQuantityStock({
            catalogId: catalogId.trim(), locationId, companyId, quantity: Number(quantity), purchasePrice: Number(purchasePrice),
          })
        : await adjustQuantityStock({ catalogId: catalogId.trim(), locationId, companyId, newQuantity: Number(quantity), reason: reason.trim() });
      if (getAccessToken() !== sessionToken || useAuthStore.getState().user?.id !== accountId) return;
      setReview(false);
      setQuantity('');
      setPurchasePrice('');
      setReason('');
      setRefRevision((value) => value + 1);
      onSaved(result);
    } catch (failure) {
      if (getAccessToken() === sessionToken && useAuthStore.getState().user?.id === accountId) {
        setError(asAppError(failure).message);
      }
    } finally {
      sendingRef.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-slate-900">{operation === 'adjust' ? 'Corregir existencias' : 'Agregar o corregir cantidades'}</h2>
      <p className="mt-1 text-sm text-slate-500">
        {operation === 'adjust'
          ? 'Corrige conteos por cantidad o edita serie, color y empresa de facturación en unidades serializadas.'
          : 'Registra o corrige existencias por cantidad y empresa de facturación.'}
      </p>
      {error && (
        <div ref={errorRef} tabIndex={-1} className="mt-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <Notification kind="error">{error}</Notification>
        </div>
      )}
      {batchFeedback && <div className="mt-3"><Notification kind="success">{batchFeedback}</Notification></div>}
      {unitFeedback && <div className="mt-3"><Notification kind="success">{unitFeedback}</Notification></div>}

      <form ref={formRef} onSubmit={prepare} noValidate hidden={review} className="mt-4 space-y-5">
        <fieldset disabled={busy || review} className="min-w-0 space-y-5">
          <CatalogProductPicker
            id="stock-catalog"
            serialized={operation === 'adjust' ? undefined : false}
            label={operation === 'adjust' ? 'Producto' : undefined}
            onChange={(value) => { setCatalogId(value); if (!value) handleSelectProduct(null); }}
            onSelect={handleSelectProduct}
            disabled={busy || review}
          />

          {isSerializedProduct ? (
            <div className="space-y-4">
              <div className="grid min-w-0 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="stock-location" className={LABEL_CLASS}>Ubicación de ajuste</label>
                  <select id="stock-location" name="location" value={locationId} onChange={(event) => { setLocationId(event.target.value); setUnitPage(1); setEditingUnit(null); setDecommissioningUnit(null); }} className={TEXT_INPUT_CLASS} required>
                    <option value="">Selecciona ubicación</option>
                    {activeLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="adjust-unit-status" className={LABEL_CLASS}>Estado de unidades</label>
                  <select id="adjust-unit-status" value={unitStatus} onChange={(event) => { setUnitStatus(event.target.value as ItemStatus | ''); setUnitPage(1); setDecommissioningUnit(null); }} className={TEXT_INPUT_CLASS}>
                    <option value="">Todos los estados</option>
                    <option value="EN_STOCK">En stock</option>
                    <option value="EN_GARANTIA">En garantía</option>
                    <option value="VENDIDO">Vendido</option>
                    <option value="DE_BAJA">De baja</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="adjust-unit-search" className={LABEL_CLASS}>Buscar número de serie</label>
                  <div className="flex min-w-0 gap-2">
                    <input
                      id="adjust-unit-search"
                      type="search"
                      value={serialSearchDraft}
                      onChange={(event) => setSerialSearchDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          setSerialSearch(serialSearchDraft.trim());
                          setDecommissioningUnit(null);
                          setUnitPage(1);
                        }
                      }}
                      placeholder="Serie…"
                      className={`${TEXT_INPUT_CLASS} min-w-0 flex-1`}
                    />
                    <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={() => { setSerialSearch(serialSearchDraft.trim()); setUnitPage(1); setDecommissioningUnit(null); }}>
                      Buscar
                    </button>
                  </div>
                </div>
              </div>

              {!locationId ? (
                <p className="text-sm text-slate-600">Selecciona una ubicación para consultar y corregir sus unidades serializadas.</p>
              ) : unitsError ? (
                <ErrorState error={unitsError} onRetry={() => setRefRevision((value) => value + 1)} />
              ) : unitsLoading ? (
                <LoadingState message="Consultando unidades en la ubicación…" />
              ) : unitsResult && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 text-sm" role="status">
                    <span className="text-slate-600">Existencias actuales en {placeName}: </span>
                    <strong className="font-semibold tabular-nums text-slate-900">{unitsResult.total} {unitsResult.total === 1 ? 'unidad' : 'unidades'}</strong>
                    {unitStatus ? ` (${STATUS_LABELS[unitStatus]})` : ''}
                  </div>

                  {editingUnit && (
                    <HardwareUnitEditor
                      key={editingUnit.id}
                      unit={editingUnit}
                      companies={activeCompanies}
                      onCancel={() => setEditingUnit(null)}
                      onSaved={(updated) => {
                        setEditingUnit(null);
                        setUnitFeedback(`Unidad ${updated.serialNumber} actualizada correctamente.`);
                        setRefRevision((value) => value + 1);
                      }}
                    />
                  )}

                  {decommissioningUnit && (
                    <DecommissionUnitPanel
                      key={decommissioningUnit.id}
                      unit={decommissioningUnit}
                      onCancel={() => setDecommissioningUnit(null)}
                      onSaved={(updated) => {
                        setDecommissioningUnit(null);
                        setUnitFeedback(`Serie ${updated.serialNumber} dada de baja. Se actualizó el inventario.`);
                        setRefRevision((value) => value + 1);
                      }}
                    />
                  )}

                  {!unitsResult.items.length ? (
                    <EmptyState message="No hay unidades serializadas para los filtros seleccionados." />
                  ) : (
                    <ul aria-label="Unidades disponibles para corregir" className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                      {unitsResult.items.map((unit) => (
                        <li key={unit.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-mono font-semibold text-slate-900">{unit.serialNumber}</p>
                            <p className="text-xs text-slate-600">
                              {[
                                STATUS_LABELS[unit.status],
                                unit.color ? `Color: ${unit.color}` : 'Sin color',
                                unit.companyName ?? 'Sin empresa',
                                unit.purchasePrice !== null && unit.purchasePrice !== undefined ? `Compra: ${unit.purchasePrice}` : null,
                              ].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              className={SECONDARY_BUTTON_CLASS}
                              aria-label={`Corregir unidad ${unit.serialNumber}`}
                              onClick={() => { setUnitFeedback(null); setDecommissioningUnit(null); setEditingUnit(unit); }}
                            >
                              Corregir unidad
                            </button>
                            {unit.status !== 'VENDIDO' && unit.status !== 'DE_BAJA' && (
                              <button type="button" className={SECONDARY_BUTTON_CLASS} aria-label={`Dar de baja serie ${unit.serialNumber}`} onClick={() => { setUnitFeedback(null); setEditingUnit(null); setDecommissioningUnit(unit); }}>Dar de baja</button>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {unitsResult.total > unitsResult.limit && (
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>Página {unitsResult.page} · {unitsResult.total} unidades</span>
                      <div className="flex gap-2">
                        <button type="button" className={SECONDARY_BUTTON_CLASS} disabled={unitPage <= 1} onClick={() => setUnitPage((value) => value - 1)}>Anterior</button>
                        <button type="button" className={SECONDARY_BUTTON_CLASS} disabled={unitPage * unitsResult.limit >= unitsResult.total} onClick={() => setUnitPage((value) => value + 1)}>Siguiente</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                {!operation && <div>
                  <label htmlFor="stock-mode" className={LABEL_CLASS}>Operación</label>
                  <select id="stock-mode" name="operation" value={mode} onChange={(event) => { setMode(event.target.value as 'inbound' | 'adjust'); setError(null); }} className={TEXT_INPUT_CLASS}>
                    <option value="inbound">Agregar unidades</option>
                    <option value="adjust">Corregir conteo</option>
                  </select>
                </div>}
                <div>
                  <label htmlFor="stock-location" className={LABEL_CLASS}>Ubicación de ingreso o ajuste</label>
                  <select id="stock-location" name="location" value={locationId} onChange={(event) => { setLocationId(event.target.value); setEditingBatch(null); }} className={TEXT_INPUT_CLASS} required>
                    <option value="">Selecciona ubicación</option>
                    {activeLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="stock-company" className={LABEL_CLASS}>Empresa de facturación *</label>
                  <select id="stock-company" name="company" value={companyId} onChange={(event) => { setCompanyId(event.target.value); setEditingBatch(null); }} className={TEXT_INPUT_CLASS} required>
                    <option value="">Selecciona una empresa</option>
                    {activeCompanies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name} · RUC {company.ruc}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {mode === 'adjust' && catalogId && locationId && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-sm space-y-2" role="status">
                  {quantityRefLoading ? (
                    <span className="text-slate-600">Consultando existencias actuales…</span>
                  ) : quantityRefError ? (
                    <span className="text-red-700">{quantityRefError.message}</span>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-slate-700">
                            Existencias actuales en <strong>{placeName}</strong>: <strong className="tabular-nums text-slate-900">{totalInLocation} {totalInLocation === 1 ? 'unidad' : 'unidades'}</strong>
                          </p>
                          {companyId && (
                            <p className="mt-0.5 text-slate-600">
                              Saldo de <strong>{companyName ?? 'la empresa'}</strong>: <strong className="tabular-nums text-slate-900">{matchingStockRow ? matchingStockRow.quantity : 0}</strong> unidades
                              {matchingStockRow && matchingStockRow.purchasePrice !== null ? ` · Compra: ${matchingStockRow.purchasePrice}` : ''}
                            </p>
                          )}
                        </div>
                        {matchingStockRow && (
                          <button
                            type="button"
                            className={SECONDARY_BUTTON_CLASS}
                            onClick={() => { setBatchFeedback(null); setEditingBatch(matchingStockRow); }}
                          >
                            Editar empresa o precios del lote
                          </button>
                        )}
                      </div>
                      {quantityRefs.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {quantityRefs.map((row) => (
                            <button
                              key={row.id}
                              type="button"
                              onClick={() => { if (row.companyId) setCompanyId(row.companyId); }}
                              className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${row.companyId === companyId ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'}`}
                            >
                              {row.companyName ?? 'Empresa'}: {row.quantity} u.
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {editingBatch && (
                <QuantityStockEditor
                  key={editingBatch.id}
                  stock={editingBatch}
                  companies={activeCompanies}
                  onCancel={() => setEditingBatch(null)}
                  onSaved={(updated) => {
                    setEditingBatch(null);
                    if (updated.companyId) setCompanyId(updated.companyId);
                    setBatchFeedback('Empresa o precios del lote actualizados correctamente.');
                    setRefRevision((value) => value + 1);
                  }}
                />
              )}

              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="stock-quantity" className={LABEL_CLASS}>{mode === 'inbound' ? 'Cantidad que ingresa' : 'Nueva cantidad total'}</label>
                  <input id="stock-quantity" name="quantity" type="number" inputMode="numeric" min={mode === 'inbound' ? 1 : 0} step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} className={TEXT_INPUT_CLASS} aria-describedby="stock-quantity-help" required />
                  <p id="stock-quantity-help" className="mt-1 text-sm text-slate-500">
                    {mode === 'inbound' ? 'Se suma a las unidades de esta ubicación y empresa.' : 'Reemplaza el saldo de la empresa seleccionada en esta ubicación.'}
                  </p>
                </div>
                {mode === 'inbound' && (
                  <div>
                    <label htmlFor="stock-purchase-price" className={LABEL_CLASS}>Precio de compra por unidad (S/) *</label>
                    <input id="stock-purchase-price" name="purchasePrice" type="number" inputMode="decimal" min="0" step="0.01" value={purchasePrice} onChange={(event) => setPurchasePrice(event.target.value)} className={TEXT_INPUT_CLASS} required />
                  </div>
                )}
                {mode === 'adjust' && (
                  <div>
                    <label htmlFor="stock-reason" className={LABEL_CLASS}>Motivo del ajuste</label>
                    <textarea id="stock-reason" name="reason" value={reason} onChange={(event) => setReason(event.target.value)} required rows={3} className={`${TEXT_INPUT_CLASS} h-24 max-h-24 resize-none overflow-y-auto`} />
                  </div>
                )}
              </div>
              <button ref={reviewButtonRef} className={`${PRIMARY_BUTTON_CLASS} w-full sm:w-auto`}>Continuar</button>
            </>
          )}
        </fieldset>
      </form>

      {review && !isSerializedProduct && (
        <section aria-labelledby="stock-review-heading" className="mt-4 space-y-4 rounded-lg border border-brand-200 bg-brand-50/40 p-4">
          <h3 ref={reviewHeadingRef} id="stock-review-heading" tabIndex={-1} className="rounded font-semibold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">Confirmar registro</h3>
          <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
            <div className="min-w-0"><dt className="text-slate-500">Producto</dt><dd className="break-words font-medium text-slate-900">{product?.name ?? 'Producto seleccionado'}{product?.sku && <span className="block font-normal text-slate-600">{product.sku}</span>}</dd></div>
            <div className="min-w-0"><dt className="text-slate-500">Ubicación</dt><dd className="break-words font-medium text-slate-900">{placeName}</dd></div>
            <div className="min-w-0"><dt className="text-slate-500">Empresa de facturación</dt><dd className="break-words font-medium text-slate-900">{companyName}</dd></div>
            <div><dt className="text-slate-500">Operación</dt><dd className="font-medium text-slate-900">{mode === 'inbound' ? `Agregar ${quantity} unidades` : `Dejar ${quantity} unidades en total`}</dd></div>
            {mode === 'inbound' && <div><dt className="text-slate-500">Precio de compra por unidad</dt><dd className="font-medium text-slate-900">S/ {Number(purchasePrice).toFixed(2)}</dd></div>}
            {mode === 'adjust' && <div className="min-w-0"><dt className="text-slate-500">Motivo</dt><dd className="whitespace-pre-wrap break-words font-medium text-slate-900">{reason.trim()}</dd></div>}
          </dl>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={PRIMARY_BUTTON_CLASS} onClick={() => void confirm()}>{busy ? 'Guardando…' : 'Confirmar operación'}</button>
            <button type="button" disabled={busy} className={SECONDARY_BUTTON_CLASS} onClick={() => { setError(null); returnToEditRef.current = true; setReview(false); }}>Volver a editar</button>
          </div>
        </section>
      )}
    </section>
  );
}
