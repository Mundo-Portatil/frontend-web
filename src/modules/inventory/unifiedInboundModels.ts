/** POST /inventory/inbound: receives stock into the selected active location (or central warehouse by default). */
export interface UnifiedInboundItemInput {
  catalogId: string;
  quantity: number;
  hasSerialNumbers: boolean;
  serialNumbers?: string[];
  serialEntries?: { serialNumber: string; color?: string; companyId: string }[];
  companyId?: string;
  purchasePrice?: number;
}
export interface UnifiedInboundInput {
  locationId?: string;
  items: UnifiedInboundItemInput[];
  notes?: string;
}
export interface UnifiedInboundItemResult {
  catalogId: string;
  catalogSku: string;
  catalogBrand: string;
  catalogModel: string;
  quantity: number;
  hasSerialNumbers: boolean;
  serialsCreated: string[];
  totalStockResulting: number;
}
export interface UnifiedInboundResult {
  batchId: string;
  locationId: string;
  locationName: string;
  totalItems: number;
  totalUnits: number;
  results: UnifiedInboundItemResult[];
  createdAt: string;
}
