import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Can } from '../../../components/guards/Can';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Notification } from '../../../components/notifications/Notification';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { ROUTES } from '../../../router/routes';
import { CatalogForm } from '../components/CatalogForm';
import { CatalogProductPicker } from '../components/CatalogProductPicker';
import { SerializedUnitEntries } from '../components/SerializedUnitEntries';
import { getCatalogDisplayName } from '../catalogModels';
import { intakeModelData, useMerchandiseInbound } from '../hooks/useMerchandiseInbound';
import { getBatchLabels, getModelLabels } from '../services/barcodeLabelService';
import { listHardwareUnits } from '../services/hardwareReadService';
import { asAppError } from '../../../services/api/errors';
import type { PrintableBarcodeLabel } from '../../../services/printer/labelPdfService';

export function MerchandiseInboundPage() {
  return <Can roles={['ADMIN', 'ENCARGADO_ALMACEN']}><MerchandiseInboundForm /></Can>;
}

function MerchandiseInboundForm() {
  const intake = useMerchandiseInbound();
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [editingNew, setEditingNew] = useState(true);
  const [formKey, setFormKey] = useState(0);
  const [serialError, setSerialError] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [printingLabels, setPrintingLabels] = useState(false);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [labelFormat, setLabelFormat] = useState<'dk-1209' | 'dk-11201'>('dk-1209');
  const priceInput = useRef<HTMLInputElement>(null);
  const seriesInputs = useRef<(HTMLInputElement | null)[]>([]);
  const companySelects = useRef<(HTMLSelectElement | null)[]>([]);
  const newModelContainer = useRef<HTMLDivElement>(null);
  const returningToModelEdit = useRef(false);
  const serialCount = Number.isSafeInteger(Number(intake.quantity)) && Number(intake.quantity) > 0 ? Number(intake.quantity) : 0;

  function changeQuantity(value: string) {
    intake.setQuantity(value);
    setSerialError(null);
  }

  function changeSerialEntry(index: number, field: 'serialNumber' | 'color' | 'companyId', value: string) {
    const next = Array.from({ length: Math.max(serialCount, intake.serialEntries.length) }, (_, i) => intake.serialEntries[i] ?? { serialNumber: '', color: '', companyId: '' });
    next[index] = { ...next[index], [field]: value };
    intake.setSerialEntries(next);
    setSerialError(null);
  }

  function reviewIntake() {
    const price = Number(intake.purchasePrice);
    if (!intake.purchasePrice.trim() || !Number.isFinite(price) || price < 0) {
      setPriceError('Indica un precio de compra válido, igual o mayor que cero.');
      priceInput.current?.focus();
      return;
    }
    setPriceError(null);
    if (modelData?.isSerialized !== false && serialCount > 0) {
      const seen = new Set<string>();
      for (let index = 0; index < serialCount; index += 1) {
        const serial = (intake.serialEntries[index]?.serialNumber ?? '').trim().toUpperCase();
        if (!serial || seen.has(serial)) {
          setSerialError(!serial ? `Completa la serie de la unidad ${index + 1}.` : `La serie de la unidad ${index + 1} está repetida.`);
          seriesInputs.current[index]?.focus();
          return;
        }
        seen.add(serial);
        if (!intake.serialEntries[index]?.companyId) {
          setSerialError(`Selecciona la empresa de la unidad ${index + 1}.`);
          companySelects.current[index]?.focus();
          return;
        }
      }
    }
    setSerialError(null);
    void intake.prepare();
  }
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const errorNotice = useRef<HTMLDivElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const returningToEdit = useRef(false);
  const modelData = intake.model ? intakeModelData(intake.model) : null;

  useEffect(() => {
    if (intake.review) reviewHeading.current?.focus();
    else if (returningToEdit.current) { returningToEdit.current = false; continueButton.current?.focus(); }
  }, [intake.review]);
  useEffect(() => {
    if (editingNew && returningToModelEdit.current) {
      returningToModelEdit.current = false;
      newModelContainer.current?.querySelector<HTMLElement>('#catalog-brand')?.focus();
    }
  }, [editingNew]);
  useEffect(() => { if (intake.error) errorNotice.current?.focus(); }, [intake.error]);

  function changeMode(next: 'existing' | 'new') {
    intake.setModel(null);
    intake.setSerialEntries([]);
    setSerialError(null);
    setMode(next);
    setEditingNew(true);
  }
  function startAnother() {
    intake.reset();
    setSerialError(null);
    setPriceError(null);
    setLabelError(null);
    setMode('existing');
    setEditingNew(true);
    setFormKey((value) => value + 1);
  }

  async function printInboundLabels() {
    if (!intake.result || printingLabels) return;
    setLabelError(null);
    setPrintingLabels(true);
    try {
      const result = intake.result;
      const fallbackDate = result.createdAt || new Date().toISOString();
      const printable: PrintableBarcodeLabel[] = [];

      for (const item of result.results) {
        if (item.hasSerialNumbers && item.serialsCreated.length > 0) {
          const serialSet = new Set(item.serialsCreated.map((s) => s.trim().toUpperCase()));
          const unitsPage = await listHardwareUnits({
            catalogItemId: item.catalogId,
            locationId: result.locationId,
            status: 'EN_STOCK',
            limit: Math.max(100, item.serialsCreated.length),
          });
          const matchedUnits = unitsPage.items.filter((unit) => serialSet.has(unit.serialNumber.trim().toUpperCase()));
          const unitIds = matchedUnits.map((unit) => unit.id);
          if (unitIds.length > 0) {
            const batch = await getBatchLabels(unitIds);
            for (const label of batch) {
              printable.push({
                ...label,
                title: item.catalogBrand.trim() || label.title || 'Producto',
                reference: item.catalogModel.trim() || undefined,
                serialNumber: label.barcodeValue,
                ingressDate: label.entryDate ?? fallbackDate,
                locationName: label.locationName ?? result.locationName,
                companyName: label.companyName ?? null,
              });
            }
          } else {
            for (const serial of item.serialsCreated) {
              printable.push({
                barcodeValue: serial,
                title: item.catalogBrand.trim() || 'Producto',
                reference: item.catalogModel.trim() || undefined,
                serialNumber: serial,
                ingressDate: fallbackDate,
                locationName: result.locationName,
              });
            }
          }
        } else if (item.quantity > 0) {
          const copies = Math.min(item.quantity, 100);
          const modelLabels = await getModelLabels({
            catalogId: item.catalogId,
            copies,
            locationId: result.locationId,
          });
          for (const label of modelLabels) {
            printable.push({
              ...label,
              title: item.catalogBrand.trim() || label.title || 'Producto',
              reference: item.catalogModel.trim() || undefined,
              ingressDate: label.entryDate ?? fallbackDate,
              locationName: label.locationName ?? result.locationName,
              companyName: label.companyName ?? null,
            });
          }
        }
      }

      if (!printable.length) {
        setLabelError('No se encontraron etiquetas para imprimir de este ingreso.');
        return;
      }

      const printer = await import('../../../services/printer/labelPdfService');
      const dimensions = labelFormat === 'dk-11201'
        ? { widthMm: 90, heightMm: 29 }
        : { widthMm: 62, heightMm: 29 };
      const sheets = printer.createLabelsPreviewPages(printable, dimensions);
      printer.printLabelSheets(sheets);
    } catch (failure) {
      setLabelError(failure instanceof Error ? failure.message : asAppError(failure).message);
    } finally {
      setPrintingLabels(false);
    }
  }

  return (
    <section className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Registrar mercancía</h2>
          {intake.selectedLocation && (
            <p className="mt-1 text-sm text-slate-600">
              Destino: {intake.selectedLocation.name} ·{' '}
              {intake.selectedLocation.type === 'ALMACEN_CENTRAL' ? 'Almacén Central' : 'Puesto'}
            </p>
          )}
        </div>
        <Can roles={['ADMIN', 'ENCARGADO_ALMACEN']}>
          <Link className={`${SECONDARY_BUTTON_CLASS} inline-flex`} to={ROUTES.inventoryCompanies}>
            Gestionar empresas de facturación
          </Link>
        </Can>
      </header>
      {intake.loading && <LoadingState message="Preparando el ingreso…" />}
      {intake.referenceError && (
        <div className="space-y-3"><Notification kind="error">{intake.referenceError}</Notification><button type="button" className={SECONDARY_BUTTON_CLASS} onClick={intake.reloadReferences}>Reintentar configuración</button></div>
      )}
      {!intake.loading && !intake.referenceError && intake.companies.length === 0 && <Notification kind="error">No hay empresas activas. Crea o activa una empresa antes de registrar mercancía.</Notification>}
      {intake.error && <div ref={errorNotice} tabIndex={-1} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"><Notification kind="error">{intake.error}</Notification></div>}
      {intake.uncertain && <Link className={`${SECONDARY_BUTTON_CLASS} inline-flex`} to={ROUTES.inventory}>Consultar inventario</Link>}

      {intake.result ? (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <Notification kind="success">Ingreso registrado correctamente.</Notification>
          <p className="text-sm text-slate-700">{intake.result.totalUnits} unidades registradas en {intake.result.locationName}.</p>
          <ul className="space-y-3 text-sm text-slate-700">
            {intake.result.results.map((item) => (
              <li key={item.catalogId} className="min-w-0">
                <p className="break-words font-medium">{item.catalogBrand} {item.catalogModel} · {item.catalogSku}</p>
                <p>Saldo confirmado: {item.totalStockResulting} unidades.</p>
                {item.hasSerialNumbers && item.serialsCreated.length > 0 && (
                  <details open={item.serialsCreated.length <= 5}>
                    <summary className="w-full cursor-pointer rounded text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">Ver {item.serialsCreated.length} series registradas</summary>
                    <ul className="mt-2 list-inside list-disc">{item.serialsCreated.map((serial) => <li key={serial}>{serial}</li>)}</ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Etiquetas de los últimos productos ingresados
              </p>
              <p className="text-xs text-slate-600">
                Desde aquí se imprimirán únicamente las etiquetas de{' '}
                {intake.result.totalUnits === 1
                  ? 'la unidad recién registrada en este ingreso'
                  : `las ${intake.result.totalUnits} unidades recién registradas en este ingreso`}
                . Elige el tamaño de etiqueta y pulsa «Imprimir etiquetas».
              </p>
            </div>
            {labelError && <Notification kind="error">{labelError}</Notification>}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <select
                aria-label="Formato de etiqueta"
                className={`${TEXT_INPUT_CLASS} w-auto`}
                value={labelFormat}
                disabled={printingLabels}
                onChange={(event) => setLabelFormat(event.target.value as 'dk-1209' | 'dk-11201')}
              >
                <option value="dk-1209">DK-1209 · 62 × 29 mm</option>
                <option value="dk-11201">DK-11201 · 90 × 29 mm</option>
              </select>
              <button
                type="button"
                className={PRIMARY_BUTTON_CLASS}
                disabled={printingLabels}
                onClick={() => void printInboundLabels()}
              >
                {printingLabels ? 'Preparando etiquetas…' : 'Imprimir etiquetas'}
              </button>
              <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={startAnother}>Registrar otro ingreso</button>
            </div>
          </div>
        </section>
      ) : (
        <>
          <div hidden={Boolean(intake.review)} className="space-y-5">
            <section className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
            <fieldset disabled={intake.busy || intake.loading || Boolean(intake.referenceError) || intake.uncertain} className="min-w-0 space-y-4">
              <legend className="px-1 font-medium text-slate-900">Mercancía recibida</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="intake-destination" className={LABEL_CLASS}>Ubicación de destino *</label>
                  <select
                    id="intake-destination"
                    name="locationId"
                    value={intake.locationId}
                    onChange={(event) => intake.setLocationId(event.target.value)}
                    className={TEXT_INPUT_CLASS}
                    required
                  >
                    {intake.locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name} · {loc.type === 'ALMACEN_CENTRAL' ? 'Almacén Central' : 'Puesto'}
                      </option>
                    ))}
                  </select>
                </div>
                {(!modelData || modelData.isSerialized !== false) && (
                  <div>
                    <label htmlFor="intake-quantity" className={LABEL_CLASS}>Cantidad que ingresa</label>
                    <input id="intake-quantity" name="quantity" type="number" min="1" step="1" inputMode="numeric" value={intake.quantity} onChange={(event) => changeQuantity(event.target.value)} className={TEXT_INPUT_CLASS} required />
                  </div>
                )}
              </div>
              {modelData?.isSerialized === false && <p className="text-sm text-slate-600">Indica abajo cuántas unidades ingresan por cada empresa.</p>}
            </fieldset>

            <fieldset disabled={intake.busy || intake.loading || Boolean(intake.referenceError) || Boolean(intake.createdModel) || intake.uncertain} className="min-w-0 border-t border-slate-100 pt-4">
              <legend className="px-1 font-medium text-slate-900">Modelo del producto</legend>
              <div className="mb-4 flex flex-wrap gap-4">
                <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="intake-model-mode" checked={mode === 'existing'} onChange={() => changeMode('existing')} />Modelo existente</label>
                <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="intake-model-mode" checked={mode === 'new'} onChange={() => changeMode('new')} />Modelo nuevo</label>
              </div>
              {mode === 'existing' && <CatalogProductPicker key={formKey} id="intake-model" label="Buscar modelo" onChange={() => undefined} onSelect={(item) => { intake.setModel(item ? { kind: 'existing', item } : null); setSerialError(null); }} disabled={intake.busy || Boolean(intake.createdModel) || intake.uncertain} />}
              {mode === 'new' && (
                <>
                  <div ref={newModelContainer} hidden={!editingNew}>
                    <CatalogForm key={formKey} categories={intake.categories} onSaved={() => undefined} onTrackingChange={() => { intake.setModel(null); intake.setSerialEntries([]); setSerialError(null); }} onPrepare={(input) => { intake.setModel({ kind: 'new', input }); setEditingNew(false); }} />
                  </div>
                  {!editingNew && modelData && <div className="flex flex-wrap items-center justify-between gap-3"><p className="break-words text-sm font-medium text-slate-900">{getCatalogDisplayName(modelData)}</p><button type="button" className={SECONDARY_BUTTON_CLASS} onClick={() => { returningToModelEdit.current = true; setEditingNew(true); }}>Cambiar datos del modelo</button></div>}
                </>
              )}
            </fieldset>
            </section>

            {modelData && (mode === 'existing' || !editingNew) && (
              <form onSubmit={(event) => { event.preventDefault(); reviewIntake(); }} noValidate className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
                <fieldset disabled={intake.busy || intake.loading || Boolean(intake.referenceError) || intake.uncertain} className="min-w-0 space-y-4">
                  <legend className="text-base font-semibold text-slate-900">
                    {modelData.isSerialized === false ? 'Cantidad por empresa' : 'Unidades recibidas'}
                  </legend>
                  <div className="max-w-xs">
                    <label htmlFor="intake-purchase-price" className={LABEL_CLASS}>Precio de compra (S/) *</label>
                    <input ref={priceInput} id="intake-purchase-price" name="purchasePrice" type="number" min="0" step="0.01" inputMode="decimal" value={intake.purchasePrice} onChange={(event) => { intake.setPurchasePrice(event.target.value); setPriceError(null); }} aria-invalid={Boolean(priceError)} aria-describedby={priceError ? 'intake-purchase-price-error' : undefined} className={TEXT_INPUT_CLASS} required />
                    {priceError && <p id="intake-purchase-price-error" className="mt-1 text-sm text-red-600">{priceError}</p>}
                  </div>
                  {modelData.isSerialized !== false && (
                    <div className="space-y-3">
                      <p className="text-sm text-slate-600">Ingresa el número de serie, color opcional y empresa de facturación de cada unidad.</p>
                      {serialError && <Notification kind="error">{serialError}</Notification>}
                      <SerializedUnitEntries
                        count={serialCount}
                        entries={intake.serialEntries}
                        companies={intake.companies}
                        seriesInputs={seriesInputs}
                        companySelects={companySelects}
                        onChange={changeSerialEntry}
                        onLastSeriesEnter={() => continueButton.current?.focus()}
                      />
                    </div>
                  )}
                  {modelData.isSerialized === false && (
                    <div className="space-y-3">
                      <p className="text-sm text-slate-600">Cada fila suma unidades al mismo modelo en {intake.selectedLocation?.name ?? 'la ubicación seleccionada'}.</p>
                      <div className="space-y-2.5">
                        {intake.allocations.map((row, index) => (
                          <div key={index} role="group" aria-label={`Asignación ${index + 1}`} className="grid min-w-0 gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-end">
                            <div className="min-w-0">
                              <label htmlFor={`intake-allocation-company-${index}`} className={LABEL_CLASS}>Empresa de facturación *</label>
                              <select id={`intake-allocation-company-${index}`} value={row.companyId} onChange={(event) => intake.setAllocations(intake.allocations.map((item, i) => i === index ? { ...item, companyId: event.target.value } : item))} className={TEXT_INPUT_CLASS} required>
                                <option value="">Selecciona una empresa</option>
                                {intake.companies.map((company) => <option key={company.id} value={company.id}>{company.name} · RUC {company.ruc}</option>)}
                              </select>
                            </div>
                            <div>
                              <label htmlFor={`intake-allocation-quantity-${index}`} className={LABEL_CLASS}>Unidades *</label>
                              <input id={`intake-allocation-quantity-${index}`} type="number" min="1" step="1" inputMode="numeric" value={row.quantity} onChange={(event) => intake.setAllocations(intake.allocations.map((item, i) => i === index ? { ...item, quantity: event.target.value } : item))} className={TEXT_INPUT_CLASS} required />
                            </div>
                            <button type="button" disabled={intake.allocations.length === 1} aria-label={`Quitar asignación ${index + 1}`} className={SECONDARY_BUTTON_CLASS} onClick={() => intake.setAllocations(intake.allocations.filter((_, i) => i !== index))}>Quitar</button>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <button type="button" disabled={intake.allocations.length >= intake.companies.length} className={SECONDARY_BUTTON_CLASS} onClick={() => intake.setAllocations([...intake.allocations, { companyId: '', quantity: '1' }])}>Añadir empresa</button>
                        <p className="text-sm font-semibold text-slate-900">Total: {intake.allocations.reduce((sum, row) => sum + (Number.isSafeInteger(Number(row.quantity)) && Number(row.quantity) > 0 ? Number(row.quantity) : 0), 0)} unidades</p>
                      </div>
                    </div>
                  )}
                  <button ref={continueButton} className={PRIMARY_BUTTON_CLASS}>{intake.busy ? 'Validando…' : 'Revisar ingreso'}</button>
                </fieldset>
              </form>
            )}
          </div>

          {intake.review && (
            <section aria-labelledby="merchandise-review" aria-busy={intake.busy} className="space-y-4 rounded-xl border border-brand-200 bg-white p-4">
              <h3 ref={reviewHeading} id="merchandise-review" tabIndex={-1} className="rounded text-lg font-semibold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">Confirmar ingreso</h3>
              <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-slate-500">Modelo</dt><dd className="break-words font-medium">{getCatalogDisplayName(intakeModelData(intake.review.model))}</dd></div>
                <div><dt className="text-slate-500">Marca y modelo</dt><dd className="break-words font-medium">{intakeModelData(intake.review.model).brand} · {intakeModelData(intake.review.model).model}</dd></div>
                <div><dt className="text-slate-500">Categoría</dt><dd className="font-medium">{intake.categories.find((category) => category.id === intakeModelData(intake.review!.model).categoryId)?.name ?? 'Categoría del modelo'}</dd></div>
                <div><dt className="text-slate-500">Condición</dt><dd className="font-medium">{intakeModelData(intake.review.model).isSecondHand ? 'Segunda mano' : 'Nuevo'}</dd></div>
                <div><dt className="text-slate-500">Destino</dt><dd className="font-medium">{intake.review.location.name} · {intake.review.location.type === 'ALMACEN_CENTRAL' ? 'Almacén Central' : 'Puesto'}</dd></div>
                <div><dt className="text-slate-500">Cantidad que ingresa</dt><dd className="font-medium">{intake.review.quantity}</dd></div>
                <div><dt className="text-slate-500">Precio de compra</dt><dd className="font-medium">S/ {intake.review.purchasePrice.toFixed(2)}</dd></div>
                <div><dt className="text-slate-500">Control</dt><dd className="font-medium">{intakeModelData(intake.review.model).isSerialized === false ? 'Por cantidad' : 'Una serie por unidad'}</dd></div>
                {intakeModelData(intake.review.model).description?.trim() && (
                  <div className="sm:col-span-2"><dt className="text-slate-500">Descripción</dt><dd className="break-words font-medium">{intakeModelData(intake.review.model).description?.trim()}</dd></div>
                )}
              </dl>
              {intake.review.serialEntries.length > 0 && <ul className="divide-y divide-slate-100 text-sm">{intake.review.serialEntries.map((entry) => <li key={entry.serialNumber} className="break-words py-2"><span className="font-medium">{entry.serialNumber}</span><span className="text-slate-600"> · {intake.companies.find((company) => company.id === entry.companyId)?.name ?? 'Empresa no disponible'}{entry.color ? ` · ${entry.color}` : ''}</span></li>)}</ul>}
              {intake.review.allocations.length > 0 && <ul className="divide-y divide-slate-100 text-sm">{intake.review.allocations.map((row) => <li key={row.companyId} className="break-words py-2"><span className="font-medium">{intake.companies.find((company) => company.id === row.companyId)?.name ?? 'Empresa no disponible'}</span><span className="text-slate-600"> · {row.quantity} unidades</span></li>)}</ul>}
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={intake.busy || intake.uncertain} className={PRIMARY_BUTTON_CLASS} onClick={() => void intake.confirm()}>{intake.busy ? 'Guardando…' : 'Confirmar ingreso'}</button>
                <button type="button" disabled={intake.busy || intake.uncertain} className={SECONDARY_BUTTON_CLASS} onClick={() => { returningToEdit.current = true; intake.editReview(); }}>Volver a editar</button>
              </div>
            </section>
          )}
        </>
      )}
    </section>
  );
}
