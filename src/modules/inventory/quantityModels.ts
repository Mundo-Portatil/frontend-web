export interface QuantityStock {
  id: string;
  catalogId: string;
  /** Legacy presentation field; current API provides brand/model separately. */
  catalogName?: string;
  catalogBrand?: string;
  catalogModel?: string;
  catalogSku?: string;
  catalogProcessor?: string | null;
  catalogRamCapacity?: string | null;
  catalogStorageCapacity?: string | null;
  catalogGpu?: string | null;
  catalogScreenSize?: string | null;
  isSerialized?: boolean;
  companyId?: string;
  companyName?: string;
  companyRuc?: string;
  locationId: string;
  locationName?: string;
  quantity: number;
  purchasePrice: number | null;
  minStockThreshold?: number;
  isLowStock?: boolean;
  createdAt?: string;
  lastInboundAt?: string;
  updatedAt: string;
}
export interface QuantityStockPageResult { items: QuantityStock[]; total: number; page: number; limit: number }
export interface QuantityStockQuery { locationId?: string; companyId?: string; categoryId?: string; catalogItemId?: string; lowStock?: boolean; page?: number; limit?: number }
export interface InboundQuantityStockInput { catalogId: string; locationId: string; companyId: string; quantity: number; purchasePrice?: number }
export interface AdjustQuantityStockInput { catalogId: string; locationId: string; companyId: string; newQuantity: number; reason: string }
export interface UpdateQuantityStockInput { companyId?: string; purchasePrice?: number | null }
