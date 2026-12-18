import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { StatusIndicator } from '../../../components/status/StatusIndicator';
import { asAppError } from '../../../services/api/errors';
import {
  LABEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  TEXT_INPUT_CLASS,
} from '../../../utils/formStyles';
import type { Company } from '../../foundation/companies/models';
import * as companyService from '../../foundation/companies/services/companyService';
import type { Location } from '../../foundation/locations/models';
import {
  CatalogProductPicker,
  getAvailableSerials,
  listQuantityStock,
  lookupHardware,
  scanHardware,
  type AvailableSerialItem,
  type CatalogItem,
  type HardwareItem,
  type QuantityStock,
} from '../../inventory';
import { fetchSalesConfigSafe } from '../hooks/useSaleResources';
import {
  WARRANTY_TYPE_LABELS,
  type CreateSaleItemInput,
  type CreateWarrantyItemInput,
  type PaymentBreakdownItem,
  type PaymentMethod,
  type ReceiptType,
  type SaleDetail,
  type SaleItem,
  type WarrantyItemDisposition,
  type WarrantyRecord,
  type WarrantyType,
} from '../models';
import { getSaleDetail, listSales } from '../services/salesService';
import { createWarranty } from '../services/warrantyService';
import { RECEIPT_TYPE_LABELS } from '../validation';
import { SalePaymentPanel } from './SalePaymentPanel';

interface OtherModelReplacementState {
  mode: 'serial' | 'quantity';
  serialDraft: string;
  serialUnit: HardwareItem | null;
  qtyCatalog: CatalogItem | null;
  qtyLocationId: string;
  userPickedQtyLoc: boolean;
  qtyCompanyId: string;
  qtyCount: string;
  unitPrice: string;
}

interface SelectedLineState {
  quantity: number;
  disposition: WarrantyItemDisposition;
  replacementHardwareItemId: string;
  replacementSerialLabel: string;
  replacementLocationId: string;
  userPickedSameLoc: boolean;
  replacementCompanyId: string;
  serialScanDraft: string;
  otherRep: OtherModelReplacementState;
}

function createEmptyOtherRep(defaultLocationId: string): OtherModelReplacementState {
  return {
    mode: 'serial',
    serialDraft: '',
    serialUnit: null,
    qtyCatalog: null,
    qtyLocationId: defaultLocationId,
    userPickedQtyLoc: false,
    qtyCompanyId: '',
    qtyCount: '1',
    unitPrice: '',
  };
}

function getItemRemaining(item: SaleItem): number {
  const returned = item.returnedQuantity ?? 0;
  return item.remainingQuantity ?? Math.max(0, item.quantity - returned);
}

async function fetchActiveCompaniesSafe(): Promise<Company[]> {
  try {
    if (typeof companyService.listCompanies === 'function') {
      const list = await companyService.listCompanies({ active: true });
      if (Array.isArray(list)) {
        return list.filter((c) => c.active);
      }
    }
  } catch {
    // Fallback to sale's company if companyService is not mocked in isolated unit tests
  }
  return [];
}

function InlineFieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      data-warranty-error="true"
      className="mt-1 text-xs font-medium text-red-700"
    >
      {message}
    </p>
  );
}

export function WarrantyCreatePanel({
  locations,
  defaultLocationId,
  onCancel,
  onCreated,
}: {
  locations: Location[];
  defaultLocationId: string;
  onCancel: () => void;
  onCreated: (record: WarrantyRecord) => void;
}) {
  const panelRef = useRef<HTMLElement | null>(null);
  const fallbackLocationId = defaultLocationId || (locations[0]?.id ?? '');

  const [strictSingleCompany, setStrictSingleCompany] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);

  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [sale, setSale] = useState<SaleDetail | null>(null);

  const [type, setType] = useState<WarrantyType>('DEVOLUCION_DINERO');
  const [locationIdState, setLocationId] = useState(fallbackLocationId);
  const locationId = locationIdState || fallbackLocationId;
  const [reason, setReason] = useState('');

  const [selectedMap, setSelectedMap] = useState<Record<string, SelectedLineState>>({});
  const [sameModelSerialsMap, setSameModelSerialsMap] = useState<
    Record<string, AvailableSerialItem[]>
  >({});
  const [catalogQtyStocksMap, setCatalogQtyStocksMap] = useState<
    Record<string, QuantityStock[]>
  >({});
  const [validatingSameLineId, setValidatingSameLineId] = useState<string | null>(null);
  const [validatingOtherLineId, setValidatingOtherLineId] = useState<string | null>(null);

  // Datos compartidos del nuevo comprobante para CAMBIO_OTRO_MODELO
  const [repBillingCompanyIdState, setRepBillingCompanyId] = useState('');
  const [repReceiptType, setRepReceiptType] = useState<ReceiptType>('BOLETA');
  const [repPaymentMethod, setRepPaymentMethod] = useState<PaymentMethod>('EFECTIVO');
  const [repPaymentBreakdown, setRepPaymentBreakdown] = useState<PaymentBreakdownItem[]>(
    [],
  );

  const [busy, setBusy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitServerError, setSubmitServerError] = useState('');

  const saleSearchLockRef = useRef(false);
  const sameModelLookupLockRef = useRef(false);
  const otherSerialLookupLockRef = useRef(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchSalesConfigSafe(), fetchActiveCompaniesSafe()]).then(
      ([cfg, comps]) => {
        if (!active) return;
        setStrictSingleCompany(Boolean(cfg.strictSingleCompany));
        setCompanies(comps);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  function clearErrorKeys(...keys: string[]) {
    setSubmitServerError('');
    setFieldErrors((curr) => {
      let changed = false;
      const next = { ...curr };
      for (const k of keys) {
        if (k in next) {
          delete next[k];
          changed = true;
        }
      }
      return changed ? next : curr;
    });
  }

  function clearItemErrors(saleItemId: string) {
    setSubmitServerError('');
    setFieldErrors((curr) => {
      let changed = false;
      const next = { ...curr };
      for (const key of Object.keys(next)) {
        if (key === 'items' || key.endsWith(`:${saleItemId}`)) {
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : curr;
    });
  }

  function scrollToFirstError(errorsObj: Record<string, string>) {
    const keys = Object.keys(errorsObj);
    if (!keys.length) return;
    const root = panelRef.current ?? document;
    const candidates = root.querySelectorAll<HTMLElement>('[data-error-key]');
    for (const el of candidates) {
      const key = el.dataset.errorKey;
      if (key && errorsObj[key]) {
        el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
        const focusable = el.matches('input, select, textarea')
          ? el
          : el.querySelector<HTMLElement>('input, select, textarea');
        focusable?.focus?.({ preventScroll: true });
        return;
      }
    }
  }

  function applyFieldErrors(errorsObj: Record<string, string>) {
    setFieldErrors(errorsObj);
    setSubmitServerError('');
    setTimeout(() => scrollToFirstError(errorsObj), 0);
  }

  // Cargar series disponibles del mismo modelo cuando se usa CAMBIO_MISMO_MODELO
  useEffect(() => {
    if (!sale || type !== 'CAMBIO_MISMO_MODELO') return;
    const serializedSelected = sale.items.filter(
      (item) => selectedMap[item.id] && item.itemId && item.catalogId,
    );
    for (const item of serializedSelected) {
      const catId = item.catalogId!;
      if (sameModelSerialsMap[catId]) continue;
      void getAvailableSerials(catId)
        .then((serials) => {
          setSameModelSerialsMap((curr) => ({ ...curr, [catId]: serials }));
        })
        .catch(() => undefined);
    }
  }, [sale, sameModelSerialsMap, selectedMap, type]);

  // Cargar stock cuantitativo por ubicación/empresa para los catálogos activos (CAMBIO_MISMO_MODELO y CAMBIO_OTRO_MODELO)
  useEffect(() => {
    if (!sale) return;
    const catalogIdsToFetch = new Set<string>();

    if (type === 'CAMBIO_MISMO_MODELO') {
      for (const item of sale.items) {
        if (selectedMap[item.id] && !item.itemId && item.catalogId) {
          catalogIdsToFetch.add(item.catalogId);
        }
      }
    } else if (type === 'CAMBIO_OTRO_MODELO') {
      for (const item of sale.items) {
        const sel = selectedMap[item.id];
        if (
          sel &&
          !item.isGift &&
          sel.otherRep.mode === 'quantity' &&
          sel.otherRep.qtyCatalog?.id
        ) {
          catalogIdsToFetch.add(sel.otherRep.qtyCatalog.id);
        }
      }
    }

    for (const catId of catalogIdsToFetch) {
      if (catalogQtyStocksMap[catId]) continue;
      void listQuantityStock({ catalogItemId: catId, page: 1, limit: 100 })
        .then((res) => {
          const rows = res.items.filter(
            (r) =>
              (!r.catalogId || r.catalogId === catId) &&
              Boolean(r.locationId) &&
              Boolean(r.companyId) &&
              r.quantity > 0,
          );
          setCatalogQtyStocksMap((curr) => ({ ...curr, [catId]: rows }));
        })
        .catch(() => {
          setCatalogQtyStocksMap((curr) => ({ ...curr, [catId]: [] }));
        });
    }
  }, [catalogQtyStocksMap, sale, selectedMap, type]);

  const availableSaleItems = useMemo(
    () => (sale?.items ?? []).filter((item) => getItemRemaining(item) > 0),
    [sale],
  );

  const billingCompanies = useMemo<
    Array<{ id: string; name: string; ruc: string }>
  >(() => {
    const map = new Map<string, { id: string; name: string; ruc: string }>();
    if (sale) {
      map.set(sale.companyId, {
        id: sale.companyId,
        name: sale.companyName,
        ruc: sale.companyRuc,
      });
    }
    for (const comp of companies) {
      map.set(comp.id, { id: comp.id, name: comp.name, ruc: comp.ruc });
    }
    return Array.from(map.values());
  }, [companies, sale]);

  function getFilteredQtyRowsForCatalog(
    catalogId: string | null | undefined,
    companyFilterId?: string,
  ): QuantityStock[] {
    if (!catalogId) return [];
    const rows = catalogQtyStocksMap[catalogId] ?? [];
    return rows.filter(
      (r) => !companyFilterId || r.companyId === companyFilterId,
    );
  }

  function resolveEffectiveQtySelection(
    catalogId: string | null | undefined,
    requestedQty: number,
    preferredLocId: string,
    userPickedLoc: boolean,
    preferredCompId: string,
    companyFilterId?: string,
  ): {
    effectiveLocationId: string;
    effectiveCompanyId: string;
    availByLocation: Record<string, number>;
    batchesInLocation: QuantityStock[];
    selectedBatch: QuantityStock | undefined;
  } {
    const rows = getFilteredQtyRowsForCatalog(catalogId, companyFilterId);
    const availByLocation: Record<string, number> = {};
    for (const loc of locations) {
      availByLocation[loc.id] = rows
        .filter((r) => r.locationId === loc.id)
        .reduce((sum, r) => sum + r.quantity, 0);
    }

    let effectiveLocationId = preferredLocId || locationId || (locations[0]?.id ?? '');
    const loaded = Boolean(catalogId && catalogQtyStocksMap[catalogId] !== undefined);
    if (loaded && !userPickedLoc) {
      const currentAvail = availByLocation[effectiveLocationId] ?? 0;
      if (currentAvail < requestedQty) {
        const sufficientLoc = locations.find(
          (l) => (availByLocation[l.id] ?? 0) >= requestedQty,
        );
        if (sufficientLoc) {
          effectiveLocationId = sufficientLoc.id;
        } else {
          const anyPositiveLoc = locations.find(
            (l) => (availByLocation[l.id] ?? 0) > 0,
          );
          if (anyPositiveLoc) {
            effectiveLocationId = anyPositiveLoc.id;
          }
        }
      }
    }

    const batchesInLocation = rows.filter(
      (r) => r.locationId === effectiveLocationId,
    );

    let effectiveCompanyId = '';
    if (companyFilterId) {
      effectiveCompanyId = companyFilterId;
    } else if (
      preferredCompId &&
      batchesInLocation.some((b) => b.companyId === preferredCompId)
    ) {
      effectiveCompanyId = preferredCompId;
    } else if (batchesInLocation.length === 1) {
      effectiveCompanyId = batchesInLocation[0].companyId ?? '';
    } else if (batchesInLocation.length > 1) {
      const sufficientBatch = batchesInLocation.find(
        (b) => b.quantity >= requestedQty,
      );
      effectiveCompanyId =
        sufficientBatch?.companyId ?? batchesInLocation[0].companyId ?? '';
    }

    const selectedBatch = batchesInLocation.find(
      (b) => b.companyId === effectiveCompanyId,
    );

    return {
      effectiveLocationId,
      effectiveCompanyId,
      availByLocation,
      batchesInLocation,
      selectedBatch,
    };
  }

  function buildInitialSelection(
    foundSale: SaleDetail,
    targetType: WarrantyType,
  ): Record<string, SelectedLineState> {
    const avail = foundSale.items.filter((i) => getItemRemaining(i) > 0);
    const next: Record<string, SelectedLineState> = {};
    const baseLoc = locationId || foundSale.locationId;

    if (targetType === 'DEVOLUCION_DINERO' || targetType === 'CAMBIO_OTRO_MODELO') {
      const paidAvail = avail.filter((i) => !i.isGift);
      if (paidAvail.length === 1) {
        const only = paidAvail[0];
        next[only.id] = {
          quantity: 1,
          disposition: 'EN_GARANTIA',
          replacementHardwareItemId: '',
          replacementSerialLabel: '',
          replacementLocationId: baseLoc,
          userPickedSameLoc: false,
          replacementCompanyId: '',
          serialScanDraft: '',
          otherRep: createEmptyOtherRep(baseLoc),
        };
      }
    } else if (targetType === 'CAMBIO_MISMO_MODELO') {
      const ownAvail = avail.filter((i) => !i.isThirdPartyPass);
      if (ownAvail.length === 1) {
        const only = ownAvail[0];
        next[only.id] = {
          quantity: 1,
          disposition: 'EN_GARANTIA',
          replacementHardwareItemId: '',
          replacementSerialLabel: '',
          replacementLocationId: baseLoc,
          userPickedSameLoc: false,
          replacementCompanyId: '',
          serialScanDraft: '',
          otherRep: createEmptyOtherRep(baseLoc),
        };
      }
    }
    return next;
  }

  async function findSale(event: FormEvent) {
    event.preventDefault();
    if (saleSearchLockRef.current || searching || busy) return;

    const term = searchTerm.trim();
    if (!term) {
      applyFieldErrors({
        search: 'Ingresa el número de comprobante o la serie del producto.',
      });
      return;
    }

    saleSearchLockRef.current = true;
    setSearching(true);
    setFieldErrors({});
    setSubmitServerError('');
    setSale(null);
    setSelectedMap({});
    setSameModelSerialsMap({});
    setCatalogQtyStocksMap({});

    try {
      let found: SaleDetail | null = null;
      try {
        found = await getSaleDetail(term);
      } catch (directCause) {
        const directErr = asAppError(directCause);
        if (directErr.status === 404 || directErr.status === 400) {
          const listRes = await listSales({ search: term, limit: 5 });
          const candidate =
            listRes.items.find((s) => s.status !== 'ANULADA') ?? listRes.items[0];
          if (!candidate) {
            throw directCause;
          }
          found = await getSaleDetail(candidate.id);
        } else {
          throw directCause;
        }
      }

      if (found.status === 'ANULADA') {
        applyFieldErrors({
          search: 'Este comprobante ya fue anulado en su totalidad.',
        });
        return;
      }

      const hasRemaining = found.items.some((i) => getItemRemaining(i) > 0);
      if (!hasRemaining) {
        applyFieldErrors({
          search:
            'Todos los productos de este comprobante ya fueron devueltos o atendidos en garantía.',
        });
        return;
      }

      setSale(found);
      setRepReceiptType(found.receiptType);
      setRepBillingCompanyId(found.companyId);
      setRepPaymentMethod('EFECTIVO');
      setRepPaymentBreakdown([]);
      setSelectedMap(buildInitialSelection(found, type));
    } catch (cause) {
      applyFieldErrors({ search: asAppError(cause).message });
    } finally {
      saleSearchLockRef.current = false;
      setSearching(false);
    }
  }

  function handleModalityChange(nextType: WarrantyType) {
    setType(nextType);
    setFieldErrors({});
    setSubmitServerError('');

    if (!sale) return;

    setSelectedMap((curr) => {
      const updated: Record<string, SelectedLineState> = {};
      for (const item of availableSaleItems) {
        const prev = curr[item.id];
        if (!prev) continue;

        if (nextType === 'CAMBIO_MISMO_MODELO' && item.isThirdPartyPass) {
          continue;
        }

        const forcedDisposition: WarrantyItemDisposition =
          nextType === 'CAMBIO_MISMO_MODELO' ? 'EN_GARANTIA' : prev.disposition;

        updated[item.id] = {
          ...prev,
          disposition: forcedDisposition,
        };
      }

      if (Object.keys(updated).length === 0) {
        return buildInitialSelection(sale, nextType);
      }
      return updated;
    });
  }

  function toggleSaleItem(item: SaleItem, checked: boolean) {
    clearItemErrors(item.id);
    if (!checked) {
      setSelectedMap((curr) => {
        const copy = { ...curr };
        delete copy[item.id];
        return copy;
      });
      return;
    }

    const defaultDisposition: WarrantyItemDisposition =
      item.isGift &&
      !item.isThirdPartyPass &&
      (type === 'DEVOLUCION_DINERO' || type === 'CAMBIO_OTRO_MODELO')
        ? 'REINGRESO_STOCK'
        : 'EN_GARANTIA';

    const baseLoc = locationId || (sale?.locationId ?? '');
    setSelectedMap((curr) => ({
      ...curr,
      [item.id]: {
        quantity: 1,
        disposition: defaultDisposition,
        replacementHardwareItemId: '',
        replacementSerialLabel: '',
        replacementLocationId: baseLoc,
        userPickedSameLoc: false,
        replacementCompanyId: '',
        serialScanDraft: '',
        otherRep: createEmptyOtherRep(baseLoc),
      },
    }));
  }

  function updateSelectedLine(
    saleItemId: string,
    patch: Partial<SelectedLineState>,
  ) {
    setSelectedMap((curr) => {
      const existing = curr[saleItemId];
      if (!existing) return curr;
      return {
        ...curr,
        [saleItemId]: { ...existing, ...patch },
      };
    });
  }

  function updateOtherRep(
    saleItemId: string,
    patch: Partial<OtherModelReplacementState>,
  ) {
    setSelectedMap((curr) => {
      const existing = curr[saleItemId];
      if (!existing) return curr;
      return {
        ...curr,
        [saleItemId]: {
          ...existing,
          otherRep: { ...existing.otherRep, ...patch },
        },
      };
    });
  }

  async function validateSameModelSerial(item: SaleItem) {
    const lineState = selectedMap[item.id];
    const code = lineState?.serialScanDraft.trim() ?? '';
    if (
      !sale ||
      !lineState ||
      sameModelLookupLockRef.current ||
      validatingSameLineId !== null ||
      busy
    ) {
      return;
    }
    if (!code) {
      applyFieldErrors({
        [`sameSerial:${item.id}`]: 'Escribe o escanea el número de serie de reemplazo.',
      });
      return;
    }

    sameModelLookupLockRef.current = true;
    setValidatingSameLineId(item.id);
    clearErrorKeys(`sameSerial:${item.id}`);
    try {
      const unit = await lookupHardware(code).catch(() => scanHardware(code));
      if (unit.id === item.itemId) {
        applyFieldErrors({
          [`sameSerial:${item.id}`]:
            'La serie de reemplazo no puede ser la misma unidad devuelta con falla.',
        });
        return;
      }
      if (unit.status !== 'EN_STOCK') {
        applyFieldErrors({
          [`sameSerial:${item.id}`]: `La serie ${unit.serialNumber} no se encuentra disponible en stock.`,
        });
        return;
      }
      if (item.catalogId && unit.catalogId !== item.catalogId) {
        applyFieldErrors({
          [`sameSerial:${item.id}`]: `La serie ${unit.serialNumber} pertenece a otro modelo (${unit.catalogName ?? 'distinto'}). Para otro modelo usa "Cambio por otro modelo".`,
        });
        return;
      }
      if (strictSingleCompany && unit.companyId && unit.companyId !== sale.companyId) {
        applyFieldErrors({
          [`sameSerial:${item.id}`]: `La serie ${unit.serialNumber} pertenece a otra empresa (${unit.companyName ?? 'distinta'}) y el modo de empresa única exige ${sale.companyName}.`,
        });
        return;
      }
      const usedElsewhere = Object.entries(selectedMap).some(
        ([otherId, st]) =>
          otherId !== item.id && st.replacementHardwareItemId === unit.id,
      );
      if (usedElsewhere) {
        applyFieldErrors({
          [`sameSerial:${item.id}`]: `La serie ${unit.serialNumber} ya fue asignada a otro producto de este comprobante.`,
        });
        return;
      }

      const locName =
        unit.locationName ??
        locations.find((l) => l.id === unit.locationId)?.name ??
        'En stock';
      const compSuffix = unit.companyName ? ` · ${unit.companyName}` : '';

      updateSelectedLine(item.id, {
        replacementHardwareItemId: unit.id,
        replacementSerialLabel: `${unit.serialNumber} · ${locName}${compSuffix}`,
        replacementLocationId: unit.locationId,
        replacementCompanyId: unit.companyId ?? '',
      });
    } catch (cause) {
      applyFieldErrors({ [`sameSerial:${item.id}`]: asAppError(cause).message });
    } finally {
      sameModelLookupLockRef.current = false;
      setValidatingSameLineId(null);
    }
  }

  async function validateOtherModelSerial(item: SaleItem) {
    const lineState = selectedMap[item.id];
    const code = lineState?.otherRep.serialDraft.trim() ?? '';
    if (
      !sale ||
      !lineState ||
      otherSerialLookupLockRef.current ||
      validatingOtherLineId !== null ||
      busy
    ) {
      return;
    }
    if (!code) {
      applyFieldErrors({
        [`otherSerial:${item.id}`]:
          'Escanea o escribe el número de serie del nuevo producto.',
      });
      return;
    }

    otherSerialLookupLockRef.current = true;
    setValidatingOtherLineId(item.id);
    clearErrorKeys(`otherSerial:${item.id}`);
    try {
      const unit = await lookupHardware(code).catch(() => scanHardware(code));
      if (unit.status !== 'EN_STOCK') {
        applyFieldErrors({
          [`otherSerial:${item.id}`]: `La serie ${unit.serialNumber} no está disponible en stock.`,
        });
        return;
      }
      const duplicateInCards = Object.entries(selectedMap).some(
        ([otherId, st]) =>
          otherId !== item.id && st.otherRep.serialUnit?.id === unit.id,
      );
      if (duplicateInCards) {
        applyFieldErrors({
          [`otherSerial:${item.id}`]: `La serie ${unit.serialNumber} ya fue seleccionada en otro ítem de esta garantía.`,
        });
        return;
      }
      if (strictSingleCompany && unit.companyId) {
        const otherCompanies = getOtherReplacementCompanies(item.id);
        if (otherCompanies.length > 0 && !otherCompanies.includes(unit.companyId)) {
          applyFieldErrors({
            [`otherSerial:${item.id}`]:
              'En modo de empresa única todos los productos del nuevo comprobante deben pertenecer a la misma empresa.',
          });
          return;
        }
      }

      updateOtherRep(item.id, {
        serialUnit: unit,
        serialDraft: '',
      });
    } catch (cause) {
      applyFieldErrors({ [`otherSerial:${item.id}`]: asAppError(cause).message });
    } finally {
      otherSerialLookupLockRef.current = false;
      setValidatingOtherLineId(null);
    }
  }

  function getOtherReplacementCompanies(excludeSaleItemId?: string): string[] {
    const set = new Set<string>();
    for (const item of availableSaleItems) {
      if (item.isGift || item.id === excludeSaleItemId) continue;
      const sel = selectedMap[item.id];
      if (!sel) continue;
      if (sel.otherRep.mode === 'serial' && sel.otherRep.serialUnit?.companyId) {
        set.add(sel.otherRep.serialUnit.companyId);
      } else if (sel.otherRep.mode === 'quantity' && sel.otherRep.qtyCatalog) {
        const resolved = resolveEffectiveQtySelection(
          sel.otherRep.qtyCatalog.id,
          Math.max(1, Number(sel.otherRep.qtyCount) || 1),
          sel.otherRep.qtyLocationId,
          sel.otherRep.userPickedQtyLoc,
          sel.otherRep.qtyCompanyId,
        );
        if (resolved.effectiveCompanyId) {
          set.add(resolved.effectiveCompanyId);
        }
      }
    }
    return Array.from(set);
  }

  const lockedOtherCompanyId = useMemo(() => {
    if (!strictSingleCompany || type !== 'CAMBIO_OTRO_MODELO') return '';
    const companiesInRep = new Set<string>();
    for (const item of availableSaleItems) {
      if (item.isGift) continue;
      const sel = selectedMap[item.id];
      if (!sel) continue;
      if (sel.otherRep.mode === 'serial' && sel.otherRep.serialUnit?.companyId) {
        companiesInRep.add(sel.otherRep.serialUnit.companyId);
      } else if (
        sel.otherRep.mode === 'quantity' &&
        sel.otherRep.qtyCatalog &&
        sel.otherRep.qtyCompanyId
      ) {
        companiesInRep.add(sel.otherRep.qtyCompanyId);
      }
    }
    return companiesInRep.size === 1 ? Array.from(companiesInRep)[0] : '';
  }, [availableSaleItems, selectedMap, strictSingleCompany, type]);

  const effectiveRepBillingCompanyId =
    (strictSingleCompany && lockedOtherCompanyId) ||
    repBillingCompanyIdState ||
    sale?.companyId ||
    (billingCompanies[0]?.id ?? '');

  // Cálculos en vivo para el resumen financiero y documental
  const summary = useMemo(() => {
    if (!sale) {
      return {
        selectedCount: 0,
        returnedPaidAmount: 0,
        replacementTotal: 0,
        refundAmount: 0,
        extraChargedAmount: 0,
        isTotalCredit: false,
      };
    }

    let selectedCount = 0;
    let returnedPaidAmount = 0;
    let replacementTotal = 0;

    for (const item of availableSaleItems) {
      const sel = selectedMap[item.id];
      if (!sel) continue;
      selectedCount += 1;
      if (!item.isGift) {
        returnedPaidAmount += sel.quantity * item.unitPrice;
        if (type === 'CAMBIO_OTRO_MODELO') {
          const price = Number(sel.otherRep.unitPrice);
          const validPrice = Number.isFinite(price) && price > 0 ? price : 0;
          if (sel.otherRep.mode === 'serial') {
            if (sel.otherRep.serialUnit || validPrice > 0) {
              replacementTotal += validPrice;
            }
          } else {
            const qty = Math.max(0, Math.floor(Number(sel.otherRep.qtyCount) || 0));
            replacementTotal += qty * validPrice;
          }
        }
      }
    }

    returnedPaidAmount = Number(returnedPaidAmount.toFixed(2));
    replacementTotal = Number(replacementTotal.toFixed(2));

    let refundAmount = 0;
    let extraChargedAmount = 0;

    if (type === 'DEVOLUCION_DINERO') {
      refundAmount = returnedPaidAmount;
    } else if (type === 'CAMBIO_OTRO_MODELO') {
      extraChargedAmount = Number(
        Math.max(0, replacementTotal - returnedPaidAmount).toFixed(2),
      );
      refundAmount = Number(
        Math.max(0, returnedPaidAmount - replacementTotal).toFixed(2),
      );
    }

    let remainingPaidUnitsAfter = 0;
    for (const item of sale.items) {
      if (item.isGift) continue;
      const rem = getItemRemaining(item);
      const selQty = selectedMap[item.id]?.quantity ?? 0;
      remainingPaidUnitsAfter += Math.max(0, rem - selQty);
    }

    return {
      selectedCount,
      returnedPaidAmount,
      replacementTotal,
      refundAmount,
      extraChargedAmount,
      isTotalCredit: remainingPaidUnitsAfter === 0,
    };
  }, [availableSaleItems, sale, selectedMap, type]);

  async function submitWarranty() {
    if (submitLockRef.current || busy) return;

    const nextErrors: Record<string, string> = {};

    if (!sale) {
      nextErrors.search = 'Primero busca y selecciona un comprobante válido.';
      applyFieldErrors(nextErrors);
      return;
    }

    if (!locationId) {
      nextErrors.locationId = 'Selecciona la sede donde se reciben los productos.';
    }

    const chosenEntries = availableSaleItems
      .filter((item) => Boolean(selectedMap[item.id]))
      .map((item) => ({ item, state: selectedMap[item.id]! }));

    if (chosenEntries.length === 0) {
      nextErrors.items = 'Marca al menos un producto del comprobante para continuar.';
    } else if (type === 'DEVOLUCION_DINERO' || type === 'CAMBIO_OTRO_MODELO') {
      const hasPaid = chosenEntries.some(({ item }) => !item.isGift);
      if (!hasPaid) {
        nextErrors.items =
          'Selecciona al menos un producto pagado. Para cambiar únicamente un regalo idéntico usa "Cambio por el mismo modelo".';
      }
    }

    const itemsPayload: CreateWarrantyItemInput[] = [];
    const replacementSaleItems: CreateSaleItemInput[] = [];
    const otherQtyDemand = new Map<
      string,
      { total: number; available: number; itemIds: string[] }
    >();
    const otherCompaniesUsed = new Set<string>();

    for (const { item, state } of chosenEntries) {
      const maxRem = getItemRemaining(item);
      if (
        !Number.isInteger(state.quantity) ||
        state.quantity < 1 ||
        state.quantity > maxRem
      ) {
        nextErrors[`qty:${item.id}`] =
          `Ingresa una cantidad válida entre 1 y ${maxRem}.`;
      }

      if (type === 'CAMBIO_MISMO_MODELO') {
        if (item.itemId) {
          if (!state.replacementHardwareItemId) {
            nextErrors[`sameSerial:${item.id}`] =
              'Selecciona o valida el número de serie de reemplazo para este equipo.';
          } else {
            itemsPayload.push({
              saleItemId: item.id,
              quantity: state.quantity,
              disposition: state.disposition,
              replacementHardwareItemId: state.replacementHardwareItemId,
              replacementLocationId: state.replacementLocationId || locationId,
              ...(state.replacementCompanyId
                ? { replacementCompanyId: state.replacementCompanyId }
                : {}),
            });
          }
        } else {
          const sameQtyResolved = resolveEffectiveQtySelection(
            item.catalogId,
            state.quantity,
            state.replacementLocationId,
            state.userPickedSameLoc,
            state.replacementCompanyId,
            strictSingleCompany ? sale.companyId : undefined,
          );
          const catalogLoaded = Boolean(
            item.catalogId && catalogQtyStocksMap[item.catalogId] !== undefined,
          );

          if (catalogLoaded) {
            if (!sameQtyResolved.effectiveCompanyId || !sameQtyResolved.selectedBatch) {
              nextErrors[`sameLoc:${item.id}`] =
                'No hay stock disponible de este modelo en la sede seleccionada.';
            } else if (sameQtyResolved.selectedBatch.quantity < state.quantity) {
              if (sameQtyResolved.batchesInLocation.length > 1) {
                nextErrors[`sameComp:${item.id}`] =
                  `Stock insuficiente en la empresa elegida (disponible: ${sameQtyResolved.selectedBatch.quantity}).`;
              } else {
                nextErrors[`sameLoc:${item.id}`] =
                  `Stock insuficiente en esta sede (disponible: ${sameQtyResolved.selectedBatch.quantity}, requerido: ${state.quantity}).`;
              }
            }
          }

          itemsPayload.push({
            saleItemId: item.id,
            quantity: state.quantity,
            disposition: state.disposition,
            replacementLocationId: sameQtyResolved.effectiveLocationId || locationId,
            replacementCompanyId:
              sameQtyResolved.effectiveCompanyId || sale.companyId,
          });
        }
      } else {
        itemsPayload.push({
          saleItemId: item.id,
          quantity: state.quantity,
          disposition: state.disposition,
        });
      }

      // Validar ficha individual de reemplazo en CAMBIO_OTRO_MODELO (solo productos pagados)
      if (type === 'CAMBIO_OTRO_MODELO' && !item.isGift) {
        const rep = state.otherRep;
        const parsedPrice = Number(rep.unitPrice);
        if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
          nextErrors[`otherPrice:${item.id}`] =
            'Ingresa un precio unitario mayor a S/ 0.00.';
        }

        if (rep.mode === 'serial') {
          if (!rep.serialUnit) {
            nextErrors[`otherSerial:${item.id}`] = rep.serialDraft.trim()
              ? 'Pulsa "Validar serie" para confirmar que la serie está disponible en stock.'
              : 'Escanea o escribe el número de serie del nuevo equipo a entregar.';
          } else {
            if (rep.serialUnit.companyId) {
              otherCompaniesUsed.add(rep.serialUnit.companyId);
            }
            if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
              replacementSaleItems.push({
                isThirdPartyPass: false,
                sourceLocationId: rep.serialUnit.locationId,
                hardwareItemId: rep.serialUnit.id,
                quantity: 1,
                unitPrice: Number(parsedPrice.toFixed(2)),
                isGift: false,
              });
            }
          }
        } else {
          if (!rep.qtyCatalog) {
            nextErrors[`otherCatalog:${item.id}`] =
              'Escanea el código (SKU) o busca el producto por cantidad a entregar.';
          } else {
            const qty = Number(rep.qtyCount);
            const validQty = Number.isInteger(qty) && qty > 0;
            if (!validQty) {
              nextErrors[`otherQty:${item.id}`] =
                'Ingresa una cantidad entera mayor a 0.';
            }

            const qtyResolved = resolveEffectiveQtySelection(
              rep.qtyCatalog.id,
              validQty ? qty : 1,
              rep.qtyLocationId,
              rep.userPickedQtyLoc,
              rep.qtyCompanyId,
              strictSingleCompany && lockedOtherCompanyId
                ? lockedOtherCompanyId
                : undefined,
            );

            if (!qtyResolved.effectiveLocationId) {
              nextErrors[`otherLoc:${item.id}`] =
                'Selecciona la sede de despacho.';
            } else if (!qtyResolved.selectedBatch || !qtyResolved.effectiveCompanyId) {
              nextErrors[`otherLoc:${item.id}`] =
                'No hay unidades disponibles de este código en la sede seleccionada.';
            } else if (validQty) {
              otherCompaniesUsed.add(qtyResolved.effectiveCompanyId);
              const demandKey = `${rep.qtyCatalog.id}|${qtyResolved.effectiveLocationId}|${qtyResolved.effectiveCompanyId}`;
              const prevDemand = otherQtyDemand.get(demandKey);
              const nextTotal = (prevDemand?.total ?? 0) + qty;
              otherQtyDemand.set(demandKey, {
                total: nextTotal,
                available: qtyResolved.selectedBatch.quantity,
                itemIds: [...(prevDemand?.itemIds ?? []), item.id],
              });

              if (qty > qtyResolved.selectedBatch.quantity) {
                nextErrors[`otherQty:${item.id}`] =
                  `Solo hay ${qtyResolved.selectedBatch.quantity} unidad(es) disponible(s) en la sede seleccionada.`;
              } else if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
                replacementSaleItems.push({
                  isThirdPartyPass: false,
                  sourceLocationId: qtyResolved.effectiveLocationId,
                  catalogId: rep.qtyCatalog.id,
                  companyId: qtyResolved.effectiveCompanyId,
                  quantity: qty,
                  unitPrice: Number(parsedPrice.toFixed(2)),
                  isGift: false,
                });
              }
            }
          }
        }
      }
    }

    for (const demand of otherQtyDemand.values()) {
      if (demand.total > demand.available) {
        const lastItemId = demand.itemIds[demand.itemIds.length - 1];
        nextErrors[`otherQty:${lastItemId}`] =
          `La cantidad acumulada (${demand.total}) supera el stock disponible (${demand.available}) en esa sede.`;
      }
    }

    if (type === 'CAMBIO_OTRO_MODELO') {
      if (strictSingleCompany && otherCompaniesUsed.size > 1) {
        nextErrors.repCompanyId =
          'En modo de empresa única no puedes mezclar productos nuevos de distintas empresas.';
      }
      if (!effectiveRepBillingCompanyId) {
        nextErrors.repCompanyId =
          'Selecciona la empresa de facturación del nuevo comprobante.';
      } else if (
        strictSingleCompany &&
        otherCompaniesUsed.size === 1 &&
        !otherCompaniesUsed.has(effectiveRepBillingCompanyId)
      ) {
        nextErrors.repCompanyId =
          'La empresa de facturación debe coincidir con la empresa de los productos de reemplazo.';
      }

      if (repPaymentMethod === 'MIXTO') {
        if (!repPaymentBreakdown.length) {
          nextErrors.paymentBreakdown =
            'Agrega al menos un medio en el desglose de pago mixto.';
        } else if (
          repPaymentBreakdown.some(
            (part) => !Number.isFinite(part.amount) || part.amount <= 0,
          )
        ) {
          nextErrors.paymentBreakdown =
            'Cada monto del pago mixto debe ser mayor a S/ 0.00.';
        } else {
          const breakdownSum = repPaymentBreakdown.reduce(
            (sum, part) => sum + part.amount,
            0,
          );
          if (Math.abs(breakdownSum - summary.replacementTotal) > 0.01) {
            nextErrors.paymentBreakdown = `La suma del pago mixto (S/ ${breakdownSum.toFixed(2)}) debe coincidir con el total del nuevo comprobante (S/ ${summary.replacementTotal.toFixed(2)}).`;
          }
        }
      }
    }

    if (!reason.trim()) {
      nextErrors.reason = 'Escribe el motivo de la garantía o falla reportada.';
    }

    if (Object.keys(nextErrors).length > 0) {
      applyFieldErrors(nextErrors);
      return;
    }

    submitLockRef.current = true;
    setBusy(true);
    setFieldErrors({});
    setSubmitServerError('');
    try {
      const record = await createWarranty({
        type,
        originalSaleId: sale.id,
        reason: reason.trim(),
        locationId,
        items: itemsPayload,
        ...(type === 'CAMBIO_OTRO_MODELO'
          ? {
              replacementSale: {
                receiptType: repReceiptType,
                companyId: effectiveRepBillingCompanyId,
                locationId,
                sellerUserId: sale.sellerUserId,
                customerDocType: sale.customerDocType,
                ...(sale.customerDocNumber
                  ? { customerDocNumber: sale.customerDocNumber }
                  : {}),
                ...(sale.customerName ? { customerName: sale.customerName } : {}),
                ...(sale.customerAddress
                  ? { customerAddress: sale.customerAddress }
                  : {}),
                paymentMethod: repPaymentMethod,
                ...(repPaymentMethod === 'MIXTO'
                  ? { paymentBreakdown: repPaymentBreakdown }
                  : {}),
                items: replacementSaleItems,
              },
            }
          : {}),
      });
      onCreated(record);
    } catch (cause) {
      setSubmitServerError(asAppError(cause).message);
    } finally {
      submitLockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section
      ref={panelRef}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      aria-label="Registrar garantía"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Registrar atención de garantía
          </h2>
          <p className="text-xs text-slate-600">
            Busca el comprobante por número o por serie del equipo y marca los productos a gestionar.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          className={SECONDARY_BUTTON_CLASS}
          onClick={onCancel}
        >
          Cerrar
        </button>
      </div>

      <form onSubmit={(e) => void findSale(e)} className="space-y-1">
        <div className="flex flex-wrap items-end gap-2" data-error-key="search">
          <label className="min-w-60 flex-1">
            <span className={LABEL_CLASS}>N° de comprobante o serie del equipo *</span>
            <input
              className={TEXT_INPUT_CLASS}
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                clearErrorKeys('search');
              }}
              placeholder="Ej. B001-00000001 o serie del producto"
            />
          </label>
          <button
            type="submit"
            disabled={searching || busy}
            className={SECONDARY_BUTTON_CLASS}
          >
            {searching ? 'Buscando…' : 'Buscar venta'}
          </button>
        </div>
        <InlineFieldError message={fieldErrors.search} />
      </form>

      {sale && (
        <div className="space-y-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
            <div>
              <p className="font-semibold text-slate-900">
                {sale.receiptNumber}
                {sale.customerName ? ` · ${sale.customerName}` : ''} · Total S/{' '}
                {sale.totalAmount.toFixed(2)}
              </p>
              <p className="text-xs text-slate-600">
                Empresa: {sale.companyName} · Sede de venta: {sale.locationName}
              </p>
            </div>
            <StatusIndicator
              tone={sale.status === 'EMITIDA' ? 'success' : 'warning'}
            >
              {sale.status === 'EMITIDA' ? 'Emitida' : 'Devuelta parcial'}
            </StatusIndicator>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className={LABEL_CLASS}>Modalidad de atención *</span>
              <select
                className={TEXT_INPUT_CLASS}
                value={type}
                disabled={busy}
                onChange={(e) => handleModalityChange(e.target.value as WarrantyType)}
              >
                {(Object.keys(WARRANTY_TYPE_LABELS) as WarrantyType[]).map((key) => (
                  <option key={key} value={key}>
                    {WARRANTY_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>

            <div data-error-key="locationId">
              <label className="block">
                <span className={LABEL_CLASS}>
                  Sede donde se recibe el producto *
                </span>
                <select
                  className={TEXT_INPUT_CLASS}
                  value={locationId}
                  disabled={busy}
                  onChange={(e) => {
                    setLocationId(e.target.value);
                    clearErrorKeys('locationId');
                  }}
                >
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </label>
              <InlineFieldError message={fieldErrors.locationId} />
            </div>
          </div>

          <div className="space-y-2.5" data-error-key="items">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Productos disponibles del comprobante *
              </h3>
              <span className="text-xs text-slate-500">
                Marca uno o más productos a devolver o cambiar
              </span>
            </div>

            <InlineFieldError message={fieldErrors.items} />

            <ul className="space-y-3">
              {availableSaleItems.map((item) => {
                const remaining = getItemRemaining(item);
                const sel = selectedMap[item.id];
                const isSelected = Boolean(sel);
                const disabledForModality =
                  type === 'CAMBIO_MISMO_MODELO' && item.isThirdPartyPass;

                const rawModelSerials =
                  item.catalogId && sameModelSerialsMap[item.catalogId]
                    ? sameModelSerialsMap[item.catalogId]
                    : [];
                const otherPickedSameSerialIds = new Set(
                  Object.entries(selectedMap)
                    .filter(([id]) => id !== item.id)
                    .map(([, st]) => st.replacementHardwareItemId)
                    .filter(Boolean),
                );
                const modelSerials = rawModelSerials.filter(
                  (s) =>
                    s.id !== item.itemId &&
                    !otherPickedSameSerialIds.has(s.id) &&
                    (!strictSingleCompany ||
                      !s.companyId ||
                      s.companyId === sale.companyId),
                );

                const sameQtySelection =
                  isSelected &&
                  sel &&
                  type === 'CAMBIO_MISMO_MODELO' &&
                  !item.itemId
                    ? resolveEffectiveQtySelection(
                        item.catalogId,
                        sel.quantity,
                        sel.replacementLocationId,
                        sel.userPickedSameLoc,
                        sel.replacementCompanyId,
                        strictSingleCompany ? sale.companyId : undefined,
                      )
                    : null;

                const otherQtySelection =
                  isSelected &&
                  sel &&
                  type === 'CAMBIO_OTRO_MODELO' &&
                  !item.isGift &&
                  sel.otherRep.mode === 'quantity' &&
                  sel.otherRep.qtyCatalog
                    ? resolveEffectiveQtySelection(
                        sel.otherRep.qtyCatalog.id,
                        Math.max(1, Number(sel.otherRep.qtyCount) || 1),
                        sel.otherRep.qtyLocationId,
                        sel.otherRep.userPickedQtyLoc,
                        sel.otherRep.qtyCompanyId,
                        strictSingleCompany && lockedOtherCompanyId
                          ? lockedOtherCompanyId
                          : undefined,
                      )
                    : null;

                return (
                  <li
                    key={item.id}
                    className={`rounded-lg border p-3 transition-colors ${
                      isSelected
                        ? 'border-brand-300 bg-brand-50/30'
                        : 'border-slate-200 bg-white'
                    } ${disabledForModality ? 'opacity-60' : ''}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                        <input
                          type="checkbox"
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                          checked={isSelected}
                          disabled={busy || disabledForModality}
                          onChange={(e) => toggleSaleItem(item, e.target.checked)}
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-slate-900">
                              {item.descriptionSnapshot}
                            </span>
                            {item.isGift && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                Regalo
                              </span>
                            )}
                            {item.isThirdPartyPass && (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                Pase externo
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600">
                            {item.serialNumberSnapshot
                              ? `Serie: ${item.serialNumberSnapshot}`
                              : 'Control por cantidad'}
                            {' · '}
                            {item.isGift
                              ? 'Bonificación S/ 0.00'
                              : `Precio unit.: S/ ${item.unitPrice.toFixed(2)}`}
                            {' · '}
                            Disponible: <strong>{remaining}</strong> de {item.quantity}
                          </p>
                        </div>
                      </label>
                    </div>

                    {isSelected && sel && (
                      <div className="mt-3 grid gap-3 border-t border-slate-200/80 pt-3 sm:grid-cols-2">
                        {remaining > 1 && !item.itemId ? (
                          <div data-error-key={`qty:${item.id}`}>
                            <label className="block">
                              <span className={LABEL_CLASS}>
                                Cantidad a devolver (máx. {remaining}) *
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={remaining}
                                className={TEXT_INPUT_CLASS}
                                value={sel.quantity}
                                disabled={busy}
                                onChange={(e) => {
                                  const val = Math.max(
                                    1,
                                    Math.min(remaining, Number(e.target.value) || 1),
                                  );
                                  updateSelectedLine(item.id, { quantity: val });
                                  clearErrorKeys(
                                    `qty:${item.id}`,
                                    `sameLoc:${item.id}`,
                                    `sameComp:${item.id}`,
                                  );
                                }}
                              />
                            </label>
                            <InlineFieldError message={fieldErrors[`qty:${item.id}`]} />
                          </div>
                        ) : (
                          <div className="text-xs text-slate-600 sm:self-center">
                            Cantidad seleccionada: <strong>1 unidad</strong>
                          </div>
                        )}

                        <label>
                          <span className={LABEL_CLASS}>Destino en almacén *</span>
                          <select
                            className={TEXT_INPUT_CLASS}
                            value={sel.disposition}
                            disabled={
                              busy ||
                              item.isThirdPartyPass ||
                              type === 'CAMBIO_MISMO_MODELO'
                            }
                            onChange={(e) =>
                              updateSelectedLine(item.id, {
                                disposition: e.target
                                  .value as WarrantyItemDisposition,
                              })
                            }
                          >
                            <option value="EN_GARANTIA">En garantía (Falla)</option>
                            {!item.isThirdPartyPass &&
                              type !== 'CAMBIO_MISMO_MODELO' && (
                                <option value="REINGRESO_STOCK">
                                  Regresa a stock normal (Sano)
                                </option>
                              )}
                          </select>
                        </label>

                        {/* Subficha CAMBIO_MISMO_MODELO */}
                        {type === 'CAMBIO_MISMO_MODELO' && (
                          <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2">
                            <p className="text-xs font-semibold text-slate-800">
                              Producto idéntico que se entrega al cliente
                              {strictSingleCompany
                                ? ` (empresa: ${sale.companyName})`
                                : ''}
                            </p>

                            {item.itemId ? (
                              <div
                                className="space-y-2"
                                data-error-key={`sameSerial:${item.id}`}
                              >
                                {modelSerials.length > 0 && (
                                  <label className="block">
                                    <span className={LABEL_CLASS}>
                                      Elegir serie disponible en stock *
                                    </span>
                                    <select
                                      className={TEXT_INPUT_CLASS}
                                      value={sel.replacementHardwareItemId}
                                      disabled={busy}
                                      onChange={(e) => {
                                        const chosen = modelSerials.find(
                                          (s) => s.id === e.target.value,
                                        );
                                        const chosenLocName = chosen
                                          ? (locations.find(
                                              (l) => l.id === chosen.locationId,
                                            )?.name ?? 'En stock')
                                          : '';
                                        const compLabel = chosen?.companyName
                                          ? ` · ${chosen.companyName}`
                                          : '';
                                        updateSelectedLine(item.id, {
                                          replacementHardwareItemId: e.target.value,
                                          replacementSerialLabel: chosen
                                            ? `${chosen.serialNumber} · ${chosenLocName}${compLabel}`
                                            : '',
                                          replacementLocationId:
                                            chosen?.locationId ?? locationId,
                                          replacementCompanyId:
                                            chosen?.companyId ?? '',
                                        });
                                        clearErrorKeys(`sameSerial:${item.id}`);
                                      }}
                                    >
                                      <option value="">Selecciona una serie…</option>
                                      {modelSerials.map((s) => {
                                        const locName =
                                          locations.find(
                                            (l) => l.id === s.locationId,
                                          )?.name ?? 'En stock';
                                        const compInfo = s.companyName
                                          ? ` · ${s.companyName}`
                                          : '';
                                        return (
                                          <option key={s.id} value={s.id}>
                                            {s.serialNumber} — {locName}
                                            {compInfo}
                                          </option>
                                        );
                                      })}
                                    </select>
                                  </label>
                                )}

                                <div className="flex flex-wrap items-end gap-2">
                                  <label className="min-w-48 flex-1">
                                    <span className={LABEL_CLASS}>
                                      O escanear serie de reemplazo *
                                    </span>
                                    <input
                                      className={TEXT_INPUT_CLASS}
                                      value={sel.serialScanDraft}
                                      disabled={busy}
                                      onChange={(e) => {
                                        updateSelectedLine(item.id, {
                                          serialScanDraft: e.target.value,
                                        });
                                        clearErrorKeys(`sameSerial:${item.id}`);
                                      }}
                                      placeholder="Escribe o pistolea la nueva serie"
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    disabled={
                                      busy ||
                                      validatingSameLineId === item.id ||
                                      !sel.serialScanDraft.trim()
                                    }
                                    className={SECONDARY_BUTTON_CLASS}
                                    onClick={() => void validateSameModelSerial(item)}
                                  >
                                    {validatingSameLineId === item.id
                                      ? 'Validando…'
                                      : 'Validar serie'}
                                  </button>
                                </div>

                                {sel.replacementSerialLabel && (
                                  <p className="text-xs font-medium text-emerald-800">
                                    Serie lista para entregar:{' '}
                                    <strong>{sel.replacementSerialLabel}</strong>
                                  </p>
                                )}

                                <InlineFieldError
                                  message={fieldErrors[`sameSerial:${item.id}`]}
                                />
                              </div>
                            ) : (
                              <div className="grid gap-3 sm:grid-cols-2">
                                <div data-error-key={`sameLoc:${item.id}`}>
                                  <label className="block">
                                    <span className={LABEL_CLASS}>
                                      Sede desde donde se entrega el reemplazo *
                                    </span>
                                    <select
                                      className={TEXT_INPUT_CLASS}
                                      value={
                                        sameQtySelection?.effectiveLocationId ??
                                        (sel.replacementLocationId || locationId)
                                      }
                                      disabled={busy}
                                      onChange={(e) => {
                                        updateSelectedLine(item.id, {
                                          replacementLocationId: e.target.value,
                                          userPickedSameLoc: true,
                                          replacementCompanyId: '',
                                        });
                                        clearErrorKeys(
                                          `sameLoc:${item.id}`,
                                          `sameComp:${item.id}`,
                                        );
                                      }}
                                    >
                                      {locations.map((loc) => {
                                        const stockLoaded = Boolean(
                                          item.catalogId &&
                                            catalogQtyStocksMap[item.catalogId] !==
                                              undefined,
                                        );
                                        const disp =
                                          sameQtySelection?.availByLocation[loc.id] ??
                                          0;
                                        const insufficient =
                                          stockLoaded && disp < sel.quantity;
                                        return (
                                          <option key={loc.id} value={loc.id}>
                                            {stockLoaded
                                              ? `${loc.name} (disp.: ${disp})${
                                                  insufficient
                                                    ? ' — sin stock suficiente'
                                                    : ''
                                                }`
                                              : loc.name}
                                          </option>
                                        );
                                      })}
                                    </select>
                                  </label>
                                  <InlineFieldError
                                    message={fieldErrors[`sameLoc:${item.id}`]}
                                  />
                                </div>

                                {!strictSingleCompany &&
                                  sameQtySelection &&
                                  sameQtySelection.batchesInLocation.length > 1 && (
                                    <div data-error-key={`sameComp:${item.id}`}>
                                      <label className="block">
                                        <span className={LABEL_CLASS}>
                                          Empresa del stock a descontar *
                                        </span>
                                        <select
                                          className={TEXT_INPUT_CLASS}
                                          value={sameQtySelection.effectiveCompanyId}
                                          disabled={busy}
                                          onChange={(e) => {
                                            updateSelectedLine(item.id, {
                                              replacementCompanyId: e.target.value,
                                            });
                                            clearErrorKeys(`sameComp:${item.id}`);
                                          }}
                                        >
                                          {sameQtySelection.batchesInLocation.map(
                                            (batch) => (
                                              <option
                                                key={batch.companyId}
                                                value={batch.companyId}
                                              >
                                                {batch.companyName ?? 'Empresa'} (disp.:{' '}
                                                {batch.quantity})
                                              </option>
                                            ),
                                          )}
                                        </select>
                                      </label>
                                      <InlineFieldError
                                        message={fieldErrors[`sameComp:${item.id}`]}
                                      />
                                    </div>
                                  )}

                                {!strictSingleCompany &&
                                  sameQtySelection &&
                                  sameQtySelection.batchesInLocation.length === 1 && (
                                    <div className="text-xs text-slate-600 sm:self-end sm:pb-2">
                                      Stock a descontar de:{' '}
                                      <strong>
                                        {sameQtySelection.batchesInLocation[0]
                                          .companyName ?? sale.companyName}
                                      </strong>{' '}
                                      (disp.:{' '}
                                      {sameQtySelection.batchesInLocation[0].quantity})
                                    </div>
                                  )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Ficha individual de reemplazo para CAMBIO_OTRO_MODELO (solo en productos pagados) */}
                        {type === 'CAMBIO_OTRO_MODELO' && !item.isGift && (
                          <div className="space-y-3 rounded-lg border border-brand-200 bg-white p-3 sm:col-span-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900">
                                Producto nuevo a entregar por este ítem
                              </p>
                              <div className="flex flex-wrap gap-1.5 text-xs">
                                <button
                                  type="button"
                                  disabled={busy}
                                  className={
                                    sel.otherRep.mode === 'serial'
                                      ? PRIMARY_BUTTON_CLASS
                                      : SECONDARY_BUTTON_CLASS
                                  }
                                  onClick={() => {
                                    updateOtherRep(item.id, { mode: 'serial' });
                                    clearErrorKeys(
                                      `otherSerial:${item.id}`,
                                      `otherCatalog:${item.id}`,
                                      `otherLoc:${item.id}`,
                                      `otherComp:${item.id}`,
                                      `otherQty:${item.id}`,
                                    );
                                  }}
                                >
                                  Con número de serie
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  className={
                                    sel.otherRep.mode === 'quantity'
                                      ? PRIMARY_BUTTON_CLASS
                                      : SECONDARY_BUTTON_CLASS
                                  }
                                  onClick={() => {
                                    updateOtherRep(item.id, { mode: 'quantity' });
                                    clearErrorKeys(
                                      `otherSerial:${item.id}`,
                                      `otherCatalog:${item.id}`,
                                      `otherLoc:${item.id}`,
                                      `otherComp:${item.id}`,
                                      `otherQty:${item.id}`,
                                    );
                                  }}
                                >
                                  Por cantidad
                                </button>
                              </div>
                            </div>

                            {sel.otherRep.mode === 'serial' ? (
                              <div className="grid gap-3 sm:grid-cols-12 sm:items-start">
                                <div
                                  className="sm:col-span-8"
                                  data-error-key={`otherSerial:${item.id}`}
                                >
                                  {sel.otherRep.serialUnit ? (
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs">
                                      <div>
                                        <p className="font-semibold text-slate-900">
                                          {sel.otherRep.serialUnit.catalogName ??
                                            'Equipo con serie'}{' '}
                                          · Serie:{' '}
                                          <span className="font-mono">
                                            {sel.otherRep.serialUnit.serialNumber}
                                          </span>
                                        </p>
                                        <p className="text-slate-600">
                                          {sel.otherRep.serialUnit.locationName ??
                                            locations.find(
                                              (l) =>
                                                l.id ===
                                                sel.otherRep.serialUnit?.locationId,
                                            )?.name ??
                                            'En stock'}
                                          {sel.otherRep.serialUnit.companyName
                                            ? ` · ${sel.otherRep.serialUnit.companyName}`
                                            : ''}
                                        </p>
                                      </div>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        className="font-medium text-red-700 hover:underline"
                                        onClick={() => {
                                          updateOtherRep(item.id, {
                                            serialUnit: null,
                                            serialDraft: '',
                                          });
                                          clearErrorKeys(`otherSerial:${item.id}`);
                                        }}
                                      >
                                        Quitar producto
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap items-end gap-2">
                                      <label className="min-w-48 flex-1">
                                        <span className={LABEL_CLASS}>
                                          Número de serie del nuevo producto *
                                        </span>
                                        <input
                                          className={TEXT_INPUT_CLASS}
                                          value={sel.otherRep.serialDraft}
                                          disabled={
                                            busy || validatingOtherLineId === item.id
                                          }
                                          onChange={(e) => {
                                            updateOtherRep(item.id, {
                                              serialDraft: e.target.value,
                                            });
                                            clearErrorKeys(`otherSerial:${item.id}`);
                                          }}
                                          placeholder="Escanea o escribe la serie en stock"
                                        />
                                      </label>
                                      <button
                                        type="button"
                                        disabled={
                                          busy ||
                                          validatingOtherLineId === item.id ||
                                          !sel.otherRep.serialDraft.trim()
                                        }
                                        className={SECONDARY_BUTTON_CLASS}
                                        onClick={() =>
                                          void validateOtherModelSerial(item)
                                        }
                                      >
                                        {validatingOtherLineId === item.id
                                          ? 'Validando…'
                                          : 'Validar serie'}
                                      </button>
                                    </div>
                                  )}
                                  <InlineFieldError
                                    message={fieldErrors[`otherSerial:${item.id}`]}
                                  />
                                </div>

                                <div
                                  className="sm:col-span-4"
                                  data-error-key={`otherPrice:${item.id}`}
                                >
                                  <label className="block">
                                    <span className={LABEL_CLASS}>
                                      Precio unitario (S/) *
                                    </span>
                                    <input
                                      type="number"
                                      min="0.01"
                                      step="0.01"
                                      className={TEXT_INPUT_CLASS}
                                      value={sel.otherRep.unitPrice}
                                      disabled={busy}
                                      onChange={(e) => {
                                        updateOtherRep(item.id, {
                                          unitPrice: e.target.value,
                                        });
                                        clearErrorKeys(
                                          `otherPrice:${item.id}`,
                                          'paymentBreakdown',
                                        );
                                      }}
                                      placeholder="0.00"
                                    />
                                  </label>
                                  <InlineFieldError
                                    message={fieldErrors[`otherPrice:${item.id}`]}
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-3">
                                <div data-error-key={`otherCatalog:${item.id}`}>
                                  <CatalogProductPicker
                                    id={`warranty-other-sku-${item.id}`}
                                    serialized={false}
                                    activeOnly={false}
                                    disabled={busy}
                                    label="Código (SKU) o producto por cantidad *"
                                    searchLabel="Escanear código (SKU) o buscar producto"
                                    onChange={() => {
                                      updateOtherRep(item.id, {
                                        qtyCatalog: null,
                                        userPickedQtyLoc: false,
                                        qtyCompanyId: '',
                                      });
                                      clearErrorKeys(
                                        `otherCatalog:${item.id}`,
                                        `otherLoc:${item.id}`,
                                        `otherComp:${item.id}`,
                                        `otherQty:${item.id}`,
                                      );
                                    }}
                                    onSelect={(catalogItem) => {
                                      updateOtherRep(item.id, {
                                        qtyCatalog: catalogItem,
                                        userPickedQtyLoc: false,
                                        qtyCompanyId: '',
                                      });
                                      clearErrorKeys(
                                        `otherCatalog:${item.id}`,
                                        `otherLoc:${item.id}`,
                                        `otherComp:${item.id}`,
                                        `otherQty:${item.id}`,
                                      );
                                    }}
                                  />
                                  <InlineFieldError
                                    message={fieldErrors[`otherCatalog:${item.id}`]}
                                  />
                                </div>

                                <div className="grid gap-3 sm:grid-cols-12 sm:items-start">
                                  <div
                                    className="sm:col-span-5"
                                    data-error-key={`otherLoc:${item.id}`}
                                  >
                                    <label className="block">
                                      <span className={LABEL_CLASS}>
                                        Sede de despacho *
                                      </span>
                                      <select
                                        className={TEXT_INPUT_CLASS}
                                        value={
                                          otherQtySelection?.effectiveLocationId ??
                                          (sel.otherRep.qtyLocationId || locationId)
                                        }
                                        disabled={busy || !sel.otherRep.qtyCatalog}
                                        onChange={(e) => {
                                          updateOtherRep(item.id, {
                                            qtyLocationId: e.target.value,
                                            userPickedQtyLoc: true,
                                            qtyCompanyId: '',
                                          });
                                          clearErrorKeys(
                                            `otherLoc:${item.id}`,
                                            `otherComp:${item.id}`,
                                            `otherQty:${item.id}`,
                                          );
                                        }}
                                      >
                                        {!sel.otherRep.qtyCatalog ? (
                                          <option value="">
                                            Primero elige un código (SKU)
                                          </option>
                                        ) : (
                                          locations.map((loc) => {
                                            const catId = sel.otherRep.qtyCatalog!.id;
                                            const stockLoaded =
                                              catalogQtyStocksMap[catId] !== undefined;
                                            const disp =
                                              otherQtySelection?.availByLocation[
                                                loc.id
                                              ] ?? 0;
                                            return (
                                              <option key={loc.id} value={loc.id}>
                                                {stockLoaded
                                                  ? `${loc.name} (disp.: ${disp})`
                                                  : loc.name}
                                              </option>
                                            );
                                          })
                                        )}
                                      </select>
                                    </label>
                                    <InlineFieldError
                                      message={fieldErrors[`otherLoc:${item.id}`]}
                                    />
                                  </div>

                                  {!strictSingleCompany &&
                                    otherQtySelection &&
                                    otherQtySelection.batchesInLocation.length > 1 && (
                                      <div
                                        className="sm:col-span-3"
                                        data-error-key={`otherComp:${item.id}`}
                                      >
                                        <label className="block">
                                          <span className={LABEL_CLASS}>
                                            Empresa del stock *
                                          </span>
                                          <select
                                            className={TEXT_INPUT_CLASS}
                                            value={
                                              otherQtySelection.effectiveCompanyId
                                            }
                                            disabled={busy}
                                            onChange={(e) => {
                                              updateOtherRep(item.id, {
                                                qtyCompanyId: e.target.value,
                                              });
                                              clearErrorKeys(
                                                `otherComp:${item.id}`,
                                                `otherQty:${item.id}`,
                                              );
                                            }}
                                          >
                                            {otherQtySelection.batchesInLocation.map(
                                              (batch) => (
                                                <option
                                                  key={batch.companyId}
                                                  value={batch.companyId}
                                                >
                                                  {batch.companyName ?? 'Empresa'} (disp.:{' '}
                                                  {batch.quantity})
                                                </option>
                                              ),
                                            )}
                                          </select>
                                        </label>
                                        <InlineFieldError
                                          message={fieldErrors[`otherComp:${item.id}`]}
                                        />
                                      </div>
                                    )}

                                  <div
                                    className={
                                      !strictSingleCompany &&
                                      otherQtySelection &&
                                      otherQtySelection.batchesInLocation.length > 1
                                        ? 'sm:col-span-2'
                                        : 'sm:col-span-3'
                                    }
                                    data-error-key={`otherQty:${item.id}`}
                                  >
                                    <label className="block">
                                      <span className={LABEL_CLASS}>Cantidad *</span>
                                      <input
                                        type="number"
                                        min={1}
                                        className={TEXT_INPUT_CLASS}
                                        value={sel.otherRep.qtyCount}
                                        disabled={busy || !sel.otherRep.qtyCatalog}
                                        onChange={(e) => {
                                          updateOtherRep(item.id, {
                                            qtyCount: e.target.value,
                                          });
                                          clearErrorKeys(
                                            `otherQty:${item.id}`,
                                            'paymentBreakdown',
                                          );
                                        }}
                                      />
                                    </label>
                                    <InlineFieldError
                                      message={fieldErrors[`otherQty:${item.id}`]}
                                    />
                                  </div>

                                  <div
                                    className={
                                      !strictSingleCompany &&
                                      otherQtySelection &&
                                      otherQtySelection.batchesInLocation.length > 1
                                        ? 'sm:col-span-2'
                                        : 'sm:col-span-4'
                                    }
                                    data-error-key={`otherPrice:${item.id}`}
                                  >
                                    <label className="block">
                                      <span className={LABEL_CLASS}>
                                        Precio unitario (S/) *
                                      </span>
                                      <input
                                        type="number"
                                        min="0.01"
                                        step="0.01"
                                        className={TEXT_INPUT_CLASS}
                                        value={sel.otherRep.unitPrice}
                                        disabled={busy || !sel.otherRep.qtyCatalog}
                                        onChange={(e) => {
                                          updateOtherRep(item.id, {
                                            unitPrice: e.target.value,
                                          });
                                          clearErrorKeys(
                                            `otherPrice:${item.id}`,
                                            'paymentBreakdown',
                                          );
                                        }}
                                        placeholder="0.00"
                                      />
                                    </label>
                                    <InlineFieldError
                                      message={fieldErrors[`otherPrice:${item.id}`]}
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Sección compartida: Datos del nuevo comprobante en CAMBIO_OTRO_MODELO */}
          {type === 'CAMBIO_OTRO_MODELO' && (
            <div className="space-y-3 rounded-lg border border-brand-200 bg-brand-50/40 p-3.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Datos del nuevo comprobante
              </h3>

              <div className="grid gap-3 sm:grid-cols-2">
                {!strictSingleCompany ? (
                  <div data-error-key="repCompanyId">
                    <label className="block">
                      <span className={LABEL_CLASS}>Empresa de facturación *</span>
                      <select
                        className={TEXT_INPUT_CLASS}
                        value={effectiveRepBillingCompanyId}
                        disabled={busy}
                        onChange={(e) => {
                          setRepBillingCompanyId(e.target.value);
                          clearErrorKeys('repCompanyId');
                        }}
                      >
                        {billingCompanies.map((comp) => (
                          <option key={comp.id} value={comp.id}>
                            {comp.name}
                            {comp.ruc ? ` · ${comp.ruc}` : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <InlineFieldError message={fieldErrors.repCompanyId} />
                  </div>
                ) : (
                  <div data-error-key="repCompanyId">
                    <span className={LABEL_CLASS}>Empresa de facturación</span>
                    <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                      {billingCompanies.find(
                        (c) => c.id === effectiveRepBillingCompanyId,
                      )?.name ?? sale.companyName}
                    </p>
                    <InlineFieldError message={fieldErrors.repCompanyId} />
                  </div>
                )}

                <label>
                  <span className={LABEL_CLASS}>Tipo de comprobante nuevo *</span>
                  <select
                    className={TEXT_INPUT_CLASS}
                    value={repReceiptType}
                    disabled={busy}
                    onChange={(e) =>
                      setRepReceiptType(e.target.value as ReceiptType)
                    }
                  >
                    {(Object.keys(RECEIPT_TYPE_LABELS) as ReceiptType[]).map((t) => (
                      <option key={t} value={t}>
                        {RECEIPT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div data-error-key="paymentBreakdown">
                <SalePaymentPanel
                  paymentMethod={repPaymentMethod}
                  paymentBreakdown={repPaymentBreakdown}
                  total={summary.replacementTotal}
                  onChangeMethod={(method) => {
                    setRepPaymentMethod(method);
                    clearErrorKeys('paymentBreakdown');
                  }}
                  onChangeBreakdown={(items) => {
                    setRepPaymentBreakdown(items);
                    clearErrorKeys('paymentBreakdown');
                  }}
                />
                <InlineFieldError message={fieldErrors.paymentBreakdown} />
              </div>
            </div>
          )}

          <div data-error-key="reason">
            <label className="block">
              <span className={LABEL_CLASS}>Motivo de la garantía *</span>
              <textarea
                rows={2}
                className={`${TEXT_INPUT_CLASS} h-20 resize-none`}
                value={reason}
                disabled={busy}
                onChange={(e) => {
                  setReason(e.target.value);
                  clearErrorKeys('reason');
                }}
                placeholder="Describe la falla reportada o el motivo de devolución"
              />
            </label>
            <InlineFieldError message={fieldErrors.reason} />
          </div>

          {/* Resumen en vivo de montos y documentos que se emitirán */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <p className="mb-1.5 font-semibold text-slate-900">
              Resumen de la operación
            </p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              <p>
                Productos marcados: <strong>{summary.selectedCount}</strong>
              </p>
              <p>
                Valor pagado devuelto:{' '}
                <strong className="tabular-nums">
                  S/ {summary.returnedPaidAmount.toFixed(2)}
                </strong>
              </p>
              {type === 'CAMBIO_OTRO_MODELO' && (
                <p>
                  Total nueva venta:{' '}
                  <strong className="tabular-nums">
                    S/ {summary.replacementTotal.toFixed(2)}
                  </strong>
                </p>
              )}
              {summary.refundAmount > 0 && (
                <p className="text-amber-900">
                  Monto a devolver al cliente:{' '}
                  <strong className="tabular-nums">
                    S/ {summary.refundAmount.toFixed(2)}
                  </strong>
                </p>
              )}
              {summary.extraChargedAmount > 0 && (
                <p className="text-emerald-900">
                  Diferencia a cobrar al cliente:{' '}
                  <strong className="tabular-nums">
                    S/ {summary.extraChargedAmount.toFixed(2)}
                  </strong>
                </p>
              )}
              {summary.refundAmount === 0 && summary.extraChargedAmount === 0 && (
                <p>
                  Diferencia de caja: <strong>S/ 0.00 (sin cobro ni reembolso)</strong>
                </p>
              )}
            </div>
            <p className="mt-2 border-t border-slate-200 pt-2 text-slate-600">
              Documentos a emitir:{' '}
              <strong className="text-slate-900">
                Acta de Garantía
                {(type === 'DEVOLUCION_DINERO' || type === 'CAMBIO_OTRO_MODELO') &&
                  sale.receiptType !== 'NOTA_VENTA' &&
                  ` + Nota de Crédito ${
                    sale.receiptType === 'FACTURA' ? 'FC01' : 'BC01'
                  } (${
                    summary.isTotalCredit
                      ? 'Cód. 06 Devolución total'
                      : 'Cód. 07 Devolución por ítem'
                  })`}
                {type === 'CAMBIO_OTRO_MODELO' &&
                  ` + Nueva ${RECEIPT_TYPE_LABELS[repReceiptType]}`}
              </strong>
            </p>
          </div>

          {submitServerError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {submitServerError}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className={PRIMARY_BUTTON_CLASS}
              onClick={() => void submitWarranty()}
            >
              {busy ? 'Procesando…' : 'Confirmar garantía'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
