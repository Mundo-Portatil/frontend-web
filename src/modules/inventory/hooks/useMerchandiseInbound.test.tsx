import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useMerchandiseInbound } from './useMerchandiseInbound';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import { listCategories } from '../services/categoryService';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { createCatalogItem } from '../services/catalogService';
import { validateSerials } from '../services/hardwareItemService';
import { receiveInventory } from '../services/inventoryInboundService';
import { useAuthStore } from '../../../stores/authStore';
import type { CatalogItem, CreateCatalogInput } from '../catalogModels';
import type { UnifiedInboundResult } from '../unifiedInboundModels';

vi.mock('../../foundation/locations/services/locationService', () => ({ listActiveLocations: vi.fn() }));
vi.mock('../services/categoryService', () => ({ listCategories: vi.fn() }));
vi.mock('../../foundation/companies/services/companyService', () => ({ listCompanies: vi.fn() }));
vi.mock('../services/catalogService', () => ({ createCatalogItem: vi.fn() }));
vi.mock('../services/hardwareItemService', () => ({ validateSerials: vi.fn() }));
vi.mock('../services/inventoryInboundService', () => ({ receiveInventory: vi.fn() }));
const productId = '123e4567-e89b-42d3-a456-426614174000';
const warehouse = { id: 'central', name: 'Depósito principal', type: 'ALMACEN_CENTRAL' as const, active: true, createdAt: '' };
const category = { id: 'category', name: 'Equipos', description: null, active: true, createdAt: '' };
const company = { id: 'company', name: 'Mundo Portátil S.A.C.', ruc: '20601234567', address: 'Tacna', active: true, createdAt: '', updatedAt: '' };
const entries = (serials: string[]) => serials.map((serialNumber) => ({ serialNumber, color: '', companyId: company.id }));
const input: CreateCatalogInput = { brand: 'Marca', model: 'X', categoryId: category.id, isSerialized: true };
const product = { ...input, id: productId, isSerialized: true, active: true, isSecondHand: false, minStockThreshold: 2 } as CatalogItem;
const receipt: UnifiedInboundResult = {
  batchId: 'batch', locationId: warehouse.id, locationName: warehouse.name, totalItems: 1, totalUnits: 5,
  results: [{ catalogId: productId, catalogSku: 'LAP-X', catalogBrand: 'Marca', catalogModel: 'X', quantity: 5, hasSerialNumbers: true, serialsCreated: ['S1', 'S2', 'S3', 'S4', 'S5'], totalStockResulting: 130 }],
  createdAt: '2026-11-21T10:00:00Z',
};
beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ status: 'authenticated', user: { id: 'admin', name: 'Ana', email: 'ana@mp.pe', role: 'ADMIN', active: true } });
  vi.mocked(listActiveLocations).mockResolvedValue([warehouse, { ...warehouse, id: 'puesto', name: 'Almacén Central', type: 'PUESTO' }]);
  vi.mocked(listCategories).mockResolvedValue([category]);
  vi.mocked(listCompanies).mockResolvedValue([company]);
  vi.mocked(validateSerials).mockResolvedValue({ allValid: true, existingSerials: [] });
  vi.mocked(createCatalogItem).mockResolvedValue(product);
  vi.mocked(receiveInventory).mockResolvedValue(receipt);
});
async function mount() {
  const view = renderHook(() => useMerchandiseInbound());
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  act(() => view.result.current.setPurchasePrice('100'));
  return view;
}

it('requires a valid purchase price before reviewing an inbound', async () => {
  const { result } = await mount();
  act(() => { result.current.setModel({ kind: 'existing', item: { ...product, isSerialized: false } }); result.current.setAllocations([{ companyId: company.id, quantity: '2' }]); result.current.setPurchasePrice(''); });
  await act(async () => result.current.prepare());
  expect(result.current.error).toContain('precio de compra válido');
  expect(result.current.review).toBeNull();
  act(() => result.current.setPurchasePrice('-1'));
  await act(async () => result.current.prepare());
  expect(result.current.review).toBeNull();
  act(() => result.current.setPurchasePrice('0'));
  await act(async () => result.current.prepare());
  expect(result.current.review?.purchasePrice).toBe(0);
  act(() => result.current.setModel(null));
  expect(result.current.purchasePrice).toBe('');
});

it('creates one model and admits five serialized units through the unified endpoint without a client location', async () => {
  const { result } = await mount();
  act(() => {
    result.current.setModel({ kind: 'new', input });
    result.current.setQuantity('5');
    result.current.setSerialEntries(entries(['s1', 's2', 's3', 's4', 's5']));
  });
  await act(async () => result.current.prepare());
  expect(createCatalogItem).not.toHaveBeenCalled();
  expect(validateSerials).toHaveBeenCalledWith(['S1', 'S2', 'S3', 'S4', 'S5']);
  await act(async () => result.current.confirm());
  expect(createCatalogItem).toHaveBeenCalledTimes(1);
  expect(createCatalogItem).toHaveBeenCalledWith({ ...input, active: true });
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: warehouse.id, items: [{ catalogId: productId, quantity: 5, hasSerialNumbers: true, purchasePrice: 100, serialEntries: ['S1', 'S2', 'S3', 'S4', 'S5'].map((serialNumber) => ({ serialNumber, companyId: company.id })) }] });
  expect(result.current.result).toEqual(receipt);
});

it('replenishes an existing quantity model without creating another catalogue entry or asking for serials', async () => {
  const { result } = await mount();
  act(() => { result.current.setModel({ kind: 'existing', item: { ...product, isSerialized: false } }); result.current.setAllocations([{ companyId: company.id, quantity: '30' }]); });
  await act(async () => result.current.prepare());
  await act(async () => result.current.confirm());
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: warehouse.id, items: [{ catalogId: productId, quantity: 30, hasSerialNumbers: false, companyId: company.id, purchasePrice: 100 }] });
  expect(createCatalogItem).not.toHaveBeenCalled();
  expect(validateSerials).not.toHaveBeenCalled();
  expect(result.current.result).toEqual(receipt);
});

it('assigns each series and each quantity line to its company in one receipt', async () => {
  const other = { ...company, id: 'other', name: 'Importadora Tacna', ruc: '20607654321' };
  vi.mocked(listCompanies).mockResolvedValue([company, other]);
  const { result } = await mount();
  act(() => {
    result.current.setModel({ kind: 'existing', item: product });
    result.current.setQuantity('2');
    result.current.setSerialEntries([
      { serialNumber: 'sn-a', color: '  negro  ', companyId: company.id },
      { serialNumber: 'sn-b', color: '  gris   ESPACIAL ', companyId: other.id },
      { serialNumber: 'sn-c', color: '   ', companyId: company.id },
    ]);
    result.current.setQuantity('3');
  });
  await act(async () => result.current.prepare());
  await act(async () => result.current.confirm());
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: warehouse.id, items: [{ catalogId: productId, quantity: 3, hasSerialNumbers: true, purchasePrice: 100, serialEntries: [
    { serialNumber: 'SN-A', color: 'Negro', companyId: company.id },
    { serialNumber: 'SN-B', color: 'Gris espacial', companyId: other.id },
    { serialNumber: 'SN-C', companyId: company.id },
  ] }] });
  act(() => result.current.reset());
  act(() => {
    result.current.setModel({ kind: 'existing', item: { ...product, isSerialized: false } });
    result.current.setAllocations([{ companyId: company.id, quantity: '20' }, { companyId: other.id, quantity: '10' }]);
    result.current.setPurchasePrice('100');
  });
  await act(async () => result.current.prepare());
  await act(async () => result.current.confirm());
  expect(receiveInventory).toHaveBeenLastCalledWith({ locationId: warehouse.id, items: [
    { catalogId: productId, quantity: 20, hasSerialNumbers: false, companyId: company.id, purchasePrice: 100 },
    { catalogId: productId, quantity: 10, hasSerialNumbers: false, companyId: other.id, purchasePrice: 100 },
  ] });
});

it('rejects missing and duplicate series before creating the model, and reports server duplicates', async () => {
  const { result } = await mount();
  act(() => { result.current.setModel({ kind: 'new', input }); result.current.setQuantity('2'); result.current.setSerialEntries(entries(['S1'])); });
  await act(async () => result.current.prepare());
  expect(result.current.error).toContain('una serie por cada unidad');
  act(() => result.current.setSerialEntries(entries(['S1', 's1'])));
  await act(async () => result.current.prepare());
  expect(result.current.error).toContain('repetidos');
  expect(validateSerials).not.toHaveBeenCalled();
  act(() => result.current.setSerialEntries(entries(['S1', 'S2'])));
  vi.mocked(validateSerials).mockResolvedValue({ allValid: false, existingSerials: ['S1'] });
  await act(async () => result.current.prepare());
  expect(result.current.error).toContain('Series ya registradas: S1');
  expect(createCatalogItem).not.toHaveBeenCalled();
  expect(result.current.review).toBeNull();
});

it('requires an active company per series and prevents duplicate quantity allocations', async () => {
  const { result } = await mount();
  act(() => {
    result.current.setModel({ kind: 'existing', item: product });
    result.current.setSerialEntries([{ serialNumber: 'SN1', color: '', companyId: '' }]);
  });
  await act(async () => result.current.prepare());
  expect(result.current.error).toContain('empresa activa para cada serie');
  expect(validateSerials).not.toHaveBeenCalled();
  act(() => {
    result.current.setModel({ kind: 'existing', item: { ...product, isSerialized: false } });
    result.current.setAllocations([{ companyId: company.id, quantity: '2' }, { companyId: company.id, quantity: '3' }]);
  });
  await act(async () => result.current.prepare());
  expect(result.current.error).toContain('una sola vez');
  expect(receiveInventory).not.toHaveBeenCalled();
});

it('blocks admission when there are no active locations', async () => {
  vi.mocked(listActiveLocations).mockResolvedValue([]);
  const { result } = await mount();
  expect(result.current.selectedLocation).toBeNull();
  expect(result.current.referenceError).toContain('No hay ubicaciones activas');
  act(() => result.current.setModel({ kind: 'new', input }));
  await act(async () => result.current.prepare());
  expect(result.current.review).toBeNull();
  expect(createCatalogItem).not.toHaveBeenCalled();
});

it('defaults to the central warehouse and allows selecting a puesto for direct inbound', async () => {
  const { result } = await mount();
  expect(result.current.selectedLocation?.id).toBe(warehouse.id);
  expect(result.current.locations).toHaveLength(2);
  act(() => {
    result.current.setLocationId('puesto');
    result.current.setModel({ kind: 'existing', item: { ...product, isSerialized: false } });
    result.current.setAllocations([{ companyId: company.id, quantity: '4' }]);
  });
  await act(async () => result.current.prepare());
  expect(result.current.review?.location.id).toBe('puesto');
  await act(async () => result.current.confirm());
  expect(receiveInventory).toHaveBeenCalledWith({
    locationId: 'puesto',
    items: [{ catalogId: productId, quantity: 4, hasSerialNumbers: false, companyId: company.id, purchasePrice: 100 }],
  });
  act(() => result.current.reset());
  expect(result.current.locationId).toBe(warehouse.id);
});

it('retains the already-created model after a rejected admission and retries stock without duplicating the model', async () => {
  const quantityInput = { ...input, isSerialized: false };
  vi.mocked(createCatalogItem).mockResolvedValue({ ...product, isSerialized: false });
  vi.mocked(receiveInventory).mockRejectedValueOnce({ kind: 'validation', status: 400, message: 'Revisa la cantidad' }).mockResolvedValueOnce(receipt);
  const { result } = await mount();
  act(() => { result.current.setModel({ kind: 'new', input: quantityInput }); result.current.setAllocations([{ companyId: company.id, quantity: '30' }]); });
  await act(async () => result.current.prepare());
  await act(async () => result.current.confirm());
  expect(result.current.createdModel?.id).toBe(productId);
  expect(result.current.result).toBeNull();
  expect(result.current.error).toBe('Revisa la cantidad');
  act(() => { result.current.editReview(); result.current.setAllocations([{ companyId: company.id, quantity: '31' }]); });
  await act(async () => result.current.prepare());
  await act(async () => result.current.confirm());
  expect(createCatalogItem).toHaveBeenCalledTimes(1);
  expect(receiveInventory).toHaveBeenLastCalledWith({ locationId: warehouse.id, items: [{ catalogId: productId, quantity: 31, hasSerialNumbers: false, companyId: company.id, purchasePrice: 100 }] });
  expect(result.current.result).toEqual(receipt);
});

it('blocks a blind retry when a mutation response is uncertain', async () => {
  vi.mocked(receiveInventory).mockRejectedValue({ kind: 'network', message: 'Sin conexión' });
  const { result } = await mount();
  act(() => { result.current.setModel({ kind: 'existing', item: { ...product, isSerialized: false } }); result.current.setAllocations([{ companyId: company.id, quantity: '30' }]); });
  await act(async () => result.current.prepare());
  await act(async () => result.current.confirm());
  expect(result.current.uncertain).toBe(true);
  expect(result.current.result).toBeNull();
  await act(async () => { await result.current.confirm(); result.current.reset(); });
  expect(receiveInventory).toHaveBeenCalledTimes(1);
  expect(result.current.uncertain).toBe(true);
});

it('rejects used quantity models and prevents non-admin confirmation', async () => {
  const { result } = await mount();
  act(() => result.current.setModel({ kind: 'existing', item: { ...product, isSecondHand: true, isSerialized: false } }));
  await act(async () => result.current.prepare());
  expect(result.current.error).toContain('control individual');
  act(() => { result.current.setModel({ kind: 'existing', item: { ...product, isSerialized: false } }); result.current.setAllocations([{ companyId: company.id, quantity: '1' }]); });
  await act(async () => result.current.prepare());
  act(() => useAuthStore.setState((state) => ({ user: { ...state.user!, role: 'VENDEDOR' } })));
  await act(async () => result.current.confirm());
  expect(receiveInventory).not.toHaveBeenCalled();
});

it('allows the warehouse manager to confirm a receipt', async () => {
  const { result } = await mount();
  act(() => {
    useAuthStore.setState((state) => ({ user: { ...state.user!, role: 'ENCARGADO_ALMACEN' } }));
    result.current.setModel({ kind: 'existing', item: { ...product, isSerialized: false } });
    result.current.setAllocations([{ companyId: company.id, quantity: '1' }]);
  });
  await act(async () => result.current.prepare());
  await act(async () => result.current.confirm());
  expect(receiveInventory).toHaveBeenCalledTimes(1);
});


it('creates a used serialized model and receives it with the purchase price', async () => {
  const usedInput = { ...input, isSecondHand: true, isSerialized: true, minStockThreshold: 0 };
  vi.mocked(createCatalogItem).mockResolvedValue({ ...product, ...usedInput });
  const { result } = await mount();
  act(() => { result.current.setModel({ kind: 'new', input: usedInput }); result.current.setSerialEntries(entries(['RAM-8GB-001'])); });
  await act(async () => result.current.prepare());
  expect(result.current.review).not.toBeNull();
  await act(async () => result.current.confirm());
  expect(createCatalogItem).toHaveBeenCalledWith({ ...usedInput, active: true });
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: warehouse.id, items: [{ catalogId: productId, quantity: 1, hasSerialNumbers: true, purchasePrice: 100, serialEntries: [{ serialNumber: 'RAM-8GB-001', companyId: company.id }] }] });
  expect(result.current.result).toEqual(receipt);
});
