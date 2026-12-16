export type ReceiptType = 'BOLETA' | 'FACTURA' | 'NOTA_VENTA';
export type SaleStatus = 'EMITIDA' | 'ANULADA';
export type CustomerDocType = 'SIN_DOC' | 'DNI' | 'RUC';
export type SunatStatus = 'PENDIENTE_ENVIO' | 'NO_APLICA' | 'ACEPTADO_SIMULADO';
export type PaymentMethod = 'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'MIXTO' | 'YAPE' | 'PLIN';
export type SinglePaymentMethod = Exclude<PaymentMethod, 'MIXTO'>;
export type WarrantyType = 'DEVOLUCION_DINERO' | 'CAMBIO_EQUIPO';
export type WarrantyResolution = 'REINGRESO_STOCK' | 'DE_BAJA';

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
  unitPrice: number;
  subtotal: number;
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
  items: Array<{
    description: string;
    serialNumber: string | null;
    quantity: number;
    unitMeasure: string;
    unitPrice: number;
    subtotal: number;
    isGift: boolean;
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

export interface CreateWarrantyInput {
  type: WarrantyType;
  originalSaleId: string;
  returnedHardwareItemId: string;
  reason: string;
  locationId: string;
  restockSaleItemIds?: string[];
  replacementSale?: CreateSaleInput;
}

export interface WarrantyRecord {
  id: string;
  code: string;
  type: WarrantyType;
  originalSaleId: string;
  originalReceiptNumber: string;
  replacementSaleId: string | null;
  replacementReceiptNumber: string | null;
  returnedHardwareItemId: string;
  returnedSerialNumber: string;
  reason: string;
  refundAmount: number;
  extraChargedAmount: number;
  processedByUserId: string;
  processedByName: string;
  locationId: string;
  locationName: string;
  createdAt: string;
  replacementSale?: SaleDetail | null;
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
