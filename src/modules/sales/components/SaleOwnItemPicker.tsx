import { useCallback, useState, type FormEvent } from 'react';
import { CheckboxField } from '../../../components/forms/CheckboxField';
import { useBarcodeScanner } from '../../../hooks/useBarcodeScanner';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { Location } from '../../foundation/locations/models';
import {
  CatalogProductPicker,
  getAvailableSerials,
  listQuantityStock,
  type AvailableSerialItem,
  type CatalogItem,
} from '../../inventory';
import type { SaleDraftLine } from '../draftModels';
import { useSaleSerialLookup, useSourceCompanyStocks } from '../hooks/useSaleResources';

interface SaleOwnItemPickerProps {
  locations: Location[];
  defaultLocationId: string;
  lines: SaleDraftLine[];
  onAdd: (line: SaleDraftLine) => void;
  scannerEnabled: boolean;
}

export function SaleOwnItemPicker({
  locations,
  defaultLocationId,
  lines,
  onAdd,
  scannerEnabled,
}: SaleOwnItemPickerProps) {
  const [sourceLocationId, setSourceLocationId] = useState(defaultLocationId || (locations[0]?.id ?? ''));
  const [serialCode, setSerialCode] = useState('');
  const [serialPrice, setSerialPrice] = useState('');
  const [serialGift, setSerialGift] = useState(false);

  const [serialCatalog, setSerialCatalog] = useState<CatalogItem | null>(null);
  const [availableSerials, setAvailableSerials] = useState<AvailableSerialItem[]>([]);
  const [loadingSerials, setLoadingSerials] = useState(false);
  const [selectedSerialId, setSelectedSerialId] = useState('');

  const [qtyCatalog, setQtyCatalog] = useState<CatalogItem | null>(null);
  const [qtyCompanyId, setQtyCompanyId] = useState('');
  const [qtyCount, setQtyCount] = useState('1');
  const [qtyPrice, setQtyPrice] = useState('');
  const [qtyGift, setQtyGift] = useState(false);
  const [localError, setLocalError] = useState('');

  const lookup = useSaleSerialLookup();
  const companyStocks = useSourceCompanyStocks(sourceLocationId, qtyCatalog?.id ?? '');
  const selectedStock = companyStocks.rows?.find((row) => row.companyId === qtyCompanyId);

  const existingSerialIds = lines
    .filter((line): line is Extract<SaleDraftLine, { kind: 'serial' }> => line.kind === 'serial')
    .map((line) => line.hardwareItemId);

  const sourceLocationName = locations.find((loc) => loc.id === sourceLocationId)?.name ?? 'Sede';

  async function addSerialByCode(value: string, fallbackName?: string) {
    setLocalError('');
    if (!sourceLocationId) {
      setLocalError('Selecciona la sede de origen del producto.');
      return;
    }
    const parsedPrice = serialGift ? 0 : Number(serialPrice || '0');
    if (!serialGift && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setLocalError('Ingresa un precio válido para el equipo.');
      return;
    }
    const unit = await lookup.find(value, sourceLocationId, existingSerialIds, fallbackName);
    if (!unit) return;
    onAdd({
      lineId: `serial:${unit.id}`,
      kind: 'serial',
      hardwareItemId: unit.id,
      serialNumber: unit.serialNumber,
      label: unit.catalogName || unit.catalogSku || 'Equipo serializado',
      sourceLocationId,
      sourceLocationName,
      companyId: unit.companyId ?? '',
      companyName: unit.companyName ?? 'Empresa registrada',
      unitPrice: serialGift ? 0 : parsedPrice,
      isGift: serialGift,
    });
    setSerialCode('');
    setSerialPrice('');
    setSerialGift(false);
  }

  useBarcodeScanner((value) => {
    void addSerialByCode(value);
  }, scannerEnabled && !lookup.loading);

  function submitScan(event: FormEvent) {
    event.preventDefault();
    void addSerialByCode(serialCode);
  }

  const checkSerialAvailability = useCallback(async (item: CatalogItem, locId: string, signal: AbortSignal) => {
    const items = await getAvailableSerials(item.id, locId, signal);
    return items.length;
  }, []);

  const checkQtyAvailability = useCallback(async (item: CatalogItem, locId: string, signal: AbortSignal) => {
    const res = await listQuantityStock({ locationId: locId, catalogItemId: item.id, page: 1, limit: 100 }, signal);
    return res.items.reduce((sum, row) => sum + row.quantity, 0);
  }, []);

  async function handleSelectSerialCatalog(selected: CatalogItem | null) {
    setSerialCatalog(selected);
    setSelectedSerialId('');
    if (!selected || !sourceLocationId) {
      setAvailableSerials([]);
      return;
    }
    setLoadingSerials(true);
    try {
      setAvailableSerials(await getAvailableSerials(selected.id, sourceLocationId));
    } catch {
      setAvailableSerials([]);
    } finally {
      setLoadingSerials(false);
    }
  }

  async function addSelectedSerial() {
    const found = availableSerials.find((s) => s.id === selectedSerialId);
    if (!found) return;
    const label = serialCatalog ? `${serialCatalog.brand} ${serialCatalog.model}`.trim() || serialCatalog.name : undefined;
    await addSerialByCode(found.serialNumber, label);
    setSelectedSerialId('');
  }

  function addQuantityLine() {
    setLocalError('');
    if (!qtyCatalog || !sourceLocationId || !qtyCompanyId || !selectedStock) return;
    const count = Number(qtyCount);
    const price = qtyGift ? 0 : Number(qtyPrice || '0');
    if (!Number.isInteger(count) || count <= 0 || count > selectedStock.quantity) {
      setLocalError('La cantidad supera el stock disponible en esa sede y empresa.');
      return;
    }
    if (!qtyGift && (!Number.isFinite(price) || price < 0)) {
      setLocalError('Ingresa un precio unitario válido.');
      return;
    }
    onAdd({
      lineId: `qty:${qtyCatalog.id}:${sourceLocationId}:${qtyCompanyId}:${qtyGift ? 'gift' : 'sale'}:${Date.now()}`,
      kind: 'quantity',
      catalogId: qtyCatalog.id,
      label: qtyCatalog.name || `${qtyCatalog.brand} ${qtyCatalog.model}`.trim(),
      sourceLocationId,
      sourceLocationName,
      companyId: qtyCompanyId,
      companyName: selectedStock.companyName ?? 'Empresa registrada',
      quantity: count,
      available: selectedStock.quantity,
      unitPrice: qtyGift ? 0 : price,
      isGift: qtyGift,
    });
    setQtyCount('1');
    setQtyPrice('');
    setQtyGift(false);
  }

  const unselectedSerials = availableSerials.filter((s) => !existingSerialIds.includes(s.id));

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="Agregar productos del inventario">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Productos propios (inventario)</h2>
          <p className="text-xs text-slate-500">Cada ítem descuenta stock de su sede de origen seleccionada.</p>
        </div>
        <label className="min-w-48">
          <span className={LABEL_CLASS}>Sede de descuento (línea)</span>
          <select
            className={TEXT_INPUT_CLASS}
            value={sourceLocationId}
            onChange={(event) => {
              setSourceLocationId(event.target.value);
              setSerialCatalog(null);
              setAvailableSerials([]);
              setQtyCatalog(null);
              setQtyCompanyId('');
            }}
          >
            <option value="">Selecciona una sede</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>{loc.name}</option>
            ))}
          </select>
        </label>
      </div>

      {(localError || lookup.error) && (
        <p role="alert" className="text-sm text-red-700">{localError || lookup.error}</p>
      )}

      <div className="space-y-3 border-t border-slate-100 pt-3">
        <h3 className="text-sm font-semibold text-slate-800">Con número de serie</h3>
        <form onSubmit={submitScan} className="grid gap-3 sm:grid-cols-12 sm:items-end">
          <label className="sm:col-span-5">
            <span className={LABEL_CLASS}>Serie o código</span>
            <input
              className={TEXT_INPUT_CLASS}
              value={serialCode}
              onChange={(event) => { setSerialCode(event.target.value); lookup.clearError(); }}
              placeholder="Escanea o escribe la serie"
              autoComplete="off"
            />
          </label>
          <label className="sm:col-span-3">
            <span className={LABEL_CLASS}>Precio venta (S/)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              disabled={serialGift}
              value={serialGift ? '0' : serialPrice}
              onChange={(event) => setSerialPrice(event.target.value)}
              className={TEXT_INPUT_CLASS}
            />
          </label>
          <div className="sm:col-span-2">
            <CheckboxField
              id="sale-serial-gift"
              label="Regalo"
              checked={serialGift}
              onChange={(event) => setSerialGift(event.target.checked)}
            />
          </div>
          <div className="sm:col-span-2">
            <button className={`${PRIMARY_BUTTON_CLASS} w-full`} disabled={lookup.loading || !serialCode.trim()}>
              {lookup.loading ? 'Buscando…' : 'Agregar'}
            </button>
          </div>
        </form>

        <CatalogProductPicker
          id="sale-serial-catalog"
          serialized={true}
          locationId={sourceLocationId}
          checkAvailability={checkSerialAvailability}
          onChange={() => { void handleSelectSerialCatalog(null); }}
          onSelect={(item) => { void handleSelectSerialCatalog(item); }}
        />
        {serialCatalog && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-48 flex-1">
              <span className={LABEL_CLASS}>Series disponibles ({unselectedSerials.length})</span>
              <select
                className={TEXT_INPUT_CLASS}
                value={selectedSerialId}
                onChange={(event) => setSelectedSerialId(event.target.value)}
                disabled={loadingSerials || !unselectedSerials.length}
              >
                <option value="">
                  {loadingSerials ? 'Cargando series…' : unselectedSerials.length ? 'Selecciona una serie' : 'Sin series disponibles'}
                </option>
                {unselectedSerials.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.serialNumber}{s.companyName ? ` · ${s.companyName}` : ''}{s.companyRuc ? ` · RUC ${s.companyRuc}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={SECONDARY_BUTTON_CLASS}
              disabled={!selectedSerialId || lookup.loading}
              onClick={() => void addSelectedSerial()}
            >
              Agregar serie elegida
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-3">
        <h3 className="text-sm font-semibold text-slate-800">Por cantidad / accesorios / upgrades</h3>
        <CatalogProductPicker
          id="sale-qty-catalog"
          serialized={false}
          locationId={sourceLocationId}
          checkAvailability={checkQtyAvailability}
          onChange={() => { setQtyCatalog(null); setQtyCompanyId(''); }}
          onSelect={(item) => { setQtyCatalog(item); setQtyCompanyId(''); }}
        />
        {qtyCatalog && (
          <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
            <label className="sm:col-span-5">
              <span className={LABEL_CLASS}>Empresa / RUC *</span>
              <select
                className={TEXT_INPUT_CLASS}
                value={qtyCompanyId}
                onChange={(event) => setQtyCompanyId(event.target.value)}
                disabled={!companyStocks.rows?.length}
              >
                <option value="">{companyStocks.rows ? 'Selecciona empresa' : 'Consultando stock…'}</option>
                {companyStocks.rows?.map((row) => (
                  <option key={row.companyId} value={row.companyId}>
                    {row.companyName ?? 'Empresa'}{row.companyRuc ? ` · RUC ${row.companyRuc}` : ''} ({row.quantity} disp.)
                  </option>
                ))}
              </select>
            </label>
            <label className="sm:col-span-2">
              <span className={LABEL_CLASS}>Cantidad</span>
              <input
                type="number"
                min="1"
                step="1"
                value={qtyCount}
                onChange={(event) => setQtyCount(event.target.value)}
                className={TEXT_INPUT_CLASS}
              />
            </label>
            <label className="sm:col-span-2">
              <span className={LABEL_CLASS}>Precio (S/)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                disabled={qtyGift}
                value={qtyGift ? '0' : qtyPrice}
                onChange={(event) => setQtyPrice(event.target.value)}
                className={TEXT_INPUT_CLASS}
              />
            </label>
            <div className="flex flex-wrap items-end gap-2 sm:col-span-12 lg:col-span-3">
              <CheckboxField
                id="sale-qty-gift"
                label="Regalo"
                checked={qtyGift}
                onChange={(event) => setQtyGift(event.target.checked)}
              />
              <button
                type="button"
                className={PRIMARY_BUTTON_CLASS}
                disabled={!qtyCompanyId || !selectedStock}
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
