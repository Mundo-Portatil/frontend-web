import { useEffect, useState } from 'react';
import { Notification } from '../../../components/notifications/Notification';
import { asAppError } from '../../../services/api/errors';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { Location } from '../../foundation/locations/models';
import {
  formatCatalogExtendedSpecs,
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
import type { GiftKit } from '../giftKitModels';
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

function getItemResourceKey(kitId: string, catalogId: string, locationId: string): string {
  return `${kitId}|${catalogId}|${locationId}`;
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
  const [locationOverrides, setLocationOverrides] = useState<Record<string, string>>({});
  const defaultLocationId = saleLocationId || (locations[0]?.id ?? '');

  const [resourcesState, setResourcesState] = useState<{
    entries: Record<string, KitItemResources>;
    errors: Record<string, string>;
  }>({ entries: {}, errors: {} });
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

  const getItemLocationId = (catalogId: string): string =>
    locationOverrides[catalogId] ?? defaultLocationId;

  const getLocationName = (locationId: string): string =>
    locations.find((loc) => loc.id === locationId)?.name ?? 'Sede';

  const targetEntries = selectedKit
    ? selectedKit.items.map((item) => {
        const locationId = getItemLocationId(item.catalogId);
        return {
          item,
          locationId,
          key: getItemResourceKey(selectedKit.id, item.catalogId, locationId),
        };
      })
    : [];

  const missingTargets = targetEntries.filter(
    (entry) =>
      Boolean(entry.locationId) &&
      !resourcesState.entries[entry.key] &&
      !resourcesState.errors[entry.key],
  );
  const missingSignature = missingTargets.map((entry) => entry.key).join('||');

  useEffect(() => {
    if (!missingSignature || !selectedKit) {
      return;
    }

    const controller = new AbortController();

    void Promise.allSettled(
      missingTargets.map(async ({ item, locationId, key }) => {
        if (item.isSerialized) {
          const serials = await getAvailableSerials(item.catalogId, locationId, controller.signal);
          return { item, key, resources: { stocks: [], serials } as KitItemResources };
        }
        const stockPage = await listQuantityStock(
          { locationId, catalogItemId: item.catalogId, page: 1, limit: 100 },
          controller.signal,
        );
        const stocks = stockPage.items.filter(
          (row) =>
            row.locationId === locationId &&
            row.catalogId === item.catalogId &&
            Boolean(row.companyId) &&
            row.quantity > 0,
        );
        return { item, key, resources: { stocks, serials: [] } as KitItemResources };
      }),
    ).then((results) => {
      if (controller.signal.aborted) return;

      const addedEntries: Record<string, KitItemResources> = {};
      const addedErrors: Record<string, string> = {};
      const nextCompanies: Record<string, string> = {};
      const nextSerials: Record<string, string[]> = {};
      const currentCartCompany = getOwnCompanyIds(lines)[0] ?? '';
      const usedSerialIds = new Set(
        lines
          .filter((line): line is SerialSaleLine => line.kind === 'serial')
          .map((line) => line.hardwareItemId),
      );

      results.forEach((result, index) => {
        const target = missingTargets[index];
        if (!target) return;

        if (result.status === 'rejected') {
          addedErrors[target.key] = asAppError(result.reason).message;
          return;
        }

        const { item, key, resources } = result.value;
        addedEntries[key] = resources;

        if (!item.isSerialized) {
          const matching = currentCartCompany
            ? resources.stocks.find((row) => row.companyId === currentCartCompany)
            : resources.stocks.length === 1
              ? resources.stocks[0]
              : undefined;
          nextCompanies[item.catalogId] = matching?.companyId ?? '';
        } else {
          const eligible = resources.serials.filter(
            (s) =>
              !usedSerialIds.has(s.id) &&
              (!currentCartCompany || s.companyId === currentCartCompany),
          );
          nextSerials[item.catalogId] = Array.from(
            { length: item.quantity },
            (_, idx) => eligible[idx]?.id ?? '',
          );
        }
      });

      setResourcesState((curr) => ({
        entries: { ...curr.entries, ...addedEntries },
        errors: { ...curr.errors, ...addedErrors },
      }));
      if (Object.keys(nextCompanies).length > 0) {
        setQtyCompanyByCatalog((curr) => ({ ...curr, ...nextCompanies }));
      }
      if (Object.keys(nextSerials).length > 0) {
        setSerialSelections((curr) => ({ ...curr, ...nextSerials }));
      }
    });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingSignature]);

  const loadingResources = missingTargets.length > 0;

  function getFilteredSerials(key: string): AvailableSerialItem[] {
    const raw = resourcesState.entries[key]?.serials ?? [];
    return raw.filter(
      (s) => !existingSerialIds.has(s.id) && (!ownCompanyId || s.companyId === ownCompanyId),
    );
  }

  function handleItemLocationChange(catalogId: string, nextLocationId: string) {
    setLocationOverrides((curr) => ({ ...curr, [catalogId]: nextLocationId }));
    setQtyCompanyByCatalog((curr) => {
      const next = { ...curr };
      delete next[catalogId];
      return next;
    });
    setSerialSelections((curr) => {
      const next = { ...curr };
      delete next[catalogId];
      return next;
    });
    if (selectedKit) {
      const nextKey = getItemResourceKey(selectedKit.id, catalogId, nextLocationId);
      setResourcesState((curr) => {
        if (!curr.entries[nextKey] && !curr.errors[nextKey]) return curr;
        const entries = { ...curr.entries };
        const errors = { ...curr.errors };
        delete entries[nextKey];
        delete errors[nextKey];
        return { entries, errors };
      });
    }
    setLocalError('');
  }

  function handleExpandKit() {
    setLocalError('');
    setFeedback('');
    if (!selectedKit) return;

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
      const itemLocationId = getItemLocationId(item.catalogId);
      if (!itemLocationId) {
        setLocalError(`Selecciona la ubicación de retiro para "${itemTitle}".`);
        return;
      }
      const itemLocationName = getLocationName(itemLocationId);
      const key = getItemResourceKey(selectedKit.id, item.catalogId, itemLocationId);
      const itemError = resourcesState.errors[key];
      if (itemError) {
        setLocalError(itemError);
        return;
      }
      const res = resourcesState.entries[key];
      if (!res) {
        setLocalError(`Aún se está consultando el stock para ${itemTitle} en ${itemLocationName}.`);
        return;
      }

      if (!item.isSerialized) {
        const companyId = qtyCompanyByCatalog[item.catalogId] ?? '';
        const stockRow = res.stocks.find((row) => row.companyId === companyId);
        if (!companyId || !stockRow) {
          setLocalError(`Selecciona la empresa con stock disponible para "${itemTitle}" en ${itemLocationName}.`);
          return;
        }
        const alreadyQueued = getQueuedQuantityTotal(
          lines,
          item.catalogId,
          itemLocationId,
          companyId,
        );
        const remaining = stockRow.quantity - alreadyQueued;
        if (remaining < item.quantity) {
          setLocalError(
            `Stock insuficiente para "${itemTitle}" en ${itemLocationName} (requiere ${item.quantity}, disponible ${Math.max(0, remaining)}).`,
          );
          return;
        }

        batchCompanyIds.add(companyId);
        const qtyLine: QuantitySaleLine = {
          lineId: `qty:${item.catalogId}:${itemLocationId}:${companyId}:gift:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          kind: 'quantity',
          catalogId: item.catalogId,
          label: itemTitle,
          specsSummary: formatCatalogExtendedSpecs(item),
          sourceLocationId: itemLocationId,
          sourceLocationName: itemLocationName,
          companyId,
          companyName: stockRow.companyName ?? 'Empresa registrada',
          quantity: item.quantity,
          available: stockRow.quantity,
          unitPrice: 0,
          isGift: true,
        };
        expandedLines.push(qtyLine);
      } else {
        const eligible = getFilteredSerials(key);
        const slots = serialSelections[item.catalogId] ?? [];
        for (let idx = 0; idx < item.quantity; idx += 1) {
          const hwId = slots[idx] ?? '';
          const unit = eligible.find((s) => s.id === hwId);
          if (!unit) {
            setLocalError(
              `Selecciona la serie ${idx + 1} de ${item.quantity} para "${itemTitle}" en ${itemLocationName}.`,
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
            specsSummary: formatCatalogExtendedSpecs(item),
            sourceLocationId: unit.locationId || itemLocationId,
            sourceLocationName: getLocationName(unit.locationId || itemLocationId),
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
    setLocationOverrides({});
  }

  return (
    <section
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4"
      aria-label="Agregar kit de regalo"
    >
      <div>
        <h2 className="text-base font-semibold text-slate-900">Agregar Kit de Regalo</h2>
        <p className="text-xs text-slate-500">
          Selecciona un kit activo y la ubicación de retiro de cada producto para agregarlo como regalo (S/ 0.00).
        </p>
      </div>

      {loadError && <Notification kind="error">{loadError}</Notification>}
      {localError && <Notification kind="error">{localError}</Notification>}
      {feedback && <Notification kind="success">{feedback}</Notification>}

      {loadingKits ? (
        <p className="text-sm text-slate-500">Cargando kits de regalo activos…</p>
      ) : !kits.length ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500">
          No hay kits de regalo activos configurados.
        </p>
      ) : (
        <div className="space-y-4">
          <label className="block max-w-md">
            <span className={LABEL_CLASS}>Kit de regalo *</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={selectedKitId}
              onChange={(event) => {
                setSelectedKitId(event.target.value);
                setLocationOverrides({});
                setQtyCompanyByCatalog({});
                setSerialSelections({});
                setResourcesState({ entries: {}, errors: {} });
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
                  const itemTitle = `${item.brand} ${item.model}`.trim();
                  const itemLocationId = getItemLocationId(item.catalogId);
                  const itemLocationName = getLocationName(itemLocationId);
                  const key = getItemResourceKey(selectedKit.id, item.catalogId, itemLocationId);
                  const res = resourcesState.entries[key];
                  const itemError = resourcesState.errors[key];
                  const itemLoading = Boolean(itemLocationId) && !res && !itemError;

                  if (!item.isSerialized) {
                    const stocks = res?.stocks ?? [];
                    const selectedComp = qtyCompanyByCatalog[item.catalogId] ?? '';
                    const stockRow = stocks.find((row) => row.companyId === selectedComp);
                    const queued = selectedComp && itemLocationId
                      ? getQueuedQuantityTotal(lines, item.catalogId, itemLocationId, selectedComp)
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
                              {remaining} disp. en {itemLocationName}
                            </span>
                          )}
                        </div>

                        {itemError && <p className="text-xs text-red-700">{itemError}</p>}

                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block">
                            <span className={LABEL_CLASS}>Ubicación de retiro *</span>
                            <select
                              aria-label={`Ubicación de retiro para ${itemTitle}`}
                              className={TEXT_INPUT_CLASS}
                              value={itemLocationId}
                              onChange={(event) => handleItemLocationChange(item.catalogId, event.target.value)}
                            >
                              {!locations.length && <option value="">Sin ubicaciones activas</option>}
                              {locations.map((loc) => (
                                <option key={loc.id} value={loc.id}>
                                  {loc.id === saleLocationId ? `${loc.name} (sede de venta)` : loc.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="block">
                            <span className={LABEL_CLASS}>Empresa de stock</span>
                            <select
                              className={TEXT_INPUT_CLASS}
                              disabled={itemLoading || !stocks.length}
                              value={selectedComp}
                              onChange={(event) =>
                                setQtyCompanyByCatalog((curr) => ({
                                  ...curr,
                                  [item.catalogId]: event.target.value,
                                }))
                              }
                            >
                              <option value="">
                                {itemLoading
                                  ? 'Consultando stock…'
                                  : stocks.length
                                    ? 'Selecciona empresa'
                                    : `Sin stock en ${itemLocationName}`}
                              </option>
                              {stocks.map((row) => (
                                <option key={row.companyId} value={row.companyId}>
                                  {row.companyName ?? 'Empresa'} ({row.quantity} disp.)
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </li>
                    );
                  }

                  const eligibleSerials = getFilteredSerials(key);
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

                      {itemError && <p className="text-xs text-red-700">{itemError}</p>}

                      <label className="block max-w-md">
                        <span className={LABEL_CLASS}>Ubicación de retiro *</span>
                        <select
                          aria-label={`Ubicación de retiro para ${itemTitle}`}
                          className={TEXT_INPUT_CLASS}
                          value={itemLocationId}
                          onChange={(event) => handleItemLocationChange(item.catalogId, event.target.value)}
                        >
                          {!locations.length && <option value="">Sin ubicaciones activas</option>}
                          {locations.map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {loc.id === saleLocationId ? `${loc.name} (sede de venta)` : loc.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="grid gap-2 sm:grid-cols-2">
                        {Array.from({ length: item.quantity }, (_, slotIndex) => (
                          <label key={slotIndex} className="block">
                            <span className={LABEL_CLASS}>
                              Serie unidad {slotIndex + 1} de {item.quantity}
                            </span>
                            <select
                              className={TEXT_INPUT_CLASS}
                              disabled={itemLoading || !eligibleSerials.length}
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
                                {itemLoading
                                  ? 'Cargando series…'
                                  : eligibleSerials.length
                                    ? 'Selecciona una serie'
                                    : `Sin series en ${itemLocationName}`}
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
                  loadingResources ||
                  !locations.length ||
                  selectedKit.items.some((item) => !item.catalogActive)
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
