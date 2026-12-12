import { describe, expect, it } from 'vitest';
import { emptySaleDraft, saleDraftReducer, type SaleDraft, type SaleDraftLine } from './draftModels';
import { canManagePasses, canManageWarranties, canRegisterSale, canViewSales } from './permissions';
import { toCreateSaleInput, validateSaleDraft } from './validation';

const serialLine: SaleDraftLine = {
  lineId: 'l1',
  kind: 'serial',
  hardwareItemId: 'hw-1',
  serialNumber: 'SN-1',
  label: 'Lenovo LOQ',
  sourceLocationId: 'central',
  sourceLocationName: 'Almacén Central',
  companyId: 'comp-1',
  companyName: 'Mundo Portátil S.A.C.',
  unitPrice: 2500,
  isGift: false,
};

const qtyGiftLine: SaleDraftLine = {
  lineId: 'l2',
  kind: 'quantity',
  catalogId: 'cat-mouse',
  label: 'Mouse Logitech',
  sourceLocationId: 'puesto-1',
  sourceLocationName: 'Puesto 102',
  companyId: 'comp-1',
  companyName: 'Mundo Portátil S.A.C.',
  quantity: 1,
  available: 4,
  unitPrice: 0,
  isGift: true,
};

function baseDraft(overrides: Partial<SaleDraft> = {}): SaleDraft {
  return {
    ...emptySaleDraft({ locationId: 'puesto-1', sellerUserId: 'seller-1' }),
    customerName: 'Cliente Demo',
    lines: [serialLine, qtyGiftLine],
    ...overrides,
  };
}

describe('sales permissions and validation', () => {
  it('restricts POS sale registration strictly to ENCARGADO_ALMACEN', () => {
    expect(canRegisterSale('ENCARGADO_ALMACEN')).toBe(true);
    expect(canRegisterSale('ADMIN')).toBe(false);
    expect(canRegisterSale('VENDEDOR')).toBe(false);
    expect(canRegisterSale('TECNICO')).toBe(false);

    expect(canManagePasses('ADMIN')).toBe(true);
    expect(canManageWarranties('ENCARGADO_ALMACEN')).toBe(true);
    expect(canViewSales('VENDEDOR')).toBe(true);
    expect(canViewSales('TECNICO')).toBe(true);
  });

  it('rejects mixing own items from different companies and requires companyId for pass-only sales', () => {
    const mixed = baseDraft({
      lines: [serialLine, { ...qtyGiftLine, companyId: 'comp-2', companyName: 'Otra S.A.C.' }],
    });
    expect(validateSaleDraft(mixed)).toMatch(/distintas empresas/);

    const passLine: SaleDraftLine = {
      lineId: 'p1',
      kind: 'pass',
      passOriginStore: 'Puesto 115',
      passBrand: 'HP',
      passModel: '15s',
      serialNumber: 'sn-pass',
      quantity: 1,
      unitPrice: 1200,
      passAgreedCost: 1000,
      isGift: false,
    };
    expect(validateSaleDraft(baseDraft({ lines: [passLine], companyId: '' }))).toMatch(/empresa emisora/);
    expect(validateSaleDraft(baseDraft({ lines: [passLine], companyId: 'comp-1' }))).toBeNull();
  });

  it('enforces RUC 11 digits for FACTURA and mixed payment sum matching total', () => {
    expect(validateSaleDraft(baseDraft({ receiptType: 'FACTURA', customerDocType: 'DNI', customerDocNumber: '12345678' }))).toMatch(/RUC/);
    expect(validateSaleDraft(baseDraft({ receiptType: 'FACTURA', customerDocType: 'RUC', customerDocNumber: '20601234567' }))).toBeNull();

    const badMixed = baseDraft({
      paymentMethod: 'MIXTO',
      paymentBreakdown: [{ method: 'EFECTIVO', amount: 2000 }, { method: 'YAPE', amount: 400 }],
    });
    expect(validateSaleDraft(badMixed)).toMatch(/coincidir con el total/);

    const okMixed = baseDraft({
      paymentMethod: 'MIXTO',
      paymentBreakdown: [{ method: 'EFECTIVO', amount: 2000 }, { method: 'YAPE', amount: 500 }],
    });
    expect(validateSaleDraft(okMixed)).toBeNull();
  });

  it('maps lines cleanly and forces unitPrice to 0 when marked as gift', () => {
    let draft = baseDraft();
    draft = saleDraftReducer(draft, { type: 'updateLine', lineId: 'l1', patch: { isGift: true } });
    expect(draft.lines[0].unitPrice).toBe(0);
    draft = saleDraftReducer(draft, { type: 'updateLine', lineId: 'l1', patch: { isGift: false, unitPrice: 2400 } });

    const payload = toCreateSaleInput(draft);
    expect(payload).toEqual({
      receiptType: 'BOLETA',
      locationId: 'puesto-1',
      sellerUserId: 'seller-1',
      customerDocType: 'SIN_DOC',
      customerName: 'Cliente Demo',
      paymentMethod: 'EFECTIVO',
      items: [
        { isThirdPartyPass: false, sourceLocationId: 'central', hardwareItemId: 'hw-1', quantity: 1, unitPrice: 2400, isGift: false },
        { isThirdPartyPass: false, sourceLocationId: 'puesto-1', catalogId: 'cat-mouse', companyId: 'comp-1', quantity: 1, unitPrice: 0, isGift: true },
      ],
    });
  });

  it('accumulates identical gift quantity lines in addLines and guards total available stock', () => {
    let draft = baseDraft({ lines: [{ ...qtyGiftLine, quantity: 2, available: 4 }] });

    // Adding 1 more gift unit of the same (catalogId, sourceLocationId, companyId, isGift: true) merges to 3
    draft = saleDraftReducer(draft, {
      type: 'addLines',
      lines: [{ ...qtyGiftLine, lineId: 'l-new', quantity: 1, available: 4 }],
    });
    expect(draft.lines).toHaveLength(1);
    expect(draft.lines[0].kind === 'quantity' && draft.lines[0].quantity).toBe(3);

    // Adding 2 more would reach 5 > available 4, so reducer prevents exceeding stock
    draft = saleDraftReducer(draft, {
      type: 'addLines',
      lines: [{ ...qtyGiftLine, lineId: 'l-overflow', quantity: 2, available: 4 }],
    });
    expect(draft.lines[0].kind === 'quantity' && draft.lines[0].quantity).toBe(3);

    // Paid + gift lines exceeding total available are rejected by validateSaleDraft
    const paidLine: SaleDraftLine = {
      ...qtyGiftLine,
      lineId: 'l-paid',
      quantity: 2,
      unitPrice: 50,
      isGift: false,
    };
    expect(validateSaleDraft(baseDraft({ lines: [draft.lines[0], paidLine] }))).toMatch(/excede el stock disponible/);
  });
});
