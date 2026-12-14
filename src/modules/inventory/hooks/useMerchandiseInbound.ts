import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '../../../stores/authStore';
import { getAccessToken } from '../../../config/authToken';
import { asAppError } from '../../../services/api/errors';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import type { Location } from '../../foundation/locations/models';
import { listCategories } from '../services/categoryService';
import { listCompanies } from '../../foundation/companies/services/companyService';
import type { Company } from '../../foundation/companies/models';
import { createCatalogItem } from '../services/catalogService';
import { validateSerials } from '../services/hardwareItemService';
import { receiveInventory } from '../services/inventoryInboundService';
import type { CatalogItem, CreateCatalogInput } from '../catalogModels';
import { canonicalColorName } from '../components/colorOptions';
import type { Category } from '../models';
import type { UnifiedInboundResult } from '../unifiedInboundModels';

export type IntakeModel = { kind: 'existing'; item: CatalogItem } | { kind: 'new'; input: CreateCatalogInput };
export interface IntakeReview {
  model: IntakeModel;
  location: Location;
  quantity: number;
  purchasePrice: number;
  serialEntries: { serialNumber: string; color?: string; companyId: string }[];
  allocations: { companyId: string; quantity: number }[];
}
export type IntakeResult = UnifiedInboundResult;

function canReceive() {
  return ['ADMIN', 'ENCARGADO_ALMACEN'].includes(useAuthStore.getState().user?.role ?? '');
}

export function resolveInboundLocations(locations: Location[]): Location[] {
  const active = locations.filter((location) => location.active);
  if (!active.length) {
    throw new Error('No hay ubicaciones activas. Solicita su configuración antes de ingresar mercancía.');
  }
  return [...active].sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === 'ALMACEN_CENTRAL' ? -1 : 1;
    }
    return a.name.localeCompare(b.name, 'es');
  });
}

export function resolveDefaultInboundLocation(locations: Location[]): Location | null {
  return locations.find((location) => location.type === 'ALMACEN_CENTRAL') ?? locations[0] ?? null;
}

export function intakeModelData(model: IntakeModel) {
  return model.kind === 'existing' ? model.item : model.input;
}


export function useMerchandiseInbound() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationId, setLocationIdState] = useState('');
  const [loading, setLoading] = useState(true);
  const [referenceError, setReferenceError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [model, setModelState] = useState<IntakeModel | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [serialEntries, setSerialEntries] = useState<{ serialNumber: string; color: string; companyId: string }[]>([]);
  const [allocations, setAllocations] = useState<{ companyId: string; quantity: string }[]>([{ companyId: '', quantity: '1' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<IntakeReview | null>(null);
  const [createdModel, setCreatedModel] = useState<CatalogItem | null>(null);
  const [result, setResult] = useState<IntakeResult | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const operationPending = useRef(false);
  const createdModelRef = useRef<CatalogItem | null>(null);
  const mounted = useRef(true);
  const selectedLocation = locations.find((location) => location.id === locationId) ?? null;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    let current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setReferenceError(null);
    setLocations([]);
    setLocationIdState('');
    void Promise.all([listActiveLocations(), listCategories({ active: true }), listCompanies({ active: true })])
      .then(([rawLocations, groups, activeCompanies]) => {
        if (!current) return;
        const resolved = resolveInboundLocations(rawLocations);
        setCategories(groups);
        setCompanies(activeCompanies);
        setLocations(resolved);
        setLocationIdState(resolveDefaultInboundLocation(resolved)?.id ?? '');
      })
      .catch((failure: unknown) => {
        if (current) setReferenceError(failure instanceof Error ? failure.message : asAppError(failure).message);
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [revision]);

  function setLocationId(next: string) {
    if (operationPending.current || uncertain) return;
    setLocationIdState(next);
    setReview(null);
    setError(null);
  }

  function setModel(next: IntakeModel | null) {
    if (operationPending.current || createdModelRef.current || uncertain) return;
    const sameNewDraft = next?.kind === 'new' && model?.kind === 'new'
      && (next.input.isSerialized !== false) === (model.input.isSerialized !== false);
    if (model && (!next || model.kind !== next.kind || (model.kind === 'existing' && next.kind === 'existing' && model.item.id !== next.item.id))) setPurchasePrice('');
    setModelState(next);
    if (!sameNewDraft) setSerialEntries([]);
    setReview(null);
    setError(null);
  }

  async function prepare() {
    if (operationPending.current || uncertain || result || !canReceive()) return;
    operationPending.current = true;
    setError(null);
    const token = getAccessToken();
    const accountId = useAuthStore.getState().user?.id;
    setBusy(true);
    try {
      if (!selectedLocation || loading || referenceError) throw new Error('Selecciona una ubicación de destino activa.');
      if (!model) throw new Error('Selecciona un modelo existente o completa los datos de uno nuevo.');
      const price = Number(purchasePrice);
      if (!purchasePrice.trim() || !Number.isFinite(price) || price < 0) throw new Error('Indica un precio de compra válido, igual o mayor que cero.');
      const product = intakeModelData(model);
      if (product.isSecondHand && product.isSerialized === false) throw new Error('Los productos de segunda mano deben registrarse una por una, con serie o código. Selecciona un modelo con control individual.');
      if (model.kind === 'existing' && !model.item.active) throw new Error('Selecciona un modelo activo.');
      const isSerialized = product.isSerialized !== false;
      const parsedAllocations = isSerialized ? [] : allocations.map((row) => ({ companyId: row.companyId, quantity: Number(row.quantity) }));
      if (!isSerialized && (parsedAllocations.length === 0 || parsedAllocations.some((row, index) => !allocations[index].quantity.trim() || !Number.isSafeInteger(row.quantity) || row.quantity < 1))) throw new Error('Indica una cantidad entera mayor que cero para cada empresa.');
      const count = isSerialized ? Number(quantity) : parsedAllocations.reduce((sum, row) => sum + row.quantity, 0);
      if (!Number.isSafeInteger(count) || count < 1) throw new Error('Indica una cantidad entera mayor que cero.');
      if (isSerialized && (!quantity.trim() || serialEntries.length < count)) throw new Error('Ingresa una serie por cada unidad recibida.');
      const entries = isSerialized ? serialEntries.slice(0, count).map((entry) => ({ serialNumber: entry.serialNumber.trim().toUpperCase(), color: canonicalColorName(entry.color), companyId: entry.companyId })) : [];
      const serials = entries.map((entry) => entry.serialNumber);
      if (entries.some((entry) => !entry.serialNumber)) throw new Error('Completa la serie de cada unidad.');
      if (entries.some((entry) => !entry.companyId || !companies.some((company) => company.id === entry.companyId))) throw new Error('Selecciona una empresa activa para cada serie.');
      if (parsedAllocations.some((row) => !row.companyId || !companies.some((company) => company.id === row.companyId))) throw new Error('Selecciona una empresa activa para cada cantidad.');
      if (new Set(parsedAllocations.map((row) => row.companyId)).size !== parsedAllocations.length) throw new Error('Cada empresa debe aparecer una sola vez. Suma sus cantidades en una fila.');
      if (new Set(serials).size !== serials.length) throw new Error('Hay números de serie repetidos en este ingreso.');
      if (serials.length) {
        const validation = await validateSerials(serials);
        if (!validation.allValid) throw new Error(`Series ya registradas: ${validation.existingSerials.join(', ')}`);
      }
      if (!mounted.current || getAccessToken() !== token || useAuthStore.getState().user?.id !== accountId || !canReceive()) return;
      setReview({ model, location: selectedLocation, quantity: count, purchasePrice: price, serialEntries: entries, allocations: parsedAllocations });
    } catch (failure) {
      if (mounted.current && getAccessToken() === token && useAuthStore.getState().user?.id === accountId) setError(failure instanceof Error ? failure.message : asAppError(failure).message);
    } finally {
      operationPending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function confirm() {
    if (!review || operationPending.current || uncertain || result || !canReceive()) return;
    operationPending.current = true;
    setBusy(true);
    setError(null);
    const token = getAccessToken();
    const accountId = useAuthStore.getState().user?.id;
    const currentSession = () => mounted.current && getAccessToken() === token && useAuthStore.getState().user?.id === accountId && canReceive();
    let writeStarted = false;
    try {
      let product: CatalogItem;
      if (review.model.kind === 'existing') product = review.model.item;
      else if (createdModelRef.current) product = createdModelRef.current;
      else {
        writeStarted = true;
        product = await createCatalogItem({ ...review.model.input, active: true });
        if (!currentSession()) return;
        createdModelRef.current = product;
        setCreatedModel(product);
      }
      if (!currentSession()) return;
      writeStarted = true;
      const saved = await receiveInventory({
        locationId: review.location.id,
        items: product.isSerialized
          ? [{ catalogId: product.id, quantity: review.quantity, hasSerialNumbers: true, purchasePrice: review.purchasePrice, serialEntries: review.serialEntries.map((entry) => ({ serialNumber: entry.serialNumber, companyId: entry.companyId, ...(entry.color ? { color: entry.color } : {}) })) }]
          : review.allocations.map((row) => ({ catalogId: product.id, quantity: row.quantity, hasSerialNumbers: false, companyId: row.companyId, purchasePrice: review.purchasePrice })),
      });
      if (!currentSession()) return;
      setResult(saved);
      setReview(null);
    } catch (failure) {
      if (!currentSession()) return;
      const appError = asAppError(failure);
      if (writeStarted && (appError.kind === 'network' || appError.kind === 'server' || appError.status === undefined && appError.kind === 'unknown')) {
        setUncertain(true);
        setError('No pudimos confirmar el resultado. Revisa el inventario antes de realizar otro ingreso; no se reenviará esta operación.');
      } else {
        setError(appError.message);
      }
    } finally {
      operationPending.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function editReview() {
    if (!operationPending.current && !uncertain) { setReview(null); setError(null); }
  }
  function reset() {
    if (operationPending.current || uncertain) return;
    createdModelRef.current = null;
    setCreatedModel(null); setLocationIdState(resolveDefaultInboundLocation(locations)?.id ?? ''); setModelState(null); setQuantity('1'); setPurchasePrice(''); setSerialEntries([]); setAllocations([{ companyId: '', quantity: '1' }]);
    setError(null); setReview(null); setResult(null);
  }

  return { categories, companies, locations, locationId, setLocationId, selectedLocation, loading, referenceError, reloadReferences: () => setRevision((value) => value + 1), model, setModel, quantity, setQuantity, purchasePrice, setPurchasePrice, serialEntries, setSerialEntries, allocations, setAllocations, busy, error, review, prepare, confirm, editReview, createdModel, result, uncertain, reset };
}
