import { useEffect, useState } from 'react';
import { Notification } from '../../../components/notifications/Notification';
import { asAppError } from '../../../services/api/errors';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { Location } from '../../foundation/locations/models';
import {
  getAvailableSerials,
  listQuantityStock,
  type AvailableSerialItem,
  type QuantityStock,
} from '../../inventory';
import {
  getOwnCompanyIds,
  getQueuedQuantityTotal,
  type QuantitySaleLine,
  type SaleDraftLine,
  type SerialSaleLine,
} from '../draftModels';
import type { GiftKit, GiftKitItem } from '../giftKitModels';
import { listGiftKits } from '../services/giftKitService';

interface SaleGiftKitPickerProps {
  locations: Location[];
  saleLocationId: string;
  lines: SaleDraftLine[];
  onAddLines: (lines: SaleDraftLine[]) => void;
}

interface KitItemResources {
  stocks: QuantityStock[];
  serials: AvailableSerialItem[];
}

export function SaleGiftKitPicker({
  locations,
  saleLocationId,
  lines,
  onAddLines,
}: SaleGiftKitPickerProps) {
  const [kitsState, setKitsState] = useState<{ loaded: boolean; kits: GiftKit[]; error: string }>({
    loaded: false,
    kits: [],
    error: '',
  });

  const [selectedKitId, setSelectedKitId] = useState('');
  const [overrideLocationId, setOverrideLocationId] = useState<string | null>(null);
  const sourceLocationId = overrideLocationId ?? (saleLocationId || (locations[0]?.id ?? ''));

  const resourceKey = selectedKitId && sourceLocationId ? `${selectedKitId}|${sourceLocationId}` : '';
  const [resourcesState, setResourcesState] = useState<{
    key: string;
    map: Record<string, KitItemResources>;
    error: string;
  }>({ key: '', map: {}, error: '' });
  const [qtyCompanyByCatalog, setQtyCompanyByCatalog] = useState<Record<string, string>>({});
  const [serialSelections, setSerialSelections] = useState<Record<string, string[]>>({});

  const [localError, setLocalError] = useState('');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void listGiftKits({ active: true }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setKitsState({ loaded: true, kits: data, error: '' });
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setKitsState({ loaded: true, kits: [], error: asAppError(failure).message });
        }
      });
    return () => controller.abort();
  }, []);

  const kits = kitsState.kits;
  const loadingKits = !kitsState.loaded;
  const loadError = kitsState.error;
  const selectedKit = kits.find((kit) => kit.id === selectedKitId) ?? null;
  const ownCompanyId = getOwnCompanyIds(lines)[0] ?? '';
  const existingSerialIds = new Set(
    lines
      .filter((line): line is SerialSaleLine => line.kind === 'serial')
      .map((line) => line.hardwareItemId),
  );

  useEffect(() => {
    if (!selectedKit || !sourceLocationId || !resourceKey) {
      return;
    }

    const controller = new AbortController();

    void Promise.all(
      selectedKit.items.map(async (item) => {
        if (item.isSerialized) {
          const serials = await getAvailableSerials(item.catalogId, sourceLocationId, controller.signal);
          return [item.catalogId, { stocks: [], serials }] as const;
        }
        const stockPage = await listQuantityStock(
          { locationId: sourceLocationId, catalogItemId: item.catalogId, page: 1, limit: 100 },
          controller.signal,
        );
        const stocks = stockPage.items.filter(
          (row) =>
            row.locationId === sourceLocationId &&
            row.catalogId === item.catalogId &&
            Boolean(row.companyId) &&
            row.quantity > 0,
        );
        return [item.catalogId, { stocks, serials: [] }] as const;
      }),
    )
      .then((entries) => {
        if (controller.signal.aborted) return;
        const map: Record<string, KitItemResources> = Object.fromEntries(entries);
        setResourcesState({ key: resourceKey, map, error: '' });

        const nextCompanies: Record<string, string> = {};
        const nextSerials: Record<string, string[]> = {};
        const currentCartCompany = getOwnCompanyIds(lines)[0] ?? '';
        const usedSerialIds = new Set(
          lines
            .filter((line): line is SerialSaleLine => line.kind === 'serial')
            .map((line) => line.hardwareItemId),
        );

        for (const item of selectedKit.items) {
          const res = map[item.catalogId];
          if (!item.isSerialized) {
            const matching = currentCartCompany
              ? res.stocks.find((row) => row.companyId === currentCartCompany)
              : res.stocks.length === 1
                ? res.stocks[0]
                : undefined;
            if (matching?.companyId) {
              nextCompanies[item.catalogId] = matching.companyId;
            }
          } else {
            const eligible = res.serials.filter(
              (s) =>
                !usedSerialIds.has(s.id) &&
                (!currentCartCompany || s.companyId === currentCartCompany),
            );
            nextSerials[item.catalogId] = Array.from(
              { length: item.quantity },
              (_, idx) => eligible[idx]?.id ?? '',
            );
          }
        }

        setQtyCompanyByCatalog(nextCompanies);
        setSerialSelections(nextSerials);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setResourcesState({ key: resourceKey, map: {}, error: asAppError(failure).message });
        }
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resourceKey]);

  const loadingResources = Boolean(resourceKey) && resourcesState.key !== resourceKey;
  const resourcesByCatalog = resourcesState.key === resourceKey ? resourcesState.map : {};
  const resourceError = resourcesState.key === resourceKey ? resourcesState.error : '';

  const sourceLocationName = locations.find((loc) => loc.id === sourceLocationId)?.name ?? 'Sede';

  function getFilteredSerials(item: GiftKitItem): AvailableSerialItem[] {
    const raw = resourcesByCatalog[item.catalogId]?.serials ?? [];
    return raw.filter(
      (s) => !existingSerialIds.has(s.id) && (!ownCompanyId || s.companyId === ownCompanyId),
    );
  }

  function handleExpandKit() {
    setLocalError('');
    setFeedback('');
    if (!selectedKit || !sourceLocationId) return;

    const inactiveItem = selectedKit.items.find((item) => !item.catalogActive);
    if (inactiveItem) {
      setLocalError(
        `El producto "${inactiveItem.brand} ${inactiveItem.model}" está desactivado en el catálogo y no puede agregarse.`,
      );
      return;
    }

    const expandedLines: SaleDraftLine[] = [];
    const batchCompanyIds = new Set<string>(ownCompanyId ? [ownCompanyId] : []);
    const chosenSerialIds = new Set<string>();

    for (const item of selectedKit.items) {
      const itemTitle = `${item.brand} ${item.model}`.trim();
      const res = resourcesByCatalog[item.catalogId];
      if (!res) {
        setLocalError(`Aún se está consultando el stock para ${itemTitle}.`);
        return;
      }

      if (!item.isSerialized) {
        const companyId = qtyCompanyByCatalog[item.catalogId] ?? '';
        const stockRow = res.stocks.find((row) => row.companyId === companyId);
        if (!companyId || !stockRow) {
          setLocalError(`Selecciona la empresa con stock disponible para "${itemTitle}".`);
          return;
        }
        const alreadyQueued = getQueuedQuantityTotal(
          lines,
          item.catalogId,
          sourceLocationId,
          companyId,
        );
        const remaining = stockRow.quantity - alreadyQueued;
        if (remaining < item.quantity) {
          setLocalError(
            `Stock insuficiente para "${itemTitle}" en ${sourceLocationName} (requiere ${item.quantity}, disponible ${Math.max(0, remaining)}).`,
          );
          return;
        }

        batchCompanyIds.add(companyId);
        const qtyLine: QuantitySaleLine = {
          lineId: `qty:${item.catalogId}:${sourceLocationId}:${companyId}:gift:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          kind: 'quantity',
          catalogId: item.catalogId,
          label: itemTitle,
          sourceLocationId,
          sourceLocationName,
          companyId,
          companyName: stockRow.companyName ?? 'Empresa registrada',
          quantity: item.quantity,
          available: stockRow.quantity,
          unitPrice: 0,
          isGift: true,
        };
        expandedLines.push(qtyLine);
      } else {
        const eligible = getFilteredSerials(item);
        const slots = serialSelections[item.catalogId] ?? [];
        for (let idx = 0; idx < item.quantity; idx += 1) {
          const hwId = slots[idx] ?? '';
          const unit = eligible.find((s) => s.id === hwId);
          if (!unit) {
            setLocalError(
              `Selecciona la serie ${idx + 1} de ${item.quantity} para "${itemTitle}" en ${sourceLocationName}.`,
            );
            return;
          }
          if (chosenSerialIds.has(unit.id)) {
            setLocalError(`La serie ${unit.serialNumber} está repetida en "${itemTitle}".`);
            return;
          }
          chosenSerialIds.add(unit.id);
          if (unit.companyId) batchCompanyIds.add(unit.companyId);

          const serialLine: SerialSaleLine = {
            lineId: `serial:${unit.id}`,
            kind: 'serial',
            hardwareItemId: unit.id,
            serialNumber: unit.serialNumber,
            label: itemTitle,
            sourceLocationId: unit.locationId,
            sourceLocationName:
              locations.find((loc) => loc.id === unit.locationId)?.name ?? sourceLocationName,
            companyId: unit.companyId ?? '',
            companyName: unit.companyName ?? 'Empresa registrada',
            unitPrice: 0,
            isGift: true,
          };
          expandedLines.push(serialLine);
        }
      }
    }

    if (batchCompanyIds.size > 1) {
      setLocalError(
        'Los ítems del kit pertenecen a empresas distintas a las ya agregadas en el comprobante. Selecciona productos de la misma empresa.',
      );
      return;
    }

    onAddLines(expandedLines);
    setFeedback(`Kit "${selectedKit.name}" agregado como regalo (${expandedLines.length} líneas).`);
    setSelectedKitId('');
  }

  return (
    <section
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4"
      aria-label="Agregar kit de regalo"
    >
      <div>
        <h2 className="text-base font-semibold text-slate-900">Agregar Kit de Regalo</h2>
        <p className="text-xs text-slate-500">
          Selecciona un kit activo para expandir sus productos como líneas gratuitas (S/ 0.00).
        </p>
      </div>

      {loadError && <Notification kind="error">{loadError}</Notification>}
      {(localError || resourceError) && <Notification kind="error">{localError || resourceError}</Notification>}
      {feedback && <Notification kind="success">{feedback}</Notification>}

      {loadingKits ? (
        <p className="text-sm text-slate-500">Cargando kits de regalo activos…</p>
      ) : !kits.length ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500">
          No hay kits de regalo activos configurados.
        </p>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={LABEL_CLASS}>Kit de regalo *</span>
              <select
                className={TEXT_INPUT_CLASS}
                value={selectedKitId}
                onChange={(event) => {
                  setSelectedKitId(event.target.value);
                  setLocalError('');
                  setFeedback('');
                }}
              >
                <option value="">Selecciona un kit activo</option>
                {kits.map((kit) => (
                  <option key={kit.id} value={kit.id}>
                    {kit.name} ({kit.items.length} {kit.items.length === 1 ? 'producto' : 'productos'})
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className={LABEL_CLASS}>Retirar regalo desde</span>
              <select
                className={TEXT_INPUT_CLASS}
                value={sourceLocationId}
                onChange={(event) => {
                  const val = event.target.value;
                  setOverrideLocationId(val === saleLocationId ? null : val);
                  setLocalError('');
                }}
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.id === saleLocationId ? `${loc.name} (sede de venta)` : loc.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {selectedKit && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{selectedKit.name}</p>
                  {selectedKit.description && (
                    <p className="text-xs text-slate-500">{selectedKit.description}</p>
                  )}
                </div>
                {loadingResources && (
                  <span className="text-xs text-slate-500">Consultando stock…</span>
                )}
              </div>

              {selectedKit.items.some((item) => !item.catalogActive) && (
                <Notification kind="error">
                  Uno o más productos de este kit fueron desactivados en el catálogo. Actualiza el kit antes de agregarlo.
                </Notification>
              )}

              <ul className="space-y-3">
                {selectedKit.items.map((item) => {
                  const res = resourcesByCatalog[item.catalogId];
                  const itemTitle = `${item.brand} ${item.model}`.trim();

                  if (!item.isSerialized) {
                    const stocks = res?.stocks ?? [];
                    const selectedComp = qtyCompanyByCatalog[item.catalogId] ?? '';
                    const stockRow = stocks.find((row) => row.companyId === selectedComp);
                    const queued = selectedComp
                      ? getQueuedQuantityTotal(lines, item.catalogId, sourceLocationId, selectedComp)
                      : 0;
                    const remaining = stockRow ? Math.max(0, stockRow.quantity - queued) : 0;

                    return (
                      <li
                        key={item.id}
                        className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-medium text-slate-900">
                              {item.quantity}× {itemTitle}{' '}
                              <span className="font-mono text-xs text-slate-500">({item.sku})</span>
                            </p>
                            {!item.catalogActive && (
                              <p className="text-xs font-semibold text-red-700">
                                Producto inactivo en catálogo
                              </p>
                            )}
                          </div>
                          {stockRow && (
                            <span
                              className={`text-xs font-medium ${
                                remaining >= item.quantity ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {remaining} disp. en {sourceLocationName}
                            </span>
                          )}
                        </div>

                        <label className="block">
                          <span className={LABEL_CLASS}>Empresa de stock</span>
                          <select
                            className={TEXT_INPUT_CLASS}
                            disabled={loadingResources || !stocks.length}
                            value={selectedComp}
                            onChange={(event) =>
                              setQtyCompanyByCatalog((curr) => ({
                                ...curr,
                                [item.catalogId]: event.target.value,
                              }))
                            }
                          >
                            <option value="">
                              {loadingResources
                                ? 'Consultando stock…'
                                : stocks.length
                                  ? 'Selecciona empresa'
                                  : `Sin stock en ${sourceLocationName}`}
                            </option>
                            {stocks.map((row) => (
                              <option key={row.companyId} value={row.companyId}>
                                {row.companyName ?? 'Empresa'} ({row.quantity} disp.)
                              </option>
                            ))}
                          </select>
                        </label>
                      </li>
                    );
                  }

                  const eligibleSerials = getFilteredSerials(item);
                  const slotValues = serialSelections[item.catalogId] ?? [];

                  return (
                    <li
                      key={item.id}
                      className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium text-slate-900">
                          {item.quantity}× {itemTitle}{' '}
                          <span className="font-mono text-xs text-slate-500">({item.sku})</span>
                          <span className="ml-1.5 text-xs text-slate-500">
                            · Requiere {item.quantity} {item.quantity === 1 ? 'serie' : 'series'}
                          </span>
                        </p>
                        {!item.catalogActive && (
                          <span className="text-xs font-semibold text-red-700">
                            Producto inactivo en catálogo
                          </span>
                        )}
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2">
                        {Array.from({ length: item.quantity }, (_, slotIndex) => (
                          <label key={slotIndex} className="block">
                            <span className={LABEL_CLASS}>
                              Serie unidad {slotIndex + 1} de {item.quantity}
                            </span>
                            <select
                              className={TEXT_INPUT_CLASS}
                              disabled={loadingResources || !eligibleSerials.length}
                              value={slotValues[slotIndex] ?? ''}
                              onChange={(event) => {
                                const nextId = event.target.value;
                                setSerialSelections((curr) => {
                                  const existingSlots = [...(curr[item.catalogId] ?? [])];
                                  existingSlots[slotIndex] = nextId;
                                  return { ...curr, [item.catalogId]: existingSlots };
                                });
                              }}
                            >
                              <option value="">
                                {loadingResources
                                  ? 'Cargando series…'
                                  : eligibleSerials.length
                                    ? 'Selecciona una serie'
                                    : `Sin series en ${sourceLocationName}`}
                              </option>
                              {eligibleSerials.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.serialNumber}
                                  {s.companyName ? ` · ${s.companyName}` : ''}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <button
                type="button"
                className={`${PRIMARY_BUTTON_CLASS} w-full`}
                disabled={
                  loadingResources || selectedKit.items.some((item) => !item.catalogActive)
                }
                onClick={handleExpandKit}
              >
                Agregar kit como regalo
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
