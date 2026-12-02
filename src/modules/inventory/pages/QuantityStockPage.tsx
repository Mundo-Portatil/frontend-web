import { useAuthStore } from '../../../stores/authStore';
import { Can } from '../../../components/guards/Can';
import { StatusIndicator } from '../../../components/status/StatusIndicator';
import { useEffect, useRef, useState } from 'react';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Notification } from '../../../components/notifications/Notification';
import { asAppError, type AppError } from '../../../services/api/errors';
import {
  LABEL_CLASS,
  SECONDARY_BUTTON_CLASS,
  TEXT_INPUT_CLASS,
} from '../../../utils/formStyles';
import { listLocations } from '../../foundation/locations/services/locationService';
import type { Location } from '../../foundation/locations/models';
import type { Company } from '../../foundation/companies/models';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { listCategories } from '../services/categoryService';
import type { Category } from '../models';
import type { QuantityStock, QuantityStockQuery } from '../quantityModels';
import { useQuantityStock } from '../hooks/useQuantityStock';
import { CatalogProductPicker } from '../components/CatalogProductPicker';
import { QuantityStockEditor } from '../components/QuantityStockEditor';
import { listHardwareUnits } from '../services/hardwareReadService';
import { getCatalogDetail } from '../services/catalogService';
import type { HardwareListResult } from '../hardwareReadModels';
import type { CatalogItem } from '../catalogModels';

interface UnifiedStockRow extends QuantityStock {
  controlType?: 'serial' | 'quantity';
}

export function QuantityStockPage() {
  const { query, setQuery, data, loading: quantityLoading, error: quantityError, reload: reloadQuantity } = useQuantityStock();
  const [locations, setLocations] = useState<Location[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [referenceError, setReferenceError] = useState<AppError | null>(null);
  const [referenceRevision, setReferenceRevision] = useState(0);
  const [referenceLoading, setReferenceLoading] = useState(true);
  const [limit, setLimit] = useState('50');
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filterKey, setFilterKey] = useState(0);

  // Additional filters for unified stock
  const [controlType, setControlType] = useState<'ALL' | 'SERIAL' | 'QUANTITY'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  // Serial units modal state
  const [activeUnitsRow, setActiveUnitsRow] = useState<UnifiedStockRow | null>(null);
  const unitsCloseButtonRef = useRef<HTMLButtonElement>(null);
  const [editingStockRow, setEditingStockRow] = useState<UnifiedStockRow | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [editLoadError, setEditLoadError] = useState<string | null>(null);
  const [stockFeedback, setStockFeedback] = useState<string | null>(null);

  // Catalog item lookup cache for serialized products to resolve brand/model/sku/price
  const catalogCacheRef = useRef<Record<string, CatalogItem>>({});
  const [unitsPage, setUnitsPage] = useState(1);
  const [unitsResult, setUnitsResult] = useState<HardwareListResult | null>(null);
  const [unitsError, setUnitsError] = useState<AppError | null>(null);
  const identity = useAuthStore(state => `${state.user?.id}/${state.user?.role}/${state.user?.locationId}`);
  const catalogOwner = useRef(identity);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [catalogFailures, setCatalogFailures] = useState<Record<string, boolean>>({});
  const [catalogCache, setCatalogCache] = useState<Record<string, CatalogItem>>({});

  useEffect(() => {
    let ignore = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReferenceLoading(true);
    setReferenceError(null);
    void Promise.all([listLocations(), listCategories()])
      .then(([places, groups]) => {
        if (!ignore) {
          setLocations(places);
          setCategories(groups);
        }
      })
      .catch((failure: unknown) => {
        if (!ignore) setReferenceError(asAppError(failure));
      })
      .finally(() => {
        if (!ignore) setReferenceLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [referenceRevision]);

  // Read official model/location balances; fetch catalog metadata only as fallback when omitted by the API.
  useEffect(() => {
    const controller = new AbortController();
    if (catalogOwner.current !== identity) {
      catalogOwner.current = identity;
      catalogCacheRef.current = {};
      setCatalogCache({}); setCatalogFailures({});
    }
    const ids = [
      ...new Set(
        data.items
          .filter(
            (item) =>
              (item.isSerialized === undefined || (!item.catalogBrand && !item.catalogModel))
              && !catalogCacheRef.current[item.catalogId],
          )
          .map((item) => item.catalogId),
      ),
    ];
    if (!ids.length) return () => controller.abort();
    let next = 0;
    async function worker() {
      while (!controller.signal.aborted && next < ids.length) {
        const id = ids[next++];
        try {
          const detail = await getCatalogDetail(id, controller.signal);
          if (!controller.signal.aborted && detail?.item) {
            catalogCacheRef.current = { ...catalogCacheRef.current, [id]: detail.item };
            setCatalogCache(catalogCacheRef.current);
          }
        } catch {
          if (!controller.signal.aborted) setCatalogFailures(current => ({ ...current, [id]: true }));
        }
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, ids.length) }, () => worker()));
    return () => controller.abort();
  }, [data.items, identity, catalogRevision]);

  useEffect(() => {
    if (!activeUnitsRow) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUnitsResult(null); setUnitsError(null);
    void listHardwareUnits({ catalogItemId: activeUnitsRow.catalogId, locationId: activeUnitsRow.locationId, status: 'EN_STOCK', page: unitsPage, limit: 50 }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setUnitsResult(result); })
      .catch(error => { if (!controller.signal.aborted) setUnitsError(asAppError(error)); });
    return () => controller.abort();
  }, [activeUnitsRow, unitsPage]);

  // Accessibility: focus close button when modal opens
  useEffect(() => {
    if (activeUnitsRow) {
      unitsCloseButtonRef.current?.focus();
    }
  }, [activeUnitsRow]);

  function updateFilters(updates: Partial<QuantityStockQuery>) {
    setQuery((current) => ({ ...current, ...updates, page: 1 }));
  }

  function clearFilters() {
    setLimit('50');
    setFilterError(null);
    setFilterKey((value) => value + 1);
    setControlType('ALL');
    setSearchQuery('');
    setQuery({ page: 1, limit: 50 });
  }

  function reloadAll() {
    reloadQuantity();
    catalogCacheRef.current = {};
    setCatalogCache({}); setCatalogFailures({});
  }

  async function startEditQuantityRow(row: UnifiedStockRow) {
    setStockFeedback(null);
    setEditLoadError(null);
    setEditingStockRow(row);
    if (!companies.length) {
      try {
        setCompanies(await listCompanies({ active: true }));
      } catch (failure) {
        setEditLoadError(asAppError(failure).message);
      }
    }
  }

  const allRows: UnifiedStockRow[] = data.items.map<UnifiedStockRow>((item) => {
    const resolvedSerialized = item.isSerialized ?? catalogCache[item.catalogId]?.isSerialized;
    return {
      ...item,
      catalogBrand: item.catalogBrand ?? catalogCache[item.catalogId]?.brand,
      catalogModel: item.catalogModel ?? catalogCache[item.catalogId]?.model,
      catalogSku: item.catalogSku ?? catalogCache[item.catalogId]?.sku,
      controlType: resolvedSerialized !== undefined ? (resolvedSerialized ? 'serial' : 'quantity') : undefined,
    };
  }).filter(item => (controlType === 'ALL' || item.controlType === (controlType === 'SERIAL' ? 'serial' : 'quantity'))
    && (!searchQuery.trim() || [item.catalogBrand, item.catalogModel, item.catalogName, item.catalogSku].filter(Boolean).join(' ').toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase())));

  const metadataNeededForFilters = (controlType !== 'ALL' || Boolean(searchQuery.trim()))
    && data.items.some((item) => item.isSerialized === undefined && !catalogCache[item.catalogId]);
  const metadataFailedForFilters = metadataNeededForFilters
    && data.items.some((item) => item.isSerialized === undefined && !catalogCache[item.catalogId] && catalogFailures[item.catalogId]);
  function retryMetadata() {
    setCatalogFailures({});
    setCatalogRevision(value => value + 1);
  }

  const secondaryFilterCount =
    Number(Boolean(query.categoryId)) +
    Number(Boolean(query.lowStock)) +
    Number(controlType !== 'ALL') +
    Number(Boolean(searchQuery.trim())) +
    Number(query.limit !== 50);

  const hasFilters = Boolean(
    query.locationId ||
      query.categoryId ||
      query.catalogItemId ||
      query.lowStock ||
      controlType !== 'ALL' ||
      searchQuery.trim() ||
      query.limit !== 50,
  );

  const loading = quantityLoading;
  const error = quantityError;

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Existencias por ubicación</h2>
          <p className="mt-1 text-sm text-slate-500">
            Consulta de productos disponibles (por serie y por cantidad) por ubicación.
          </p>
        </div>
      </header>

      {referenceError && (
        <ErrorState
          error={referenceError}
          onRetry={() => setReferenceRevision((value) => value + 1)}
        />
      )}
      {referenceLoading && <LoadingState message="Cargando ubicaciones y categorías…" />}

      <section aria-label="Filtros de existencias" className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-900">Buscar productos disponibles</h3>
          <div className="flex flex-wrap gap-2">
            {hasFilters && <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={clearFilters}>Limpiar filtros</button>}
            <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={reloadAll} disabled={loading}>Actualizar</button>
          </div>
        </div>
        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <CatalogProductPicker
            key={filterKey}
            id="quantity-product-filter"
            activeOnly={false}
            label="Filtrar por producto"
            onChange={(catalogItemId) => updateFilters({ catalogItemId: catalogItemId || undefined })}
          />
          <div className="min-w-0">
            <label htmlFor="quantity-location-filter" className={LABEL_CLASS}>Filtrar por ubicación</label>
            <select
              id="quantity-location-filter"
              value={query.locationId ?? ''}
              onChange={(event) => updateFilters({ locationId: event.target.value || undefined })}
              className={TEXT_INPUT_CLASS}
            >
              <option value="">Todas las ubicaciones</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}{location.active ? '' : ' (inactiva)'}
                </option>
              ))}
            </select>
          </div>
        </div>
        <details className="mt-3 border-t border-slate-100 pt-3">
          <summary className="w-fit cursor-pointer rounded text-sm font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
            Más filtros{secondaryFilterCount ? ` (${secondaryFilterCount})` : ''}
          </summary>
          <div className="mt-3 grid min-w-0 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0">
              <label htmlFor="stock-control-type" className={LABEL_CLASS}>Tipo de control (esta página)</label>
              <select
                id="stock-control-type"
                value={controlType}
                onChange={(e) => setControlType(e.target.value as 'ALL' | 'SERIAL' | 'QUANTITY')}
                className={TEXT_INPUT_CLASS}
              >
                <option value="ALL">Todos los tipos</option>
                <option value="SERIAL">Por serie</option>
                <option value="QUANTITY">Por cantidad</option>
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="stock-search" className={LABEL_CLASS}>Buscar en esta página (marca, modelo o código)</label>
              <input
                id="stock-search"
                type="text"
                placeholder="Marca, modelo o código…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={TEXT_INPUT_CLASS}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="quantity-category-filter" className={LABEL_CLASS}>Filtrar por categoría</label>
              <select
                id="quantity-category-filter"
                value={query.categoryId ?? ''}
                onChange={(event) => updateFilters({ categoryId: event.target.value || undefined })}
                className={TEXT_INPUT_CLASS}
              >
                <option value="">Todas las categorías</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="quantity-limit" className={LABEL_CLASS}>Registros por página</label>
              <input
                id="quantity-limit"
                type="number"
                min="1"
                step="1"
                value={limit}
                className={TEXT_INPUT_CLASS}
                onChange={(event) => {
                  const next = event.target.value;
                  setLimit(next);
                  if (!next.trim() || !Number.isSafeInteger(Number(next)) || Number(next) < 1) {
                    setFilterError('Indica un número entero mayor que cero.');
                    return;
                  }
                  setFilterError(null);
                  updateFilters({ limit: Number(next) });
                }}
              />
            </div>
          </div>
          <div className="mt-3">
            <label className="flex min-h-10 items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={query.lowStock ?? false}
                onChange={(event) => updateFilters({ lowStock: event.target.checked || undefined })}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Solo stock bajo
            </label>
          </div>
          {filterError && <div className="mt-3"><Notification kind="error">{filterError}</Notification></div>}
        </details>
      </section>

      {stockFeedback && <Notification kind="success">{stockFeedback}</Notification>}
      {editLoadError && <Notification kind="error">{editLoadError}</Notification>}
      {editingStockRow && (
        <QuantityStockEditor
          key={editingStockRow.id}
          stock={editingStockRow}
          companies={companies}
          onCancel={() => setEditingStockRow(null)}
          onSaved={() => {
            setEditingStockRow(null);
            setStockFeedback('Existencias por cantidad actualizadas correctamente.');
            reloadAll();
          }}
        />
      )}

      {error ? (
        <ErrorState error={error} onRetry={reloadAll} />
      ) : loading ? (
        <LoadingState message="Cargando existencias…" />
      ) : (
        <>
          {metadataNeededForFilters && <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <span>{metadataFailedForFilters ? 'No se pudieron comprobar todas las coincidencias.' : 'Comprobando coincidencias…'}</span>
            {metadataFailedForFilters && <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={retryMetadata}>Reintentar detalles</button>}
          </div>}
          {!allRows.length && metadataNeededForFilters ? null : !allRows.length ? (
            <div className="space-y-2">
              <EmptyState message="No hay existencias para estos filtros." />
              <p className="text-sm text-slate-600">
                {hasFilters
                  ? 'Prueba otra ubicación o limpia los filtros.'
                  : 'Los productos del catálogo aparecen aquí después de registrar cantidades.'}
              </p>
            </div>
          ) : (
            <div
              className="overflow-x-auto rounded-xl border border-slate-200 bg-white"
              role="region"
              aria-label="Listado de existencias"
              tabIndex={0}
            >
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr className="text-left text-slate-600">
                    <th scope="col" className="px-4 py-3 font-medium">Producto</th>
                    <th scope="col" className="px-4 py-3 font-medium">Control</th>
                    <th scope="col" className="px-4 py-3 font-medium">Ubicación</th>
                    <th scope="col" className="px-4 py-3 font-medium text-right">Cantidad disponible</th>
                    <th scope="col" className="px-4 py-3 font-medium text-right">Precio</th>
                    <th scope="col" className="px-4 py-3 font-medium text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {allRows.map((item) => {
                    const displayName =
                      [item.catalogBrand, item.catalogModel].filter(Boolean).join(' ') ||
                      item.catalogName ||
                      item.catalogSku ||
                      'Producto';

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="px-4 py-3 min-w-[220px]">
                          <div className="font-medium text-slate-900 leading-snug">{displayName}</div>
                          <div className="text-xs text-slate-500 font-mono mt-0.5">
                            {item.catalogSku ? `Código: ${item.catalogSku}` : '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StatusIndicator>{item.controlType ? (item.controlType === 'serial' ? 'Por serie' : 'Por cantidad') : catalogFailures[item.catalogId] ? 'No disponible' : 'Consultando…'}</StatusIndicator>
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          <span>{item.locationName ?? 'Ubicación no disponible'}</span>
                          {item.companyName && (
                            <span className="block text-xs text-slate-500">{item.companyName}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700 tabular-nums">
                          {item.salePrice !== null && item.salePrice !== undefined ? item.salePrice : '—'}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          {item.controlType === 'serial' ? (
                            <button
                              type="button"
                              className={SECONDARY_BUTTON_CLASS}
                              onClick={() => { setUnitsPage(1); setActiveUnitsRow(item); }}
                              aria-haspopup="dialog"
                            >
                              Ver unidades
                            </button>
                          ) : item.controlType === 'quantity' ? (
                            <Can roles={['ADMIN', 'ENCARGADO_ALMACEN']} fallback={<span className="text-xs text-slate-400">—</span>}>
                              <button
                                type="button"
                                className={SECONDARY_BUTTON_CLASS}
                                aria-label={`Editar lote de ${displayName}`}
                                onClick={() => void startEditQuantityRow(item)}
                              >
                                Editar
                              </button>
                            </Can>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Modal de consulta de unidades por serie */}
          {activeUnitsRow && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-labelledby="units-modal-title"
              onKeyDown={(e) => {
                if (e.key === 'Escape') setActiveUnitsRow(null);
              }}
            >
              <div
                className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-xl"
                tabIndex={-1}
              >
                <header className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
                  <div>
                    <h3 id="units-modal-title" className="text-base font-semibold text-slate-900">
                      Unidades disponibles
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {[activeUnitsRow.catalogBrand, activeUnitsRow.catalogModel].filter(Boolean).join(' ') ||
                        activeUnitsRow.catalogName ||
                        'Producto'}
                      {activeUnitsRow.catalogSku ? ` (${activeUnitsRow.catalogSku})` : ''} · {activeUnitsRow.locationName}
                    </p>
                  </div>
                  <button
                    ref={unitsCloseButtonRef}
                    type="button"
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    onClick={() => setActiveUnitsRow(null)}
                    aria-label="Cerrar ventana de unidades"
                  >
                    ✕
                  </button>
                </header>

                <div className="flex-1 overflow-y-auto p-5">
                  <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
                    <span>Total de unidades: <strong className="text-slate-800">{unitsResult?.total ?? 'Consultando…'}</strong></span>
                    <span>Ubicación: <strong className="text-slate-800">{activeUnitsRow.locationName}</strong></span>
                  </div>

                  {unitsError ? <ErrorState error={unitsError} /> : !unitsResult ? <LoadingState message="Cargando unidades…" /> : null}
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                    {(unitsResult?.items ?? []).map((unit, index) => (
                      <li key={unit.id} className="flex items-center justify-between px-3 py-2 text-sm hover:bg-slate-50">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-400 font-mono w-6">{index + 1}.</span>
                          <span className="font-mono font-medium text-slate-800">{unit.serialNumber}</span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-500">
                          {unit.salePrice !== null && unit.salePrice !== undefined && (
                            <span className="tabular-nums">Precio: {unit.salePrice}</span>
                          )}
                          <StatusIndicator tone="success">En stock</StatusIndicator>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex justify-between gap-2 px-5 py-2"><button className={SECONDARY_BUTTON_CLASS} disabled={!unitsResult || unitsPage <= 1} onClick={() => setUnitsPage(page => page - 1)}>Unidades anteriores</button><button className={SECONDARY_BUTTON_CLASS} disabled={!unitsResult || unitsPage * unitsResult.limit >= unitsResult.total} onClick={() => setUnitsPage(page => page + 1)}>Más unidades</button></div>
                <footer className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
                  <button
                    type="button"
                    className={SECONDARY_BUTTON_CLASS}
                    onClick={() => setActiveUnitsRow(null)}
                  >
                    Cerrar
                  </button>
                </footer>
              </div>
            </div>
          )}
          <nav
            aria-label="Paginación de stock"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <p className="text-sm text-slate-600">
              Página {data.page} · {data.total} registros en total{(controlType !== 'ALL' || searchQuery.trim()) ? ` · ${allRows.length} coincidencias${metadataNeededForFilters ? ' comprobadas' : ''} en esta página` : ''}
            </p>
            <div className="flex gap-2">
              <button
                className={SECONDARY_BUTTON_CLASS}
                disabled={data.page <= 1}
                onClick={() => setQuery({ ...query, page: data.page - 1 })}
              >
                Anterior
              </button>
              <button
                className={SECONDARY_BUTTON_CLASS}
                disabled={data.page * data.limit >= data.total}
                onClick={() => setQuery({ ...query, page: data.page + 1 })}
              >
                Siguiente
              </button>
            </div>
          </nav>
        </>
      )}
    </section>
  );
}
