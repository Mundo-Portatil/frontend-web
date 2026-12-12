import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../stores/authStore';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import { listHardwareUnits } from '../../inventory';
import { getSaleDetail } from '../services/salesService';
import { createWarranty, listWarranties, resolveWarrantyItem } from '../services/warrantyService';
import { WarrantiesPage } from './WarrantiesPage';

vi.mock('../../foundation/locations/services/locationService', () => ({ listActiveLocations: vi.fn() }));
vi.mock('../services/salesService', () => ({ getSaleDetail: vi.fn() }));
vi.mock('../services/warrantyService', () => ({ createWarranty: vi.fn(), listWarranties: vi.fn(), resolveWarrantyItem: vi.fn() }));
vi.mock('../../inventory', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../inventory')>();
  return { ...actual, listHardwareUnits: vi.fn() };
});

const warehouse = { id: 'loc-central', name: 'Almacén Central', type: 'ALMACEN_CENTRAL' as const, active: true, createdAt: '' };

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({
    status: 'authenticated',
    user: { id: 'enc-1', name: 'Carlos', email: 'c@mp.pe', role: 'ENCARGADO_ALMACEN', active: true },
  });
  vi.mocked(listActiveLocations).mockResolvedValue([warehouse]);
  vi.mocked(listWarranties).mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 });
  vi.mocked(listHardwareUnits).mockResolvedValue({
    items: [
      {
        id: 'hw-gar-1',
        serialNumber: 'SN-DEFECTO',
        catalogId: 'cat-1',
        catalogName: 'Lenovo LOQ',
        locationId: 'loc-central',
        locationName: 'Almacén Central',
        status: 'EN_GARANTIA',
        purchasePrice: 2000,
        createdAt: '',
        updatedAt: '',
      },
    ],
    total: 1,
    page: 1,
    limit: 50,
  });
});

describe('WarrantiesPage', () => {
  it('registers a DEVOLUCION_DINERO warranty and resolves EN_GARANTIA units', async () => {
    vi.mocked(getSaleDetail).mockResolvedValue({
      id: 'sale-1',
      receiptType: 'BOLETA',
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
      customerDocType: 'SIN_DOC',
      customerDocNumber: null,
      customerName: 'Cliente Demo',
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
    });
    vi.mocked(createWarranty).mockResolvedValue({
      id: 'war-1',
      code: 'GAR-000001',
      type: 'DEVOLUCION_DINERO',
      originalSaleId: 'sale-1',
      originalReceiptNumber: 'B001-00000001',
      replacementSaleId: null,
      replacementReceiptNumber: null,
      returnedHardwareItemId: 'hw-1',
      returnedSerialNumber: 'SN-100',
      reason: 'Pantalla con falla',
      refundAmount: 2500,
      extraChargedAmount: 0,
      processedByUserId: 'enc-1',
      processedByName: 'Carlos',
      locationId: 'loc-central',
      locationName: 'Almacén Central',
      createdAt: '',
    });
    vi.mocked(resolveWarrantyItem).mockResolvedValue({
      id: 'hw-gar-1',
      serialNumber: 'SN-DEFECTO',
      catalogId: 'cat-1',
      locationId: 'loc-central',
      status: 'EN_STOCK',
      purchasePrice: 2000,
      createdAt: '',
      updatedAt: '',
    });

    const user = userEvent.setup();
    render(<MemoryRouter><WarrantiesPage /></MemoryRouter>);

    await user.click(await screen.findByRole('button', { name: 'Registrar garantía' }));
    await user.type(screen.getByLabelText('N° de comprobante o ID de venta *'), 'B001-00000001');
    await user.click(screen.getByRole('button', { name: 'Buscar venta' }));

    await screen.findByLabelText('Motivo de la garantía *');
    await user.type(screen.getByLabelText('Motivo de la garantía *'), 'Pantalla con falla');
    await user.click(screen.getByRole('button', { name: 'Confirmar garantía' }));

    await waitFor(() => expect(createWarranty).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Garantía GAR-000001 registrada correctamente.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Resolver' }));
    await user.type(screen.getByLabelText('Notas técnicas / proveedor *'), 'Cambiado por proveedor');
    await user.click(screen.getByRole('button', { name: 'Confirmar resolución' }));

    await waitFor(() =>
      expect(resolveWarrantyItem).toHaveBeenCalledWith('hw-gar-1', {
        resolution: 'REINGRESO_STOCK',
        locationId: 'loc-central',
        notes: 'Cambiado por proveedor',
      }),
    );
    expect(await screen.findByText(/Unidad SN-DEFECTO resuelta/)).toBeInTheDocument();
  });

  it('prevents duplicate warranty submission on rapid double click and shows Procesando state', async () => {
    vi.mocked(getSaleDetail).mockResolvedValue({
      id: 'sale-1',
      receiptType: 'BOLETA',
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
      customerDocType: 'SIN_DOC',
      customerDocNumber: null,
      customerName: 'Cliente Demo',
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
    });
    let resolveCreate!: (value: Awaited<ReturnType<typeof createWarranty>>) => void;
    vi.mocked(createWarranty).mockImplementation(
      () => new Promise((resolve) => { resolveCreate = resolve; }),
    );

    const user = userEvent.setup();
    render(<MemoryRouter><WarrantiesPage /></MemoryRouter>);

    await user.click(await screen.findByRole('button', { name: 'Registrar garantía' }));
    await user.type(screen.getByLabelText('N° de comprobante o ID de venta *'), 'B001-00000001');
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
      returnedHardwareItemId: 'hw-1',
      returnedSerialNumber: 'SN-100',
      reason: 'Falla',
      refundAmount: 2500,
      extraChargedAmount: 0,
      processedByUserId: 'enc-1',
      processedByName: 'Carlos',
      locationId: 'loc-central',
      locationName: 'Almacén Central',
      createdAt: '',
    });
    expect(await screen.findByText('Garantía GAR-000002 registrada correctamente.')).toBeInTheDocument();
  });
});
