import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../stores/authStore';
import { useLocationStore } from '../../../stores/locationStore';
import type { Location } from '../../foundation/locations/models';
import type { Company } from '../../foundation/companies/models';
import type { CatalogItem } from '../catalogModels';
import { listCatalog } from '../services/catalogService';
import { adjustQuantityStock, inboundQuantityStock, listQuantityStock, updateQuantityStock } from '../services/quantityStockService';
import { listHardwareUnits } from '../services/hardwareReadService';
import { decommissionHardwareItem, updateHardwareItem } from '../services/hardwareItemService';
import type { QuantityStock } from '../quantityModels';
import { selectCatalogProduct } from '../../../test/selectCatalogProduct';
import { QuantityStockForm } from './QuantityStockForm';

vi.mock('../services/catalogService', () => ({ listCatalog: vi.fn() }));
vi.mock('../services/quantityStockService', () => ({
  inboundQuantityStock: vi.fn(),
  adjustQuantityStock: vi.fn(),
  listQuantityStock: vi.fn(),
  updateQuantityStock: vi.fn(),
}));
vi.mock('../services/hardwareReadService', () => ({ listHardwareUnits: vi.fn() }));
vi.mock('../services/hardwareItemService', () => ({ updateHardwareItem: vi.fn(), decommissionHardwareItem: vi.fn() }));

const place: Location = { id: 'place', name: 'Almacén central', active: true, type: 'ALMACEN_CENTRAL', createdAt: '' };
const company: Company = { id: 'company-1', name: 'Mundo Portátil S.A.C.', ruc: '20601234567', address: 'Tacna', active: true, createdAt: '', updatedAt: '' };
const otherCompany: Company = { id: 'company-2', name: 'Importadora Tacna', ruc: '20607654321', address: 'Tacna', active: true, createdAt: '', updatedAt: '' };
const product = { id: 'product', name: 'Mouse Logitech', sku: 'M170', isSerialized: false, active: true } as CatalogItem;
const serializedProduct = { id: 'laptop', name: 'Lenovo LOQ', sku: 'NB-1', isSerialized: true, active: true } as CatalogItem;
const stock = { id: 'stock', catalogId: product.id, locationId: place.id, companyId: company.id, companyName: company.name, quantity: 7, purchasePrice: 10, updatedAt: '' } as QuantityStock;

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ status: 'authenticated', user: { id: 'admin', name: 'Ana', email: 'ana@mp.pe', role: 'ADMIN', active: true } });
  useLocationStore.setState({ activeLocation: place });
  vi.mocked(listCatalog).mockResolvedValue({ items: [product], total: 1, page: 1, limit: 50 });
  vi.mocked(listQuantityStock).mockResolvedValue({ items: [stock], total: 1, page: 1, limit: 50 });
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
});

async function selectProduct(label = 'Producto por cantidad', text = 'Mouse Logitech · M170') {
  await selectCatalogProduct(userEvent.setup(), label, text);
}

describe('QuantityStockForm review', () => {
  it('reviews the product, location, company and purchase price, prevents duplicate saves and returns the confirmed stock', async () => {
    let resolve!: (value: QuantityStock) => void;
    vi.mocked(inboundQuantityStock).mockReturnValue(new Promise((done) => { resolve = done; }));
    const onSaved = vi.fn();
    const user = userEvent.setup();
    render(<QuantityStockForm locations={[place]} companies={[company]} onSaved={onSaved} />);
    await selectProduct();
    expect(screen.getByLabelText('Precio de compra por unidad (S/) *')).toBeRequired();
    await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
    await user.type(screen.getByLabelText('Cantidad que ingresa'), '5');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByLabelText('Precio de compra por unidad (S/) *')).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('precio de compra válido');
    await user.type(screen.getByLabelText('Precio de compra por unidad (S/) *'), '12.5');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    const review = screen.getByRole('region', { name: 'Confirmar registro' });
    expect(within(review).getByText('Mouse Logitech')).toBeInTheDocument();
    expect(within(review).getByText('M170')).toBeInTheDocument();
    expect(within(review).getByText('Almacén central')).toBeInTheDocument();
    expect(within(review).getByText(company.name)).toBeInTheDocument();
    expect(within(review).getByText('Agregar 5 unidades')).toBeInTheDocument();
    expect(within(review).getByText('Precio de compra por unidad')).toBeInTheDocument();
    expect(within(review).getByText('S/ 12.50')).toBeInTheDocument();
    expect(within(review).getByRole('heading')).toHaveFocus();
    expect(inboundQuantityStock).not.toHaveBeenCalled();
    const confirm = screen.getByRole('button', { name: 'Confirmar operación' });
    act(() => { fireEvent.click(confirm); fireEvent.click(confirm); });
    expect(inboundQuantityStock).toHaveBeenCalledTimes(1);
    expect(inboundQuantityStock).toHaveBeenCalledWith({ catalogId: product.id, locationId: place.id, companyId: company.id, quantity: 5, purchasePrice: 12.5 });
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled();
    await act(async () => resolve(stock));
    expect(onSaved).toHaveBeenCalledWith(stock);
  });

  it('shows current stock reference, requires companyId and focuses missing reason during adjustments', async () => {
    vi.mocked(adjustQuantityStock).mockRejectedValue({ kind: 'validation', message: 'No se pudo guardar el conteo.' });
    const onSaved = vi.fn();
    const user = userEvent.setup();
    render(<QuantityStockForm locations={[place]} companies={[company, otherCompany]} operation="adjust" onSaved={onSaved} />);
    await selectProduct('Producto');
    expect(await screen.findByText(/Existencias actuales en/)).toBeInTheDocument();
    expect(screen.getByText(/7 unidades/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mundo Portátil S.A.C.: 7 u.' }));
    expect(screen.getByText(/Saldo de/)).toHaveTextContent('Saldo de Mundo Portátil S.A.C.: 7 unidades');
    await user.type(screen.getByLabelText('Nueva cantidad total'), '0');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByLabelText('Motivo del ajuste')).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('motivo');
    await user.type(screen.getByLabelText('Motivo del ajuste'), 'Conteo físico');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByText('Dejar 0 unidades en total')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Confirmar registro' })).getByText('Conteo físico')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar operación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar el conteo.');
    expect(adjustQuantityStock).toHaveBeenCalledWith({ catalogId: product.id, locationId: place.id, companyId: company.id, newQuantity: 0, reason: 'Conteo físico' });
    expect(onSaved).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Volver a editar' }));
    expect(screen.getByLabelText('Motivo del ajuste')).toHaveValue('Conteo físico');
    expect(screen.getByLabelText('Nueva cantidad total')).toHaveValue(0);
    expect(screen.getByRole('button', { name: 'Continuar' })).toHaveFocus();
  });

  it('edits billing company of a quantity batch from the adjustment reference panel', async () => {
    vi.mocked(updateQuantityStock).mockResolvedValue({ ...stock, companyId: otherCompany.id, companyName: otherCompany.name });
    const user = userEvent.setup();
    render(<QuantityStockForm locations={[place]} companies={[company, otherCompany]} operation="adjust" onSaved={vi.fn()} />);
    await selectProduct('Producto');
    await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
    await user.click(await screen.findByRole('button', { name: 'Editar empresa o precios del lote' }));
    await user.selectOptions(screen.getByLabelText('Empresa de facturación *', { selector: `#stock-edit-company-${stock.id}` }), otherCompany.id);
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Empresa o precios del lote actualizados correctamente.')).toBeInTheDocument();
    expect(updateQuantityStock).toHaveBeenCalledWith(stock.id, { companyId: otherCompany.id });
  });

  it('allows correcting serial number, color and billing company for serialized products in adjustment mode', async () => {
    vi.mocked(listCatalog).mockResolvedValue({ items: [serializedProduct], total: 1, page: 1, limit: 50 });
    const unit = { id: 'u1', serialNumber: 'SN-OLD', catalogId: serializedProduct.id, locationId: place.id, companyId: company.id, companyName: company.name, color: 'Negro', status: 'EN_STOCK' as const, purchasePrice: 1000, createdAt: '', updatedAt: '' };
    vi.mocked(listHardwareUnits).mockResolvedValue({ items: [unit], total: 1, page: 1, limit: 50 });
    vi.mocked(updateHardwareItem).mockResolvedValue({ ...unit, serialNumber: 'SN-FIXED', color: 'Plateado', companyId: otherCompany.id });

    const user = userEvent.setup();
    render(<QuantityStockForm locations={[place]} companies={[company, otherCompany]} operation="adjust" onSaved={vi.fn()} />);
    await selectProduct('Producto', 'Lenovo LOQ · NB-1');
    expect(await screen.findByText(/Existencias actuales en Almacén central:/)).toBeInTheDocument();
    expect(screen.getByText(/1 unidad/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Corregir unidad SN-OLD' }));
    await user.clear(screen.getByLabelText('Número de serie *'));
    await user.type(screen.getByLabelText('Número de serie *'), 'sn-fixed');
    await user.clear(screen.getByLabelText('Color (opcional)'));
    await user.type(screen.getByLabelText('Color (opcional)'), 'plateado');
    await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), otherCompany.id);
    await user.click(screen.getByRole('button', { name: 'Guardar cambios de unidad' }));
    expect(await screen.findByText('Unidad SN-FIXED actualizada correctamente.')).toBeInTheDocument();
    expect(updateHardwareItem).toHaveBeenCalledWith('u1', { serialNumber: 'SN-FIXED', color: 'Plateado', companyId: otherCompany.id });
  });

  it('decommissions one serialized unit with a reason and refreshes the stock list', async () => {
    vi.mocked(listCatalog).mockResolvedValue({ items: [serializedProduct], total: 1, page: 1, limit: 50 });
    const unit = { id: 'u1', serialNumber: 'SN-OLD', catalogId: serializedProduct.id, locationId: place.id, companyId: company.id, status: 'EN_STOCK' as const, purchasePrice: 1000, createdAt: '', updatedAt: '' };
    vi.mocked(listHardwareUnits).mockResolvedValueOnce({ items: [unit], total: 1, page: 1, limit: 50 }).mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
    vi.mocked(decommissionHardwareItem).mockResolvedValue({ ...unit, status: 'DE_BAJA' });
    const user = userEvent.setup();
    render(<QuantityStockForm locations={[place]} companies={[company]} operation="adjust" onSaved={vi.fn()} />);
    await selectProduct('Producto', 'Lenovo LOQ · NB-1');
    await user.click(await screen.findByRole('button', { name: 'Dar de baja serie SN-OLD' }));
    const panel = screen.getByRole('region', { name: 'Dar de baja la serie SN-OLD' });
    expect(within(panel).getByText(/quedará en el historial/)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Confirmar baja' }));
    expect(within(panel).getByLabelText('Motivo de la baja *')).toHaveFocus();
    expect(decommissionHardwareItem).not.toHaveBeenCalled();
    await user.type(within(panel).getByLabelText('Motivo de la baja *'), 'Ingreso duplicado');
    await user.click(within(panel).getByRole('button', { name: 'Confirmar baja' }));
    expect(decommissionHardwareItem).toHaveBeenCalledWith('u1', 'Ingreso duplicado');
    expect(await screen.findByText('Serie SN-OLD dada de baja. Se actualizó el inventario.')).toBeInTheDocument();
    expect(listHardwareUnits).toHaveBeenCalledTimes(2);
    expect(updateHardwareItem).not.toHaveBeenCalled();
  });

  it('rejects confirmation when the account loses administrative permission', async () => {
    const user = userEvent.setup();
    render(<QuantityStockForm locations={[place]} companies={[company]} onSaved={vi.fn()} />);
    await selectProduct();
    await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), company.id);
    await user.type(screen.getByLabelText('Cantidad que ingresa'), '1');
    await user.type(screen.getByLabelText('Precio de compra por unidad (S/) *'), '10');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    useAuthStore.setState((state) => ({ user: state.user ? { ...state.user, role: 'VENDEDOR' } : null }));
    await user.click(screen.getByRole('button', { name: 'Confirmar operación' }));
    expect(inboundQuantityStock).not.toHaveBeenCalled();
  });
});
