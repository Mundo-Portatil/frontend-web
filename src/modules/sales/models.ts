export type ReceiptType = 'BOLETA' | 'FACTURA' | 'NOTA_VENTA';
export type SaleStatus = 'EMITIDA' | 'DEVUELTA_PARCIAL' | 'ANULADA';
export type CustomerDocType = 'SIN_DOC' | 'DNI' | 'RUC';
export type SunatStatus = 'PENDIENTE_ENVIO' | 'NO_APLICA' | 'ACEPTADO_SIMULADO';
export type PaymentMethod = 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'MIXTO' | 'YAPE' | 'PLIN';
export type SinglePaymentMethod = Exclude<PaymentMethod, 'MIXTO'>;

export type WarrantyType =
  | 'DEVOLUCION_DINERO'
  | 'CAMBIO_MISMO_MODELO'
  | 'CAMBIO_OTRO_MODELO';

export interface SalesConfig {
  strictSingleCompany: boolean;
}

export type WarrantyItemDisposition = 'EN_GARANTIA' | 'REINGRESO_STOCK';
export type WarrantyResolution = 'REINGRESO_STOCK' | 'DE_BAJA';
export type WarrantyResolutionStatus = 'NO_APLICA' | 'PENDIENTE' | 'REINGRESO_STOCK' | 'DE_BAJA';
export type CreditNoteReasonCode = 'DEVOLUCION_TOTAL' | 'DEVOLUCION_POR_ITEM';
export type PendingWarrantyItemSource = 'WARRANTY_RETURN' | 'DIRECT_INVENTORY';

export const WARRANTY_TYPE_LABELS: Record<WarrantyType, string> = {
  DEVOLUCION_DINERO: 'Devolución de dinero',
  CAMBIO_MISMO_MODELO: 'Cambio por el mismo modelo',
  CAMBIO_OTRO_MODELO: 'Cambio por otro modelo',
};

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  EMITIDA: 'Emitida',
  DEVUELTA_PARCIAL: 'Devuelta parcial',
  ANULADA: 'Anulada',
};

export interface PaymentBreakdownItem {
  method: SinglePaymentMethod;
  amount: number;
}

export interface CreateSaleItemInput {
  isThirdPartyPass?: boolean;
  sourceLocationId?: string;
  hardwareItemId?: string;
  catalogId?: string;
  companyId?: string;
  passOriginStore?: string;
  passBrand?: string;
  passModel?: string;
  serialNumber?: string;
  passAgreedCost?: number;
  quantity?: number;
  unitPrice: number;
  isGift?: boolean;
  referenceUnitValue?: number;
}

export interface CreateSaleInput {
  receiptType: ReceiptType;
  companyId?: string;
  locationId: string;
  sellerUserId: string;
  customerDocType?: CustomerDocType;
  customerDocNumber?: string;
  customerName?: string;
  customerAddress?: string;
  paymentMethod: PaymentMethod;
  paymentBreakdown?: PaymentBreakdownItem[];
  observation?: string;
  isFreeTransfer?: boolean;
  freeTransferLegend?: string;
  referenceSaleId?: string;
  items: CreateSaleItemInput[];
}

export interface SaleItem {
  id: string;
  sourceLocationId: string | null;
  sourceLocationName: string | null;
  itemId: string | null;
  quantityStockId: string | null;
  catalogId: string | null;
  descriptionSnapshot: string;
  serialNumberSnapshot: string | null;
  unitMeasure: string;
  quantity: number;
  returnedQuantity?: number;
  remainingQuantity?: number;
  unitPrice: number;
  subtotal: number;
  referenceUnitValue?: number | null;
  isGift: boolean;
  isThirdPartyPass: boolean;
  passOriginStore: string | null;
  passBrand: string | null;
  passModel: string | null;
  passAgreedCost: number | null;
  passPaid: boolean;
  passPaidAt: string | null;
  passPaidNotes: string | null;
}

export interface SaleLinkedWarranty {
  id: string;
  code: string;
  type: WarrantyType;
  reason: string;
  refundAmount: number;
  extraChargedAmount: number;
  creditNoteId: string | null;
  creditNoteNumber: string | null;
  replacementSaleId: string | null;
  replacementReceiptNumber: string | null;
  freeTransferSaleId: string | null;
  freeTransferReceiptNumber: string | null;
  createdAt: string;
}

export interface SaleLinkedCreditNote {
  id: string;
  creditNoteNumber: string;
  reasonCode: CreditNoteReasonCode;
  sunatReasonCode: '06' | '07';
  reasonDescription: string;
  totalAmount: number;
  createdAt: string;
}

export interface SaleSummary {
  id: string;
  receiptType: ReceiptType;
  series: string;
  correlative: number;
  receiptNumber: string;
  companyId: string;
  companyName: string;
  companyRuc: string;
  locationId: string;
  locationName: string;
  sellerUserId: string;
  sellerName: string;
  registeredByUserId: string;
  registeredByName: string;
  customerDocType: CustomerDocType;
  customerDocNumber: string | null;
  customerName: string;
  customerAddress: string | null;
  paymentCondition: string;
  observation: string | null;
  taxableAmount: number;
  igvAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentBreakdown: PaymentBreakdownItem[] | null;
  status: SaleStatus;
  sunatStatus: SunatStatus;
  sunatHash: string | null;
  isFreeTransfer?: boolean;
  freeTransferLegend?: string | null;
  referenceSaleId?: string | null;
  referenceReceiptNumber?: string | null;
  originalSaleId: string | null;
  voidReason: string | null;
  voidedAt: string | null;
  voidedByUserId: string | null;
  itemsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SaleDetail extends SaleSummary {
  items: SaleItem[];
  warranties?: SaleLinkedWarranty[];
  creditNotes?: SaleLinkedCreditNote[];
}

export interface SaleListQuery {
  search?: string;
  companyId?: string;
  locationId?: string;
  sellerUserId?: string;
  receiptType?: ReceiptType;
  status?: SaleStatus;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface ReceiptResponse {
  saleId: string;
  company: {
    id: string;
    name: string;
    ruc: string;
    address: string;
    phone: string | null;
    receiptTerms: string | null;
  };
  receiptType: ReceiptType;
  receiptTitle: string;
  receiptNumber: string;
  status: SaleStatus;
  issuedAt: string;
  customer: {
    docType: CustomerDocType;
    docNumber: string | null;
    name: string;
    address: string | null;
  };
  paymentCondition: string;
  sellerName: string;
  observation: string | null;
  isFreeTransfer?: boolean;
  freeTransferLegend?: string | null;
  referenceSaleId?: string | null;
  referenceReceiptNumber?: string | null;
  items: Array<{
    description: string;
    serialNumber: string | null;
    quantity: number;
    unitMeasure: string;
    unitPrice: number;
    subtotal: number;
    isGift: boolean;
    referenceUnitValue?: number | null;
  }>;
  taxableAmount: number;
  igvAmount: number;
  totalAmount: number;
  paymentBreakdown: PaymentBreakdownItem[];
  amountInWords: string;
  qrPayload: string;
  consultationUrl: string;
  termsAndConditions: string | null;
}

export interface ThirdPartyPassItem {
  saleItemId: string;
  saleId: string;
  receiptNumber: string;
  saleStatus: SaleStatus;
  saleDate: string;
  companyId: string;
  companyName: string;
  locationId: string;
  locationName: string;
  sellerUserId: string;
  sellerName: string;
  passOriginStore: string;
  passBrand: string;
  passModel: string;
  serialNumber: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  passAgreedCost: number | null;
  passPaid: boolean;
  passPaidAt: string | null;
  passPaidNotes: string | null;
}

export interface ThirdPartyPassQuery {
  paid?: boolean;
  passOriginStore?: string;
  companyId?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface PayThirdPartyPassInput {
  passAgreedCost?: number;
  passPaidNotes?: string;
}

export interface CreateWarrantyItemInput {
  saleItemId: string;
  quantity: number;
  disposition: WarrantyItemDisposition;
  replacementHardwareItemId?: string;
  replacementLocationId?: string;
  replacementCompanyId?: string;
}

export interface CreateWarrantyInput {
  type: WarrantyType;
  originalSaleId: string;
  reason: string;
  locationId: string;
  items: CreateWarrantyItemInput[];
  replacementSale?: CreateSaleInput;
}

export interface WarrantyReturnItemRecord {
  id: string;
  saleItemId: string;
  hardwareItemId: string | null;
  catalogId: string | null;
  catalogBrand: string | null;
  catalogModel: string | null;
  catalogSku: string | null;
  companyId: string | null;
  companyName: string | null;
  descriptionSnapshot: string;
  serialNumberSnapshot: string | null;
  quantity: number;
  unitPriceSnapshot: number;
  isGift: boolean;
  isThirdPartyPass: boolean;
  disposition: WarrantyItemDisposition;
  resolutionStatus: WarrantyResolutionStatus;
  resolvedAt: string | null;
  resolvedByUserId: string | null;
  resolvedByName: string | null;
  resolvedLocationId: string | null;
  resolvedLocationName: string | null;
  resolutionNotes: string | null;
  replacementHardwareItemId: string | null;
  replacementSerialSnapshot: string | null;
  replacementLocationId: string | null;
  replacementLocationName: string | null;
  replacementCompanyId: string | null;
  replacementCompanyName: string | null;
  createdAt: string;
}

export interface CreditNoteSummary {
  id: string;
  series: string;
  correlative: number;
  creditNoteNumber: string;
  companyId: string;
  companyName: string;
  companyRuc: string;
  originalSaleId: string;
  originalReceiptType: ReceiptType;
  originalReceiptNumber: string;
  warrantyId: string | null;
  warrantyCode: string | null;
  reasonCode: CreditNoteReasonCode;
  sunatReasonCode: '06' | '07';
  reasonLabel: string;
  reasonDescription: string;
  taxableAmount: number;
  igvAmount: number;
  totalAmount: number;
  sunatStatus: SunatStatus;
  sunatHash: string | null;
  issuedByUserId: string;
  issuedByName: string;
  createdAt: string;
}

export interface CreditNoteReceipt {
  creditNoteId: string;
  company: {
    id: string;
    name: string;
    ruc: string;
    address: string;
    phone: string | null;
    receiptTerms: string | null;
  };
  documentTitle: string;
  series: string;
  correlative: number;
  creditNoteNumber: string;
  reasonCode: CreditNoteReasonCode;
  sunatReasonCode: '06' | '07';
  reasonLabel: string;
  reasonDescription: string;
  issuedAt: string;
  issuedByName: string;
  warrantyCode: string | null;
  originalSale: {
    id: string;
    receiptType: ReceiptType;
    receiptNumber: string;
    issuedAt: string;
  };
  customer: {
    docType: CustomerDocType;
    docNumber: string | null;
    name: string;
    address: string | null;
  };
  items: Array<{
    description: string;
    serialNumber: string | null;
    quantity: number;
    unitMeasure: string;
    unitPrice: number;
    subtotal: number;
  }>;
  taxableAmount: number;
  igvAmount: number;
  totalAmount: number;
  amountInWords: string;
  qrPayload: string;
  consultationUrl: string;
}

export interface CreditNoteQuery {
  companyId?: string;
  originalSaleId?: string;
  reasonCode?: CreditNoteReasonCode;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface WarrantyRecord {
  id: string;
  code: string;
  type: WarrantyType;
  originalSaleId: string;
  originalReceiptNumber: string;
  replacementSaleId: string | null;
  replacementReceiptNumber: string | null;
  creditNoteId: string | null;
  creditNoteNumber: string | null;
  creditNoteReasonCode: CreditNoteReasonCode | null;
  freeTransferSaleId: string | null;
  freeTransferReceiptNumber: string | null;
  returnedHardwareItemId: string | null;
  returnedSerialNumber: string | null;
  reason: string;
  refundAmount: number;
  extraChargedAmount: number;
  processedByUserId: string;
  processedByName: string;
  locationId: string;
  locationName: string;
  createdAt: string;
  items: WarrantyReturnItemRecord[];
  creditNote?: CreditNoteSummary | null;
  replacementSale?: SaleDetail | null;
  freeTransferSale?: SaleDetail | null;
}

export interface WarrantyActResponse {
  warrantyId: string;
  code: string;
  documentTitle: string;
  type: WarrantyType;
  typeLabel: string;
  issuedAt: string;
  reason: string;
  processedByName: string;
  receptionLocationName: string;
  company: {
    id: string;
    name: string;
    ruc: string;
    address: string;
    phone: string | null;
  };
  customer: {
    docType: CustomerDocType;
    docNumber: string | null;
    name: string;
    address: string | null;
  };
  originalSale: {
    id: string;
    receiptType: ReceiptType;
    receiptNumber: string;
    issuedAt: string;
    totalAmount: number;
  };
  receivedItems: Array<{
    description: string;
    serialNumber: string | null;
    quantity: number;
    unitPrice: number;
    isGift: boolean;
    disposition: WarrantyItemDisposition;
    dispositionLabel: string;
  }>;
  deliveredItems: Array<{
    description: string;
    serialNumber: string | null;
    quantity: number;
    unitPrice: number;
    isGift: boolean;
    referenceUnitValue: number | null;
    sourceLocationName: string | null;
  }>;
  financialSummary: {
    returnedPaidAmount: number;
    replacementTotalAmount: number;
    refundAmount: number;
    extraChargedAmount: number;
  };
  linkedDocuments: {
    creditNoteId: string | null;
    creditNoteNumber: string | null;
    creditNoteReasonCode: CreditNoteReasonCode | null;
    replacementSaleId: string | null;
    replacementReceiptNumber: string | null;
    freeTransferSaleId: string | null;
    freeTransferReceiptNumber: string | null;
  };
}

export interface PendingWarrantyItem {
  source: PendingWarrantyItemSource;
  warrantyReturnItemId: string | null;
  warrantyId: string | null;
  warrantyCode: string | null;
  originalSaleId: string | null;
  originalReceiptNumber: string | null;
  hardwareItemId: string | null;
  serialNumber: string | null;
  catalog: {
    id: string;
    sku: string;
    brand: string;
    model: string;
    isSerialized: boolean;
  } | null;
  location: {
    id: string;
    name: string;
  } | null;
  company: {
    id: string;
    name: string;
    ruc: string;
  } | null;
  description: string;
  quantity: number;
  isGift: boolean;
  resolutionStatus: 'PENDIENTE' | 'REINGRESO_STOCK' | 'DE_BAJA';
  resolvedAt: string | null;
  resolvedByName: string | null;
  resolvedLocation: {
    id: string;
    name: string;
  } | null;
  resolutionNotes: string | null;
  createdAt: string;
}

export interface PendingWarrantyItemsQuery {
  resolutionStatus?: 'PENDIENTE' | 'REINGRESO_STOCK' | 'DE_BAJA';
  locationId?: string;
  companyId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface ResolvedWarrantyItemResult {
  source: PendingWarrantyItemSource;
  warrantyReturnItemId: string | null;
  hardwareItemId: string | null;
  serialNumber: string | null;
  catalogId: string | null;
  companyId: string | null;
  locationId: string | null;
  quantity: number;
  resolution: WarrantyResolution;
  resolutionStatus: 'REINGRESO_STOCK' | 'DE_BAJA';
  hardwareStatus: 'EN_STOCK' | 'DE_BAJA' | null;
  resolvedAt: string;
  notes: string;
}

export interface WarrantyQuery {
  type?: WarrantyType;
  locationId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface ResolveWarrantyItemInput {
  resolution: WarrantyResolution;
  locationId?: string;
  notes: string;
}
