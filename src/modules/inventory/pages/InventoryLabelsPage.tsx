import { useCallback, useEffect, useRef, useState } from 'react';
import { Notification } from '../../../components/notifications/Notification';
import { asAppError } from '../../../services/api/errors';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { LabelPreviewDialog } from '../components/LabelPreviewDialog';
import { CatalogProductPicker } from '../components/CatalogProductPicker';
import { useLocationStore } from '../../../stores/locationStore';
import { getBatchLabels, getModelLabels } from '../services/barcodeLabelService';
import { listHardwareUnits } from '../services/hardwareReadService';
import { listQuantityStock } from '../services/quantityStockService';
import type { CatalogItem } from '../catalogModels';
import type { HardwareItem, ItemStatus } from '../hardwareModels';

interface StockCompanyOption {
  companyId: string;
  companyName: string;
  companyRuc?: string;
}

const STATUS: Record<ItemStatus, string> = { EN_STOCK: 'Disponible', VENDIDO: 'Vendido', EN_GARANTIA: 'En garantía', DE_BAJA: 'De baja' };
class LabelSelectionError extends Error {}
type LabelData = { barcodeValue: string; title: string; specsSummary?: string; description?: string | null; locationName?: string; ingressDate?: string | null; hardwareItemId?: string; entryDate?: string; companyName?: string | null };
type SelectedUnit = { serialNumber: string; createdAt: string };
type LabelFormatId = 'dk-1209' | 'dk-11201';
const LABEL_FORMATS: readonly { id: LabelFormatId; label: string; widthMm: number; heightMm: number }[] = [
  { id: 'dk-1209', label: 'DK-1209 · 62 × 29 mm', widthMm: 62, heightMm: 29 },
  { id: 'dk-11201', label: 'DK-11201 · 90 × 29 mm', widthMm: 90, heightMm: 29 },
];

export function InventoryLabelsPage() {
  const [model, setModel] = useState<CatalogItem | null>(null);
  const activeLocation = useLocationStore((state) => state.activeLocation);
  return <section className="min-w-0 space-y-5">
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="mb-3 text-lg font-semibold text-slate-900">Imprimir etiquetas</h2>
      <CatalogProductPicker id="label-product" activeOnly={false} label="Buscar producto para etiquetas" onChange={() => undefined} onSelect={setModel} />
    </section>
    {model && <LabelSelection key={`${model.id}-${activeLocation?.id ?? 'all'}`} model={model} locationId={activeLocation?.id} locationName={activeLocation?.name} />}
  </section>;
}

function LabelSelection({ model, locationId, locationName }: { model: CatalogItem; locationId?: string; locationName?: string }) {
  const [copies, setCopies] = useState('1');
  const [formatId, setFormatId] = useState<LabelFormatId>('dk-1209');
  const [companyId, setCompanyId] = useState('');
  const selectedFormat = LABEL_FORMATS.find((item) => item.id === formatId) ?? LABEL_FORMATS[0];
  const [stockCompanies, setStockCompanies] = useState<StockCompanyOption[]>([]);
  const [units, setUnits] = useState<HardwareItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [serialSearch, setSerialSearch] = useState('');
  const [searchDraft, setSearchDraft] = useState('');
  const [selected, setSelected] = useState<Record<string, SelectedUnit>>({});
  const [labels, setLabels] = useState<LabelData[] | null>(null);
  const [previewSheets, setPreviewSheets] = useState<string[] | null>(null);
  const previewTrigger = useRef<HTMLButtonElement>(null);
  const printSheets = useRef<((sheets: readonly string[]) => void) | null>(null);
  const clearPreview = useCallback(() => setPreviewSheets(null), []);
  const [loading, setLoading] = useState(model.isSerialized);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const sending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const query = { catalogItemId: model.id, ...(serialSearch ? { search: serialSearch } : {}), ...(locationId ? { locationId } : {}), status: 'EN_STOCK' as const, limit: 50 };

  useEffect(() => {
    if (model.isSerialized) return;
    const controller = new AbortController();
    void listQuantityStock({ catalogItemId: model.id, ...(locationId ? { locationId } : {}), limit: 100 }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        const seen = new Map<string, StockCompanyOption>();
        for (const row of data?.items ?? []) {
          if (row.companyId && row.quantity > 0 && !seen.has(row.companyId)) {
            seen.set(row.companyId, {
              companyId: row.companyId,
              companyName: row.companyName ?? 'Empresa registrada',
              companyRuc: row.companyRuc,
            });
          }
        }
        setStockCompanies([...seen.values()]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setStockCompanies([]);
      });
    return () => controller.abort();
  }, [model.id, model.isSerialized, locationId]);

  useEffect(() => {
    if (!model.isSerialized) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setUnits([]);
    setError(null);
    void listHardwareUnits({ catalogItemId: model.id, ...(serialSearch ? { search: serialSearch } : {}), ...(locationId ? { locationId } : {}), status: 'EN_STOCK' as const, page, limit: 50 }, controller.signal)
      .then((data) => { if (!controller.signal.aborted) { setUnits(data.items); setTotal(data.total); } })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setError(failure instanceof LabelSelectionError ? failure.message : asAppError(failure).message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [model.id, model.isSerialized, locationId, page, revision, serialSearch]);

  function toggle(item: HardwareItem) {
    setSelected((current) => { const next = { ...current }; if (next[item.id]) delete next[item.id]; else next[item.id] = { serialNumber: item.serialNumber, createdAt: item.createdAt }; return next; });
    setLabels(null); clearPreview();
  }

  async function selectAll() {
    if (sending.current || loading) return;
    sending.current = true; setBusy(true); setError(null);
    try {
      const all: Record<string, SelectedUnit> = {};
      let nextPage = 1;
      let loaded = 0;
      while (true) {
        const data = await listHardwareUnits({ ...query, page: nextPage });
        if (!mounted.current) return;
        for (const item of data.items) all[item.id] = { serialNumber: item.serialNumber, createdAt: item.createdAt };
        loaded += data.items.length;
        if (loaded >= data.total) break;
        if (!data.items.length) throw new LabelSelectionError('No se pudieron cargar todas las unidades. Intenta nuevamente.');
        nextPage += 1;
      }
      setSelected(all); setLabels(null); clearPreview();
    } catch (failure) { if (mounted.current) setError(failure instanceof LabelSelectionError ? failure.message : asAppError(failure).message); }
    finally { sending.current = false; if (mounted.current) setBusy(false); }
  }

  async function generate(action: 'preview' | 'download') {
    if (sending.current) return;
    setError(null);
    const count = Number(copies);
    const dimensions = { widthMm: selectedFormat.widthMm, heightMm: selectedFormat.heightMm };
    if (!model.isSerialized && (!copies.trim() || !Number.isSafeInteger(count) || count < 1 || count > 100)) { setError('Indica entre 1 y 100 copias.'); return; }
    if (model.isSerialized && !Object.keys(selected).length) { setError('Selecciona al menos una unidad.'); return; }
    sending.current = true; setBusy(true);
    try {
      const data = labels ?? (model.isSerialized
        ? await getBatchLabels(Object.keys(selected))
        : await getModelLabels({
            catalogId: model.id,
            copies: count,
            ...(locationId ? { locationId } : {}),
            ...(companyId ? { companyId } : {}),
          }));
      if (!mounted.current) return;
      if (!data.length) throw new LabelSelectionError('No se recibieron etiquetas. Intenta nuevamente.');
      if (model.isSerialized && (!data.every((label) => 'hardwareItemId' in label && Object.hasOwn(selected, String(label.hardwareItemId)) && label.barcodeValue === selected[String(label.hardwareItemId)].serialNumber) || data.length !== Object.keys(selected).length || new Set(data.map((label) => 'hardwareItemId' in label ? String(label.hardwareItemId) : '')).size !== data.length)) throw new LabelSelectionError('Las etiquetas recibidas no coinciden con las unidades seleccionadas.');
      if (!model.isSerialized && (data.length !== count || !data.every((label) => label.barcodeValue === model.sku))) throw new LabelSelectionError('Las etiquetas recibidas no coinciden con el producto y las copias solicitadas.');
      // Preserve validated data when a popup fails to avoid repeating the request.
      const title = model.brand.trim() || 'Producto';
      const modelSpecs = [
        model.processor,
        model.ramCapacity,
        model.storageCapacity,
        model.gpu,
        model.screenSize,
      ]
        .map((value) => value?.trim())
        .filter(Boolean)
        .join(' | ');
      const printable = data.map((label) => {
        const apiSpecs = label.specsSummary?.trim();
        const resolvedSpecs = modelSpecs || (apiSpecs && apiSpecs.toUpperCase() !== 'N/A' ? apiSpecs : '');
        const resolvedDescription = model.description?.trim() || label.description?.trim() || '';
        return {
          ...label,
          companyName: label.companyName ?? null,
          ingressDate: label.entryDate ?? (model.isSerialized && 'hardwareItemId' in label && label.hardwareItemId
            ? selected[label.hardwareItemId]?.createdAt
            : undefined),
          title,
          reference: model.model.trim(),
          specsSummary: resolvedSpecs || undefined,
          description: resolvedDescription || undefined,
          ...(model.isSerialized ? { serialNumber: label.barcodeValue } : {}),
        };
      });
      setLabels(printable);
      if (printable.some(label => !label.ingressDate)) {
        throw new LabelSelectionError(model.isSerialized
          ? 'No se pueden generar las etiquetas: falta la fecha original de registro de una o más unidades seleccionadas.'
          : 'No se pueden generar las etiquetas: el servicio no proporcionó la fecha de ingreso para el producto y la ubicación seleccionados.');
      }
      const printer = await import('../../../services/printer/labelPdfService');
      if (!mounted.current) return;
      try {
        if (action === 'download') printer.downloadLabelsPdf(printable, undefined, dimensions);
        else {
          printSheets.current = printer.printLabelSheets;
          setPreviewSheets(printer.createLabelsPreviewPages(printable, dimensions));
        }
      }
      catch (failure) { throw new LabelSelectionError(failure instanceof Error ? failure.message : 'No se pudo generar el PDF. Intenta nuevamente.'); }
    } catch (failure) { if (mounted.current) setError(failure instanceof LabelSelectionError ? failure.message : asAppError(failure).message); }
    finally { sending.current = false; if (mounted.current) setBusy(false); }
  }

  const labelCount = model.isSerialized ? Object.keys(selected).length : Number(copies);
  const validCount = Number.isSafeInteger(labelCount) && labelCount > 0;

  return <section className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
    <header className="flex min-w-0 flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
      <div className="min-w-0">
        <h3 className="break-words text-lg font-semibold text-slate-900">{model.name}</h3>
        <p className="mt-1 text-sm text-slate-500">{model.isSerialized ? 'Unidades con serie' : 'Copias del mismo producto'} · {locationName ?? (model.isSerialized ? 'Todas las ubicaciones' : 'Almacén Central')}</p>
      </div>
      <p role="status" aria-live="polite" className="rounded-lg bg-brand-50 px-3 py-2 text-sm font-semibold tabular-nums text-brand-800">{validCount ? labelCount : 0} etiquetas para imprimir</p>
    </header>
    {error && <Notification kind="error">{error}</Notification>}
    {model.isSerialized ? <fieldset disabled={busy} className="min-w-0 space-y-3">
      <legend className="mb-3 text-sm font-medium text-slate-900">Seleccionar unidades</legend>
      <form onSubmit={(event) => { event.preventDefault(); setSerialSearch(searchDraft.trim()); setPage(1); }} className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1"><label htmlFor="label-serial-search" className={LABEL_CLASS}>Buscar por número de serie</label><input id="label-serial-search" type="search" value={searchDraft} onChange={(event) => { const val = event.target.value; setSearchDraft(val); if (!val.trim() && serialSearch) { setSerialSearch(''); setPage(1); } }} className={TEXT_INPUT_CLASS} placeholder="Escribe o escanea la serie…" autoComplete="off" spellCheck={false} /></div>
        <button type="submit" className={SECONDARY_BUTTON_CLASS}>Buscar serie</button>
        {serialSearch && <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={() => { setSearchDraft(''); setSerialSearch(''); setPage(1); }}>Ver todas las series</button>}
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">

        {!loading && units.length > 0 && <div className="flex flex-wrap gap-2"><button type="button" className={SECONDARY_BUTTON_CLASS} onClick={() => void selectAll()}>{serialSearch ? 'Seleccionar resultados' : 'Seleccionar todas'} ({total})</button><button type="button" className={SECONDARY_BUTTON_CLASS} disabled={!Object.keys(selected).length} onClick={() => { setSelected({}); setLabels(null); clearPreview(); }}>Limpiar selección</button></div>}
      </div>
      {loading ? <p role="status">Cargando unidades…</p> : error && !units.length ? <button className={SECONDARY_BUTTON_CLASS} onClick={() => setRevision((value) => value + 1)}>Reintentar</button> : <>
        {!units.length ? <p role="status" className="text-sm text-slate-600">No hay unidades para estos filtros.</p> : <>
          <ul aria-label="Unidades para imprimir" className="grid max-h-72 min-w-0 grid-cols-1 gap-2 overflow-y-auto overscroll-contain rounded-lg sm:grid-cols-2 lg:grid-cols-3">{units.map((item) => <li key={item.id} className="min-w-0"><label className={`flex min-h-14 min-w-0 cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors ${selected[item.id] ? 'border-brand-300 bg-brand-50' : 'border-slate-200 hover:bg-slate-50'}`}><input className="h-4 w-4 shrink-0 accent-brand-600" type="checkbox" checked={Boolean(selected[item.id])} onChange={() => toggle(item)} /><span className="min-w-0"><span className="block break-all font-mono font-medium text-slate-900">{item.serialNumber}</span><span className="mt-0.5 block text-xs text-slate-500">{STATUS[item.status]}</span></span></label></li>)}</ul>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>Página {page} · {total} unidades</span><div className="flex gap-2"><button type="button" className={SECONDARY_BUTTON_CLASS} disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</button><button type="button" className={SECONDARY_BUTTON_CLASS} disabled={page * 50 >= total} onClick={() => setPage((value) => value + 1)}>Siguiente</button></div></div>
        </>}
      </>}
    </fieldset> : (
      <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
        <div className="max-w-xs">
          <label htmlFor="label-copies" className={LABEL_CLASS}>Número de copias</label>
          <input id="label-copies" type="number" min="1" max="100" step="1" inputMode="numeric" disabled={busy} value={copies} onChange={(event) => { setCopies(event.target.value); setLabels(null); clearPreview(); }} className={TEXT_INPUT_CLASS} />
        </div>
        {stockCompanies.length > 1 && (
          <div className="min-w-0">
            <label htmlFor="label-company" className={LABEL_CLASS}>Empresa de facturación (opcional)</label>
            <select
              id="label-company"
              disabled={busy}
              value={companyId}
              onChange={(event) => { setCompanyId(event.target.value); setLabels(null); clearPreview(); setError(null); }}
              className={TEXT_INPUT_CLASS}
            >
              <option value="">Último ingreso registrado</option>
              {stockCompanies.map((company) => (
                <option key={company.companyId} value={company.companyId}>
                  {company.companyName}{company.companyRuc ? ` · RUC ${company.companyRuc}` : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    )}
    <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-4">
        <div className="min-w-[210px]">
          <label htmlFor="label-format" className={LABEL_CLASS}>Formato de etiqueta</label>
          <select
            id="label-format"
            disabled={busy}
            value={formatId}
            onChange={(event) => { setFormatId(event.target.value as LabelFormatId); clearPreview(); setError(null); }}
            className={TEXT_INPUT_CLASS}
          >
            {LABEL_FORMATS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </div>
        <p className="text-sm text-slate-600">Etiqueta horizontal · {selectedFormat.widthMm} × {selectedFormat.heightMm} mm (lote completo en un PDF)</p>
      </div>
      <div className="flex flex-wrap gap-2"><button ref={previewTrigger} type="button" disabled={busy || loading} onClick={() => void generate('preview')} className={SECONDARY_BUTTON_CLASS}>Vista previa</button><button type="button" disabled={busy || loading} onClick={() => void generate('download')} className={PRIMARY_BUTTON_CLASS}>{busy ? 'Preparando…' : 'Descargar PDF'}</button></div>
    </div>
    {previewSheets && <LabelPreviewDialog sheets={previewSheets} labels={labels ?? []} returnFocus={previewTrigger} onClose={clearPreview} onPrint={() => printSheets.current?.(previewSheets)} />}
  </section>;
}
