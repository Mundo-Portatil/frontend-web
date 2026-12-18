import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listQuantityStock } from '../../inventory';
import { listCatalog } from '../../inventory/services/catalogService';
import { SaleOwnItemPicker } from './SaleOwnItemPicker';

vi.mock('../../inventory/services/catalogService', () => ({
  listCatalog: vi.fn(),
}));
vi.mock('../../inventory', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../inventory')>();
  return {
    ...actual,
    listQuantityStock: vi.fn(),
    getAvailableSerials: vi.fn(),
    lookupHardware: vi.fn(),
    scanHardware: vi.fn(),
  };
});

const locations = [
  {
    id: 'loc-puesto',
    name: 'Puesto 102 - Mercadillo Bolognesi',
    type: 'PUESTO' as const,
    active: true,
    createdAt: '',
  },
  {
    id: 'loc-central',
    name: 'Almacén Central',
    type: 'ALMACEN_CENTRAL' as const,
    active: true,
    createdAt: '',
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listCatalog).mockResolvedValue({
    items: [
      {
        id: 'cat-mouse',
        sku: 'MOU-M170',
        brand: 'Logitech',
        model: 'M170',
        name: 'Logitech M170',
        categoryId: 'c1',
        categoryName: 'MOUSE',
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
        id: 'qs-puesto-a',
        catalogId: 'cat-mouse',
        locationId: 'loc-puesto',
        locationName: 'Puesto 102 - Mercadillo Bolognesi',
        companyId: 'comp-a',
        companyName: 'Mundo Portátil S.A.C.',
        quantity: 1,
        purchasePrice: 20,
        updatedAt: '',
      },
      {
        id: 'qs-puesto-b',
        catalogId: 'cat-mouse',
        locationId: 'loc-puesto',
        locationName: 'Puesto 102 - Mercadillo Bolognesi',
        companyId: 'comp-b',
        companyName: 'Tacna Tech S.A.C.',
        quantity: 3,
        purchasePrice: 20,
        updatedAt: '',
      },
    ],
    total: 2,
    page: 1,
    limit: 100,
  });
});

describe('SaleOwnItemPicker stock per location', () => {
  it('displays available stock beside each location option in multi-company and strict modes', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <SaleOwnItemPicker
        locations={locations}
        saleLocationId="loc-puesto"
        lines={[]}
        onAdd={() => undefined}
        scannerEnabled={false}
        strictSingleCompany={false}
      />,
    );

    // Escanear SKU MOU-M170 en "Por cantidad / accesorios"
    const qtySection = screen
      .getByText('Por cantidad / accesorios')
      .closest('div')!;
    const skuInput = within(qtySection).getByLabelText('Buscar producto');
    await user.type(skuInput, 'MOU-M170');

    const locSelect = within(qtySection).getByLabelText('Retirar stock desde');
    await waitFor(() =>
      expect(
        within(locSelect).getByRole('option', {
          name: 'Puesto 102 - Mercadillo Bolognesi (sede de venta) (disp.: 4)',
        }),
      ).toBeInTheDocument(),
    );
    expect(
      within(locSelect).getByRole('option', {
        name: 'Almacén Central (disp.: 0)',
      }),
    ).toBeInTheDocument();

    // En modo strictSingleCompany=true con comp-a bloqueada en el carrito, muestra solo disp.: 1 en Puesto 102
    rerender(
      <SaleOwnItemPicker
        locations={locations}
        saleLocationId="loc-puesto"
        lines={[]}
        onAdd={() => undefined}
        scannerEnabled={false}
        strictSingleCompany={true}
        lockedCompanyId="comp-a"
      />,
    );

    await waitFor(() =>
      expect(
        within(locSelect).getByRole('option', {
          name: 'Puesto 102 - Mercadillo Bolognesi (sede de venta) (disp.: 1)',
        }),
      ).toBeInTheDocument(),
    );
  });
});
