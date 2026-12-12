import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveAccessToken } from '../../../config/authToken';
import { useAuthStore } from '../../../stores/authStore';
import { useLocationStore } from '../../../stores/locationStore';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import { listUsers } from '../../foundation/users/services/userService';
import { getAvailableSerials, listQuantityStock, lookupHardware, scanHardware } from '../../inventory';
import { createSale } from '../services/salesService';
import { SaleCreatePage } from './SaleCreatePage';

vi.mock('../../foundation/locations/services/locationService', () => ({ listActiveLocations: vi.fn() }));
vi.mock('../../foundation/companies/services/companyService', () => ({ listCompanies: vi.fn() }));
vi.mock('../../foundation/users/services/userService', () => ({ listUsers: vi.fn() }));
vi.mock('../services/salesService', () => ({ createSale: vi.fn() }));
vi.mock('../../inventory', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../inventory')>();
  return {
    ...actual,
    lookupHardware: vi.fn(),
    scanHardware: vi.fn(),
    getAvailableSerials: vi.fn(),
    listQuantityStock: vi.fn(),
    CatalogProductPicker: () => <div data-testid="catalog-picker" />,
  };
});

const warehouse = { id: 'loc-central', name: 'Almacén Central', type: 'ALMACEN_CENTRAL' as const, active: true, createdAt: '' };
const puesto = { id: 'loc-puesto', name: 'Puesto 102', type: 'PUESTO' as const, active: true, createdAt: '' };
const company = { id: 'comp-1', name: 'Mundo Portátil S.A.C.', ruc: '20601234567', address: 'Av. Bolognesi 100', active: true, createdAt: '', updatedAt: '' };
const seller = { id: 'enc-1', name: 'Carlos', email: 'c@mp.pe', role: 'ENCARGADO_ALMACEN' as const, active: true, createdAt: '', updatedAt: '' };

beforeEach(() => {
  vi.resetAllMocks();
  saveAccessToken('tok-1');
  useLocationStore.getState().reset();
  useAuthStore.setState({ status: 'authenticated', user: seller });
  vi.mocked(listActiveLocations).mockResolvedValue([warehouse, puesto]);
  vi.mocked(listCompanies).mockResolvedValue([company]);
  vi.mocked(listUsers).mockResolvedValue([seller]);
  vi.mocked(lookupHardware).mockResolvedValue({
    id: 'hw-1',
    serialNumber: 'SN-100',
    catalogId: 'cat-1',
    catalogName: 'Lenovo LOQ',
    locationId: 'loc-central',
    companyId: 'comp-1',
    companyName: company.name,
    status: 'EN_STOCK',
    purchasePrice: 2000,
    createdAt: '',
    updatedAt: '',
  });
  vi.mocked(scanHardware).mockRejectedValue(new Error('not used'));
  vi.mocked(getAvailableSerials).mockResolvedValue([]);
  vi.mocked(listQuantityStock).mockResolvedValue({ items: [], total: 0, page: 1, limit: 100 });
});

describe('SaleCreatePage', () => {
  it.each(['ADMIN', 'VENDEDOR', 'TECNICO'] as const)('blocks %s from registering sales', (role) => {
    useAuthStore.setState({ status: 'authenticated', user: { ...seller, role } });
    render(<MemoryRouter><SaleCreatePage /></MemoryRouter>);
    expect(screen.getByText(/Solo el Encargado de Almacén puede emitir comprobantes/)).toBeInTheDocument();
    expect(listActiveLocations).not.toHaveBeenCalled();
  });

  it('registers a BOLETA with a scanned serial item and a third-party pass line', async () => {
    vi.mocked(createSale).mockResolvedValue({
      id: 'sale-1',
      receiptType: 'BOLETA',
      series: 'B001',
      correlative: 1,
      receiptNumber: 'B001-00000001',
      companyId: 'comp-1',
      companyName: company.name,
      companyRuc: company.ruc,
      locationId: 'loc-central',
      locationName: warehouse.name,
      sellerUserId: seller.id,
      sellerName: seller.name,
      registeredByUserId: seller.id,
      registeredByName: seller.name,
      customerDocType: 'SIN_DOC',
      customerDocNumber: null,
      customerName: 'Juan Pérez',
      customerAddress: null,
      paymentCondition: 'CONTADO',
      observation: null,
      taxableAmount: 2966.1,
      igvAmount: 533.9,
      totalAmount: 3500,
      paymentMethod: 'EFECTIVO',
      paymentBreakdown: null,
      status: 'EMITIDA',
      sunatStatus: 'PENDIENTE_ENVIO',
      sunatHash: null,
      originalSaleId: null,
      voidReason: null,
      voidedAt: null,
      voidedByUserId: null,
      itemsCount: 2,
      createdAt: '',
      updatedAt: '',
      items: [
        { id: 'i1', sourceLocationId: 'loc-central', sourceLocationName: warehouse.name, itemId: 'hw-1', quantityStockId: null, catalogId: 'cat-1', descriptionSnapshot: 'Lenovo LOQ', serialNumberSnapshot: 'SN-100', unitMeasure: 'UND', quantity: 1, unitPrice: 2500, subtotal: 2500, isGift: false, isThirdPartyPass: false, passOriginStore: null, passBrand: null, passModel: null, passAgreedCost: null, passPaid: false, passPaidAt: null, passPaidNotes: null },
        { id: 'i2', sourceLocationId: null, sourceLocationName: null, itemId: null, quantityStockId: null, catalogId: null, descriptionSnapshot: 'HP 15s', serialNumberSnapshot: null, unitMeasure: 'UND', quantity: 1, unitPrice: 1000, subtotal: 1000, isGift: false, isThirdPartyPass: true, passOriginStore: 'Puesto 115', passBrand: 'HP', passModel: '15s', passAgreedCost: 850, passPaid: false, passPaidAt: null, passPaidNotes: null },
      ],
    });

    const user = userEvent.setup();
    render(<MemoryRouter><SaleCreatePage /></MemoryRouter>);

    await screen.findByLabelText('Nombre o razón social *');
    await user.type(screen.getByLabelText('Nombre o razón social *'), 'Juan Pérez');

    await user.type(screen.getByLabelText('Serie o código'), 'SN-100');
    await user.click(screen.getByRole('button', { name: 'Agregar' }));
    await screen.findByText('Lenovo LOQ');
    await user.clear(screen.getByLabelText('Precio venta (S/) de Lenovo LOQ'));
    await user.type(screen.getByLabelText('Precio venta (S/) de Lenovo LOQ'), '2500');

    await user.click(screen.getByRole('tab', { name: 'Pase de terceros' }));
    const passSection = screen.getByRole('region', { name: 'Agregar producto por pase de terceros' });
    await user.type(within(passSection).getByLabelText('Tienda / puesto origen *'), 'Puesto 115');
    await user.type(within(passSection).getByLabelText('Marca *'), 'HP');
    await user.type(within(passSection).getByLabelText('Modelo *'), '15s');
    await user.type(within(passSection).getByLabelText('Costo acordado (opcional)'), '850');
    fireEvent.submit(within(passSection).getByRole('button', { name: 'Agregar pase' }).closest('form')!);

    await screen.findByText('HP 15s');
    await user.clear(screen.getByLabelText('Precio venta (S/) de HP 15s'));
    await user.type(screen.getByLabelText('Precio venta (S/) de HP 15s'), '1000');
    await user.click(screen.getByRole('button', { name: 'Revisar comprobante' }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Emitir comprobante' }));

    await waitFor(() => expect(createSale).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('B001-00000001')).toBeInTheDocument();
  });
});
