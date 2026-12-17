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
  specsSummary?: string | null;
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
  specsSummary?: string | null;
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
  | { type: 'addLines'; lines: SaleDraftLine[] }
  | { type: 'updateLine'; lineId: string; patch: Partial<Pick<SaleDraftLine, 'unitPrice' | 'isGift'>> & { quantity?: number } }
  | { type: 'removeLine'; lineId: string }
  | { type: 'reset'; defaults?: Partial<Pick<SaleDraft, 'locationId' | 'sellerUserId'>> };

export function getQueuedQuantityTotal(
  lines: readonly SaleDraftLine[],
  catalogId: string,
  sourceLocationId: string,
  companyId: string,
): number {
  return lines.reduce((sum, line) => {
    if (
      line.kind === 'quantity' &&
      line.catalogId === catalogId &&
      line.sourceLocationId === sourceLocationId &&
      line.companyId === companyId
    ) {
      return sum + line.quantity;
    }
    return sum;
  }, 0);
}

function applyAddLine(lines: SaleDraftLine[], newLine: SaleDraftLine): SaleDraftLine[] {
  if (newLine.kind === 'serial') {
    const duplicate = lines.some(
      (line) => line.kind === 'serial' && line.hardwareItemId === newLine.hardwareItemId,
    );
    return duplicate ? lines : [...lines, newLine];
  }

  if (newLine.kind === 'quantity') {
    if (!Number.isInteger(newLine.quantity) || newLine.quantity < 1) {
      return lines;
    }
    const queuedTotal = getQueuedQuantityTotal(
      lines,
      newLine.catalogId,
      newLine.sourceLocationId,
      newLine.companyId,
    );
    if (queuedTotal + newLine.quantity > newLine.available) {
      return lines;
    }

    const existing = lines.find(
      (line): line is QuantitySaleLine =>
        line.kind === 'quantity' &&
        line.catalogId === newLine.catalogId &&
        line.sourceLocationId === newLine.sourceLocationId &&
        line.companyId === newLine.companyId &&
        line.isGift === newLine.isGift,
    );

    if (existing) {
      return lines.map((line) =>
        line === existing
          ? {
              ...line,
              quantity: existing.quantity + newLine.quantity,
              available: Math.min(existing.available, newLine.available),
            }
          : line,
      );
    }
  }

  return [...lines, newLine];
}

export function saleDraftReducer(state: SaleDraft, action: SaleDraftAction): SaleDraft {
  switch (action.type) {
    case 'field':
      return { ...state, ...action.patch };
    case 'addLine': {
      const nextLines = applyAddLine(state.lines, action.line);
      const inferredCompanyId =
        state.companyId ||
        (action.line.kind !== 'pass' && action.line.companyId ? action.line.companyId : '');
      return { ...state, companyId: inferredCompanyId, lines: nextLines };
    }
    case 'addLines': {
      let nextLines = state.lines;
      let inferredCompanyId = state.companyId;
      for (const line of action.lines) {
        nextLines = applyAddLine(nextLines, line);
        if (!inferredCompanyId && line.kind !== 'pass' && line.companyId) {
          inferredCompanyId = line.companyId;
        }
      }
      return { ...state, companyId: inferredCompanyId, lines: nextLines };
    }
    case 'updateLine':
      return {
        ...state,
        lines: state.lines.map((line) => {
          if (line.lineId !== action.lineId) return line;
          const nextGift = action.patch.isGift ?? line.isGift;
          const nextPrice = nextGift ? 0 : (action.patch.unitPrice ?? line.unitPrice);
          if (line.kind === 'serial') {
            return { ...line, isGift: nextGift, unitPrice: nextPrice };
          }
          const requestedQty = action.patch.quantity ?? line.quantity;
          if (line.kind === 'quantity' && action.patch.quantity !== undefined) {
            const otherQueued =
              getQueuedQuantityTotal(
                state.lines,
                line.catalogId,
                line.sourceLocationId,
                line.companyId,
              ) - line.quantity;
            const cappedQty = Math.min(requestedQty, Math.max(1, line.available - otherQueued));
            return { ...line, isGift: nextGift, unitPrice: nextPrice, quantity: cappedQty };
          }
          return { ...line, isGift: nextGift, unitPrice: nextPrice, quantity: requestedQty };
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
