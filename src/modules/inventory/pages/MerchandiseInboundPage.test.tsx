import { act, render, screen, waitFor, within } from '@testing-library/react';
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
const product = { id, name: 'Mouse', sku: 'M170', brand: 'Logitech', model: 'M170', categoryId: 'category', minStockThreshold: 2, processor: null, ramCapacity: null, storageCapacity: null, gpu: null, screenSize: null, isSerialized: false, active: true, isSecondHand: false, createdAt: '' } as CatalogItem;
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
async function reviewWithPrice(user: ReturnType<typeof userEvent.setup>) {
  const price = screen.getByLabelText('Precio de compra (S/) *');
  if (!(price as HTMLInputElement).value) await user.type(price, '100');
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
}

it('navigates to billing company management inside the active session without opening a blank tab', async () => {
  mount();
  await screen.findByText(/Destino: Principal/);
  const link = screen.getByRole('link', { name: 'Gestionar empresas de facturación' });
  expect(link).toHaveAttribute('href', '/inventory/companies');
  expect(link).not.toHaveAttribute('target', '_blank');
  expect(link).not.toHaveAttribute('rel');
  expect(screen.getByRole('heading', { name: 'Registrar mercancía' })).toBeInTheDocument();
});

it('selects an existing model, reviews quantity and saves to the resolved central warehouse', async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await selectCatalogProduct(user, 'Buscar modelo', 'Mouse');
  expect(screen.getByLabelText('Precio de compra (S/) *')).toBeRequired();
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
  await user.clear(screen.getByLabelText('Unidades *'));
  await user.type(screen.getByLabelText('Unidades *'), '30');
  expect(screen.queryByLabelText('Series de las unidades')).not.toBeInTheDocument();
  await reviewWithPrice(user);
  const confirm = await screen.findByRole('button', { name: 'Confirmar ingreso' });
  expect(receiveInventory).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: 'Confirmar ingreso' })).toHaveFocus();
  await user.dblClick(confirm);
  expect(await screen.findByText('Ingreso registrado correctamente.')).toBeInTheDocument();
  expect(screen.getByText('Etiquetas de los últimos productos ingresados')).toBeInTheDocument();
  expect(screen.getByText(/únicamente las etiquetas de las 30 unidades recién registradas en este ingreso/)).toBeInTheDocument();
  expect(receiveInventory).toHaveBeenCalledTimes(1);
  expect(listCompanies).toHaveBeenCalledTimes(1);
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: 'central', items: [{ catalogId: id, quantity: 30, hasSerialNumbers: false, companyId: company.id, purchasePrice: 100 }] });
  expect(createCatalogItem).not.toHaveBeenCalled();
});

it('requires a purchase price before reviewing a new model inbound', async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  for (const [label, value] of [['Marca *', 'Asus'], ['Modelo *', 'TUF F15']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'false');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  expect(screen.getByLabelText('Precio de compra (S/) *')).toHaveFocus();
  expect(screen.getByText('Indica un precio de compra válido, igual o mayor que cero.')).toBeInTheDocument();
  expect(createCatalogItem).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Precio de compra (S/) *'), '125.50');
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  expect(screen.getByText('S/ 125.50')).toBeInTheDocument();
});

it('sends separate quantities for two billing companies in one operation', async () => {
  const other = { ...company, id: 'other', name: 'Importadora Tacna', ruc: '20607654321' };
  vi.mocked(listCompanies).mockResolvedValue([company, other]);
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await selectCatalogProduct(user, 'Buscar modelo', 'Mouse');
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
  await user.clear(screen.getByLabelText('Unidades *'));
  await user.type(screen.getByLabelText('Unidades *'), '20');
  await user.click(screen.getByRole('button', { name: 'Añadir empresa' }));
  await user.selectOptions(screen.getAllByLabelText('Empresa de facturación *')[1], other.id);
  await user.clear(screen.getAllByLabelText('Unidades *')[1]);
  await user.type(screen.getAllByLabelText('Unidades *')[1], '10');
  expect(screen.getByText('Total: 30 unidades')).toBeInTheDocument();
  await reviewWithPrice(user);
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: 'central', items: [
    { catalogId: id, quantity: 20, hasSerialNumbers: false, companyId: company.id, purchasePrice: 100 },
    { catalogId: id, quantity: 10, hasSerialNumbers: false, companyId: other.id, purchasePrice: 100 },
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
  expect(screen.queryByRole('group', { name: 'Unidad 1' })).not.toBeInTheDocument();
  for (const [label, value] of [['Marca *', 'Marca'], ['Modelo *', 'X1']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  expect(screen.queryByLabelText('Segunda mano')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  expect(createCatalogItem).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Cantidad que ingresa')).toHaveValue(2);
  const unit1Serial = within(screen.getByRole('group', { name: 'Unidad 1' })).getByLabelText(/Número de serie \*/);
  const unit2Serial = within(screen.getByRole('group', { name: 'Unidad 2' })).getByLabelText(/Número de serie \*/);
  await user.type(unit1Serial, 'SN1{Enter}');
  expect(unit2Serial).toHaveFocus();
  await user.keyboard('SN2');
  await user.click(screen.getByRole('button', { name: 'Cambiar datos del modelo' }));
  await user.clear(screen.getByLabelText('Modelo *'));
  await user.type(screen.getByLabelText('Modelo *'), 'X2');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  expect(within(screen.getByRole('group', { name: 'Unidad 1' })).getByLabelText(/Número de serie \*/)).toHaveValue('SN1');
  expect(within(screen.getByRole('group', { name: 'Unidad 2' })).getByLabelText(/Número de serie \*/)).toHaveValue('SN2');
  for (const select of screen.getAllByLabelText('Empresa de facturación *')) await user.selectOptions(select, company.id);
  await user.type(screen.getAllByLabelText('Color (opcional)')[0], 'Negro');
  await reviewWithPrice(user);
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado correctamente.');
  expect(createCatalogItem).toHaveBeenCalledTimes(1);
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: 'central', items: [{ catalogId: id, quantity: 2, hasSerialNumbers: true, purchasePrice: 100, serialEntries: [{ serialNumber: 'SN1', color: 'Negro', companyId: company.id }, { serialNumber: 'SN2', companyId: company.id }] }] });
  expect(createCatalogItem).toHaveBeenCalledWith(expect.not.objectContaining({ name: expect.anything(), sku: expect.anything() }));
  await user.click(screen.getByRole('button', { name: 'Registrar otro ingreso' }));
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Buscar modelo' })).toHaveValue(''));
});

it('omits bulk controls and captures free-text normalized or empty colors per unit', async () => {
  vi.mocked(listCatalog).mockResolvedValue({ items: [{ ...product, isSerialized: true }], total: 1, page: 1, limit: 50 });
  const other = { ...company, id: 'other', name: 'Otra empresa', ruc: '20607654321' };
  vi.mocked(listCompanies).mockResolvedValue([company, other]);
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await selectCatalogProduct(user, 'Buscar modelo', 'Mouse');
  await user.clear(screen.getByLabelText('Cantidad que ingresa'));
  await user.type(screen.getByLabelText('Cantidad que ingresa'), '3');

  expect(screen.queryByRole('button', { name: /Aplicar .* todas/ })).not.toBeInTheDocument();
  expect(screen.queryByLabelText(/para todas las unidades/i)).not.toBeInTheDocument();

  const unit1 = screen.getByRole('group', { name: 'Unidad 1' });
  const unit2 = screen.getByRole('group', { name: 'Unidad 2' });
  const unit3 = screen.getByRole('group', { name: 'Unidad 3' });

  const colorInput1 = within(unit1).getByLabelText('Color (opcional)');
  expect(colorInput1).toHaveAttribute('placeholder', 'Ej. Negro, plateado o blanco');
  await user.type(within(unit1).getByLabelText(/Número de serie \*/), 'SN1');
  await user.type(colorInput1, '  negro  ');
  await user.selectOptions(within(unit1).getByLabelText('Empresa de facturación *'), company.id);
  expect(colorInput1).toHaveValue('Negro');

  const colorInput2 = within(unit2).getByLabelText('Color (opcional)');
  await user.type(within(unit2).getByLabelText(/Número de serie \*/), 'SN2');
  await user.type(colorInput2, 'GRIS ESPACIAL');
  await user.selectOptions(within(unit2).getByLabelText('Empresa de facturación *'), other.id);
  expect(colorInput2).toHaveValue('Gris espacial');

  await user.type(within(unit3).getByLabelText(/Número de serie \*/), 'SN3');
  await user.selectOptions(within(unit3).getByLabelText('Empresa de facturación *'), company.id);

  await reviewWithPrice(user);
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: 'central', items: [{ catalogId: id, quantity: 3, hasSerialNumbers: true, purchasePrice: 100, serialEntries: [
    { serialNumber: 'SN1', color: 'Negro', companyId: company.id },
    { serialNumber: 'SN2', color: 'Gris espacial', companyId: other.id },
    { serialNumber: 'SN3', companyId: company.id },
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
  for (const [label, value] of [['Marca *', 'Lenovo'], ['Modelo *', 'LOQ 15arp10']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'false');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
  await user.clear(screen.getByLabelText('Unidades *'));
  await user.type(screen.getByLabelText('Unidades *'), '2');
  await reviewWithPrice(user);
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  await waitFor(() => expect(createCatalogItem).toHaveBeenCalledTimes(1));
  expect(screen.queryByText(/ya fue creado|Falta confirmar el ingreso/)).not.toBeInTheDocument();
  await act(async () => finish({ batchId: 'batch', locationId: 'central', locationName: 'Principal', totalItems: 1, totalUnits: 2, results: [{ catalogId: id, catalogSku: 'M170', catalogBrand: 'Lenovo', catalogModel: 'LOQ 15arp10', quantity: 2, hasSerialNumbers: false, serialsCreated: [], totalStockResulting: 2 }], createdAt: '' }));
  expect(await screen.findByText('Ingreso registrado correctamente.')).toBeInTheDocument();
  expect(screen.getByText('Etiquetas de los últimos productos ingresados')).toBeInTheDocument();
  expect(screen.getByText(/únicamente las etiquetas de las 2 unidades recién registradas en este ingreso/)).toBeInTheDocument();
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
  await selectCatalogProduct(user, 'Buscar modelo', 'Mouse');
  const quantity = screen.getByLabelText('Cantidad que ingresa');
  await user.clear(quantity); await user.type(quantity, '2');
  const unit1Serial = within(screen.getByRole('group', { name: 'Unidad 1' })).getByLabelText(/Número de serie \*/);
  const unit2Serial = within(screen.getByRole('group', { name: 'Unidad 2' })).getByLabelText(/Número de serie \*/);
  await user.type(unit1Serial, 'SN1');
  await user.selectOptions(screen.getAllByLabelText('Empresa de facturación *')[0], company.id);
  await reviewWithPrice(user);
  expect(screen.getByRole('alert')).toHaveTextContent('Completa la serie de la unidad 2');
  await user.type(unit2Serial, 'sn1');
  await reviewWithPrice(user);
  expect(screen.getByRole('alert')).toHaveTextContent('unidad 2 está repetida');
  await user.clear(unit2Serial); await user.type(unit2Serial, 'SN2');
  await user.clear(quantity); await user.type(quantity, '1');
  expect(screen.queryByRole('group', { name: 'Unidad 2' })).not.toBeInTheDocument();
  await user.clear(quantity); await user.type(quantity, '2');
  expect(within(screen.getByRole('group', { name: 'Unidad 2' })).getByLabelText(/Número de serie \*/)).toHaveValue('SN2');
  for (const select of screen.getAllByLabelText('Empresa de facturación *')) await user.selectOptions(select, company.id);
  await reviewWithPrice(user);
  await screen.findByRole('button', { name: 'Confirmar ingreso' });
  expect(validateSerials).toHaveBeenLastCalledWith(['SN1', 'SN2']);
  expect(receiveInventory).not.toHaveBeenCalled();
});


it('registers a new quantity model without product code input and assigns quantity to a company', async () => {
  vi.mocked(createCatalogItem).mockResolvedValue({ ...product, isSerialized: false });
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  for (const [label, value] of [['Marca *', 'Logitech'], ['Modelo *', 'M170']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'false');
  expect(screen.queryByLabelText(/Código de producto/)).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
  await user.clear(screen.getByLabelText('Unidades *'));
  await user.type(screen.getByLabelText('Unidades *'), '20');
  expect(screen.queryByRole('group', { name: 'Unidad 1' })).not.toBeInTheDocument();
  await reviewWithPrice(user);
  expect(createCatalogItem).not.toHaveBeenCalled();
  expect(createCatalogItem).not.toHaveBeenCalled();
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado correctamente.');
  expect(createCatalogItem).toHaveBeenCalledWith(expect.not.objectContaining({ sku: expect.anything() }));
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: 'central', items: [{ catalogId: id, quantity: 20, hasSerialNumbers: false, companyId: company.id, purchasePrice: 100 }] });
});

it('receives a new used component through the serial flow with its purchase price', async () => {
  const user = userEvent.setup(); mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  for (const [label, value] of [['Marca *', 'Kingston'], ['Modelo *', 'DDR4 8 GB']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.selectOptions(screen.getByLabelText('Condición'), 'used');
  expect(screen.queryByLabelText('Mínimo recomendado')).not.toBeInTheDocument();
  vi.mocked(createCatalogItem).mockResolvedValue({ ...product, isSerialized: true, isSecondHand: true, minStockThreshold: 0 });
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  expect(screen.getByLabelText('Cantidad que ingresa')).toBeEnabled();
  expect(screen.queryByText('Precios por unidad (opcional)')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Costo unitario')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Precio de venta por unidad')).not.toBeInTheDocument();
  await user.type(within(screen.getByRole('group', { name: 'Unidad 1' })).getByLabelText(/Número de serie \*/), 'RAM-8GB-001');
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
  await reviewWithPrice(user);
  expect(await screen.findByText('Segunda mano', { selector: 'dd' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado correctamente.');
  expect(createCatalogItem).toHaveBeenCalledWith(expect.objectContaining({ isSecondHand: true, minStockThreshold: 0, isSerialized: true }));
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: 'central', items: [{ catalogId: id, quantity: 1, hasSerialNumbers: true, purchasePrice: 100, serialEntries: [{ serialNumber: 'RAM-8GB-001', companyId: company.id }] }] });
});

it('clears incompatible serials and used condition when a new model changes to quantity tracking', async () => {
  const user = userEvent.setup(); mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  for (const [label, value] of [['Marca *', 'Kingston'], ['Modelo *', 'RAM']]) await user.type(screen.getByLabelText(label), value);
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.selectOptions(screen.getByLabelText('Condición'), 'used');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  await user.type(within(screen.getByRole('group', { name: 'Unidad 1' })).getByLabelText(/Número de serie \*/), 'OLD-SERIAL');
  await user.click(screen.getByRole('button', { name: 'Cambiar datos del modelo' }));
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'false');
  expect(screen.queryByLabelText('Condición')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  expect(screen.queryByRole('group', { name: 'Unidad 1' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Cambiar datos del modelo' }));
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'true');
  expect(screen.getByLabelText('Condición')).toHaveValue('new');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));
  const unit1Serial = within(screen.getByRole('group', { name: 'Unidad 1' })).getByLabelText(/Número de serie \*/);
  expect(unit1Serial).toHaveValue('');
  await user.type(unit1Serial, 'NEW-SERIAL');
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
  await reviewWithPrice(user);
  await user.click(await screen.findByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado correctamente.');
  expect(createCatalogItem).toHaveBeenCalledWith(expect.objectContaining({ isSecondHand: false, isSerialized: true, minStockThreshold: 2 }));
  expect(receiveInventory).toHaveBeenCalledWith({ locationId: 'central', items: [{ catalogId: id, quantity: 1, hasSerialNumbers: true, purchasePrice: 100, serialEntries: [{ serialNumber: 'NEW-SERIAL', companyId: company.id }] }] });
});

it('allows selecting a puesto as destination and submits its locationId', async () => {
  vi.mocked(listActiveLocations).mockResolvedValue([
    { id: 'central', name: 'Principal', type: 'ALMACEN_CENTRAL', active: true, createdAt: '' },
    { id: 'puesto-102', name: 'Puesto 102', type: 'PUESTO', active: true, createdAt: '' },
  ]);
  vi.mocked(receiveInventory).mockResolvedValue({
    batchId: 'batch-puesto',
    locationId: 'puesto-102',
    locationName: 'Puesto 102',
    totalItems: 1,
    totalUnits: 5,
    results: [{ catalogId: id, catalogSku: 'M170', catalogBrand: 'Logitech', catalogModel: 'M170', quantity: 5, hasSerialNumbers: false, serialsCreated: [], totalStockResulting: 5 }],
    createdAt: '',
  });
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  const destinationSelect = screen.getByLabelText('Ubicación de destino *');
  expect(destinationSelect).toHaveValue('central');
  await user.selectOptions(destinationSelect, 'puesto-102');
  expect(screen.getByText('Destino: Puesto 102 · Puesto')).toBeInTheDocument();
  await selectCatalogProduct(user, 'Buscar modelo', 'Mouse');
  expect(screen.getByText(/en Puesto 102\./)).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
  await user.clear(screen.getByLabelText('Unidades *'));
  await user.type(screen.getByLabelText('Unidades *'), '5');
  await reviewWithPrice(user);
  expect(screen.getByText('Puesto 102 · Puesto', { selector: 'dd' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Confirmar ingreso' }));
  expect(await screen.findByText('5 unidades registradas en Puesto 102.')).toBeInTheDocument();
  expect(receiveInventory).toHaveBeenCalledWith({
    locationId: 'puesto-102',
    items: [{ catalogId: id, quantity: 5, hasSerialNumbers: false, companyId: company.id, purchasePrice: 100 }],
  });
});

it('shows processor, GPU and screen size alongside RAM and storage in the existing model search dropdown', async () => {
  vi.mocked(listCatalog).mockResolvedValue({
    items: [{
      ...product,
      id: 'loq-id',
      name: 'LENOVO LOQ 15IAX9',
      brand: 'LENOVO',
      model: 'LOQ 15IAX9',
      processor: 'i5 12450HX',
      ramCapacity: '8GB DDR5',
      storageCapacity: '512GB',
      gpu: 'RTX 3050 6GB',
      screenSize: '15.6"',
      isSerialized: true,
    }],
    total: 1,
    page: 1,
    limit: 50,
  });
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByRole('combobox', { name: 'Buscar modelo' }));
  expect(
    await screen.findByRole('option', {
      name: 'LENOVO LOQ 15IAX9 · RAM 8GB DDR5 · Alm. 512GB · Proc. i5 12450HX · Gráf. RTX 3050 6GB · Pant. 15.6"',
    }),
  ).toBeInTheDocument();
});

it('rejects quantity 0 on inbound and allows registering a new model with optional description', async () => {
  const user = userEvent.setup();
  mount();
  await screen.findByText(/Destino: Principal/);
  await user.click(screen.getByLabelText('Modelo nuevo'));
  await user.clear(screen.getByLabelText('Cantidad que ingresa'));
  await user.type(screen.getByLabelText('Cantidad que ingresa'), '0');
  for (const [label, value] of [['Marca *', 'Asus'], ['Modelo *', 'ZenBook 14']]) {
    await user.type(screen.getByLabelText(label), value);
  }
  await user.selectOptions(screen.getByLabelText('Categoría *'), 'category');
  await user.click(screen.getByText('Características técnicas (opcional)'));
  await user.type(screen.getByLabelText('Descripción'), 'Equipo ultradelgado con cargador USB-C');
  await user.click(screen.getByRole('button', { name: 'Continuar con el ingreso' }));

  await user.type(screen.getByLabelText('Precio de compra (S/) *'), '3200');
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  expect(await screen.findByText('Indica una cantidad entera mayor que cero.')).toBeInTheDocument();
  expect(receiveInventory).not.toHaveBeenCalled();

  await user.clear(screen.getByLabelText('Cantidad que ingresa'));
  await user.type(screen.getByLabelText('Cantidad que ingresa'), '1');
  await user.type(within(screen.getByRole('group', { name: 'Unidad 1' })).getByLabelText(/Número de serie \*/), 'ZB-001');
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
  await user.click(screen.getByRole('button', { name: 'Revisar ingreso' }));
  expect(await screen.findByText('Equipo ultradelgado con cargador USB-C', { selector: 'dd' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Confirmar ingreso' }));
  await screen.findByText('Ingreso registrado correctamente.');
  expect(createCatalogItem).toHaveBeenCalledWith(expect.objectContaining({
    brand: 'Asus',
    model: 'ZenBook 14',
    description: 'Equipo ultradelgado con cargador USB-C',
  }));
});
