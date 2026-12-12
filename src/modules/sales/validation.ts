import { calculateDraftTotal, getOwnCompanyIds, type SaleDraft } from './draftModels';
import type {
  CreateSaleInput,
  CreateSaleItemInput,
  CustomerDocType,
  PaymentMethod,
  ReceiptType,
  SaleDetail,
  SinglePaymentMethod,
} from './models';

export const RECEIPT_TYPE_LABELS: Record<ReceiptType, string> = {
  BOLETA: 'Boleta de Venta',
  FACTURA: 'Factura Electrónica',
  NOTA_VENTA: 'Nota de Venta',
};

export const CUSTOMER_DOC_LABELS: Record<CustomerDocType, string> = {
  SIN_DOC: 'Sin documento',
  DNI: 'DNI',
  RUC: 'RUC',
};

export const SINGLE_PAYMENT_LABELS: Record<SinglePaymentMethod, string> = {
  EFECTIVO: 'Efectivo',
  TARJETA: 'Tarjeta',
  TRANSFERENCIA: 'Transferencia',
  YAPE: 'Yape',
  PLIN: 'Plin',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  ...SINGLE_PAYMENT_LABELS,
  MIXTO: 'Pago mixto',
};

export function validateSaleDraft(draft: SaleDraft): string | null {
  if (!draft.locationId) return 'Selecciona la sede donde se realiza la venta.';
  if (!draft.sellerUserId) return 'Selecciona el vendedor responsable de la venta.';
  if (!draft.customerName.trim()) return 'Ingresa el nombre o razón social del cliente.';

  const docNumber = draft.customerDocNumber.trim();
  if (draft.receiptType === 'FACTURA') {
    if (draft.customerDocType !== 'RUC' || !/^\d{11}$/.test(docNumber)) {
      return 'Una factura requiere tipo de documento RUC de 11 dígitos numéricos.';
    }
  } else if (draft.customerDocType === 'DNI' && !/^\d{8}$/.test(docNumber)) {
    return 'El DNI debe tener exactamente 8 dígitos numéricos.';
  } else if (draft.customerDocType === 'RUC' && !/^\d{11}$/.test(docNumber)) {
    return 'El RUC debe tener exactamente 11 dígitos numéricos.';
  }

  if (!draft.lines.length) return 'Agrega al menos un producto o pase de terceros a la venta.';

  const ownCompanies = getOwnCompanyIds(draft.lines);
  if (ownCompanies.length > 1) {
    return 'No se pueden mezclar productos propios de distintas empresas en un mismo comprobante. Genera comprobantes separados por empresa.';
  }

  const hasOwnLines = draft.lines.some((line) => line.kind !== 'pass');
  if (!hasOwnLines && !draft.companyId) {
    return 'Selecciona la empresa emisora para una venta compuesta solo por pases de terceros.';
  }

  for (const line of draft.lines) {
    if (line.kind !== 'pass' && !line.sourceLocationId) {
      return `Selecciona la sede de origen para ${line.label}.`;
    }
    if (line.kind === 'quantity') {
      if (!Number.isInteger(line.quantity) || line.quantity <= 0 || line.quantity > line.available) {
        return `Revisa la cantidad disponible para ${line.label}.`;
      }
    }
    if (line.kind === 'pass') {
      if (!line.passOriginStore.trim() || !line.passBrand.trim() || !line.passModel.trim()) {
        return 'Completa tienda de origen, marca y modelo en los productos por pase.';
      }
      if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
        return 'La cantidad del producto por pase debe ser un entero positivo.';
      }
      if (line.passAgreedCost !== null && (!Number.isFinite(line.passAgreedCost) || line.passAgreedCost < 0)) {
        return 'El costo acordado del pase debe ser mayor o igual a cero.';
      }
    }
    if (line.isGift && line.unitPrice !== 0) {
      return 'Los ítems marcados como regalo deben tener precio 0.';
    }
    if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0) {
      return 'El precio unitario debe ser mayor o igual a cero.';
    }
  }

  const accumulatedQty = new Map<string, { label: string; sum: number; available: number }>();
  for (const line of draft.lines) {
    if (line.kind !== 'quantity') continue;
    const key = `${line.catalogId}:${line.sourceLocationId}:${line.companyId}`;
    const current = accumulatedQty.get(key);
    const nextSum = (current?.sum ?? 0) + line.quantity;
    const minAvailable = current ? Math.min(current.available, line.available) : line.available;
    accumulatedQty.set(key, { label: line.label, sum: nextSum, available: minAvailable });
    if (nextSum > minAvailable) {
      return `La cantidad total acumulada para ${line.label} (${nextSum}) excede el stock disponible (${minAvailable}).`;
    }
  }

  const total = calculateDraftTotal(draft);
  if (draft.paymentMethod === 'MIXTO') {
    if (!draft.paymentBreakdown.length) {
      return 'Agrega al menos un método en el desglose de pago mixto.';
    }
    for (const part of draft.paymentBreakdown) {
      if (!Number.isFinite(part.amount) || part.amount <= 0) {
        return 'Cada monto del pago mixto debe ser mayor a cero.';
      }
    }
    const breakdownSum = draft.paymentBreakdown.reduce((sum, part) => sum + part.amount, 0);
    if (Math.abs(breakdownSum - total) > 0.01) {
      return `La suma del pago mixto (S/ ${breakdownSum.toFixed(2)}) debe coincidir con el total (S/ ${total.toFixed(2)}).`;
    }
  }

  return null;
}

export function toCreateSaleInput(draft: SaleDraft): CreateSaleInput {
  const error = validateSaleDraft(draft);
  if (error) throw new Error(error);

  const hasOwnLines = draft.lines.some((line) => line.kind !== 'pass');
  const items: CreateSaleItemInput[] = draft.lines.map((line) => {
    if (line.kind === 'serial') {
      return {
        isThirdPartyPass: false,
        sourceLocationId: line.sourceLocationId,
        hardwareItemId: line.hardwareItemId,
        quantity: 1,
        unitPrice: line.isGift ? 0 : line.unitPrice,
        isGift: line.isGift,
      };
    }
    if (line.kind === 'quantity') {
      return {
        isThirdPartyPass: false,
        sourceLocationId: line.sourceLocationId,
        catalogId: line.catalogId,
        companyId: line.companyId,
        quantity: line.quantity,
        unitPrice: line.isGift ? 0 : line.unitPrice,
        isGift: line.isGift,
      };
    }
    return {
      isThirdPartyPass: true,
      passOriginStore: line.passOriginStore.trim(),
      passBrand: line.passBrand.trim(),
      passModel: line.passModel.trim(),
      ...(line.serialNumber.trim() ? { serialNumber: line.serialNumber.trim().toUpperCase() } : {}),
      quantity: line.quantity,
      unitPrice: line.isGift ? 0 : line.unitPrice,
      ...(line.passAgreedCost !== null ? { passAgreedCost: line.passAgreedCost } : {}),
      isGift: line.isGift,
    };
  });

  const docNumber = draft.customerDocNumber.trim();
  const address = draft.customerAddress.trim();
  const observation = draft.observation.trim();

  return {
    receiptType: draft.receiptType,
    ...(!hasOwnLines && draft.companyId ? { companyId: draft.companyId } : {}),
    locationId: draft.locationId,
    sellerUserId: draft.sellerUserId,
    customerDocType: draft.customerDocType,
    ...(draft.customerDocType !== 'SIN_DOC' && docNumber ? { customerDocNumber: docNumber } : {}),
    customerName: draft.customerName.trim(),
    ...(address ? { customerAddress: address } : {}),
    paymentMethod: draft.paymentMethod,
    ...(draft.paymentMethod === 'MIXTO' ? { paymentBreakdown: draft.paymentBreakdown } : {}),
    ...(observation ? { observation } : {}),
    items,
  };
}

export function matchesSaleResponse(result: SaleDetail, input: CreateSaleInput): boolean {
  return Boolean(
    result &&
      result.id &&
      result.receiptNumber &&
      result.receiptType === input.receiptType &&
      result.locationId === input.locationId &&
      Array.isArray(result.items) &&
      result.items.length === input.items.length,
  );
}
