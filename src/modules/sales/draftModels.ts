import type {
  CustomerDocType,
  PaymentBreakdownItem,
  PaymentMethod,
  ReceiptType,
} from './models';

export interface SerialSaleLine {
  lineId: string;
  kind: 'serial';
  hardwareItemId: string;
  serialNumber: string;
  label: string;
  sourceLocationId: string;
  sourceLocationName: string;
  companyId: string;
  companyName: string;
  unitPrice: number;
  isGift: boolean;
}

export interface QuantitySaleLine {
  lineId: string;
  kind: 'quantity';
  catalogId: string;
  label: string;
  sourceLocationId: string;
  sourceLocationName: string;
  companyId: string;
  companyName: string;
  quantity: number;
  available: number;
  unitPrice: number;
  isGift: boolean;
}

export interface PassSaleLine {
  lineId: string;
  kind: 'pass';
  passOriginStore: string;
  passBrand: string;
  passModel: string;
  serialNumber: string;
  quantity: number;
  unitPrice: number;
  passAgreedCost: number | null;
  isGift: boolean;
}

export type SaleDraftLine = SerialSaleLine | QuantitySaleLine | PassSaleLine;

export interface SaleDraft {
  receiptType: ReceiptType;
  companyId: string;
  locationId: string;
  sellerUserId: string;
  customerDocType: CustomerDocType;
  customerDocNumber: string;
  customerName: string;
  customerAddress: string;
  paymentMethod: PaymentMethod;
  paymentBreakdown: PaymentBreakdownItem[];
  observation: string;
  lines: SaleDraftLine[];
}

export const emptySaleDraft = (defaults?: Partial<Pick<SaleDraft, 'locationId' | 'sellerUserId'>>): SaleDraft => ({
  receiptType: 'BOLETA',
  companyId: '',
  locationId: defaults?.locationId ?? '',
  sellerUserId: defaults?.sellerUserId ?? '',
  customerDocType: 'SIN_DOC',
  customerDocNumber: '',
  customerName: '',
  customerAddress: '',
  paymentMethod: 'EFECTIVO',
  paymentBreakdown: [{ method: 'EFECTIVO', amount: 0 }],
  observation: '',
  lines: [],
});

export type SaleDraftAction =
  | { type: 'field'; patch: Partial<Omit<SaleDraft, 'lines'>> }
  | { type: 'addLine'; line: SaleDraftLine }
  | { type: 'updateLine'; lineId: string; patch: Partial<Pick<SaleDraftLine, 'unitPrice' | 'isGift'>> & { quantity?: number } }
  | { type: 'removeLine'; lineId: string }
  | { type: 'reset'; defaults?: Partial<Pick<SaleDraft, 'locationId' | 'sellerUserId'>> };

export function saleDraftReducer(state: SaleDraft, action: SaleDraftAction): SaleDraft {
  switch (action.type) {
    case 'field':
      return { ...state, ...action.patch };
    case 'addLine': {
      if (action.line.kind === 'serial') {
        const serialToAdd = action.line;
        const duplicate = state.lines.some(
          (line) => line.kind === 'serial' && line.hardwareItemId === serialToAdd.hardwareItemId,
        );
        if (duplicate) return state;
      }
      if (action.line.kind === 'quantity') {
        const lineToAdd = action.line;
        const existing = state.lines.find(
          (line): line is QuantitySaleLine =>
            line.kind === 'quantity' &&
            line.catalogId === lineToAdd.catalogId &&
            line.sourceLocationId === lineToAdd.sourceLocationId &&
            line.companyId === lineToAdd.companyId &&
            line.isGift === lineToAdd.isGift,
        );
        if (existing) {
          return {
            ...state,
            lines: state.lines.map((line) =>
              line === existing
                ? { ...line, quantity: existing.quantity + lineToAdd.quantity }
                : line,
            ),
          };
        }
      }
      return { ...state, lines: [...state.lines, action.line] };
    }
    case 'updateLine':
      return {
        ...state,
        lines: state.lines.map((line) => {
          if (line.lineId !== action.lineId) return line;
          const nextGift = action.patch.isGift ?? line.isGift;
          const nextPrice = nextGift ? 0 : (action.patch.unitPrice ?? line.unitPrice);
          const nextQty = line.kind === 'serial'
            ? 1
            : (action.patch.quantity ?? line.quantity);
          if (line.kind === 'serial') {
            return { ...line, isGift: nextGift, unitPrice: nextPrice };
          }
          return { ...line, isGift: nextGift, unitPrice: nextPrice, quantity: nextQty };
        }),
      };
    case 'removeLine':
      return { ...state, lines: state.lines.filter((line) => line.lineId !== action.lineId) };
    case 'reset':
      return emptySaleDraft(action.defaults);
  }
}

export function getLineSubtotal(line: SaleDraftLine): number {
  if (line.isGift) return 0;
  const qty = line.kind === 'serial' ? 1 : line.quantity;
  return Number((qty * line.unitPrice).toFixed(2));
}

export function calculateDraftTotal(draft: Pick<SaleDraft, 'lines'>): number {
  const sum = draft.lines.reduce((acc, line) => acc + getLineSubtotal(line), 0);
  return Number(sum.toFixed(2));
}

export function getOwnCompanyIds(lines: SaleDraftLine[]): string[] {
  const ids = new Set<string>();
  for (const line of lines) {
    if (line.kind !== 'pass' && line.companyId) ids.add(line.companyId);
  }
  return Array.from(ids);
}
