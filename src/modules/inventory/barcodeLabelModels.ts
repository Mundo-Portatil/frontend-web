/** POST /inventory/barcode-labels/by-model, updated for Fase 1.6 entryDate & optional companyId. */
export interface ModelBarcodeLabelsInput {
  catalogId: string;
  copies: number;
  locationId?: string;
  companyId?: string;
}
export interface ModelBarcodeLabel {
  catalogId: string;
  barcodeValue: string;
  title: string;
  specsSummary: string;
  description?: string | null;
  locationName: string;
  purchasePrice: number | null;
  copyNumber: number;
  totalCopies: number;
  entryDate?: string;
  companyId?: string | null;
  companyName?: string | null;
  companyRuc?: string | null;
}
