import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../stores/authStore';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import { listSales } from '../services/salesService';
import { SalesHistoryPage } from './SalesHistoryPage';

vi.mock('../services/salesService', () => ({ listSales: vi.fn() }));
vi.mock('../../foundation/companies/services/companyService', () => ({ listCompanies: vi.fn() }));
vi.mock('../../foundation/locations/services/locationService', () => ({ listActiveLocations: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listCompanies).mockResolvedValue([]);
  vi.mocked(listActiveLocations).mockResolvedValue([]);
  vi.mocked(listSales).mockResolvedValue({
    items: [
      {
        id: 'sale-1',
        receiptType: 'BOLETA',
        series: 'B001',
        correlative: 1,
        receiptNumber: 'B001-00000001',
        companyId: 'comp-1',
        companyName: 'Mundo Portátil S.A.C.',
        companyRuc: '20601234567',
        locationId: 'loc-1',
        locationName: 'Puesto 102',
        sellerUserId: 'u1',
        sellerName: 'Luis',
        registeredByUserId: 'enc-1',
        registeredByName: 'Carlos',
        customerDocType: 'DNI',
        customerDocNumber: '12345678',
        customerName: 'Ana Torres',
        customerAddress: null,
        paymentCondition: 'CONTADO',
        observation: null,
        taxableAmount: 847.46,
        igvAmount: 152.54,
        totalAmount: 1000,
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
        createdAt: '2026-12-09T10:00:00Z',
        updatedAt: '2026-12-09T10:00:00Z',
      },
    ],
    total: 1,
    page: 1,
    limit: 20,
  });
});

describe('SalesHistoryPage', () => {
  it('shows Registrar venta button only to ENCARGADO_ALMACEN and renders sales table', async () => {
    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'enc-1', name: 'Carlos', email: 'c@mp.pe', role: 'ENCARGADO_ALMACEN', active: true },
    });
    const first = render(<MemoryRouter><SalesHistoryPage /></MemoryRouter>);
    expect(await screen.findByText('B001-00000001')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Registrar venta' })).toBeInTheDocument();
    first.unmount();

    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'adm-1', name: 'Ana', email: 'a@mp.pe', role: 'ADMIN', active: true },
    });
    render(<MemoryRouter><SalesHistoryPage /></MemoryRouter>);
    expect(await screen.findByText('B001-00000001')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Registrar venta' })).not.toBeInTheDocument();
  });
});
