import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { MerchandiseInboundPage } from './MerchandiseInboundPage';
import { useAuthStore } from '../../../stores/authStore';
import { selectCatalogProduct } from '../../../test/selectCatalogProduct';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import { listCategories } from '../services/categoryService';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { createCatalogItem, listCatalog } from '../services/catalogService';
import { validateSerials } from '../services/hardwareItemService';
import { receiveInventory } from '../services/inventoryInboundService';
import type { CatalogItem } from '../catalogModels';
import type { UnifiedInboundResult } from '../unifiedInboundModels';

vi.mock('../../foundation/locations/services/locationService', () => ({ listActiveLocations: vi.fn() }));
vi.mock('../services/categoryService', () => ({ listCategories: vi.fn() }));
vi.mock('../../foundation/companies/services/companyService', () => ({ listCompanies: vi.fn() }));
vi.mock('../services/catalogService', () => ({ createCatalogItem: vi.fn(), updateCatalogItem: vi.fn(), listCatalog: vi.fn() }));
vi.mock('../services/hardwareItemService', () => ({ validateSerials: vi.fn() }));
vi.mock('../services/inventoryInboundService', () => ({ receiveInventory: vi.fn() }));
const id = '123e4567-e89b-42d3-a456-426614174000';
const company = { id: 'company', name: 'Mundo Portátil S.A.C.', ruc: '20601234567', address: 'Tacna', active: true, createdAt: '', updatedAt: '' };
const product = { id, name: 'Mouse', sku: 'M170', brand: 'Logitech', model: 'M170', categoryId: 'category', basePrice: 10, isSerialized: false, active: true, isSecondHand: false } as CatalogItem;
beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ status: 'authenticated', user: { id: 'admin', name: 'Ana', email: 'ana@mp.pe', role: 'ADMIN', active: true } });
  vi.mocked(listActiveLocations).mockResolvedValue([{ id: 'central', name: 'Principal', type: 'ALMACEN_CENTRAL', active: true, createdAt: '' }]);
  vi.mocked(listCategories).mockResolvedValue([{ id: 'category', name: 'Equipos', description: null, active: true, createdAt: '' }]);
  vi.mocked(listCompanies).mockResolvedValue([company]);
  vi.mocked(listCatalog).mockResolvedValue({ items: [product], total: 1, page: 1, limit: 50 });
  vi.mocked(createCatalogItem).mockResolvedValue({ ...product, isSerialized: true });
  vi.mocked(validateSerials).mockResolvedValue({ allValid: true, existingSerials: [] });
  vi.mocked(receiveInventory).mockResolvedValue({ batchId: 'batch', locationId: 'central', locationName: 'Principal', totalItems: 1, totalUnits: 30, results: [{ catalogId: id, catalogSku: 'M170', catalogBrand: 'Logitech', catalogModel: 'M170', quantity: 30, hasSerialNumbers: false, serialsCreated: [], totalStockResulting: 30 }], createdAt: '' } satisfies UnifiedInboundResult);
});
function mount() { return render(<MemoryRouter><MerchandiseInboundPage /></MemoryRouter>); }

it('opens billing company management in a separate tab from the intake form', async () => {
  mount();
  await screen.findByText(/Destino: Principal/);
  const link = screen.getByRole('link', { name: 'Gestionar empresas de facturación' });
  expect(link).toHaveAttribute('href', '/inventory/companies');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect(screen.getByRole('heading', { name: 'Registrar mercancía' })).toBeInTheDocument();
});

it('selects an existing model, reviews quantity and saves to the resolved central warehouse', async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await selectCatalogProduct(user, 'Buscar modelo', 'Mouse · M170');
  await user.selectOptions(screen.getByLabelText('Empresa / sistema de facturación *'), company.id);
  await user.clear(screen.getByLabelText('Unidades *'));
  await user.type(screen.getByLabelText('Unidades *'), '30');
  expect(screen.queryByLabelText('Series de las unidades')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  const confirm = await screen.findByRole('button', { name: 'Confirmar ingreso' });
  expect(receiveInventory).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: 'Confirmar ingreso' })).toHaveFocus();
  await user.dblClick(confirm);
  expect(await screen.findByText('Ingreso registrado correctamente.')).toBeInTheDocument();
  expect(receiveInventory).toHaveBeenCalledTimes(1);
  expect(listCompanies).toHaveBeenCalledTimes(1);
  expect(receiveInventory).toHaveBeenCalledWith({ items: [{ catalogId: id, quantity: 30, hasSerialNumbers: false, companyId: company.id }] });
  expect(createCatalogItem).not.toHaveBeenCalled();
});

it('sends separate quantities for two billing companies in one operation', async () => {
  const other = { ...company, id: 'other', name: 'Importadora Tacna', ruc: '20607654321' };
  vi.mocked(listCompanies).mockResolvedValue([company, other]);
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await selectCatalogProduct(user, 'Buscar modelo', 'Mouse · M170');
  await user.selectOptions(screen.getByLabelText('Empresa / sistema de facturación *'), company.id);
  await user.clear(screen.getByLabelText('Unidades *'));
  await user.type(screen.getByLabelText('Unidades *'), '20');
  await user.click(screen.getByRole('button', { name: 'Añadir empresa' }));
  await user.selectOptions(screen.getAllByLabelText('Empresa / sistema de facturación *')[1], other.id);
  await user.clear(screen.getAllByLabelText('Unidades *')[1]);
  await user.type(screen.getAllByLabelText('Unidades *')[1], '10');
  expect(screen.getByText('Total: 30 unidades')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  expect(receiveInventory).toHaveBeenCalledWith({ items: [
    { catalogId: id, quantity: 20, hasSerialNumbers: false, companyId: company.id },
    { catalogId: id, quantity: 10, hasSerialNumbers: false, companyId: other.id },
  ] });
});

it('prepares a new model without writing until the complete serialized intake is confirmed', async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  await user.clear(screen.getByLabelText('Cantidad que ingresa'));
  await user.type(screen.getByLabelText('Cantidad que ingresa'), '2');
  expect(screen.queryByLabelText(/Código de producto/)).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Unidad 1: serie')).not.toBeInTheDocument();
  for (const [label, value] of [['Marca *', 'Marca'], ['Modelo *', 'X1'], ['Precio base (PEN) *', '1000']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  expect(screen.queryByLabelText('Segunda mano')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  expect(createCatalogItem).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Cantidad que ingresa')).toHaveValue(2);
  await user.type(screen.getByLabelText('Unidad 1: serie'), 'SN1{Enter}');
  expect(screen.getByLabelText('Unidad 2: serie')).toHaveFocus();
  await user.keyboard('SN2');
  await user.click(screen.getByRole('button', { name: 'Cambiar datos del modelo' }));
  await user.clear(screen.getByLabelText('Modelo *'));
  await user.type(screen.getByLabelText('Modelo *'), 'X2');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  expect(screen.getByLabelText('Unidad 1: serie')).toHaveValue('SN1');
  expect(screen.getByLabelText('Unidad 2: serie')).toHaveValue('SN2');
  for (const select of screen.getAllByLabelText('Empresa / sistema de facturación *')) await user.selectOptions(select, company.id);
  await user.type(screen.getAllByLabelText('Color (opcional)')[0], 'Negro{Enter}');
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado correctamente.');
  expect(createCatalogItem).toHaveBeenCalledTimes(1);
  expect(receiveInventory).toHaveBeenCalledWith({ items: [{ catalogId: id, quantity: 2, hasSerialNumbers: true, serialEntries: [{ serialNumber: 'SN1', color: 'Negro', companyId: company.id }, { serialNumber: 'SN2', companyId: company.id }] }] });
  expect(createCatalogItem).toHaveBeenCalledWith(expect.not.objectContaining({ name: expect.anything(), sku: expect.anything() }));
  await user.click(screen.getByRole('button', { name: 'Registrar otro ingreso' }));
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Buscar modelo' })).toHaveValue(''));
});

it('applies company and color to every series, then permits an individual change', async () => {
  vi.mocked(listCatalog).mockResolvedValue({ items: [{ ...product, isSerialized: true }], total: 1, page: 1, limit: 50 });
  const other = { ...company, id: 'other', name: 'Otra empresa', ruc: '20607654321' };
  vi.mocked(listCompanies).mockResolvedValue([company, other]);
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await selectCatalogProduct(user, 'Buscar modelo', 'Mouse · M170');
  await user.clear(screen.getByLabelText('Cantidad que ingresa'));
  await user.type(screen.getByLabelText('Cantidad que ingresa'), '2');
  await user.type(screen.getByLabelText('Unidad 1: serie'), 'SN1');
  await user.type(screen.getByLabelText('Unidad 2: serie'), 'SN2');
  await user.selectOptions(screen.getByLabelText('Empresa para todas las unidades'), company.id);
  await user.click(screen.getByRole('button', { name: 'Aplicar empresa a todas' }));
  await user.type(screen.getByLabelText('Color para todas las unidades'), 'Negro{Enter}');
  await user.click(screen.getByRole('button', { name: 'Aplicar color a todas' }));
  await user.type(screen.getByLabelText('Color para todas las unidades'), 'Blanco{Enter}');
  await user.click(screen.getByRole('button', { name: 'Aplicar color a todas' }));
  expect(screen.getByRole('alert')).toHaveTextContent('reemplazará 2 valores');
  await user.click(screen.getByRole('button', { name: 'Cancelar' }));
  await user.click(screen.getByRole('button', { name: 'Aplicar color a todas' }));
  await user.click(screen.getByRole('button', { name: 'Confirmar aplicación' }));
  await user.type(screen.getAllByLabelText('Color (opcional)')[0], 'Negro{Enter}');
  expect(screen.getByLabelText('Unidad 1: serie')).toHaveValue('SN1');
  expect(screen.getByLabelText('Unidad 2: serie')).toHaveValue('SN2');
  expect(screen.getAllByLabelText('Empresa / sistema de facturación *').map((select) => (select as HTMLSelectElement).value)).toEqual([company.id, company.id]);
  await user.selectOptions(screen.getAllByLabelText('Empresa / sistema de facturación *')[1], other.id);
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  expect(receiveInventory).toHaveBeenCalledWith({ items: [{ catalogId: id, quantity: 2, hasSerialNumbers: true, serialEntries: [
    { serialNumber: 'SN1', color: 'Negro', companyId: company.id },
    { serialNumber: 'SN2', color: 'Blanco', companyId: other.id },
  ] }] });
});

it('does not show a redundant creation warning while a new model is being received', async () => {
  let finish!: (value: UnifiedInboundResult) => void;
  vi.mocked(createCatalogItem).mockResolvedValue({ ...product, isSerialized: false });
  vi.mocked(receiveInventory).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  const quantity = screen.getByLabelText('Cantidad que ingresa');
  await user.clear(quantity);
  await user.type(quantity, '2');
  for (const [label, value] of [['Marca *', 'Lenovo'], ['Modelo *', 'LOQ 15arp10'], ['Precio base (PEN) *', '2500']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'false');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  await user.selectOptions(screen.getByLabelText('Empresa / sistema de facturación *'), company.id);
  await user.clear(screen.getByLabelText('Unidades *'));
  await user.type(screen.getByLabelText('Unidades *'), '2');
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  await waitFor(() => expect(createCatalogItem).toHaveBeenCalledTimes(1));
  expect(screen.queryByText(/ya fue creado|Falta confirmar el ingreso/)).not.toBeInTheDocument();
  await act(async () => finish({ batchId: 'batch', locationId: 'central', locationName: 'Principal', totalItems: 1, totalUnits: 2, results: [{ catalogId: id, catalogSku: 'M170', catalogBrand: 'Lenovo', catalogModel: 'LOQ 15arp10', quantity: 2, hasSerialNumbers: false, serialsCreated: [], totalStockResulting: 2 }], createdAt: '' }));
  expect(await screen.findByText('Ingreso registrado correctamente.')).toBeInTheDocument();
});

it.each(['VENDEDOR', 'TECNICO'] as const)('does not expose or load the admission form for %s', (role) => {
  useAuthStore.setState((state) => ({ user: { ...state.user!, role } }));
  mount();
  expect(screen.queryByRole('heading', { name: 'Registrar mercancía' })).not.toBeInTheDocument();
  expect(listActiveLocations).not.toHaveBeenCalled();
});


it('preserves hidden series after reducing quantity and rejects missing or repeated series', async () => {
  vi.mocked(listCatalog).mockResolvedValue({ items: [{ ...product, isSerialized: true }], total: 1, page: 1, limit: 50 });
  const user = userEvent.setup(); mount();
  await screen.findByText(/Destino: Principal/);
  await selectCatalogProduct(user, 'Buscar modelo', 'Mouse · M170');
  const quantity = screen.getByLabelText('Cantidad que ingresa');
  await user.clear(quantity); await user.type(quantity, '2');
  await user.type(screen.getByLabelText('Unidad 1: serie'), 'SN1');
  await user.selectOptions(screen.getAllByLabelText('Empresa / sistema de facturación *')[0], company.id);
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Completa la serie de la unidad 2');
  await user.type(screen.getByLabelText('Unidad 2: serie'), 'sn1');
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  expect(screen.getByRole('alert')).toHaveTextContent('unidad 2 está repetida');
  await user.clear(screen.getByLabelText('Unidad 2: serie')); await user.type(screen.getByLabelText('Unidad 2: serie'), 'SN2');
  await user.clear(quantity); await user.type(quantity, '1');
  expect(screen.queryByLabelText('Unidad 2: serie')).not.toBeInTheDocument();
  await user.clear(quantity); await user.type(quantity, '2');
  expect(screen.getByLabelText('Unidad 2: serie')).toHaveValue('SN2');
  for (const select of screen.getAllByLabelText('Empresa / sistema de facturación *')) await user.selectOptions(select, company.id);
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  await screen.findByRole('button', { name: 'Confirmar ingreso' });
  expect(validateSerials).toHaveBeenLastCalledWith(['SN1', 'SN2']);
  expect(receiveInventory).not.toHaveBeenCalled();
});


it('registers a new quantity model with quantity assigned to a company', async () => {
  vi.mocked(createCatalogItem).mockResolvedValue({ ...product, isSerialized: false });
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  for (const [label, value] of [['Marca *', 'Logitech'], ['Modelo *', 'M170'], ['Precio base (PEN) *', '10']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'false');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  await user.selectOptions(screen.getByLabelText('Empresa / sistema de facturación *'), company.id);
  await user.clear(screen.getByLabelText('Unidades *'));
  await user.type(screen.getByLabelText('Unidades *'), '20');
  expect(screen.queryByLabelText('Unidad 1: serie')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  expect(createCatalogItem).not.toHaveBeenCalled();
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado correctamente.');
  expect(receiveInventory).toHaveBeenCalledWith({ items: [{ catalogId: id, quantity: 20, hasSerialNumbers: false, companyId: company.id }] });
});

it('receives a new used component through the serial flow without per-unit pricing fields', async () => {
  const user = userEvent.setup(); mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  for (const [label, value] of [['Marca *', 'Kingston'], ['Modelo *', 'DDR4 8 GB'], ['Precio base (PEN) *', '30']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.selectOptions(screen.getByLabelText('Condición'), 'used');
  expect(screen.queryByLabelText('Mínimo recomendado')).not.toBeInTheDocument();
  vi.mocked(createCatalogItem).mockResolvedValue({ ...product, isSerialized: true, isSecondHand: true, minStockThreshold: 0 });
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  expect(screen.getByLabelText('Cantidad que ingresa')).toBeEnabled();
  expect(screen.queryByText('Precios por unidad (opcional)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Costo unitario')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Precio de venta por unidad')).not.toBeInTheDocument();
  await user.type(screen.getByLabelText('Unidad 1: serie'), 'RAM-8GB-001');
  await user.selectOptions(screen.getByLabelText('Empresa / sistema de facturación *'), company.id);
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  expect(await screen.findByText('Segunda mano', { selector: 'dd' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado correctamente.');
  expect(createCatalogItem).toHaveBeenCalledWith(expect.objectContaining({ isSecondHand: true, minStockThreshold: 0, isSerialized: true, basePrice: 30 }));
  expect(receiveInventory).toHaveBeenCalledWith({ items: [{ catalogId: id, quantity: 1, hasSerialNumbers: true, serialEntries: [{ serialNumber: 'RAM-8GB-001', companyId: company.id }] }] });
});

it('clears incompatible serials and used condition when a new model changes to quantity tracking', async () => {
  const user = userEvent.setup(); mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  for (const [label, value] of [['Marca *', 'Kingston'], ['Modelo *', 'RAM'], ['Precio base (PEN) *', '30']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.selectOptions(screen.getByLabelText('Condición'), 'used');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  await user.type(screen.getByLabelText('Unidad 1: serie'), 'OLD-SERIAL');
  await user.click(screen.getByRole('button', { name: 'Cambiar datos del modelo' }));
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'false');
  expect(screen.queryByLabelText('Condición')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  expect(screen.queryByLabelText('Unidad 1: serie')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Cambiar datos del modelo' }));
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'true');
  expect(screen.getByLabelText('Condición')).toHaveValue('new');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  expect(screen.getByLabelText('Unidad 1: serie')).toHaveValue('');
  await user.type(screen.getByLabelText('Unidad 1: serie'), 'NEW-SERIAL');
  await user.selectOptions(screen.getByLabelText('Empresa / sistema de facturación *'), company.id);
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado correctamente.');
  expect(createCatalogItem).toHaveBeenCalledWith(expect.objectContaining({ isSecondHand: false, isSerialized: true, minStockThreshold: 2 }));
  expect(receiveInventory).toHaveBeenCalledWith({ items: [{ catalogId: id, quantity: 1, hasSerialNumbers: true, serialEntries: [{ serialNumber: 'NEW-SERIAL', companyId: company.id }] }] });
});
