export type ItemStatus = 'EN_STOCK' | 'VENDIDO' | 'EN_GARANTIA' | 'DE_BAJA';
export interface HardwareItem {
  id: string; serialNumber: string; catalogId: string; catalogName?: string; catalogSku?: string;
  color?: string | null; companyId?: string; companyName?: string | null; companyRuc?: string | null;
  locationId: string; locationName?: string; status: ItemStatus;
  costPrice: number | null; salePrice: number | null; isSecondHand?: boolean; createdAt: string; updatedAt: string;
}
export interface SerialValidation { existingSerials: string[]; allValid: boolean }
export interface UpdateHardwareItemInput {
  serialNumber?: string;
  color?: string | null;
  companyId?: string;
  locationId?: string;
  costPrice?: number | null;
  salePrice?: number | null;
  status?: ItemStatus;
}
export interface BarcodeLabel {
  hardwareItemId: string;
  barcodeValue: string;
  title: string;
  specsSummary: string;
  locationName: string;
  price: number | null;
  entryDate?: string;
  color?: string | null;
  companyName?: string | null;
  companyRuc?: string | null;
}
