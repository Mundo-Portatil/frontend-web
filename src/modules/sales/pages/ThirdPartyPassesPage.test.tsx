import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../stores/authStore';
import { listCompanies } from '../../foundation/companies/services/companyService';
import { listThirdPartyPasses, payThirdPartyPass } from '../services/thirdPartyPassService';
import { ThirdPartyPassesPage } from './ThirdPartyPassesPage';

vi.mock('../../foundation/companies/services/companyService', () => ({ listCompanies: vi.fn() }));
vi.mock('../services/thirdPartyPassService', () => ({ listThirdPartyPasses: vi.fn(), payThirdPartyPass: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({
    status: 'authenticated',
    user: { id: 'enc-1', name: 'Carlos', email: 'c@mp.pe', role: 'ENCARGADO_ALMACEN', active: true },
  });
  vi.mocked(listCompanies).mockResolvedValue([]);
  vi.mocked(listThirdPartyPasses).mockResolvedValue({
    items: [
      {
        saleItemId: 'si-1',
        saleId: 'sale-1',
        receiptNumber: 'B001-00000001',
        saleStatus: 'EMITIDA',
        saleDate: '2026-12-09T10:00:00Z',
        companyId: 'comp-1',
        companyName: 'Mundo Portátil S.A.C.',
        locationId: 'loc-1',
        locationName: 'Almacén Central',
        sellerUserId: 'u1',
        sellerName: 'Luis',
        passOriginStore: 'Puesto 115',
        passBrand: 'HP',
        passModel: '15s',
        serialNumber: 'SN-PASS-1',
        quantity: 1,
        unitPrice: 1200,
        subtotal: 1200,
        passAgreedCost: 950,
        passPaid: false,
        passPaidAt: null,
        passPaidNotes: null,
      },
    ],
    total: 1,
    page: 1,
    limit: 20,
  });
});

describe('ThirdPartyPassesPage', () => {
  it('blocks VENDEDOR and lets ENCARGADO_ALMACEN settle a pending pass', async () => {
    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'vend-1', name: 'Luis', email: 'l@mp.pe', role: 'VENDEDOR', active: true },
    });
    const denied = render(<MemoryRouter><ThirdPartyPassesPage /></MemoryRouter>);
    expect(screen.getByText(/No tienes autorización para gestionar pases/)).toBeInTheDocument();
    expect(listThirdPartyPasses).not.toHaveBeenCalled();
    denied.unmount();

    useAuthStore.setState({
      status: 'authenticated',
      user: { id: 'enc-1', name: 'Carlos', email: 'c@mp.pe', role: 'ENCARGADO_ALMACEN', active: true },
    });
    vi.mocked(payThirdPartyPass).mockResolvedValue({
      saleItemId: 'si-1',
      saleId: 'sale-1',
      receiptNumber: 'B001-00000001',
      saleStatus: 'EMITIDA',
      saleDate: '2026-12-09T10:00:00Z',
      companyId: 'comp-1',
      companyName: 'Mundo Portátil S.A.C.',
      locationId: 'loc-1',
      locationName: 'Almacén Central',
      sellerUserId: 'u1',
      sellerName: 'Luis',
      passOriginStore: 'Puesto 115',
      passBrand: 'HP',
      passModel: '15s',
      serialNumber: 'SN-PASS-1',
      quantity: 1,
      unitPrice: 1200,
      subtotal: 1200,
      passAgreedCost: 950,
      passPaid: true,
      passPaidAt: '2026-12-09T11:00:00Z',
      passPaidNotes: 'Yapeado',
    });

    const user = userEvent.setup();
    render(<MemoryRouter><ThirdPartyPassesPage /></MemoryRouter>);

    expect(await screen.findByText('Puesto 115')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Registrar pago' }));
    await user.type(screen.getByLabelText('Notas del pago (opcional)'), 'Yapeado');
    await user.click(screen.getByRole('button', { name: 'Confirmar pago' }));

    await waitFor(() =>
      expect(payThirdPartyPass).toHaveBeenCalledWith('si-1', { passAgreedCost: 950, passPaidNotes: 'Yapeado' }),
    );
    expect(await screen.findByText('Pago registrado para pase de Puesto 115.')).toBeInTheDocument();
  });
});
