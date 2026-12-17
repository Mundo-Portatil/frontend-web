import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveAccessToken } from '../../../config/authToken';
import { useAuthStore } from '../../../stores/authStore';
import { useLocationStore } from '../../../stores/locationStore';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import { listUsers } from '../../foundation/users/services/userService';
import { getAvailableSerials, listQuantityStock, lookupHardware, scanHardware } from '../../inventory';
import { listGiftKits } from '../services/giftKitService';
import { createSale } from '../services/salesService';
import { SaleCreatePage } from './SaleCreatePage';

vi.mock('../../foundation/locations/services/locationService', () => ({ listActiveLocations: vi.fn() }));
vi.mock('../../foundation/companies/services/companyService', () => ({ listCompanies: vi.fn() }));
vi.mock('../../foundation/users/services/userService', () => ({ listUsers: vi.fn() }));
vi.mock('../services/salesService', () => ({ createSale: vi.fn() }));
vi.mock('../services/giftKitService', () => ({ listGiftKits: vi.fn() }));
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
    specsSummary: 'RAM 16GB · Alm. 512GB · Proc. Core i5 · Gráf. RTX 4050 · Pant. 15.6"',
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
  vi.mocked(listGiftKits).mockResolvedValue([]);
});

function SaleDetailStub() {
  const location = useLocation();
  const state = location.state as { justCreated?: boolean } | null;
  return (
    <div data-testid="sale-detail-redirect">
      Detalle de venta {state?.justCreated ? 'recién emitida' : 'existente'}
    </div>
  );
}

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
    render(
      <MemoryRouter initialEntries={['/sales/new']}>
        <Routes>
          <Route path="/sales/new" element={<SaleCreatePage />} />
          <Route path="/sales/:id" element={<SaleDetailStub />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByLabelText('Nombre o razón social (opcional)');
    await user.type(screen.getByLabelText('Nombre o razón social (opcional)'), 'Juan Pérez');

    await user.type(screen.getByLabelText('Serie o código'), 'SN-100');
    await user.click(screen.getByRole('button', { name: 'Agregar' }));
    await screen.findByText('Lenovo LOQ');
    expect(screen.getByText('RAM 16GB · Alm. 512GB · Proc. Core i5 · Gráf. RTX 4050 · Pant. 15.6"')).toBeInTheDocument();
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
    expect(within(dialog).getByText('RAM 16GB · Alm. 512GB · Proc. Core i5 · Gráf. RTX 4050 · Pant. 15.6"')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Emitir comprobante' }));

    await waitFor(() => expect(createSale).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId('sale-detail-redirect')).toHaveTextContent('Detalle de venta recién emitida');
  });

  it('shows validation error near the action button and scrolls into view on Revisar comprobante', async () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/sales/new']}>
        <Routes>
          <Route path="/sales/new" element={<SaleCreatePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByLabelText('Nombre o razón social (opcional)');
    await user.click(screen.getByRole('button', { name: 'Revisar comprobante' }));

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.length).toBeGreaterThanOrEqual(2);
    expect(alerts.some((el) => /Agrega al menos un producto/.test(el.textContent ?? ''))).toBe(true);
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
  });

  it('expands an active gift kit (quantity + serialized x2) into isGift=true lines and submits sale', async () => {
    vi.mocked(listGiftKits).mockResolvedValue([
      {
        id: 'kit-1',
        name: 'Kit Regalo Doble',
        description: 'Mouse + 2 mochilas serializadas',
        active: true,
        createdAt: '',
        updatedAt: '',
        items: [
          {
            id: 'ki-1',
            catalogId: 'cat-mouse',
            sku: 'LOG-M170',
            brand: 'Logitech',
            model: 'M170',
            categoryName: 'MOUSE',
            isSerialized: false,
            catalogActive: true,
            quantity: 1,
          },
          {
            id: 'ki-2',
            catalogId: 'cat-mochila',
            sku: 'MOC-156',
            brand: 'Targus',
            model: 'Backpack',
            categoryName: 'MOCHILA',
            isSerialized: true,
            catalogActive: true,
            quantity: 2,
          },
        ],
      },
    ]);
    vi.mocked(listQuantityStock).mockResolvedValue({
      items: [
        {
          id: 'qs-1',
          catalogId: 'cat-mouse',
          locationId: 'loc-central',
          locationName: warehouse.name,
          companyId: 'comp-1',
          companyName: company.name,
          companyRuc: company.ruc,
          quantity: 5,
          purchasePrice: 15,
          updatedAt: '',
        },
      ],
      total: 1,
      page: 1,
      limit: 100,
    });
    vi.mocked(getAvailableSerials).mockResolvedValue([
      {
        id: 'hw-g1',
        serialNumber: 'GIFT-SN-1',
        catalogId: 'cat-mochila',
        locationId: 'loc-central',
        companyId: 'comp-1',
        companyName: company.name,
        purchasePrice: 50,
        createdAt: '',
      },
      {
        id: 'hw-g2',
        serialNumber: 'GIFT-SN-2',
        catalogId: 'cat-mochila',
        locationId: 'loc-central',
        companyId: 'comp-1',
        companyName: company.name,
        purchasePrice: 50,
        createdAt: '',
      },
    ]);
    vi.mocked(createSale).mockResolvedValue({
      id: 'sale-kit-1',
      receiptType: 'BOLETA',
      series: 'B001',
      correlative: 2,
      receiptNumber: 'B001-00000002',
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
      customerName: 'María López',
      customerAddress: null,
      paymentCondition: 'CONTADO',
      observation: null,
      taxableAmount: 2118.64,
      igvAmount: 381.36,
      totalAmount: 2500,
      paymentMethod: 'EFECTIVO',
      paymentBreakdown: null,
      status: 'EMITIDA',
      sunatStatus: 'PENDIENTE_ENVIO',
      sunatHash: null,
      originalSaleId: null,
      voidReason: null,
      voidedAt: null,
      voidedByUserId: null,
      itemsCount: 4,
      createdAt: '',
      updatedAt: '',
      items: [
        { id: 'i1', sourceLocationId: 'loc-central', sourceLocationName: warehouse.name, itemId: 'hw-1', quantityStockId: null, catalogId: 'cat-1', descriptionSnapshot: 'Lenovo LOQ', serialNumberSnapshot: 'SN-100', unitMeasure: 'UND', quantity: 1, unitPrice: 2500, subtotal: 2500, isGift: false, isThirdPartyPass: false, passOriginStore: null, passBrand: null, passModel: null, passAgreedCost: null, passPaid: false, passPaidAt: null, passPaidNotes: null },
        { id: 'i2', sourceLocationId: 'loc-central', sourceLocationName: warehouse.name, itemId: null, quantityStockId: 'qs-1', catalogId: 'cat-mouse', descriptionSnapshot: 'Logitech M170', serialNumberSnapshot: null, unitMeasure: 'UND', quantity: 1, unitPrice: 0, subtotal: 0, isGift: true, isThirdPartyPass: false, passOriginStore: null, passBrand: null, passModel: null, passAgreedCost: null, passPaid: false, passPaidAt: null, passPaidNotes: null },
        { id: 'i3', sourceLocationId: 'loc-central', sourceLocationName: warehouse.name, itemId: 'hw-g1', quantityStockId: null, catalogId: 'cat-mochila', descriptionSnapshot: 'Targus Backpack', serialNumberSnapshot: 'GIFT-SN-1', unitMeasure: 'UND', quantity: 1, unitPrice: 0, subtotal: 0, isGift: true, isThirdPartyPass: false, passOriginStore: null, passBrand: null, passModel: null, passAgreedCost: null, passPaid: false, passPaidAt: null, passPaidNotes: null },
        { id: 'i4', sourceLocationId: 'loc-central', sourceLocationName: warehouse.name, itemId: 'hw-g2', quantityStockId: null, catalogId: 'cat-mochila', descriptionSnapshot: 'Targus Backpack', serialNumberSnapshot: 'GIFT-SN-2', unitMeasure: 'UND', quantity: 1, unitPrice: 0, subtotal: 0, isGift: true, isThirdPartyPass: false, passOriginStore: null, passBrand: null, passModel: null, passAgreedCost: null, passPaid: false, passPaidAt: null, passPaidNotes: null },
      ],
    });

    const user = userEvent.setup();
    render(<MemoryRouter><SaleCreatePage /></MemoryRouter>);

    await screen.findByLabelText('Nombre o razón social (opcional)');
    await user.type(screen.getByLabelText('Nombre o razón social (opcional)'), 'María López');

    await user.type(screen.getByLabelText('Serie o código'), 'SN-100');
    await user.click(screen.getByRole('button', { name: 'Agregar' }));
    await screen.findByText('Lenovo LOQ');
    await user.clear(screen.getByLabelText('Precio venta (S/) de Lenovo LOQ'));
    await user.type(screen.getByLabelText('Precio venta (S/) de Lenovo LOQ'), '2500');

    await user.click(screen.getByRole('tab', { name: 'Agregar Kit de Regalo' }));
    const kitSection = screen.getByRole('region', { name: 'Agregar kit de regalo' });
    await user.selectOptions(within(kitSection).getByLabelText('Kit de regalo *'), 'kit-1');
    await waitFor(() =>
      expect(within(kitSection).getByRole('button', { name: 'Agregar kit como regalo' })).toBeEnabled(),
    );
    await user.click(within(kitSection).getByRole('button', { name: 'Agregar kit como regalo' }));

    expect(await screen.findByText('Logitech M170')).toBeInTheDocument();
    expect(screen.getByText(/GIFT-SN-1/)).toBeInTheDocument();
    expect(screen.getByText(/GIFT-SN-2/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Revisar comprobante' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Emitir comprobante' }));

    await waitFor(() => expect(createSale).toHaveBeenCalledTimes(1));
    expect(createSale).toHaveBeenCalledWith(
      expect.objectContaining({
        items: expect.arrayContaining([
          expect.objectContaining({ catalogId: 'cat-mouse', quantity: 1, unitPrice: 0, isGift: true }),
          expect.objectContaining({ hardwareItemId: 'hw-g1', quantity: 1, unitPrice: 0, isGift: true }),
          expect.objectContaining({ hardwareItemId: 'hw-g2', quantity: 1, unitPrice: 0, isGift: true }),
        ]),
      }),
    );
  });

  it('allows choosing an independent withdrawal location for each item in a gift kit', async () => {
    vi.mocked(listGiftKits).mockResolvedValue([
      {
        id: 'kit-multi',
        name: 'Kit Mixto Sedes',
        description: 'Mouse desde puesto + mochila desde almacén',
        active: true,
        createdAt: '',
        updatedAt: '',
        items: [
          {
            id: 'ki-1',
            catalogId: 'cat-mouse',
            sku: 'LOG-M170',
            brand: 'Logitech',
            model: 'M170',
            categoryName: 'MOUSE',
            isSerialized: false,
            catalogActive: true,
            quantity: 1,
          },
          {
            id: 'ki-2',
            catalogId: 'cat-mochila',
            sku: 'MOC-156',
            brand: 'Targus',
            model: 'Backpack',
            categoryName: 'MOCHILA',
            isSerialized: true,
            catalogActive: true,
            quantity: 1,
          },
        ],
      },
    ]);
    vi.mocked(listQuantityStock).mockImplementation(async (query) => {
      if (query?.locationId === puesto.id) {
        return {
          items: [
            {
              id: 'qs-puesto',
              catalogId: 'cat-mouse',
              locationId: puesto.id,
              locationName: puesto.name,
              companyId: 'comp-1',
              companyName: company.name,
              companyRuc: company.ruc,
              quantity: 4,
              purchasePrice: 15,
              updatedAt: '',
            },
          ],
          total: 1,
          page: 1,
          limit: 100,
        };
      }
      return { items: [], total: 0, page: 1, limit: 100 };
    });
    vi.mocked(getAvailableSerials).mockImplementation(async (_catalogId, locationId) => {
      if (locationId === warehouse.id) {
        return [
          {
            id: 'hw-central',
            serialNumber: 'GIFT-CENTRAL-1',
            catalogId: 'cat-mochila',
            locationId: warehouse.id,
            companyId: 'comp-1',
            companyName: company.name,
            purchasePrice: 50,
            createdAt: '',
          },
        ];
      }
      return [];
    });

    const user = userEvent.setup();
    render(<MemoryRouter><SaleCreatePage /></MemoryRouter>);

    await screen.findByLabelText('Nombre o razón social (opcional)');
    await user.click(screen.getByRole('tab', { name: 'Agregar Kit de Regalo' }));
    const kitSection = screen.getByRole('region', { name: 'Agregar kit de regalo' });

    await user.selectOptions(within(kitSection).getByLabelText('Kit de regalo *'), 'kit-multi');
    await waitFor(() =>
      expect(within(kitSection).getByRole('button', { name: 'Agregar kit como regalo' })).toBeEnabled(),
    );

    await user.selectOptions(
      within(kitSection).getByLabelText('Ubicación de retiro para Logitech M170'),
      puesto.id,
    );
    await waitFor(() =>
      expect(within(kitSection).getByText(`4 disp. en ${puesto.name}`)).toBeInTheDocument(),
    );

    await user.click(within(kitSection).getByRole('button', { name: 'Agregar kit como regalo' }));

    expect(await screen.findByText(`Cantidad: 1 · ${puesto.name} · ${company.name}`)).toBeInTheDocument();
    expect(screen.getByText(`Serie: GIFT-CENTRAL-1 · ${warehouse.name} · ${company.name}`)).toBeInTheDocument();
  });

  it('registers a multi-company sale without customer document or name and emits under the chosen billing company', async () => {
    const companyB = {
      id: 'comp-2',
      name: 'ROSA COMERCIAL',
      ruc: '20608889991',
      address: 'Av. Grau 250',
      active: true,
      createdAt: '',
      updatedAt: '',
    };
    vi.mocked(listCompanies).mockResolvedValue([company, companyB]);
    vi.mocked(lookupHardware)
      .mockResolvedValueOnce({
        id: 'hw-1',
        serialNumber: 'SN-COMP1',
        catalogId: 'cat-1',
        catalogName: 'Lenovo LOQ',
        locationId: 'loc-central',
        companyId: company.id,
        companyName: company.name,
        status: 'EN_STOCK',
        purchasePrice: 2000,
        createdAt: '',
        updatedAt: '',
      })
      .mockResolvedValueOnce({
        id: 'hw-2',
        serialNumber: 'SN-COMP2',
        catalogId: 'cat-2',
        catalogName: 'Asus Vivobook',
        locationId: 'loc-puesto',
        companyId: companyB.id,
        companyName: companyB.name,
        status: 'EN_STOCK',
        purchasePrice: 1800,
        createdAt: '',
        updatedAt: '',
      });
    vi.mocked(createSale).mockResolvedValue({
      id: 'sale-multi-comp',
      receiptType: 'BOLETA',
      series: 'B001',
      correlative: 9,
      receiptNumber: 'B001-00000009',
      companyId: companyB.id,
      companyName: companyB.name,
      companyRuc: companyB.ruc,
      locationId: warehouse.id,
      locationName: warehouse.name,
      sellerUserId: seller.id,
      sellerName: seller.name,
      registeredByUserId: seller.id,
      registeredByName: seller.name,
      customerDocType: 'SIN_DOC',
      customerDocNumber: null,
      customerName: '',
      customerAddress: null,
      paymentCondition: 'CONTADO',
      observation: null,
      taxableAmount: 3813.56,
      igvAmount: 686.44,
      totalAmount: 4500,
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
        { id: 'i1', sourceLocationId: 'loc-central', sourceLocationName: warehouse.name, itemId: 'hw-1', quantityStockId: null, catalogId: 'cat-1', descriptionSnapshot: 'Lenovo LOQ', serialNumberSnapshot: 'SN-COMP1', unitMeasure: 'UND', quantity: 1, unitPrice: 2500, subtotal: 2500, isGift: false, isThirdPartyPass: false, passOriginStore: null, passBrand: null, passModel: null, passAgreedCost: null, passPaid: false, passPaidAt: null, passPaidNotes: null },
        { id: 'i2', sourceLocationId: 'loc-puesto', sourceLocationName: puesto.name, itemId: 'hw-2', quantityStockId: null, catalogId: 'cat-2', descriptionSnapshot: 'Asus Vivobook', serialNumberSnapshot: 'SN-COMP2', unitMeasure: 'UND', quantity: 1, unitPrice: 2000, subtotal: 2000, isGift: false, isThirdPartyPass: false, passOriginStore: null, passBrand: null, passModel: null, passAgreedCost: null, passPaid: false, passPaidAt: null, passPaidNotes: null },
      ],
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/sales/new']}>
        <Routes>
          <Route path="/sales/new" element={<SaleCreatePage />} />
          <Route path="/sales/:id" element={<SaleDetailStub />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByLabelText('Empresa de facturación *');

    await user.type(screen.getByLabelText('Serie o código'), 'SN-COMP1');
    await user.click(screen.getByRole('button', { name: 'Agregar' }));
    await screen.findByText('Lenovo LOQ');
    await user.clear(screen.getByLabelText('Precio venta (S/) de Lenovo LOQ'));
    await user.type(screen.getByLabelText('Precio venta (S/) de Lenovo LOQ'), '2500');

    await user.type(screen.getByLabelText('Serie o código'), 'SN-COMP2');
    await user.click(screen.getByRole('button', { name: 'Agregar' }));
    await screen.findByText('Asus Vivobook');
    await user.clear(screen.getByLabelText('Precio venta (S/) de Asus Vivobook'));
    await user.type(screen.getByLabelText('Precio venta (S/) de Asus Vivobook'), '2000');

    // Elegir explícitamente a qué empresa de facturación saldrá la boleta (sin llenar DNI ni nombre de cliente)
    await user.selectOptions(screen.getByLabelText('Empresa de facturación *'), companyB.id);

    await user.click(screen.getByRole('button', { name: 'Revisar comprobante' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('ROSA COMERCIAL')).toBeInTheDocument();
    expect(within(dialog).getByText('—')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Emitir comprobante' }));

    await waitFor(() => expect(createSale).toHaveBeenCalledTimes(1));
    expect(createSale).toHaveBeenCalledWith(
      expect.objectContaining({
        receiptType: 'BOLETA',
        companyId: companyB.id,
        customerDocType: 'SIN_DOC',
      }),
    );
    expect(vi.mocked(createSale).mock.calls[0][0].customerName).toBeUndefined();
    expect(await screen.findByTestId('sale-detail-redirect')).toHaveTextContent('Detalle de venta recién emitida');
  });

  it('blocks Revisar comprobante when a line has price 0 unless marked as Regalo', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><SaleCreatePage /></MemoryRouter>);

    await screen.findByLabelText('Serie o código');
    await user.type(screen.getByLabelText('Serie o código'), 'SN-100');
    await user.click(screen.getByRole('button', { name: 'Agregar' }));
    await screen.findByText('Lenovo LOQ');

    // Sin ingresar precio (queda en 0) y sin marcar Regalo -> no abre modal y enfoca el campo de precio
    await user.click(screen.getByRole('button', { name: 'Revisar comprobante' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((el) => /mayor a S\/ 0\.00 para "Lenovo LOQ" o márcalo como regalo/.test(el.textContent ?? ''))).toBe(true);
    expect(screen.getByLabelText('Precio venta (S/) de Lenovo LOQ')).toHaveFocus();

    // Si lo marca como Regalo, sí permite abrir la confirmación con precio 0
    await user.click(screen.getByRole('checkbox', { name: 'Regalo' }));
    await user.click(screen.getByRole('button', { name: 'Revisar comprobante' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
