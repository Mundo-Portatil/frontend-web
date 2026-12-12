import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../stores/authStore';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { decommissionHardwareItem, updateHardwareItem } from '../services/hardwareItemService';
import { CatalogUnitsPanel } from './CatalogUnitsPanel';
import { getHardwareLifecycle, listHardwareUnits } from '../services/hardwareReadService';
import type { HardwareItem } from '../hardwareModels';

vi.mock('../../foundation/companies/services/companyService', () => ({ listCompanies: vi.fn() }));
vi.mock('../services/hardwareItemService', () => ({ decommissionHardwareItem: vi.fn(), updateHardwareItem: vi.fn() }));
vi.mock('../services/hardwareReadService', () => ({ getHardwareLifecycle: vi.fn(), listHardwareUnits: vi.fn() }));
const places = [{ locationId: 'central', locationName: 'Almacén Central', locationType: 'ALMACEN_CENTRAL', serializedCount: 1, quantityCount: 0, totalAvailable: 1 }];
const item: HardwareItem = { id: 'unit', catalogId: 'product', locationId: 'central', serialNumber: 'SN-123', color: 'Plata', companyId: 'company-id', companyName: 'Mundo Portátil S.A.C.', companyRuc: '20601234567', status: 'EN_STOCK', purchasePrice: null, createdAt: '', updatedAt: '' };
beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ status: 'authenticated', user: { id: 'admin', name: 'Ana', email: 'a@mp.pe', role: 'ADMIN', active: true } });
  vi.mocked(listCompanies).mockResolvedValue([
    { id: 'company-id', name: 'Mundo Portátil S.A.C.', ruc: '20601234567', address: 'Tacna', active: true, createdAt: '', updatedAt: '' },
    { id: 'company-2', name: 'Importadora Tacna', ruc: '20607654321', address: 'Tacna', active: true, createdAt: '', updatedAt: '' },
  ]);
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [item], total: 1, page: 1, limit: 50 });
  vi.mocked(getHardwareLifecycle).mockResolvedValue({ hardwareItemId: 'unit', serialNumber: 'SN-123', events: [{ id: 'event', action: 'BATCH_INBOUND_HARDWARE', module: 'hardware-items', timestamp: '2026-11-19T15:00:00Z', userName: 'Ana', payload: { parentCount: 1 } }] });
});

it('loads units only after opening and preserves their series, location and ownership metadata', async () => {
  const user = userEvent.setup();
  render(<CatalogUnitsPanel catalogId="product" locations={places} />);
  expect(listHardwareUnits).not.toHaveBeenCalled();
  const summary = screen.getByText('Ver unidades');
  const unitsDetails = summary.closest('details')!;
  expect(summary.tagName).toBe('SUMMARY');
  expect(summary).toHaveClass('w-full', 'cursor-pointer', 'hover:bg-slate-50');
  await user.click(summary);
  expect(await screen.findByText('Serie: SN-123')).toBeInTheDocument();
  expect(screen.getAllByText('Empresa de facturación')).toHaveLength(1);
  expect(screen.getByText('Mundo Portátil S.A.C.')).toBeInTheDocument();
  expect(screen.getByText('20601234567')).toBeInTheDocument();
  expect(screen.getByText('Plata')).toBeInTheDocument();
  expect(listHardwareUnits).toHaveBeenCalledWith({ catalogItemId: 'product', page: 1, limit: 50, status: 'EN_STOCK' }, expect.any(AbortSignal));
  expect(getHardwareLifecycle).not.toHaveBeenCalled();
  const historySummary = screen.getByText('Historial de SN-123');
  const historyDetails = historySummary.closest('details')!;
  expect(historySummary.tagName).toBe('SUMMARY');
  expect(historySummary).toHaveClass('-mx-2', 'w-auto', 'px-2', 'cursor-pointer', 'hover:bg-slate-50');
  await user.click(historySummary);
  expect(await screen.findByText('Registró un ingreso de equipos por número de serie · 1 equipos o piezas')).toBeInTheDocument();
  expect(screen.getByText('Equipos y componentes · Ana')).toBeInTheDocument();
  expect(getHardwareLifecycle).toHaveBeenCalledWith('unit', expect.any(AbortSignal));
  expect(historyDetails).toHaveAttribute('open');
  expect(unitsDetails).toHaveAttribute('open');
  await user.click(historySummary);
  expect(historyDetails).not.toHaveAttribute('open');
  expect(unitsDetails).toHaveAttribute('open');
});

it('shows a neutral color fallback and keeps serialized details from the list response', async () => {
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [{ ...item, color: null }], total: 1, page: 1, limit: 50 });
  const user = userEvent.setup();
  render(<CatalogUnitsPanel catalogId="product" locations={places} />);
  await user.click(screen.getByText('Ver unidades'));
  expect(await screen.findByText('Serie: SN-123')).toBeInTheDocument();
  expect(screen.getByText('Sin especificar')).toBeInTheDocument();
  expect(screen.getByText('Mundo Portátil S.A.C.')).toBeInTheDocument();
  expect(screen.getByText('20601234567')).toBeInTheDocument();
  expect(screen.getAllByText('Almacén Central')).toHaveLength(2);
  expect(screen.getAllByText('En stock')).toHaveLength(2);
  expect(listHardwareUnits).toHaveBeenCalledTimes(1);
  expect(getHardwareLifecycle).not.toHaveBeenCalled();
});

it('uses server pagination and resets it when the location or status changes', async () => {
  vi.mocked(listHardwareUnits).mockResolvedValueOnce({ items: [item], total: 51, page: 1, limit: 50 }).mockResolvedValue({ items: [item], total: 51, page: 2, limit: 50 });
  const user = userEvent.setup();
  render(<CatalogUnitsPanel catalogId="product" locations={places} />);
  await user.click(screen.getByText('Ver unidades'));
  await user.click(await screen.findByRole('button', { name: 'Más unidades' }));
  await waitFor(() => expect(listHardwareUnits).toHaveBeenLastCalledWith({ catalogItemId: 'product', page: 2, limit: 50, status: 'EN_STOCK' }, expect.any(AbortSignal)));
  await user.selectOptions(screen.getByLabelText('Ubicación de las unidades'), 'central');
  await waitFor(() => expect(listHardwareUnits).toHaveBeenLastCalledWith({ catalogItemId: 'product', locationId: 'central', page: 1, limit: 50, status: 'EN_STOCK' }, expect.any(AbortSignal)));
  await user.selectOptions(screen.getByLabelText('Estado de las unidades'), '');
  await waitFor(() => expect(listHardwareUnits).toHaveBeenLastCalledWith({ catalogItemId: 'product', locationId: 'central', page: 1, limit: 50 }, expect.any(AbortSignal)));
});

it('shows history errors and retries without claiming an empty successful history', async () => {
  vi.mocked(getHardwareLifecycle).mockRejectedValueOnce({ kind: 'network', message: 'Sin conexión' }).mockResolvedValue({ hardwareItemId: 'unit', serialNumber: 'SN-123', events: [] });
  const user = userEvent.setup();
  render(<CatalogUnitsPanel catalogId="product" locations={places} />);
  await user.click(screen.getByText('Ver unidades'));
  await user.click(await screen.findByText('Historial de SN-123'));
  expect(await screen.findByText('Sin conexión')).toBeInTheDocument();
  expect(screen.queryByText('Sin movimientos registrados.')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Sin movimientos registrados.')).toBeInTheDocument();
});

it('links a transfer event to its real guide without changing inventory', async () => {
  vi.mocked(getHardwareLifecycle).mockResolvedValue({ hardwareItemId: 'unit', serialNumber: 'SN-123', events: [{ id: 'transfer-event', action: 'TRANSFER_DIRECT_COMPLETED', module: 'transfers', timestamp: '2026-11-24T15:00:00Z', userName: 'Ana', payload: { transferId: 'real-transfer-id', code: 'TR-ABC123', fromLocationName: 'Central', toLocationName: 'Puesto 102' } }] });
  const user = userEvent.setup();
  render(<MemoryRouter><CatalogUnitsPanel catalogId="product" locations={places} /></MemoryRouter>);
  await user.click(screen.getByText('Ver unidades'));
  await user.click(await screen.findByText('Historial de SN-123'));
  expect(await screen.findByRole('link', { name: 'Ver guía del traslado' })).toHaveAttribute('href', '/logistics/real-transfer-id');
  expect(getHardwareLifecycle).toHaveBeenCalledTimes(1);
});

it('lets inventory managers edit serial, color, company and price, and hides the action from sellers', async () => {
  vi.mocked(updateHardwareItem).mockResolvedValue({ ...item, serialNumber: 'SN-123-FIX', color: 'Gris espacial', companyId: 'company-2', purchasePrice: 1850 });
  const user = userEvent.setup();
  const { unmount } = render(<MemoryRouter><CatalogUnitsPanel catalogId="product" locations={places} /></MemoryRouter>);
  await user.click(screen.getByText('Ver unidades'));
  await user.click(await screen.findByRole('button', { name: 'Editar unidad SN-123' }));
  await screen.findByRole('option', { name: /Importadora Tacna/ });
  await user.clear(screen.getByLabelText('Número de serie *'));
  await user.type(screen.getByLabelText('Número de serie *'), 'sn-123-fix');
  await user.clear(screen.getByLabelText('Color (opcional)'));
  await user.type(screen.getByLabelText('Color (opcional)'), '  gris espacial ');
  await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), 'company-2');
  await user.type(screen.getByLabelText('Precio de compra (opcional)'), '1850');
  await user.click(screen.getByRole('button', { name: 'Guardar cambios de unidad' }));
  expect(await screen.findByText('Unidad SN-123-FIX actualizada correctamente.')).toBeInTheDocument();
  expect(updateHardwareItem).toHaveBeenCalledWith('unit', {
    serialNumber: 'SN-123-FIX',
    color: 'Gris espacial',
    companyId: 'company-2',
    purchasePrice: 1850,
  });
  unmount();

  useAuthStore.setState({ user: { id: 'seller', name: 'Luis', email: 'l@mp.pe', role: 'VENDEDOR', active: true } });
  render(<MemoryRouter><CatalogUnitsPanel catalogId="product" locations={places} /></MemoryRouter>);
  await user.click(screen.getByText('Ver unidades'));
  await screen.findByText('Serie: SN-123');
  expect(screen.queryByRole('button', { name: /Editar unidad/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Dar de baja/ })).not.toBeInTheDocument();
});

it('lets inventory managers decommission a serialized unit from the catalog units panel', async () => {
  vi.mocked(decommissionHardwareItem).mockResolvedValue({ ...item, status: 'DE_BAJA' });
  const user = userEvent.setup();
  render(<MemoryRouter><CatalogUnitsPanel catalogId="product" locations={places} /></MemoryRouter>);
  await user.click(screen.getByText('Ver unidades'));
  await user.click(await screen.findByRole('button', { name: 'Dar de baja serie SN-123' }));
  await user.type(screen.getByLabelText('Motivo de la baja *'), 'Equipo dañado');
  await user.click(screen.getByRole('button', { name: 'Confirmar baja' }));
  expect(decommissionHardwareItem).toHaveBeenCalledWith('unit', 'Equipo dañado');
  expect(await screen.findByText('Serie SN-123 dada de baja. Se actualizó el inventario.')).toBeInTheDocument();
});
