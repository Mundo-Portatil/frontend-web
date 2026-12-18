import { useRef, useState, type FormEvent } from 'react';
import { useBarcodeScanner } from '../../../hooks/useBarcodeScanner';
import {
  LABEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  TEXT_INPUT_CLASS,
} from '../../../utils/formStyles';
import type { Location } from '../../foundation/locations/models';
import {
  CatalogProductPicker,
  formatCatalogExtendedSpecs,
  getAvailableSerials,
  type AvailableSerialItem,
  type CatalogItem,
} from '../../inventory';
import type { SaleDraftLine } from '../draftModels';
import {
  useCatalogQuantityStocks,
  useSaleSerialLookup,
} from '../hooks/useSaleResources';

interface SaleOwnItemPickerProps {
  locations: Location[];
  saleLocationId: string;
  lines: SaleDraftLine[];
  onAdd: (line: SaleDraftLine) => void;
  scannerEnabled: boolean;
  strictSingleCompany?: boolean;
  lockedCompanyId?: string;
}

function sumQueuedQuantity(
  lines: SaleDraftLine[],
  catalogId: string,
  locationId: string,
  companyId: string,
): number {
  return lines.reduce((sum, line) => {
    if (
      line.kind === 'quantity' &&
      line.catalogId === catalogId &&
      line.sourceLocationId === locationId &&
      line.companyId === companyId
    ) {
      return sum + line.quantity;
    }
    return sum;
  }, 0);
}

export function SaleOwnItemPicker({
  locations,
  saleLocationId,
  lines,
  onAdd,
  scannerEnabled,
  strictSingleCompany = false,
  lockedCompanyId = '',
}: SaleOwnItemPickerProps) {
  const [overrideLocationId, setOverrideLocationId] = useState<string | null>(null);
  const qtyLocationId =
    overrideLocationId ?? (saleLocationId || (locations[0]?.id ?? ''));

  const [serialCode, setSerialCode] = useState('');
  const [serialCatalog, setSerialCatalog] = useState<CatalogItem | null>(null);
  const [availableSerials, setAvailableSerials] = useState<AvailableSerialItem[]>([]);
  const [loadingSerials, setLoadingSerials] = useState(false);
  const [selectedSerialId, setSelectedSerialId] = useState('');

  const [qtyCatalog, setQtyCatalog] = useState<CatalogItem | null>(null);
  const [qtyCompanyId, setQtyCompanyId] = useState('');
  const [qtyCount, setQtyCount] = useState('1');
  const [localError, setLocalError] = useState('');
  const qtyLineSeqRef = useRef(0);

  const lookup = useSaleSerialLookup();
  const catalogStocks = useCatalogQuantityStocks(qtyCatalog?.id ?? '');

  const filteredCatalogRows = catalogStocks.rows
    ? catalogStocks.rows.filter(
        (row) =>
          !strictSingleCompany ||
          !lockedCompanyId ||
          row.companyId === lockedCompanyId,
      )
    : null;

  const companyRowsInLocation = filteredCatalogRows
    ? filteredCatalogRows.filter((row) => row.locationId === qtyLocationId)
    : null;

  const effectiveQtyCompanyId =
    qtyCompanyId && companyRowsInLocation?.some((r) => r.companyId === qtyCompanyId)
      ? qtyCompanyId
      : companyRowsInLocation?.length === 1
        ? (companyRowsInLocation[0].companyId ?? '')
        : '';

  const selectedStock = companyRowsInLocation?.find(
    (row) => row.companyId === effectiveQtyCompanyId,
  );

  const existingSerialIds = lines
    .filter(
      (line): line is Extract<SaleDraftLine, { kind: 'serial' }> =>
        line.kind === 'serial',
    )
    .map((line) => line.hardwareItemId);

  const qtyLocationName =
    locations.find((loc) => loc.id === qtyLocationId)?.name ?? 'Sede';
  const locationNameOf = (id: string, fallback?: string) =>
    fallback || locations.find((loc) => loc.id === id)?.name || 'Sede';

  function getAvailableInLocation(locationId: string): number {
    if (!qtyCatalog || !filteredCatalogRows) return 0;
    return filteredCatalogRows
      .filter((row) => row.locationId === locationId)
      .reduce(
        (sum, row) =>
          sum +
          Math.max(
            0,
            row.quantity -
              sumQueuedQuantity(lines, qtyCatalog.id, locationId, row.companyId ?? ''),
          ),
        0,
      );
  }

  async function addSerialByCode(
    value: string,
    fallbackName?: string,
    fallbackSpecs?: string | null,
  ) {
    setLocalError('');
    const unit = await lookup.find(value, existingSerialIds, fallbackName);
    if (!unit) return;
    if (
      strictSingleCompany &&
      lockedCompanyId &&
      unit.companyId &&
      unit.companyId !== lockedCompanyId
    ) {
      setLocalError(
        `La serie ${unit.serialNumber} pertenece a otra empresa (${unit.companyName ?? 'distinta'}) y el modo de empresa única está activo.`,
      );
      return;
    }
    onAdd({
      lineId: `serial:${unit.id}`,
      kind: 'serial',
      hardwareItemId: unit.id,
      serialNumber: unit.serialNumber,
      label: unit.catalogName || unit.catalogSku || 'Equipo serializado',
      specsSummary: unit.specsSummary ?? fallbackSpecs ?? null,
      sourceLocationId: unit.locationId,
      sourceLocationName: locationNameOf(unit.locationId, unit.locationName),
      companyId: unit.companyId ?? '',
      companyName: unit.companyName ?? 'Empresa registrada',
      unitPrice: 0,
      isGift: false,
    });
    setSerialCode('');
  }

  useBarcodeScanner((value) => {
    void addSerialByCode(value);
  }, scannerEnabled && !lookup.loading);

  function submitScan(event: FormEvent) {
    event.preventDefault();
    void addSerialByCode(serialCode);
  }

  async function handleSelectSerialCatalog(selected: CatalogItem | null) {
    setSerialCatalog(selected);
    setSelectedSerialId('');
    if (!selected) {
      setAvailableSerials([]);
      return;
    }
    setLoadingSerials(true);
    try {
      setAvailableSerials(await getAvailableSerials(selected.id));
    } catch {
      setAvailableSerials([]);
    } finally {
      setLoadingSerials(false);
    }
  }

  async function addSelectedSerial() {
    const found = availableSerials.find((s) => s.id === selectedSerialId);
    if (!found) return;
    const label = serialCatalog
      ? `${serialCatalog.brand} ${serialCatalog.model}`.trim() || serialCatalog.name
      : undefined;
    const specs = serialCatalog ? formatCatalogExtendedSpecs(serialCatalog) : null;
    await addSerialByCode(found.serialNumber, label, specs);
    setSelectedSerialId('');
  }

  const unselectedSerials = availableSerials.filter(
    (s) =>
      !existingSerialIds.includes(s.id) &&
      (!strictSingleCompany ||
        !lockedCompanyId ||
        !s.companyId ||
        s.companyId === lockedCompanyId),
  );

  const alreadyQueuedQty =
    qtyCatalog && qtyLocationId && effectiveQtyCompanyId
      ? sumQueuedQuantity(lines, qtyCatalog.id, qtyLocationId, effectiveQtyCompanyId)
      : 0;
  const remainingStock = selectedStock
    ? Math.max(0, selectedStock.quantity - alreadyQueuedQty)
    : 0;

  function addQuantityLine() {
    setLocalError('');
    if (!qtyCatalog || !qtyLocationId || !effectiveQtyCompanyId || !selectedStock) {
      return;
    }
    const count = Number(qtyCount);
    if (!Number.isInteger(count) || count <= 0 || count > remainingStock) {
      setLocalError(
        remainingStock === 0
          ? 'Ya agregaste todo el stock disponible de este producto en esta sede y empresa.'
          : `Solo hay ${remainingStock} unidad(es) disponible(s) para agregar.`,
      );
      return;
    }
    qtyLineSeqRef.current += 1;
    onAdd({
      lineId: `qty:${qtyCatalog.id}:${qtyLocationId}:${effectiveQtyCompanyId}:${qtyLineSeqRef.current}`,
      kind: 'quantity',
      catalogId: qtyCatalog.id,
      label: qtyCatalog.name || `${qtyCatalog.brand} ${qtyCatalog.model}`.trim(),
      specsSummary: formatCatalogExtendedSpecs(qtyCatalog),
      sourceLocationId: qtyLocationId,
      sourceLocationName: qtyLocationName,
      companyId: effectiveQtyCompanyId,
      companyName: selectedStock.companyName ?? 'Empresa registrada',
      quantity: count,
      available: selectedStock.quantity,
      unitPrice: 0,
      isGift: false,
    });
    setQtyCount('1');
  }

  return (
    <section
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4"
      aria-label="Agregar productos del inventario"
    >
      <div>
        <h2 className="text-base font-semibold text-slate-900">
          Productos del inventario
        </h2>
        <p className="text-xs text-slate-500">
          Las series descuentan automáticamente de la sede donde están ubicadas.
        </p>
      </div>

      {(localError || lookup.error || catalogStocks.error) && (
        <p role="alert" className="text-sm text-red-700">
          {localError || lookup.error || catalogStocks.error}
        </p>
      )}

      <div className="space-y-3 border-t border-slate-100 pt-3">
        <h3 className="text-sm font-semibold text-slate-800">Por serie / escáner</h3>
        <form
          onSubmit={submitScan}
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
        >
          <label className="min-w-0 flex-1">
            <span className={LABEL_CLASS}>Serie o código</span>
            <input
              className={TEXT_INPUT_CLASS}
              value={serialCode}
              onChange={(event) => {
                setSerialCode(event.target.value);
                lookup.clearError();
                setLocalError('');
              }}
              placeholder="Escanea o escribe la serie"
              autoComplete="off"
            />
          </label>
          <button
            className={`${PRIMARY_BUTTON_CLASS} h-10 w-full sm:w-auto`}
            disabled={lookup.loading || !serialCode.trim()}
          >
            {lookup.loading ? 'Buscando…' : 'Agregar'}
          </button>
        </form>

        <CatalogProductPicker
          id="sale-serial-catalog"
          serialized={true}
          activeOnly={false}
          label="Buscar equipo por modelo"
          onChange={() => {
            void handleSelectSerialCatalog(null);
          }}
          onSelect={(item) => {
            void handleSelectSerialCatalog(item);
          }}
        />
        {serialCatalog && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-48 flex-1">
              <span className={LABEL_CLASS}>
                Series disponibles ({unselectedSerials.length})
              </span>
              <select
                className={TEXT_INPUT_CLASS}
                value={selectedSerialId}
                onChange={(event) => setSelectedSerialId(event.target.value)}
                disabled={loadingSerials || !unselectedSerials.length}
              >
                <option value="">
                  {loadingSerials
                    ? 'Cargando series…'
                    : unselectedSerials.length
                      ? 'Selecciona una serie'
                      : 'Sin series disponibles'}
                </option>
                {unselectedSerials.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.serialNumber} · {locationNameOf(s.locationId)}
                    {s.companyName ? ` · ${s.companyName}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={`${SECONDARY_BUTTON_CLASS} h-10`}
              disabled={!selectedSerialId || lookup.loading}
              onClick={() => void addSelectedSerial()}
            >
              Agregar serie
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-3">
        <h3 className="text-sm font-semibold text-slate-800">
          Por cantidad / accesorios
        </h3>
        <div className="grid gap-3 sm:grid-cols-12 sm:items-start">
          <div className="sm:col-span-7">
            <CatalogProductPicker
              id="sale-qty-catalog"
              serialized={false}
              activeOnly={false}
              label="Buscar producto"
              onChange={() => {
                setQtyCatalog(null);
                setQtyCompanyId('');
                setLocalError('');
              }}
              onSelect={(item) => {
                setQtyCatalog(item);
                setQtyCompanyId('');
                setLocalError('');
              }}
            />
          </div>
          <label className="sm:col-span-5">
            <span className={LABEL_CLASS}>Retirar stock desde</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={qtyLocationId}
              onChange={(event) => {
                const val = event.target.value;
                setOverrideLocationId(val === saleLocationId ? null : val);
                setQtyCompanyId('');
                setLocalError('');
              }}
            >
              {locations.map((loc) => {
                const baseLabel =
                  loc.id === saleLocationId
                    ? `${loc.name} (sede de venta)`
                    : loc.name;
                const labelWithStock =
                  qtyCatalog && filteredCatalogRows !== null
                    ? `${baseLabel} (disp.: ${getAvailableInLocation(loc.id)})`
                    : baseLabel;
                return (
                  <option key={loc.id} value={loc.id}>
                    {labelWithStock}
                  </option>
                );
              })}
            </select>
          </label>
        </div>
        {qtyCatalog && (
          <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
            <label className="sm:col-span-6">
              <span className={LABEL_CLASS}>
                Empresa / RUC en {qtyLocationName} *
              </span>
              <select
                className={TEXT_INPUT_CLASS}
                value={effectiveQtyCompanyId}
                onChange={(event) => {
                  const nextCompanyId = event.target.value;
                  setQtyCompanyId(nextCompanyId);
                  setLocalError('');
                  const row = companyRowsInLocation?.find(
                    (r) => r.companyId === nextCompanyId,
                  );
                  if (row) {
                    const queued = sumQueuedQuantity(
                      lines,
                      qtyCatalog.id,
                      qtyLocationId,
                      nextCompanyId,
                    );
                    const avail = Math.max(0, row.quantity - queued);
                    if (avail > 0 && Number(qtyCount) > avail) {
                      setQtyCount(String(avail));
                    }
                  }
                }}
                disabled={!companyRowsInLocation?.length}
              >
                <option value="">
                  {companyRowsInLocation
                    ? companyRowsInLocation.length
                      ? 'Selecciona empresa'
                      : 'Sin stock en esta sede'
                    : 'Consultando stock…'}
                </option>
                {companyRowsInLocation?.map((row) => {
                  const compId = row.companyId ?? '';
                  const queued = sumQueuedQuantity(
                    lines,
                    qtyCatalog.id,
                    qtyLocationId,
                    compId,
                  );
                  const avail = Math.max(0, row.quantity - queued);
                  return (
                    <option key={compId} value={compId}>
                      {row.companyName ?? 'Empresa'}
                      {row.companyRuc ? ` · RUC ${row.companyRuc}` : ''} (disp.:{' '}
                      {avail})
                    </option>
                  );
                })}
              </select>
            </label>
            <label className="sm:col-span-3">
              <span className={LABEL_CLASS}>
                Cantidad{selectedStock ? ` (máx. ${remainingStock})` : ''}
              </span>
              <input
                type="number"
                min="1"
                max={selectedStock ? Math.max(1, remainingStock) : undefined}
                step="1"
                disabled={!selectedStock || remainingStock <= 0}
                value={qtyCount}
                onChange={(event) => {
                  setLocalError('');
                  const raw = event.target.value;
                  if (raw === '') {
                    setQtyCount('');
                    return;
                  }
                  const parsed = Math.floor(Number(raw));
                  if (!Number.isFinite(parsed) || parsed < 1) {
                    setQtyCount('1');
                    return;
                  }
                  if (selectedStock && parsed > remainingStock) {
                    setQtyCount(String(remainingStock));
                    return;
                  }
                  setQtyCount(String(parsed));
                }}
                className={TEXT_INPUT_CLASS}
              />
            </label>
            <div className="sm:col-span-3">
              <button
                type="button"
                className={`${PRIMARY_BUTTON_CLASS} h-10 w-full`}
                disabled={
                  !effectiveQtyCompanyId ||
                  !selectedStock ||
                  remainingStock <= 0 ||
                  Number(qtyCount) <= 0 ||
                  Number(qtyCount) > remainingStock
                }
                onClick={addQuantityLine}
              >
                Agregar
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
