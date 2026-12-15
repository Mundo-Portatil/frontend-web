import type { CatalogItem, HardwareItem } from '../inventory';
export interface QuantityLine { catalog: CatalogItem; companyId: string; companyName: string; companyRuc?: string; quantity: number; available: number | null }
export const quantityLineKey = (catalogId: string, companyId: string) => `${catalogId}:${companyId}`;
export interface TransferDraft {
  fromLocationId: string; toLocationId: string; serials: HardwareItem[];
  quantities: QuantityLine[]; notes: string;
}
export const emptyTransferDraft = (): TransferDraft => ({ fromLocationId: '', toLocationId: '', serials: [], quantities: [], notes: '' });
export type DraftAction =
  | { type: 'route'; fromLocationId: string; toLocationId: string }
  | { type: 'serial'; item: HardwareItem }
  | { type: 'quantity'; line: QuantityLine }
  | { type: 'editQuantity'; catalogId: string; companyId: string; quantity: number }
  | { type: 'remove'; id: string; companyId?: string }
  | { type: 'notes'; value: string }
  | { type: 'availability'; values: Record<string, number | null> }
  | { type: 'reset' };
export function transferDraftReducer(state: TransferDraft, action: DraftAction): TransferDraft {
  switch (action.type) {
    case 'route': return { ...emptyTransferDraft(), fromLocationId: action.fromLocationId, toLocationId: action.toLocationId };
    case 'serial': return state.serials.some(item => item.id === action.item.id) ? state : { ...state, serials: [...state.serials, action.item] };
    case 'quantity': {
      if (action.line.catalog.isSerialized) return state;
      const existing = state.quantities.find(line => line.catalog.id === action.line.catalog.id && line.companyId === action.line.companyId);
      return { ...state, quantities: existing ? state.quantities.map(line => line === existing ? { ...action.line, quantity: line.quantity + action.line.quantity } : line) : [...state.quantities, action.line] };
    }
    case 'editQuantity': return { ...state, quantities: state.quantities.map(line => line.catalog.id === action.catalogId && line.companyId === action.companyId ? { ...line, quantity: action.quantity } : line) };
    case 'remove': return { ...state, serials: state.serials.filter(item => item.id !== action.id), quantities: state.quantities.filter(line => line.catalog.id !== action.id || line.companyId !== action.companyId) };
    case 'availability': return { ...state, quantities: state.quantities.map(line => ({ ...line, available: action.values[quantityLineKey(line.catalog.id, line.companyId)] ?? null })) };
    case 'notes': return { ...state, notes: action.value };
    case 'reset': return emptyTransferDraft();
  }
}
