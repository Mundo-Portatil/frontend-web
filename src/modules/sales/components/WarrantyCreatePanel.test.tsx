import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCompanies } from '../../foundation/companies/services/companyService';
import {
  getAvailableSerials,
  listQuantityStock,
  lookupHardware,
} from '../../inventory';
import { listCatalog } from '../../inventory/services/catalogService';
import type { SaleDetail } from '../models';
import { getSaleDetail, getSalesConfig } from '../services/salesService';
import { createWarranty } from '../services/warrantyService';
import { CreditNoteReceiptView } from './CreditNoteReceiptView';
import { WarrantyActView } from './WarrantyActView';
import { WarrantyCreatePanel } from './WarrantyCreatePanel';

vi.mock('../../foundation/companies/services/companyService', () => ({
  listCompanies: vi.fn(),
}));
vi.mock('../services/salesService', () => ({
  getSaleDetail: vi.fn(),
  listSales: vi.fn(),
  getSalesConfig: vi.fn(),
}));
vi.mock('../services/warrantyService', () => ({
  createWarranty: vi.fn(),
}));
vi.mock('../../inventory/services/catalogService', () => ({
  listCatalog: vi.fn(),
}));
vi.mock('../../inventory', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../inventory')>();
  return {
    ...actual,
    getAvailableSerials: vi.fn(),
    listQuantityStock: vi.fn(),
    lookupHardware: vi.fn(),
    scanHardware: vi.fn(),
  };
});

const locations = [
  {
    id: 'loc-central',
    name: 'Almacén Central',
    type: 'ALMACEN_CENTRAL' as const,
    active: true,
    createdAt: '',
  },
  {
    id: 'loc-puesto',
    name: 'Puesto 102 - Mercadillo Bolognesi',
    type: 'PUESTO' as const,
    active: true,
    createdAt: '',
  },
];

const multiItemSale: SaleDetail = {
  id: 'sale-multi',
  receiptType: 'BOLETA',
  series: 'B001',
  correlative: 10,
  receiptNumber: 'B001-00000010',
  companyId: 'comp-1',
  companyName: 'Mundo Portátil S.A.C.',
  companyRuc: '20601234567',
  locationId: 'loc-central',
  locationName: 'Almacén Central',
  sellerUserId: 'u1',
  sellerName: 'Luis',
  registeredByUserId: 'enc-1',
  registeredByName: 'Carlos',
  customerDocType: 'DNI',
  customerDocNumber: '71234567',
  customerName: 'María López',
  customerAddress: null,
  paymentCondition: 'CONTADO',
  observation: null,
  taxableAmount: 2288.14,
  igvAmount: 411.86,
  totalAmount: 2700,
  paymentMethod: 'EFECTIVO',
  paymentBreakdown: null,
  status: 'EMITIDA',
  sunatStatus: 'PENDIENTE_ENVIO',
  sunatHash: null,
  originalSaleId: null,
  voidReason: null,
  voidedAt: null,
  voidedByUserId: null,
  itemsCount: 3,
  createdAt: '',
  updatedAt: '',
  items: [
    {
      id: 'si-lap',
      sourceLocationId: 'loc-central',
      sourceLocationName: 'Almacén Central',
      itemId: 'hw-lap-1',
      quantityStockId: null,
      catalogId: 'cat-lap',
      descriptionSnapshot: 'Asus TUF Gaming',
      serialNumberSnapshot: 'SN-TUF-01',
      unitMeasure: 'UND',
      quantity: 1,
      returnedQuantity: 0,
      remainingQuantity: 1,
      unitPrice: 2500,
      subtotal: 2500,
      isGift: false,
      isThirdPartyPass: false,
      passOriginStore: null,
      passBrand: null,
      passModel: null,
      passAgreedCost: null,
      passPaid: false,
      passPaidAt: null,
      passPaidNotes: null,
    },
    {
      id: 'si-ram-qty',
      sourceLocationId: 'loc-central',
      sourceLocationName: 'Almacén Central',
      itemId: null,
      quantityStockId: 'qs-ram',
      catalogId: 'cat-ram',
      descriptionSnapshot: 'Memoria RAM 8GB',
      serialNumberSnapshot: null,
      unitMeasure: 'UND',
      quantity: 2,
      returnedQuantity: 0,
      remainingQuantity: 2,
      unitPrice: 100,
      subtotal: 200,
      isGift: false,
      isThirdPartyPass: false,
      passOriginStore: null,
      passBrand: null,
      passModel: null,
      passAgreedCost: null,
      passPaid: false,
      passPaidAt: null,
      passPaidNotes: null,
    },
    {
      id: 'si-funda-gift',
      sourceLocationId: 'loc-central',
      sourceLocationName: 'Almacén Central',
      itemId: null,
      quantityStockId: 'qs-funda',
      catalogId: 'cat-funda',
      descriptionSnapshot: 'Funda Neopreno 15.6"',
      serialNumberSnapshot: null,
      unitMeasure: 'UND',
      quantity: 1,
      returnedQuantity: 0,
      remainingQuantity: 1,
      unitPrice: 0,
      subtotal: 0,
      isGift: true,
      isThirdPartyPass: false,
      passOriginStore: null,
      passBrand: null,
      passModel: null,
      passAgreedCost: null,
      passPaid: false,
      passPaidAt: null,
      passPaidNotes: null,
    },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSalesConfig).mockResolvedValue({ strictSingleCompany: false });
  vi.mocked(listCompanies).mockResolvedValue([
    {
      id: 'comp-1',
      name: 'Mundo Portátil S.A.C.',
      ruc: '20601234567',
      address: 'Av. Bolognesi 100',
      active: true,
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 'comp-2',
      name: 'Tacna Tech S.A.C.',
      ruc: '20609999999',
      address: 'Av. Grau 200',
      active: true,
      createdAt: '',
      updatedAt: '',
    },
  ]);
  vi.mocked(getAvailableSerials).mockResolvedValue([]);
  vi.mocked(listCatalog).mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    limit: 50,
  });
  vi.mocked(listQuantityStock).mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    limit: 100,
  });
});

describe('WarrantyCreatePanel & Printable Warranty Views', () => {
  it('exposes only the 3 approved modalities and supports partial quantitative refund + healthy gift REINGRESO_STOCK', async () => {
    vi.mocked(getSaleDetail).mockResolvedValue(multiItemSale);
    vi.mocked(createWarranty).mockResolvedValue({
      id: 'war-10',
      code: 'GAR-101010',
      type: 'DEVOLUCION_DINERO',
      originalSaleId: 'sale-multi',
      originalReceiptNumber: 'B001-00000010',
      replacementSaleId: null,
      replacementReceiptNumber: null,
      creditNoteId: 'cn-10',
      creditNoteNumber: 'BC01-00000001',
      creditNoteReasonCode: 'DEVOLUCION_POR_ITEM',
      freeTransferSaleId: null,
      freeTransferReceiptNumber: null,
      returnedHardwareItemId: null,
      returnedSerialNumber: null,
      reason: '1 módulo RAM defectuoso',
      refundAmount: 100,
      extraChargedAmount: 0,
      processedByUserId: 'enc-1',
      processedByName: 'Carlos',
      locationId: 'loc-central',
      locationName: 'Almacén Central',
      createdAt: '',
      items: [],
    });

    const onCreated = vi.fn();
    const user = userEvent.setup();
    render(
      <WarrantyCreatePanel
        locations={locations}
        defaultLocationId="loc-central"
        onCancel={() => undefined}
        onCreated={onCreated}
      />,
    );

    await user.type(
      screen.getByLabelText('N° de comprobante o serie del equipo *'),
      'B001-00000010',
    );
    await user.click(screen.getByRole('button', { name: 'Buscar venta' }));

    await screen.findByText('Memoria RAM 8GB');

    // Verificar que solo existen las 3 modalidades aprobadas (sin Cambio de regalo por otro modelo)
    const modalitySelect = screen.getByLabelText('Modalidad de atención *');
    const modalityOptions = within(modalitySelect)
      .getAllByRole('option')
      .map((opt) => opt.textContent);
    expect(modalityOptions).toEqual([
      'Devolución de dinero',
      'Cambio por el mismo modelo',
      'Cambio por otro modelo',
    ]);

    const checkboxes = screen.getAllByRole('checkbox');
    await user.click(checkboxes[1]);
    await user.click(checkboxes[2]);

    const destinationSelects = screen.getAllByLabelText('Destino en almacén *');
    expect(destinationSelects[0]).toHaveValue('EN_GARANTIA');
    expect(destinationSelects[1]).toHaveValue('REINGRESO_STOCK');
    expect(screen.getByText(/Cód\. 07 Devolución por ítem/)).toBeInTheDocument();

    await user.type(
      screen.getByLabelText('Motivo de la garantía *'),
      '1 módulo RAM defectuoso',
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar garantía' }));

    await waitFor(() =>
      expect(createWarranty).toHaveBeenCalledWith({
        type: 'DEVOLUCION_DINERO',
        originalSaleId: 'sale-multi',
        reason: '1 módulo RAM defectuoso',
        locationId: 'loc-central',
        items: [
          { saleItemId: 'si-ram-qty', quantity: 1, disposition: 'EN_GARANTIA' },
          { saleItemId: 'si-funda-gift', quantity: 1, disposition: 'REINGRESO_STOCK' },
        ],
      }),
    );
    expect(onCreated).toHaveBeenCalledTimes(1);
  });

  it('shows stock per location and cross-company batch selector in CAMBIO_MISMO_MODELO when strictSingleCompany=false', async () => {
    vi.mocked(getSaleDetail).mockResolvedValue(multiItemSale);
    vi.mocked(listQuantityStock).mockResolvedValue({
      items: [
        {
          id: 'qs-ram-central',
          catalogId: 'cat-ram',
          catalogBrand: 'Kingston',
          catalogModel: '8GB',
          catalogName: 'Memoria RAM 8GB',
          isSerialized: false,
          locationId: 'loc-central',
          locationName: 'Almacén Central',
          companyId: 'comp-1',
          companyName: 'Mundo Portátil S.A.C.',
          quantity: 1,
          purchasePrice: 80,
          updatedAt: '',
        },
        {
          id: 'qs-ram-puesto-a',
          catalogId: 'cat-ram',
          catalogBrand: 'Kingston',
          catalogModel: '8GB',
          catalogName: 'Memoria RAM 8GB',
          isSerialized: false,
          locationId: 'loc-puesto',
          locationName: 'Puesto 102 - Mercadillo Bolognesi',
          companyId: 'comp-1',
          companyName: 'Mundo Portátil S.A.C.',
          quantity: 1,
          purchasePrice: 80,
          updatedAt: '',
        },
        {
          id: 'qs-ram-puesto-b',
          catalogId: 'cat-ram',
          catalogBrand: 'Kingston',
          catalogModel: '8GB',
          catalogName: 'Memoria RAM 8GB',
          isSerialized: false,
          locationId: 'loc-puesto',
          locationName: 'Puesto 102 - Mercadillo Bolognesi',
          companyId: 'comp-2',
          companyName: 'Tacna Tech S.A.C.',
          quantity: 5,
          purchasePrice: 80,
          updatedAt: '',
        },
      ],
      total: 3,
      page: 1,
      limit: 100,
    });
    vi.mocked(createWarranty).mockResolvedValue({
      id: 'war-same',
      code: 'GAR-222222',
      type: 'CAMBIO_MISMO_MODELO',
      originalSaleId: 'sale-multi',
      originalReceiptNumber: 'B001-00000010',
      replacementSaleId: null,
      replacementReceiptNumber: null,
      creditNoteId: null,
      creditNoteNumber: null,
      creditNoteReasonCode: null,
      freeTransferSaleId: null,
      freeTransferReceiptNumber: null,
      returnedHardwareItemId: null,
      returnedSerialNumber: null,
      reason: 'Módulos defectuosos',
      refundAmount: 0,
      extraChargedAmount: 0,
      processedByUserId: 'enc-1',
      processedByName: 'Carlos',
      locationId: 'loc-central',
      locationName: 'Almacén Central',
      createdAt: '',
      items: [],
    });

    const user = userEvent.setup();
    render(
      <WarrantyCreatePanel
        locations={locations}
        defaultLocationId="loc-central"
        onCancel={() => undefined}
        onCreated={() => undefined}
      />,
    );

    await user.type(
      screen.getByLabelText('N° de comprobante o serie del equipo *'),
      'B001-00000010',
    );
    await user.click(screen.getByRole('button', { name: 'Buscar venta' }));
    await screen.findByText('Memoria RAM 8GB');

    await user.selectOptions(
      screen.getByLabelText('Modalidad de atención *'),
      'CAMBIO_MISMO_MODELO',
    );
    const checkboxes = screen.getAllByRole('checkbox');
    await user.click(checkboxes[1]); // Memoria RAM 8GB

    const qtyInput = screen.getByLabelText(/Cantidad a devolver/);
    await user.clear(qtyInput);
    await user.type(qtyInput, '2');

    // Almacén Central tiene disp.: 1 (sin stock suficiente para 2), Puesto 102 tiene disp.: 6 (1 + 5) y se autoselecciona
    const locSelect = await screen.findByLabelText(
      'Sede desde donde se entrega el reemplazo *',
    );
    await waitFor(() =>
      expect(locSelect).toHaveValue('loc-puesto'),
    );
    expect(
      within(locSelect).getByRole('option', {
        name: 'Almacén Central (disp.: 1) — sin stock suficiente',
      }),
    ).toBeInTheDocument();
    expect(
      within(locSelect).getByRole('option', {
        name: 'Puesto 102 - Mercadillo Bolognesi (disp.: 6)',
      }),
    ).toBeInTheDocument();

    // En Puesto 102 hay 2 empresas con lotes -> aparece selector "Empresa del stock a descontar *" preseleccionando Tacna Tech S.A.C. (disp.: 5 >= 2)
    const compSelect = await screen.findByLabelText(
      'Empresa del stock a descontar *',
    );
    expect(compSelect).toHaveValue('comp-2');

    await user.type(
      screen.getByLabelText('Motivo de la garantía *'),
      'Módulos defectuosos',
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar garantía' }));

    await waitFor(() =>
      expect(createWarranty).toHaveBeenCalledWith({
        type: 'CAMBIO_MISMO_MODELO',
        originalSaleId: 'sale-multi',
        reason: 'Módulos defectuosos',
        locationId: 'loc-central',
        items: [
          {
            saleItemId: 'si-ram-qty',
            quantity: 2,
            disposition: 'EN_GARANTIA',
            replacementLocationId: 'loc-puesto',
            replacementCompanyId: 'comp-2',
          },
        ],
      }),
    );
  });

  it('renders per-item replacement cards (skipping healthy gifts), SKU search with stock per location, and MIXTO payment in CAMBIO_OTRO_MODELO', async () => {
    vi.mocked(getSaleDetail).mockResolvedValue(multiItemSale);
    vi.mocked(listCatalog).mockResolvedValue({
      items: [
        {
          id: 'cat-ssd-new',
          sku: 'SSD-NVME-1TB',
          brand: 'Kingston',
          model: 'NV2 1TB',
          name: 'Kingston NV2 1TB',
          categoryId: 'cat-storage',
          categoryName: 'SSD',
          processor: null,
          ramCapacity: null,
          storageCapacity: null,
          gpu: null,
          screenSize: null,
          isSerialized: false,
          minStockThreshold: 2,
          isSecondHand: false,
          active: true,
          createdAt: '',
        },
      ],
      total: 1,
      page: 1,
      limit: 50,
    });
    vi.mocked(listQuantityStock).mockResolvedValue({
      items: [
        {
          id: 'qs-ssd-puesto',
          catalogId: 'cat-ssd-new',
          catalogBrand: 'Kingston',
          catalogModel: 'NV2 1TB',
          catalogName: 'Kingston NV2 1TB',
          isSerialized: false,
          locationId: 'loc-puesto',
          locationName: 'Puesto 102 - Mercadillo Bolognesi',
          companyId: 'comp-2',
          companyName: 'Tacna Tech S.A.C.',
          quantity: 4,
          purchasePrice: 180,
          updatedAt: '',
        },
      ],
      total: 1,
      page: 1,
      limit: 100,
    });
    vi.mocked(lookupHardware).mockResolvedValue({
      id: 'hw-new-rog',
      serialNumber: 'SN-ROG-900',
      catalogId: 'cat-rog',
      catalogName: 'Asus ROG Strix',
      locationId: 'loc-central',
      locationName: 'Almacén Central',
      companyId: 'comp-1',
      companyName: 'Mundo Portátil S.A.C.',
      status: 'EN_STOCK',
      purchasePrice: 2800,
      createdAt: '',
      updatedAt: '',
    });
    vi.mocked(createWarranty).mockResolvedValue({
      id: 'war-other',
      code: 'GAR-333333',
      type: 'CAMBIO_OTRO_MODELO',
      originalSaleId: 'sale-multi',
      originalReceiptNumber: 'B001-00000010',
      replacementSaleId: 'sale-new-1',
      replacementReceiptNumber: 'B001-00000011',
      creditNoteId: 'cn-other',
      creditNoteNumber: 'BC01-00000002',
      creditNoteReasonCode: 'DEVOLUCION_TOTAL',
      freeTransferSaleId: null,
      freeTransferReceiptNumber: null,
      returnedHardwareItemId: null,
      returnedSerialNumber: null,
      reason: 'Upgrade completo por garantía',
      refundAmount: 0,
      extraChargedAmount: 800,
      processedByUserId: 'enc-1',
      processedByName: 'Carlos',
      locationId: 'loc-central',
      locationName: 'Almacén Central',
      createdAt: '',
      items: [],
    });

    const user = userEvent.setup();
    render(
      <WarrantyCreatePanel
        locations={locations}
        defaultLocationId="loc-central"
        onCancel={() => undefined}
        onCreated={() => undefined}
      />,
    );

    await user.type(
      screen.getByLabelText('N° de comprobante o serie del equipo *'),
      'B001-00000010',
    );
    await user.click(screen.getByRole('button', { name: 'Buscar venta' }));
    await screen.findByText('Asus TUF Gaming');

    await user.selectOptions(
      screen.getByLabelText('Modalidad de atención *'),
      'CAMBIO_OTRO_MODELO',
    );

    const checkboxes = screen.getAllByRole('checkbox');
    // Marcar los 3 ítems: Laptop pagada, RAM pagada y Funda de regalo sana
    await user.click(checkboxes[0]); // Asus TUF Gaming
    await user.click(checkboxes[1]); // Memoria RAM 8GB
    await user.click(checkboxes[2]); // Funda Neopreno (Regalo sano -> NO debe mostrar ficha de reemplazo)

    // Exactamente 2 fichas individuales de reemplazo (solo los 2 ítems pagados, nunca en el regalo sano)
    expect(
      screen.getAllByText('Producto nuevo a entregar por este ítem'),
    ).toHaveLength(2);
    expect(
      screen.queryByText('Productos nuevos a entregar (nueva venta)'),
    ).not.toBeInTheDocument();

    // Ficha 1 (Laptop pagada): reemplazo por serie SN-ROG-900 a S/ 3200
    const serialInputs = screen.getAllByLabelText(
      'Número de serie del nuevo producto *',
    );
    await user.type(serialInputs[0], 'SN-ROG-900');
    await user.click(screen.getAllByRole('button', { name: 'Validar serie' })[0]);
    await screen.findByText(/Asus ROG Strix/);

    const priceInputsBeforeQty = screen.getAllByLabelText('Precio unitario (S/) *');
    await user.type(priceInputsBeforeQty[0], '3200');

    // Ficha 2 (RAM pagada): cambiar a modo "Por cantidad", escanear SKU SSD-NVME-1TB -> se autoselecciona y habilita Sede de despacho con stock por sede
    const byQtyButtons = screen.getAllByRole('button', { name: 'Por cantidad' });
    await user.click(byQtyButtons[1]);

    const skuInput = screen.getByLabelText(
      'Código (SKU) o producto por cantidad *',
    );
    await user.type(skuInput, 'SSD-NVME-1TB');

    const dispatchLocSelect = await screen.findByLabelText('Sede de despacho *');
    await waitFor(() => expect(dispatchLocSelect).not.toBeDisabled());
    await waitFor(() =>
      expect(
        within(dispatchLocSelect).getByRole('option', {
          name: 'Puesto 102 - Mercadillo Bolognesi (disp.: 4)',
        }),
      ).toBeInTheDocument(),
    );
    expect(dispatchLocSelect).toHaveValue('loc-puesto');

    const allPriceInputs = screen.getAllByLabelText('Precio unitario (S/) *');
    await user.type(allPriceInputs[1], '300');

    // Pago MIXTO en Datos del nuevo comprobante (total nueva venta = 3200 + 300 = 3500)
    await user.selectOptions(
      screen.getByLabelText('Método de pago *'),
      'MIXTO',
    );
    await user.click(screen.getByRole('button', { name: 'Agregar medio' }));

    const amount1 = screen.getByLabelText('Monto 1');
    const amount2 = screen.getByLabelText('Monto 2');
    await user.clear(amount1);
    await user.type(amount1, '2000');
    await user.clear(amount2);
    await user.type(amount2, '1500');

    await user.type(
      screen.getByLabelText('Motivo de la garantía *'),
      'Upgrade completo por garantía',
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar garantía' }));

    await waitFor(() =>
      expect(createWarranty).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'CAMBIO_OTRO_MODELO',
          originalSaleId: 'sale-multi',
          replacementSale: expect.objectContaining({
            paymentMethod: 'MIXTO',
            paymentBreakdown: [
              { method: 'EFECTIVO', amount: 2000 },
              { method: 'YAPE', amount: 1500 },
            ],
            items: [
              {
                isThirdPartyPass: false,
                sourceLocationId: 'loc-central',
                hardwareItemId: 'hw-new-rog',
                quantity: 1,
                unitPrice: 3200,
                isGift: false,
              },
              {
                isThirdPartyPass: false,
                sourceLocationId: 'loc-puesto',
                catalogId: 'cat-ssd-new',
                companyId: 'comp-2',
                quantity: 1,
                unitPrice: 300,
                isGift: false,
              },
            ],
          }),
        }),
      ),
    );
  });

  it('displays inline field-level errors, scrolls to first error, and clears each error on field edit', async () => {
    const scrollMock = vi.fn();
    Element.prototype.scrollIntoView = scrollMock;

    vi.mocked(getSaleDetail).mockResolvedValue(multiItemSale);
    const user = userEvent.setup();
    render(
      <WarrantyCreatePanel
        locations={locations}
        defaultLocationId="loc-central"
        onCancel={() => undefined}
        onCreated={() => undefined}
      />,
    );

    // 1. Buscar en vacío muestra error en línea debajo del buscador y hace scrollIntoView
    await user.click(screen.getByRole('button', { name: 'Buscar venta' }));
    expect(
      await screen.findByText(
        'Ingresa el número de comprobante o la serie del producto.',
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(scrollMock).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'center',
      }),
    );

    // Al escribir en el buscador, el error en línea desaparece de inmediato
    await user.type(
      screen.getByLabelText('N° de comprobante o serie del equipo *'),
      'B001-00000010',
    );
    expect(
      screen.queryByText(
        'Ingresa el número de comprobante o la serie del producto.',
      ),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Buscar venta' }));
    await screen.findByText('Asus TUF Gaming');

    // 2. Confirmar sin productos marcados ni motivo muestra errores en línea debajo de la lista y del motivo
    scrollMock.mockClear();
    await user.click(screen.getByRole('button', { name: 'Confirmar garantía' }));

    expect(
      await screen.findByText(
        'Marca al menos un producto del comprobante para continuar.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Escribe el motivo de la garantía o falla reportada.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(scrollMock).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'center',
      }),
    );

    // Marcar producto limpia error de lista inmediatamente; escribir motivo limpia error de motivo
    await user.click(screen.getAllByRole('checkbox')[0]);
    expect(
      screen.queryByText(
        'Marca al menos un producto del comprobante para continuar.',
      ),
    ).not.toBeInTheDocument();

    await user.type(
      screen.getByLabelText('Motivo de la garantía *'),
      'Falla real',
    );
    expect(
      screen.queryByText('Escribe el motivo de la garantía o falla reportada.'),
    ).not.toBeInTheDocument();
  });

  it('renders printable WarrantyActView and CreditNoteReceiptView cleanly', () => {
    render(
      <div>
        <WarrantyActView
          act={{
            warrantyId: 'war-1',
            code: 'GAR-554433',
            documentTitle: 'ACTA DE GARANTÍA Y RECEPCIÓN DE PRODUCTOS',
            type: 'CAMBIO_MISMO_MODELO',
            typeLabel: 'Cambio por el mismo modelo',
            issuedAt: '2026-12-16T10:00:00Z',
            reason: 'Falla de fábrica en pantalla',
            processedByName: 'Carlos',
            receptionLocationName: 'Almacén Central',
            company: {
              id: 'comp-1',
              name: 'Mundo Portátil S.A.C.',
              ruc: '20601234567',
              address: 'Av. Bolognesi 100',
              phone: '952000111',
            },
            customer: {
              docType: 'DNI',
              docNumber: '71234567',
              name: 'Juan Pérez',
              address: null,
            },
            originalSale: {
              id: 'sale-1',
              receiptType: 'BOLETA',
              receiptNumber: 'B001-00000001',
              issuedAt: '2026-12-10T10:00:00Z',
              totalAmount: 2500,
            },
            receivedItems: [
              {
                description: 'Lenovo LOQ',
                serialNumber: 'SN-OLD-01',
                quantity: 1,
                unitPrice: 2500,
                isGift: false,
                disposition: 'EN_GARANTIA',
                dispositionLabel: 'Ingresa a garantía (con falla)',
              },
            ],
            deliveredItems: [
              {
                description: 'Lenovo LOQ',
                serialNumber: 'SN-NEW-02',
                quantity: 1,
                unitPrice: 2500,
                isGift: false,
                referenceUnitValue: null,
                sourceLocationName: 'Almacén Central',
              },
            ],
            financialSummary: {
              returnedPaidAmount: 0,
              replacementTotalAmount: 0,
              refundAmount: 0,
              extraChargedAmount: 0,
            },
            linkedDocuments: {
              creditNoteId: null,
              creditNoteNumber: null,
              creditNoteReasonCode: null,
              replacementSaleId: null,
              replacementReceiptNumber: null,
              freeTransferSaleId: null,
              freeTransferReceiptNumber: null,
            },
          }}
        />
        <CreditNoteReceiptView
          receipt={{
            creditNoteId: 'cn-1',
            company: {
              id: 'comp-1',
              name: 'Mundo Portátil S.A.C.',
              ruc: '20601234567',
              address: 'Av. Bolognesi 100',
              phone: null,
              receiptTerms: null,
            },
            documentTitle: 'NOTA DE CRÉDITO ELECTRÓNICA',
            series: 'BC01',
            correlative: 1,
            creditNoteNumber: 'BC01-00000001',
            reasonCode: 'DEVOLUCION_TOTAL',
            sunatReasonCode: '06',
            reasonLabel: 'Devolución total',
            reasonDescription: 'Devolución total por falla',
            issuedAt: '2026-12-16T10:00:00Z',
            issuedByName: 'Carlos',
            warrantyCode: 'GAR-998877',
            originalSale: {
              id: 'sale-1',
              receiptType: 'BOLETA',
              receiptNumber: 'B001-00000001',
              issuedAt: '2026-12-10T10:00:00Z',
            },
            customer: {
              docType: 'DNI',
              docNumber: '71234567',
              name: 'Juan Pérez',
              address: null,
            },
            items: [
              {
                description: 'Lenovo LOQ',
                serialNumber: 'SN-100',
                quantity: 1,
                unitMeasure: 'UND',
                unitPrice: 2500,
                subtotal: 2500,
              },
            ],
            taxableAmount: 2118.64,
            igvAmount: 381.36,
            totalAmount: 2500,
            amountInWords: 'Dos mil quinientos con 00/100 Soles',
            qrPayload: '20601234567|07|BC01|00000001|381.36|2500.00|2026-12-16|1|71234567|SIM|',
            consultationUrl: 'https://consulta-cpe.mundoportatil.pe/v1/verify?cpe=BC01-00000001',
          }}
        />
      </div>,
    );

    expect(screen.getByText('ACTA DE GARANTÍA Y RECEPCIÓN DE PRODUCTOS')).toBeInTheDocument();
    expect(screen.getByText('Nueva serie entregada: SN-NEW-02')).toBeInTheDocument();
    expect(screen.getByText('NOTA DE CRÉDITO ELECTRÓNICA')).toBeInTheDocument();
    expect(screen.getByText('BC01-00000001')).toBeInTheDocument();
    expect(screen.getByText('SON: Dos mil quinientos con 00/100 Soles')).toBeInTheDocument();
  });
});
