import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../stores/authStore';
import { useLocationStore } from '../../../stores/locationStore';
import { MemoryRouter } from 'react-router-dom';
import { CatalogForm } from '../components/CatalogForm';
import { CatalogPage } from './CatalogPage';
import * as service from '../services/catalogService';
import { listCategories } from '../services/categoryService';
vi.mock('../services/catalogService', () => ({ listCatalog: vi.fn(), getCatalogDetail: vi.fn(), createCatalogItem: vi.fn(), updateCatalogItem: vi.fn() }));
vi.mock('../services/categoryService', () => ({ listCategories: vi.fn() }));
const account = { id: 'self', email: 'a@mp.pe', name: 'Ana', active: true, role: 'ADMIN' as const };
const category = { id: '77e45678-e89b-42d3-a456-426614174000', name: 'Laptops', description: null, active: true, createdAt: '' };
const item = { id: 'p', sku: 'NB', name: 'Acer Aspire', brand: 'Acer', model: 'A5', categoryId: category.id, categoryName: 'Laptops', processor: null, ramCapacity: null, storageCapacity: null, gpu: null, screenSize: null, isSerialized: true, minStockThreshold: 2, isSecondHand: false, active: true, createdAt: '', totalStock: 0, centralStock: 0, puestosStock: 0 };
beforeEach(() => { vi.resetAllMocks(); useLocationStore.getState().reset(); vi.mocked(service.getCatalogDetail).mockResolvedValue({ item, categoryName: 'Laptops', stockSummary: [], totalStockOverall: 0 }); useAuthStore.setState({ status: 'authenticated', user: account }); vi.mocked(listCategories).mockResolvedValue([category]); vi.mocked(service.listCatalog).mockResolvedValue({ items: [item], total: 80, page: 1, limit: 50 }); });
it.each(['ADMIN', 'ENCARGADO_ALMACEN', 'VENDEDOR', 'TECNICO'] as const)('allows %s to read with creation and editing restricted to inventory managers', async (role) => {
  useAuthStore.setState({ user: { ...account, role } }); render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  expect(await screen.findByText('Acer Aspire')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Ver ficha de Acer Aspire' })).toBeInTheDocument();
  if (role === 'ADMIN' || role === 'ENCARGADO_ALMACEN') {
    expect(await screen.findByRole('link', { name: 'Ingresar mercancía' })).toHaveAttribute('href', '/inventory/inbound');
    expect(screen.getByRole('button', { name: 'Editar Acer Aspire' })).toBeInTheDocument();
  } else {
    expect(screen.queryByRole('link', { name: 'Ingresar mercancía' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar Acer Aspire' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Nombre *')).not.toBeInTheDocument();
  }
});
it('filters through backend and uses its pagination', async () => {
  const user = userEvent.setup(); render(<MemoryRouter><CatalogPage /></MemoryRouter>); await screen.findByText('Acer Aspire');
  await user.click(screen.getByRole('button', { name: 'Siguiente' }));
  await waitFor(() => expect(service.listCatalog).toHaveBeenLastCalledWith({ page: 2, limit: 50 }, expect.any(AbortSignal)));
  await user.selectOptions(screen.getByLabelText('Estado del producto'), 'false');
  await waitFor(() => expect(service.listCatalog).toHaveBeenLastCalledWith({ page: 1, limit: 50, active: false }, expect.any(AbortSignal)));
  await user.type(screen.getByLabelText('Buscar producto'), 'acer');
  await waitFor(() => expect(service.listCatalog).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'acer', page: 1 }), expect.any(AbortSignal)));
});
it('shows stock breakdown and server total in product detail', async () => {
  vi.mocked(service.getCatalogDetail).mockResolvedValue({ item: { ...item, isSerialized: false }, categoryName: 'Laptops', stockSummary: [{ locationId: 'loc', locationName: 'Central', locationType: 'ALMACEN_CENTRAL', serializedCount: 0, quantityCount: 5, totalAvailable: 5 }], totalStockOverall: 7 });
  render(<MemoryRouter><CatalogPage /></MemoryRouter>); await userEvent.click(await screen.findByRole('button', { name: 'Ver ficha de Acer Aspire' }));
  expect(await screen.findByText('Stock total disponible: 7')).toBeInTheDocument();
  expect(screen.getByText('Central')).toBeInTheDocument();
});
it('centralizes creation in merchandise intake instead of creating models from the catalogue', async () => {
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  await screen.findByText('Acer Aspire');
  expect(screen.getByRole('link', { name: 'Ingresar mercancía' })).toHaveAttribute('href', '/inventory/inbound');
  expect(screen.queryByRole('button', { name: 'Crear producto' })).not.toBeInTheDocument();
  expect(service.createCatalogItem).not.toHaveBeenCalled();
});
it('shows listing errors with retry and empty results', async () => {
  vi.mocked(service.listCatalog).mockRejectedValueOnce({ kind: 'network', message: 'Sin conexión' }).mockResolvedValueOnce({ items: [], total: 0, page: 1, limit: 50 });
  render(<MemoryRouter><CatalogPage /></MemoryRouter>); await screen.findByText('Sin conexión');
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('No hay productos disponibles.')).toBeInTheDocument();
});

it('validates the stock threshold and displays create conflicts without clearing entered data', async () => {
  vi.mocked(service.createCatalogItem).mockRejectedValue({ kind: 'unknown', status: 409, message: 'SKU duplicado.' });
  const user = userEvent.setup(); render(<CatalogForm categories={[category]} onSaved={vi.fn()} />);
  for (const [label, value] of [['Marca *', 'Acer'], ['Modelo *', 'A5']]) await user.type(screen.getByLabelText(label), value);
  await user.clear(screen.getByLabelText('Mínimo recomendado'));
  await user.type(screen.getByLabelText('Mínimo recomendado'), '-10');
  await user.selectOptions(screen.getByLabelText('Categoría *'), category.id);
  await user.click(screen.getByRole('button', { name: 'Crear producto' }));
  expect(screen.getByRole('alert')).toHaveTextContent('mayor o igual a cero');
  expect(service.createCatalogItem).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('Mínimo recomendado'));
  await user.type(screen.getByLabelText('Mínimo recomendado'), '10');
  await user.click(screen.getByRole('button', { name: 'Crear producto' }));
  expect(await screen.findByText('SKU duplicado.')).toBeInTheDocument();
  expect(screen.queryByLabelText(/Código de producto/)).not.toBeInTheDocument();
});

it('shows only detail and edit actions for each product row', async () => {
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  const row = (await screen.findByRole('cell', { name: /^Acer Aspire/ })).closest('tr')!;
  expect(within(row).getAllByRole('button')).toHaveLength(2);
  expect(within(row).getByRole('button', { name: 'Ver ficha de Acer Aspire' })).toBeInTheDocument();
  expect(within(row).getByRole('button', { name: 'Editar Acer Aspire' })).toBeInTheDocument();
  expect(within(row).queryByRole('button', { name: /Activar|Desactivar/ })).not.toBeInTheDocument();
});

it('places available quantity immediately after the base price column', async () => {
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  await screen.findByText('Acer Aspire');
  const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
  expect(headers).toEqual([
    'Producto',
    'Categoría',
    'Control de unidades',
    'Cantidad disponible',
    'Estado',
    'Acciones',
  ]);
  const table = screen.getByRole('table');
  expect(table).toHaveClass('min-w-[56rem]');
});

it('displays technical characteristics directly beneath the product name without empty placeholders', async () => {
  vi.mocked(service.listCatalog).mockResolvedValue({
    items: [
      {
        ...item,
        id: 'lap-1',
        name: 'Lenovo LOQ',
        brand: 'Lenovo',
        model: 'LOQ',
        ramCapacity: '16GB',
        storageCapacity: '512GB SSD',
        processor: 'i5-13420H',
      },
      {
        ...item,
        id: 'mouse-1',
        name: 'Mouse Básico',
        brand: 'Mouse',
        model: 'Básico',
        ramCapacity: null,
        storageCapacity: null,
        processor: null,
      },
    ],
    total: 2,
    page: 1,
    limit: 50,
  });
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  const lapCell = await screen.findByRole('cell', { name: /^Lenovo LOQ/ });
  expect(within(lapCell).getByText('RAM 16GB · Alm. 512GB SSD · i5-13420H')).toBeInTheDocument();
  expect(within(lapCell).queryByText('Lenovo · LOQ')).not.toBeInTheDocument();

  const mouseCell = screen.getByRole('cell', { name: /^Mouse Básico/ });
  expect(within(mouseCell).queryByText('—')).not.toBeInTheDocument();
  expect(within(mouseCell).queryByText('Mouse · Básico')).not.toBeInTheDocument();
});

it('renders stock and category directly from GET /catalog without N+1 detail requests', async () => {
  vi.mocked(service.listCatalog).mockResolvedValue({
    items: [
      { ...item, categoryName: 'Portátiles', totalStock: 7, centralStock: 5, puestosStock: 2 },
      { ...item, id: 'p-2', name: 'Mouse M170', model: 'M170', categoryName: undefined, totalStock: 0, centralStock: 0, puestosStock: 0 },
    ],
    total: 2,
    page: 1,
    limit: 50,
  });
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  const row1 = (await screen.findByRole('cell', { name: /^Acer Aspire/ })).closest('tr')!;
  expect(within(row1).getByText('Portátiles')).toBeInTheDocument();
  expect(within(row1).getByRole('cell', { name: '7' })).toBeInTheDocument();
  expect(within(row1).queryByText(/Almacén:/)).not.toBeInTheDocument();

  const row2 = screen.getByRole('cell', { name: /^Mouse M170/ }).closest('tr')!;
  expect(within(row2).getByText('Laptops')).toBeInTheDocument();
  expect(within(row2).getByRole('cell', { name: '0' })).toBeInTheDocument();
  expect(within(row2).queryByText('Sin existencias')).not.toBeInTheDocument();
  expect(service.getCatalogDetail).not.toHaveBeenCalled();
});

it('shows confirmed 0 stock when totalStock is 0 without inventing details', async () => {
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  const row = (await screen.findByRole('cell', { name: /^Acer Aspire/ })).closest('tr')!;
  expect(await within(row).findByRole('cell', { name: '0' })).toBeInTheDocument();
  expect(within(row).queryByText('Sin existencias')).not.toBeInTheDocument();
  expect(service.getCatalogDetail).not.toHaveBeenCalled();
});

it('shows an explicit error state when totalStock is missing or invalid instead of zero', async () => {
  vi.mocked(service.listCatalog).mockResolvedValue({
    items: [{ ...item, totalStock: undefined }],
    total: 1,
    page: 1,
    limit: 50,
  });
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  const row = (await screen.findByRole('cell', { name: /^Acer Aspire/ })).closest('tr')!;
  expect(await within(row).findByText('No se pudo obtener')).toBeInTheDocument();
  expect(within(row).queryByText('0')).not.toBeInTheDocument();
});

it('reloads catalogue and stock in a single listCatalog call', async () => {
  const user = userEvent.setup();
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  await screen.findByText('Acer Aspire');
  expect(service.listCatalog).toHaveBeenCalledTimes(1);
  expect(service.getCatalogDetail).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Recargar catálogo' }));
  await waitFor(() => expect(service.listCatalog).toHaveBeenCalledTimes(2));
  expect(service.getCatalogDetail).not.toHaveBeenCalled();
});

it('deactivates a product from the edit form with an active-only PATCH', async () => {
  vi.mocked(service.updateCatalogItem).mockResolvedValue({ ...item, active: false });
  const user = userEvent.setup();
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  await user.click(await screen.findByRole('button', { name: 'Editar Acer Aspire' }));
  const active = screen.getByRole('checkbox', { name: 'Activo' });
  expect(active).toBeChecked();
  await user.click(active);
  vi.mocked(service.listCatalog).mockResolvedValue({ items: [{ ...item, active: false }], total: 1, page: 1, limit: 50 });
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Producto actualizado correctamente.')).toBeInTheDocument();
  expect(service.updateCatalogItem).toHaveBeenCalledWith(item.id, { active: false });
  expect(await screen.findByText('Inactivo')).toBeInTheDocument();
});

it('reactivates a product from the edit form with an active-only PATCH', async () => {
  vi.mocked(service.listCatalog).mockResolvedValue({ items: [{ ...item, active: false }], total: 1, page: 1, limit: 50 });
  vi.mocked(service.updateCatalogItem).mockResolvedValue({ ...item, active: true });
  const user = userEvent.setup();
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  await screen.findByText('Inactivo');
  await user.click(screen.getByRole('button', { name: 'Editar Acer Aspire' }));
  const active = screen.getByRole('checkbox', { name: 'Activo' });
  expect(active).not.toBeChecked();
  await user.click(active);
  vi.mocked(service.listCatalog).mockResolvedValue({ items: [item], total: 1, page: 1, limit: 50 });
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Producto actualizado correctamente.')).toBeInTheDocument();
  expect(service.updateCatalogItem).toHaveBeenCalledWith(item.id, { active: true });
  expect(await screen.findByText('Activo')).toBeInTheDocument();
});

it('passes active locationId to GET /catalog and loads detail only on demand', async () => {
  const place = { id: 'central', name: 'Central', type: 'ALMACEN_CENTRAL' as const, active: true, createdAt: '' };
  useLocationStore.setState({ activeLocation: place });
  vi.mocked(service.listCatalog).mockResolvedValue({ items: [{ ...item, totalStock: 5, centralStock: 5, puestosStock: 7 }], total: 1, page: 1, limit: 50 });
  vi.mocked(service.getCatalogDetail).mockResolvedValue({ item, categoryName: category.name, totalStockOverall: 12, stockSummary: [{ locationId: place.id, locationName: place.name, locationType: place.type, serializedCount: 5, quantityCount: 0, totalAvailable: 5 }] });
  const user = userEvent.setup();
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  expect(screen.getByText('Cantidades en Central')).toBeInTheDocument();
  await waitFor(() => expect(service.listCatalog).toHaveBeenLastCalledWith({ page: 1, limit: 50, locationId: place.id }, expect.any(AbortSignal)));
  const row = (await screen.findByRole('cell', { name: /^Acer Aspire/ })).closest('tr')!;
  expect(await within(row).findByRole('cell', { name: '5' })).toBeInTheDocument();
  expect(screen.queryByText(/Almacén:/)).not.toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: 'Código de producto' })).not.toBeInTheDocument();
  expect(service.getCatalogDetail).not.toHaveBeenCalled();
  await user.click(within(row).getByRole('button', { name: 'Ver ficha de Acer Aspire' }));
  expect(await screen.findByText('Código de producto: NB')).toBeInTheDocument();
  expect(service.getCatalogDetail).toHaveBeenCalledTimes(1);
});

it('edits model and tracking without exposing SKU when no physical stock exists, and locks tracking when stock > 0', async () => {
  vi.mocked(service.updateCatalogItem).mockResolvedValue({ ...item, sku: 'NB-2', name: 'Acer actualizado', isSerialized: false });
  const user = userEvent.setup();
  render(<MemoryRouter><CatalogPage /></MemoryRouter>);
  await user.click(await screen.findByRole('button', { name: 'Editar Acer Aspire' }));
  expect(screen.queryByLabelText(/Código de producto/)).not.toBeInTheDocument();
  expect(screen.getByLabelText('Cómo registrar las unidades')).toBeEnabled();
  expect(screen.getByRole('checkbox', { name: 'Activo' })).toBeChecked();
  await user.clear(screen.getByLabelText('Modelo *'));
  await user.type(screen.getByLabelText('Modelo *'), 'Acer actualizado');
  await user.selectOptions(screen.getByLabelText('Cómo registrar las unidades'), 'false');
  vi.mocked(service.listCatalog).mockResolvedValue({ items: [{ ...item, sku: 'NB-2', name: 'Acer actualizado', totalStock: 5 }], total: 1, page: 1, limit: 50 });
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Producto actualizado correctamente.')).toBeInTheDocument();
  expect(service.updateCatalogItem).toHaveBeenCalledWith(item.id, { model: 'Acer actualizado', isSerialized: false });
  expect(await screen.findByRole('cell', { name: /^Acer actualizado/ })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Editar Acer actualizado' }));
  expect(screen.getByLabelText('Cómo registrar las unidades')).toBeDisabled();
  expect(screen.getByText(/No se puede cambiar mientras existan existencias físicas/)).toBeInTheDocument();
});
