export interface CatalogItem {
  id: string;
  sku: string;
  /** Display-only label derived from brand/model; never sent to the backend. */
  name: string;
  brand: string;
  model: string;
  categoryId: string;
  categoryName?: string;
  processor: string | null;
  ramCapacity: string | null;
  storageCapacity: string | null;
  gpu: string | null;
  screenSize: string | null;
  description?: string | null;
  isSerialized: boolean;
  minStockThreshold: number;
  isSecondHand: boolean;
  active: boolean;
  createdAt: string;
  totalStock?: number;
  centralStock?: number;
  puestosStock?: number;
}
export interface CreateCatalogInput {
  brand: string; model: string; categoryId: string;
  processor?: string; ramCapacity?: string; storageCapacity?: string; gpu?: string; screenSize?: string; description?: string;
  isSerialized?: boolean; minStockThreshold?: number; isSecondHand?: boolean; active?: boolean;
}
/** Backend enforces global SKU uniqueness (409) and blocks tracking changes when physical stock exists (400). */
export type UpdateCatalogInput = Partial<CreateCatalogInput>;
export interface CatalogQuery { categoryId?: string; locationId?: string; active?: boolean; search?: string; page?: number; limit?: number }
export interface CatalogPageResult { items: CatalogItem[]; total: number; page: number; limit: number }
export interface CatalogDetail {
  item: CatalogItem;
  categoryName: string;
  stockSummary: { locationId: string; locationName: string; locationType: string; serializedCount: number; quantityCount: number; totalAvailable: number }[];
  totalStockOverall: number;
}

/** Wire DTO in backend refact/inventario deliberately has no name property. */
export type CatalogItemResponse = Omit<CatalogItem, 'name'>;
export type CatalogDetailResponse = Omit<CatalogDetail, 'item'> & { item: CatalogItemResponse };
export type CatalogPageResponse = Omit<CatalogPageResult, 'items'> & { items: CatalogItemResponse[] };

export function getCatalogDisplayName(product: { brand: string; model: string; sku?: string }): string {
  return [product.brand?.trim(), product.model?.trim()].filter(Boolean).join(' ') || product.sku?.trim() || 'Producto';
}

export function formatCatalogRamStorage(product: {
  ramCapacity?: string | null;
  storageCapacity?: string | null;
}): string | null {
  const ram = product.ramCapacity?.trim();
  const storage = product.storageCapacity?.trim();
  const parts = [
    ram ? `RAM ${ram}` : null,
    storage ? `Alm. ${storage}` : null,
  ].filter((value): value is string => Boolean(value));
  return parts.length ? parts.join(' · ') : null;
}

export function formatCatalogExtendedSpecs(product: {
  processor?: string | null;
  ramCapacity?: string | null;
  storageCapacity?: string | null;
  gpu?: string | null;
  screenSize?: string | null;
}): string | null {
  const ram = product.ramCapacity?.trim();
  const storage = product.storageCapacity?.trim();
  const processor = product.processor?.trim();
  const gpu = product.gpu?.trim();
  const screenSize = product.screenSize?.trim();
  const parts = [
    ram ? `RAM ${ram}` : null,
    storage ? `Alm. ${storage}` : null,
    processor ? `Proc. ${processor}` : null,
    gpu ? `Gráf. ${gpu}` : null,
    screenSize ? `Pant. ${screenSize}` : null,
  ].filter((value): value is string => Boolean(value));
  return parts.length ? parts.join(' · ') : null;
}

export function getCatalogPickerLabel(product: {
  name?: string;
  brand?: string;
  model?: string;
  sku?: string;
  processor?: string | null;
  ramCapacity?: string | null;
  storageCapacity?: string | null;
  gpu?: string | null;
  screenSize?: string | null;
}): string {
  const baseName =
    product.name?.trim() ||
    getCatalogDisplayName({ brand: product.brand ?? '', model: product.model ?? '', sku: product.sku });
  const specs = formatCatalogExtendedSpecs(product);
  return specs ? `${baseName} · ${specs}` : baseName;
}

/**
 * Serialized stock is tracked per HardwareItem (`serializedCount`), while
 * non-serialized stock is tracked in QuantityStock (`totalAvailable`).
 */
export function getLocationStockCount(
  detail: CatalogDetail,
  stock: CatalogDetail['stockSummary'][number],
): number {
  return detail.item.isSerialized ? stock.serializedCount : stock.totalAvailable;
}

export type AvailabilityDisplay =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'empty' }
  | { status: 'ready'; quantity: number };

export function getCatalogItemAvailabilityDisplay(item: CatalogItem): AvailabilityDisplay {
  if (typeof item.totalStock !== 'number' || !Number.isFinite(item.totalStock) || item.totalStock < 0) {
    return { status: 'error' };
  }
  return item.totalStock === 0 ? { status: 'empty' } : { status: 'ready', quantity: item.totalStock };
}

export function getTotalStockCount(detail: CatalogDetail): number {
  if (!detail.item.isSerialized || !detail.stockSummary.length) {
    return detail.totalStockOverall;
  }
  return detail.stockSummary.reduce((sum, stock) => sum + stock.serializedCount, 0);
}
