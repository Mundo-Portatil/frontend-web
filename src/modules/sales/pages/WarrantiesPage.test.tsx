import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../stores/authStore';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import { getSaleDetail, listSales } from '../services/salesService';
import {
  createWarranty,
  listPendingWarrantyItems,
  listWarranties,
  resolveDirectWarrantyItem,
  resolvePendingWarrantyItem,
} from '../services/warrantyService';
import { WarrantiesPage } from './WarrantiesPage';

vi.mock('../../foundation/locations/services/locationService', () => ({
  listActiveLocations: vi.fn(),
}));
vi.mock('../services/salesService', () => ({
  getSaleDetail: vi.fn(),
  listSales: vi.fn(),
}));
vi.mock('../services/warrantyService', () => ({
  createWarranty: vi.fn(),
  listWarranties: vi.fn(),
  listPendingWarrantyItems: vi.fn(),
  resolvePendingWarrantyItem: vi.fn(),
  resolveDirectWarrantyItem: vi.fn(),
}));

const warehouse = {
  id: 'loc-central',
  name: 'Almacén Central',
  type: 'ALMACEN_CENTRAL' as const,
  active: true,
  createdAt: '',
};

const demoSale = {
  id: 'sale-1',
  receiptType: 'BOLETA' as const,
  series: 'B001',
  correlative: 1,
  receiptNumber: 'B001-00000001',
  companyId: 'comp-1',
  companyName: 'Mundo Portátil S.A.C.',
  companyRuc: '20601234567',
  locationId: 'loc-central',
  locationName: 'Almacén Central',
  sellerUserId: 'u1',
  sellerName: 'Luis',
  registeredByUserId: 'enc-1',
  registeredByName: 'Carlos',
  customerDocType: 'SIN_DOC' as const,
  customerDocNumber: null,
  customerName: 'Cliente Demo',
  customerAddress: null,
  paymentCondition: 'CONTADO',
  observation: null,
  taxableAmount: 2118.64,
  igvAmount: 381.36,
  totalAmount: 2500,
  paymentMethod: 'EFECTIVO' as const,
  paymentBreakdown: null,
  status: 'EMITIDA' as const,
  sunatStatus: 'PENDIENTE_ENVIO' as const,
  sunatHash: null,
  originalSaleId: null,
  voidReason: null,
  voidedAt: null,
  voidedByUserId: null,
  itemsCount: 1,
  createdAt: '',
  updatedAt: '',
  items: [
    {
      id: 'si-1',
      sourceLocationId: 'loc-central',
      sourceLocationName: 'Almacén Central',
      itemId: 'hw-1',
      quantityStockId: null,
      catalogId: 'cat-1',
      descriptionSnapshot: 'Lenovo LOQ',
      serialNumberSnapshot: 'SN-100',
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
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({
    status: 'authenticated',
    user: {
      id: 'enc-1',
      name: 'Carlos',
      email: 'c@mp.pe',
      role: 'ENCARGADO_ALMACEN',
      active: true,
    },
  });
  vi.mocked(listActiveLocations).mockResolvedValue([warehouse]);
  vi.mocked(listWarranties).mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    limit: 20,
  });
  vi.mocked(listPendingWarrantyItems).mockResolvedValue({
    items: [
      {
        source: 'WARRANTY_RETURN',
        warrantyReturnItemId: 'wri-1',
        warrantyId: 'war-1',
        warrantyCode: 'GAR-000001',
        originalSaleId: 'sale-1',
        originalReceiptNumber: 'B001-00000001',
        hardwareItemId: null,
        serialNumber: null,
        catalog: {
          id: 'cat-mouse',
          sku: 'MOU-1',
          brand: 'Logitech',
          model: 'M170',
          isSerialized: false,
        },
        location: { id: 'loc-central', name: 'Almacén Central' },
        company: { id: 'comp-1', name: 'Mundo Portátil S.A.C.', ruc: '20601234567' },
        description: 'Mouse Logitech M170',
        quantity: 2,
        isGift: false,
        resolutionStatus: 'PENDIENTE',
        resolvedAt: null,
        resolvedByName: null,
        resolvedLocation: null,
        resolutionNotes: null,
        createdAt: '2026-12-16T10:00:00Z',
      },
      {
        source: 'DIRECT_INVENTORY',
        warrantyReturnItemId: null,
        warrantyId: null,
        warrantyCode: null,
        originalSaleId: null,
        originalReceiptNumber: null,
        hardwareItemId: 'hw-direct-1',
        serialNumber: 'SN-DIRECTO-99',
        catalog: {
          id: 'cat-1',
          sku: 'LAP-1',
          brand: 'Lenovo',
          model: 'LOQ',
          isSerialized: true,
        },
        location: { id: 'loc-central', name: 'Almacén Central' },
        company: { id: 'comp-1', name: 'Mundo Portátil S.A.C.', ruc: '20601234567' },
        description: 'Lenovo LOQ',
        quantity: 1,
        isGift: false,
        resolutionStatus: 'PENDIENTE',
        resolvedAt: null,
        resolvedByName: null,
        resolvedLocation: null,
        resolutionNotes: null,
        createdAt: '2026-12-16T11:00:00Z',
      },
    ],
    total: 2,
    page: 1,
    limit: 20,
  });
});

describe('WarrantiesPage', () => {
  it('registers a DEVOLUCION_DINERO warranty and resolves both WARRANTY_RETURN and DIRECT_INVENTORY items', async () => {
    vi.mocked(getSaleDetail).mockResolvedValue(demoSale);
    vi.mocked(createWarranty).mockResolvedValue({
      id: 'war-1',
      code: 'GAR-000001',
      type: 'DEVOLUCION_DINERO',
      originalSaleId: 'sale-1',
      originalReceiptNumber: 'B001-00000001',
      replacementSaleId: null,
      replacementReceiptNumber: null,
      creditNoteId: 'cn-1',
      creditNoteNumber: 'BC01-00000001',
      creditNoteReasonCode: 'DEVOLUCION_TOTAL',
      freeTransferSaleId: null,
      freeTransferReceiptNumber: null,
      returnedHardwareItemId: null,
      returnedSerialNumber: 'SN-100',
      reason: 'Pantalla con falla',
      refundAmount: 2500,
      extraChargedAmount: 0,
      processedByUserId: 'enc-1',
      processedByName: 'Carlos',
      locationId: 'loc-central',
      locationName: 'Almacén Central',
      createdAt: '2026-12-16T10:00:00Z',
      items: [],
    });
    vi.mocked(resolvePendingWarrantyItem).mockResolvedValue({
      source: 'WARRANTY_RETURN',
      warrantyReturnItemId: 'wri-1',
      hardwareItemId: null,
      serialNumber: null,
      catalogId: 'cat-mouse',
      companyId: 'comp-1',
      locationId: 'loc-central',
      quantity: 2,
      resolution: 'REINGRESO_STOCK',
      resolutionStatus: 'REINGRESO_STOCK',
      hardwareStatus: null,
      resolvedAt: '2026-12-16T12:00:00Z',
      notes: 'Cambiados por proveedor',
    });
    vi.mocked(resolveDirectWarrantyItem).mockResolvedValue({
      source: 'DIRECT_INVENTORY',
      warrantyReturnItemId: null,
      hardwareItemId: 'hw-direct-1',
      serialNumber: 'SN-DIRECTO-99',
      catalogId: 'cat-1',
      companyId: 'comp-1',
      locationId: 'loc-central',
      quantity: 1,
      resolution: 'DE_BAJA',
      resolutionStatus: 'DE_BAJA',
      hardwareStatus: 'DE_BAJA',
      resolvedAt: '2026-12-16T12:05:00Z',
      notes: 'Placa quemada sin reparación',
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <WarrantiesPage />
      </MemoryRouter>,
    );

    // Verificar que la bandeja muestra ambos orígenes, incluyendo "Ingreso directo (sin venta)"
    expect(await screen.findByText('Ingreso directo (sin venta)')).toBeInTheDocument();
    expect(screen.getByText('Mouse Logitech M170')).toBeInTheDocument();

    // 1. Registrar garantía unificada (sin selector legado de serie obligatoria)
    await user.click(screen.getByRole('button', { name: 'Registrar garantía' }));
    expect(screen.queryByText(/Equipo serializado devuelto/i)).not.toBeInTheDocument();

    await user.type(
      screen.getByLabelText('N° de comprobante o serie del equipo *'),
      'B001-00000001',
    );
    await user.click(screen.getByRole('button', { name: 'Buscar venta' }));

    await screen.findByLabelText('Motivo de la garantía *');
    await user.type(screen.getByLabelText('Motivo de la garantía *'), 'Pantalla con falla');
    await user.click(screen.getByRole('button', { name: 'Confirmar garantía' }));

    await waitFor(() =>
      expect(createWarranty).toHaveBeenCalledWith({
        type: 'DEVOLUCION_DINERO',
        originalSaleId: 'sale-1',
        reason: 'Pantalla con falla',
        locationId: 'loc-central',
        items: [{ saleItemId: 'si-1', quantity: 1, disposition: 'EN_GARANTIA' }],
      }),
    );
    expect(
      await screen.findByText('Garantía GAR-000001 registrada correctamente.'),
    ).toBeInTheDocument();

    // 2. Resolver producto cuantitativo de garantía de venta -> si falta notas muestra error en línea debajo del campo y lo limpia al escribir
    const restockButtons = screen.getAllByRole('button', { name: 'Reingresar a stock' });
    await user.click(restockButtons[0]);
    await user.click(screen.getByRole('button', { name: 'Confirmar resolución' }));
    expect(
      await screen.findByText(
        'Escribe las observaciones técnicas o respuesta del proveedor.',
      ),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText('Notas técnicas / proveedor *'),
      'Cambiados por proveedor',
    );
    expect(
      screen.queryByText(
        'Escribe las observaciones técnicas o respuesta del proveedor.',
      ),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar resolución' }));

    await waitFor(() =>
      expect(resolvePendingWarrantyItem).toHaveBeenCalledWith('wri-1', {
        resolution: 'REINGRESO_STOCK',
        locationId: 'loc-central',
        notes: 'Cambiados por proveedor',
      }),
    );

    // 3. Resolver equipo directo sin venta -> llama a resolveDirectWarrantyItem
    const decommButtons = screen.getAllByRole('button', { name: 'Dar de baja' });
    await user.click(decommButtons[1]);
    await user.type(
      screen.getByLabelText('Notas técnicas / proveedor *'),
      'Placa quemada sin reparación',
    );
    await user.click(screen.getByRole('button', { name: 'Confirmar resolución' }));

    await waitFor(() =>
      expect(resolveDirectWarrantyItem).toHaveBeenCalledWith('hw-direct-1', {
        resolution: 'DE_BAJA',
        notes: 'Placa quemada sin reparación',
      }),
    );
    expect(await screen.findByText(/SN-DIRECTO-99 actualizada correctamente/)).toBeInTheDocument();
  });

  it('prevents duplicate warranty submission on rapid double click and shows Procesando state', async () => {
    vi.mocked(getSaleDetail).mockResolvedValue(demoSale);
    vi.mocked(listSales).mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 });

    let resolveCreate!: (value: Awaited<ReturnType<typeof createWarranty>>) => void;
    vi.mocked(createWarranty).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <WarrantiesPage />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: 'Registrar garantía' }));
    await user.type(
      screen.getByLabelText('N° de comprobante o serie del equipo *'),
      'B001-00000001',
    );
    await user.click(screen.getByRole('button', { name: 'Buscar venta' }));
    await user.type(await screen.findByLabelText('Motivo de la garantía *'), 'Falla');

    const submitBtn = screen.getByRole('button', { name: 'Confirmar garantía' });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(createWarranty).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Procesando…' })).toBeDisabled();

    resolveCreate({
      id: 'war-2',
      code: 'GAR-000002',
      type: 'DEVOLUCION_DINERO',
      originalSaleId: 'sale-1',
      originalReceiptNumber: 'B001-00000001',
      replacementSaleId: null,
      replacementReceiptNumber: null,
      creditNoteId: null,
      creditNoteNumber: null,
      creditNoteReasonCode: null,
      freeTransferSaleId: null,
      freeTransferReceiptNumber: null,
      returnedHardwareItemId: null,
      returnedSerialNumber: 'SN-100',
      reason: 'Falla',
      refundAmount: 2500,
      extraChargedAmount: 0,
      processedByUserId: 'enc-1',
      processedByName: 'Carlos',
      locationId: 'loc-central',
      locationName: 'Almacén Central',
      createdAt: '',
      items: [],
    });
    expect(
      await screen.findByText('Garantía GAR-000002 registrada correctamente.'),
    ).toBeInTheDocument();
  });
});
