import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { selectCatalogProduct } from '../../../test/selectCatalogProduct';
import { QuantityStockPage } from './QuantityStockPage';
import * as service from '../services/quantityStockService';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { listLocations } from '../../foundation/locations/services/locationService';
import { listCategories } from '../services/categoryService';
import { listCatalog, getCatalogDetail } from '../services/catalogService';
import { listHardwareUnits } from '../services/hardwareReadService';
import { useAuthStore } from '../../../stores/authStore';
import type { CatalogItem } from '../catalogModels';
vi.mock('../services/quantityStockService', () => ({ listQuantityStock: vi.fn(), inboundQuantityStock: vi.fn(), adjustQuantityStock: vi.fn(), updateQuantityStock: vi.fn() }));
vi.mock('../../foundation/companies/services/companyService', () => ({ listCompanies: vi.fn() }));
vi.mock('../services/categoryService', () => ({ listCategories: vi.fn() }));
vi.mock('../services/catalogService', () => ({ listCatalog: vi.fn(), getCatalogDetail: vi.fn() }));
vi.mock('../services/hardwareReadService', () => ({ listHardwareUnits: vi.fn(), getHardwareLifecycle: vi.fn(), getAvailableSerials: vi.fn() }));
vi.mock('../../foundation/locations/services/locationService', () => ({ listLocations: vi.fn() }));
const placeId = '123e4567-e89b-42d3-a456-426614174000';
const productId = '223e4567-e89b-42d3-a456-426614174000';
const categoryId = '323e4567-e89b-42d3-a456-426614174000';
const stock = { id: 'stock', catalogId: productId, catalogBrand: 'Mouse', catalogModel: 'Logitech', catalogSku: 'M170', locationId: placeId, locationName: 'Almacén central', quantity: 2, costPrice: 10, salePrice: 20, minStockThreshold: 5, isLowStock: true, updatedAt: '2026-11-14T21:40:00Z' };
const session = { id: 'self', name: 'Ana', email: 'a@mp.pe', role: 'ADMIN' as const, active: true };
beforeEach(() => {
  vi.resetAllMocks(); useAuthStore.setState({ status: 'authenticated', user: session });
  vi.mocked(service.listQuantityStock).mockResolvedValue({ items: [stock], total: 101, page: 1, limit: 50 });
  vi.mocked(listLocations).mockResolvedValue([{ id: placeId, name: 'Almacén central', active: true, type: 'ALMACEN_CENTRAL', createdAt: '' }]);
  vi.mocked(listCategories).mockResolvedValue([{ id: categoryId, name: 'Accesorios', description: null, active: true, createdAt: '' }]);
  vi.mocked(listCatalog).mockResolvedValue({ items: [{ id: productId, name: 'Mouse Logitech', sku: 'M170', isSerialized: false, active: true } as CatalogItem], page: 1, limit: 50, total: 1 });
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
  vi.mocked(getCatalogDetail).mockResolvedValue({ item: { id: productId, isSerialized: false } as CatalogItem, categoryName: '', stockSummary: [], totalStockOverall: 2 });
});
describe('QuantityStockPage', () => {
  it.each(['ADMIN', 'VENDEDOR', 'TECNICO'] as const)('allows %s to consult and limits mutations to admin', async (role) => {
    useAuthStore.setState({ user: { ...session, role } }); render(<MemoryRouter><QuantityStockPage /></MemoryRouter>);
    expect(await screen.findByText('Mouse Logitech')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Cargando ubicaciones y categorías…')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Agregar o corregir cantidades' })).not.toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '2' })).toBeInTheDocument();
  });
  it('applies real filters with page reset and paginates', async () => {
    const user = userEvent.setup(); render(<MemoryRouter><QuantityStockPage /></MemoryRouter>); await screen.findByText('Mouse Logitech');
    await waitFor(() => expect(listCatalog).toHaveBeenCalledWith({ page: 1, limit: 50 }, expect.any(AbortSignal)));
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(service.listQuantityStock).toHaveBeenLastCalledWith({ page: 2, limit: 50 }, expect.any(AbortSignal)));
    await user.selectOptions(screen.getByLabelText('Filtrar por ubicación'), placeId);
    await user.click(screen.getByText('Más filtros'));
    await user.selectOptions(screen.getByLabelText('Filtrar por categoría'), categoryId);
    await selectCatalogProduct(user, 'Filtrar por producto', 'Mouse Logitech · M170');
    await user.click(screen.getByLabelText('Solo stock bajo'));
    expect(screen.queryByRole('button', { name: 'Aplicar filtros' })).not.toBeInTheDocument();
    await waitFor(() => expect(service.listQuantityStock).toHaveBeenLastCalledWith({ page: 1, limit: 50, locationId: placeId, categoryId, catalogItemId: productId, lowStock: true }, expect.any(AbortSignal)));
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await waitFor(() => expect(service.listQuantityStock).toHaveBeenLastCalledWith({ page: 1, limit: 50 }, expect.any(AbortSignal)));
    expect(screen.getByRole('combobox', { name: 'Filtrar por producto' })).toHaveValue('');
  });
  it('keeps stock queries read-only even for administrators', async () => {
    render(<MemoryRouter><QuantityStockPage /></MemoryRouter>);
    await screen.findByText('Mouse Logitech');
    expect(screen.queryByRole('button', { name: 'Agregar o corregir cantidades' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Cantidad que ingresa')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Nueva cantidad total')).not.toBeInTheDocument();
    expect(service.inboundQuantityStock).not.toHaveBeenCalled();
    expect(service.adjustQuantityStock).not.toHaveBeenCalled();
  });
  it('shows errors and retries empty lists', async () => {
    vi.mocked(service.listQuantityStock).mockRejectedValueOnce({ kind: 'network', message: 'Sin conexión' }).mockResolvedValueOnce({ items: [], total: 0, page: 1, limit: 50 });
    render(<MemoryRouter><QuantityStockPage /></MemoryRouter>); await screen.findByText('Sin conexión');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('No hay existencias para estos filtros.')).toBeInTheDocument();
  });
});


it.each(['ADMIN', 'VENDEDOR', 'TECNICO'] as const)('does not reopen old movement forms from a bookmarked stock query (%s)', async (role) => {
  useAuthStore.setState({ user: { ...session, role } });
  render(<MemoryRouter initialEntries={['/inventory/stock?operation=inbound']}><QuantityStockPage /></MemoryRouter>);
  await screen.findByText('Mouse Logitech');
  expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Cantidad que ingresa')).not.toBeInTheDocument();
});

it('distinguishes catalogue models from recorded stock when there are no quantities', async () => {
  vi.mocked(service.listQuantityStock).mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
  render(<MemoryRouter><QuantityStockPage /></MemoryRouter>);
  await screen.findByText('No hay existencias para estos filtros.');
  expect(screen.getByText('Los productos del catálogo aparecen aquí después de registrar cantidades.')).toBeInTheDocument();
});

it('shows both serialized products and quantity products grouped by location and allows expanding serial units', async () => {
  const serializedItem = {
    id: 'unit-1',
    serialNumber: 'SN-LENOVO-01',
    catalogId: 'cat-lenovo',
    catalogName: 'Lenovo LOQ 15arp10',
    catalogSku: 'LEN-15',
    locationId: placeId,
    locationName: 'Almacén central',
    status: 'EN_STOCK' as const,
    costPrice: 800,
    salePrice: 1200,
    createdAt: '2026-11-20T10:00:00Z',
    updatedAt: '2026-11-20T10:00:00Z',
  };
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [serializedItem], total: 51, page: 1, limit: 50 });
  vi.mocked(service.listQuantityStock).mockResolvedValue({ items: [stock, { ...stock, id: 'serial-stock', catalogId: serializedItem.catalogId, catalogBrand: 'Lenovo', catalogModel: 'LOQ 15arp10', catalogSku: 'LEN-15', quantity: 1200 }], total: 2, page: 1, limit: 50 });
  vi.mocked(getCatalogDetail).mockImplementation(async id => ({ item: { id, isSerialized: id === serializedItem.catalogId } as CatalogItem, categoryName: '', stockSummary: [], totalStockOverall: 1200 }));
  const user = userEvent.setup();
  render(<MemoryRouter><QuantityStockPage /></MemoryRouter>);

  // Both should be visible
  expect(await screen.findByText('Mouse Logitech')).toBeInTheDocument();
  expect(screen.getAllByText('Por cantidad').length).toBeGreaterThanOrEqual(1);
  expect(screen.getByText('Lenovo LOQ 15arp10')).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: '1200' })).toBeInTheDocument();
  expect(listHardwareUnits).not.toHaveBeenCalled();
  await screen.findByRole('button', { name: 'Ver unidades' });
  expect(screen.getAllByText('Por serie').length).toBeGreaterThanOrEqual(1);

  // Verify units action without quantity inside the button
  const viewUnitsBtn = screen.getByRole('button', { name: 'Ver unidades' });
  expect(viewUnitsBtn).toBeInTheDocument();
  await user.click(viewUnitsBtn);
  expect(screen.getByRole('dialog', { name: 'Unidades disponibles' })).toBeInTheDocument();
  expect(await screen.findByText('SN-LENOVO-01')).toBeInTheDocument();
  expect(getCatalogDetail).toHaveBeenCalledTimes(2);
  await user.click(screen.getByRole('button', { name: 'Más unidades' }));
  await waitFor(() => expect(listHardwareUnits).toHaveBeenLastCalledWith({ catalogItemId: serializedItem.catalogId, locationId: placeId, status: 'EN_STOCK', page: 2, limit: 50 }, expect.any(AbortSignal)));

  // Close modal
  await user.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  // Filter by control type: Por serie
  await user.click(screen.getByText('Más filtros'));
  await user.selectOptions(screen.getByLabelText('Tipo de control (esta página)'), 'SERIAL');
  expect(screen.queryByText('Mouse Logitech')).not.toBeInTheDocument();
  expect(screen.getByText('Lenovo LOQ 15arp10')).toBeInTheDocument();

  // Filter by control type: Por cantidad
  await user.selectOptions(screen.getByLabelText('Tipo de control (esta página)'), 'QUANTITY');
  expect(screen.getByText('Mouse Logitech')).toBeInTheDocument();
  expect(screen.queryByText('Lenovo LOQ 15arp10')).not.toBeInTheDocument();
});

it('correctly resolves real brand, model, SKU and price for serialized products from catalog', async () => {
  const serializedRaw = {
    id: 'unit-raw',
    serialNumber: 'SN-LEN-RAW-99',
    catalogId: 'cat-laptop-loq',
    locationId: placeId,
    status: 'EN_STOCK' as const,
    costPrice: 900,
    salePrice: 1500,
    createdAt: '2026-11-21T10:00:00Z',
    updatedAt: '2026-11-21T10:00:00Z',
  };
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [serializedRaw], total: 1, page: 1, limit: 50 });
  const catalogDetailItem = {
    id: 'cat-laptop-loq',
    sku: 'LOQ-ARP9',
    name: 'Lenovo LOQ ARP9',
    brand: 'Lenovo',
    model: 'LOQ ARP9',
    categoryId,
    processor: 'AMD Ryzen 7',
    ramCapacity: '16GB',
    storageCapacity: '512GB',
    gpu: 'RTX 4060',
    screenSize: '15.6',
    isSerialized: true,
    minStockThreshold: 2,
    basePrice: 1500,
    isSecondHand: false,
    active: true,
    createdAt: '',
  };
  vi.mocked(getCatalogDetail).mockResolvedValue({
    item: catalogDetailItem,
    categoryName: 'Laptops',
    stockSummary: [],
    totalStockOverall: 1,
  });

  vi.mocked(service.listQuantityStock).mockResolvedValue({ items: [{ ...stock, catalogId: catalogDetailItem.id, catalogBrand: undefined, catalogModel: undefined, catalogSku: undefined }], total: 1, page: 1, limit: 50 });
  render(<MemoryRouter><QuantityStockPage /></MemoryRouter>);

  // Should display the enriched brand/model and SKU subtitle, avoiding "—" in code
  expect(await screen.findByText('Lenovo LOQ ARP9')).toBeInTheDocument();
  expect(screen.getByText('Código: LOQ-ARP9')).toBeInTheDocument();
  expect(screen.queryByRole('cell', { name: /Producto/ })).not.toBeInTheDocument();
});

it('does not claim empty stock when metadata needed by a local filter fails and can retry it', async () => {
  vi.mocked(getCatalogDetail).mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ item: { id: productId, isSerialized: true } as CatalogItem, categoryName: '', stockSummary: [], totalStockOverall: 2 });
  const user = userEvent.setup();
  render(<MemoryRouter><QuantityStockPage /></MemoryRouter>);
  await screen.findByText('No disponible');
  expect(screen.getByRole('cell', { name: '2' })).toBeInTheDocument();
  await user.click(screen.getByText('Más filtros'));
  await user.selectOptions(screen.getByLabelText('Tipo de control (esta página)'), 'SERIAL');
  expect(screen.getByText('No se pudieron comprobar todas las coincidencias.')).toBeInTheDocument();
  expect(screen.queryByText('No hay existencias para estos filtros.')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Reintentar detalles' }));
  expect(await screen.findByRole('cell', { name: '2' })).toBeInTheDocument();
  expect(screen.queryByText('No se pudieron comprobar todas las coincidencias.')).not.toBeInTheDocument();
  expect(getCatalogDetail).toHaveBeenCalledTimes(2);
});

it('resolves control type directly from GET /quantity-stock isSerialized without N+1 catalog detail calls', async () => {
  const quantityRow = { ...stock, id: 'row-qty', catalogId: 'cat-qty', catalogBrand: 'Logitech', catalogModel: 'M170', catalogSku: 'MOU-1', isSerialized: false, quantity: 15 };
  const serialRow = { ...stock, id: 'row-ser', catalogId: 'cat-ser', catalogBrand: 'Lenovo', catalogModel: 'LOQ 15', catalogSku: 'NB-1', isSerialized: true, quantity: 3 };
  vi.mocked(service.listQuantityStock).mockResolvedValue({ items: [quantityRow, serialRow], total: 2, page: 1, limit: 50 });
  const user = userEvent.setup();
  render(<MemoryRouter><QuantityStockPage /></MemoryRouter>);

  expect(await screen.findByText('Logitech M170')).toBeInTheDocument();
  expect(screen.getByText('Lenovo LOQ 15')).toBeInTheDocument();
  const tableRegion = screen.getByRole('region', { name: 'Listado de existencias' });
  expect(within(tableRegion).getByText('Por cantidad')).toBeInTheDocument();
  expect(within(tableRegion).getByText('Por serie')).toBeInTheDocument();
  expect(getCatalogDetail).not.toHaveBeenCalled();

  await user.click(screen.getByText('Más filtros'));
  await user.selectOptions(screen.getByLabelText('Tipo de control (esta página)'), 'SERIAL');
  expect(within(tableRegion).queryByText('Logitech M170')).not.toBeInTheDocument();
  expect(within(tableRegion).getByText('Lenovo LOQ 15')).toBeInTheDocument();
  expect(getCatalogDetail).not.toHaveBeenCalled();
});

it('lets inventory managers edit billing company and prices of quantity rows and hides Edit from sellers', async () => {
  const quantityRow = { ...stock, id: 'row-qty', catalogId: 'cat-qty', catalogBrand: 'Logitech', catalogModel: 'M170', catalogSku: 'MOU-1', isSerialized: false, companyId: 'company-1', companyName: 'Mundo Portátil S.A.C.', quantity: 15, costPrice: 10, salePrice: 20 };
  vi.mocked(service.listQuantityStock).mockResolvedValue({ items: [quantityRow], total: 1, page: 1, limit: 50 });
  vi.mocked(listCompanies).mockResolvedValue([
    { id: 'company-1', name: 'Mundo Portátil S.A.C.', ruc: '20601234567', address: 'Tacna', active: true, createdAt: '', updatedAt: '' },
    { id: 'company-2', name: 'Importadora Tacna', ruc: '20607654321', address: 'Tacna', active: true, createdAt: '', updatedAt: '' },
  ]);
  vi.mocked(service.updateQuantityStock).mockResolvedValue({ ...quantityRow, companyId: 'company-2', companyName: 'Importadora Tacna', salePrice: 25 });
  const user = userEvent.setup();
  const { unmount } = render(<MemoryRouter><QuantityStockPage /></MemoryRouter>);

  await user.click(await screen.findByRole('button', { name: 'Editar lote de Logitech M170' }));
  await screen.findByRole('option', { name: /Importadora Tacna/ });
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), 'company-2');
  expect(screen.getByText(/se fusionarán automáticamente/)).toBeInTheDocument();
  await user.clear(screen.getByLabelText('Precio de venta (opcional)'));
  await user.type(screen.getByLabelText('Precio de venta (opcional)'), '25');
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

  expect(await screen.findByText('Existencias por cantidad actualizadas correctamente.')).toBeInTheDocument();
  expect(service.updateQuantityStock).toHaveBeenCalledWith('row-qty', { companyId: 'company-2', salePrice: 25 });
  expect(service.listQuantityStock).toHaveBeenCalledTimes(2);
  unmount();

  useAuthStore.setState({ user: { ...session, role: 'VENDEDOR' } });
  render(<MemoryRouter><QuantityStockPage /></MemoryRouter>);
  await screen.findByText('Logitech M170');
  expect(screen.queryByRole('button', { name: /Editar lote/ })).not.toBeInTheDocument();
});
