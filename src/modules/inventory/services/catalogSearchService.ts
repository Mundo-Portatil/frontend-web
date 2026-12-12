import { asAppError } from '../../../services/api/errors';
import { getLocationStockCount, getTotalStockCount, type CatalogDetail, type CatalogItem, type CatalogPageResult, type CatalogQuery } from '../catalogModels';
import type { HardwareItem } from '../hardwareModels';
import { listCatalog, getCatalogDetail } from './catalogService';
import { scanHardware } from './hardwareItemService';
import { listLocations } from '../../foundation/locations/services/locationService';

export interface CatalogSearchResult {
  result: CatalogPageResult;
  unit?: HardwareItem;
  detail?: CatalogDetail;
  unitError?: string;
}

function enrichModelFromDetail(detail: CatalogDetail, locationId?: string): CatalogItem {
  const centralStock = detail.stockSummary
    .filter((row) => row.locationType === 'ALMACEN_CENTRAL')
    .reduce((sum, row) => sum + getLocationStockCount(detail, row), 0);
  const puestosStock = detail.stockSummary
    .filter((row) => row.locationType === 'PUESTO')
    .reduce((sum, row) => sum + getLocationStockCount(detail, row), 0);
  const totalStock = locationId
    ? (() => {
        const row = detail.stockSummary.find((location) => location.locationId === locationId);
        return row ? getLocationStockCount(detail, row) : 0;
      })()
    : getTotalStockCount(detail);

  return {
    ...detail.item,
    categoryName: detail.item.categoryName ?? detail.categoryName,
    totalStock: detail.item.totalStock ?? totalStock,
    centralStock: detail.item.centralStock ?? centralStock,
    puestosStock: detail.item.puestosStock ?? puestosStock,
  };
}

function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

/** GET /catalog searches each field separately; combine words after fetching a selective token. */
async function listMatchingCatalog(query: CatalogQuery, signal: AbortSignal): Promise<CatalogPageResult> {
  const words = query.search?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (words.length < 2) return listCatalog(query, signal);

  const modelWords = words.slice(1);
  const token = modelWords.reduce((longest, word) => word.length >= longest.length ? word : longest, '');
  const normalizedWords = words.map(normalizeSearch);
  const matches: CatalogItem[] = [];
  let loaded = 0;
  for (let page = 1; ; page += 1) {
    if (signal.aborted) throw new DOMException('Search cancelled', 'AbortError');
    const candidates = await listCatalog({ ...query, search: token, page, limit: 50 }, signal);
    for (const candidate of candidates.items) {
      const searchable = normalizeSearch([candidate.brand, candidate.model, candidate.sku, candidate.processor].filter(Boolean).join(' '));
      if (normalizedWords.every((word) => searchable.includes(word))) matches.push(candidate);
    }
    loaded += candidates.items.length;
    if (loaded >= candidates.total) break;
    if (!candidates.items.length) throw new Error('No se pudo completar la búsqueda. Intenta nuevamente.');
  }
  const page = query.page ?? 1;
  const limit = query.limit ?? 50;
  return { items: matches.slice((page - 1) * limit, page * limit), total: matches.length, page, limit };
}

/** Resolve a series through its catalogId, never by copying the unit into the catalogue. */
export async function searchCatalog(query: CatalogQuery, searchUnits: boolean, signal: AbortSignal): Promise<CatalogSearchResult> {
  if (!searchUnits || !query.search) return { result: await listMatchingCatalog(query, signal) };
  const [catalog, scan] = await Promise.allSettled([
    listMatchingCatalog(query, signal), scanHardware(query.search, signal),
  ]);
  if (signal.aborted) throw new DOMException('Search cancelled', 'AbortError');
  if (scan.status === 'fulfilled') {
    const detail = await getCatalogDetail(scan.value.catalogId, signal);
    const model = enrichModelFromDetail(detail, query.locationId);
    const matches = (!query.categoryId || model.categoryId === query.categoryId)
      && (query.active === undefined || model.active === query.active);
    const page = query.page ?? 1;
    const result = { items: matches && page === 1 ? [model] : [], total: matches ? 1 : 0, page, limit: query.limit ?? 50 };
    if (!matches || page !== 1) return { result };
    let locationName = scan.value.locationName ?? detail.stockSummary.find((location) => location.locationId === scan.value.locationId)?.locationName;
    if (!locationName) {
      try { locationName = (await listLocations(undefined, { signal, timeout: 10_000 })).find((location) => location.id === scan.value.locationId)?.name; }
      catch { /* A missing location label must not hide a valid model or unit. */ }
    }
    return { result, detail, unit: { ...scan.value, catalogName: model.name, catalogSku: model.sku, locationName } };
  }
  if (catalog.status === 'rejected') throw catalog.reason;
  const failure = asAppError(scan.reason);
  return { result: catalog.value, ...(failure.status === 404 ? {} : { unitError: failure.message }) };
}
