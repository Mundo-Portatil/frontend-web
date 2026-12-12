import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../stores/authStore';
import { createGiftKit, listGiftKits, updateGiftKit } from '../services/giftKitService';
import { GiftKitsPage } from './GiftKitsPage';

vi.mock('../services/giftKitService', () => ({
  listGiftKits: vi.fn(),
  createGiftKit: vi.fn(),
  updateGiftKit: vi.fn(),
}));

vi.mock('../../inventory', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../inventory')>();
  return {
    ...actual,
    CatalogProductPicker: ({
      onSelect,
    }: {
      onSelect?: (item: { id: string; sku: string; brand: string; model: string; isSerialized: boolean; active: boolean } | null) => void;
    }) => (
      <button
        type="button"
        onClick={() =>
          onSelect?.({
            id: 'cat-mouse',
            sku: 'LOG-M170',
            brand: 'Logitech',
            model: 'M170',
            isSerialized: false,
            active: true,
          })
        }
      >
        Elegir Mouse Mock
      </button>
    ),
  };
});

const kitSample = {
  id: 'kit-1',
  name: 'Kit Laptop Básico',
  description: 'Mouse de cortesía',
  active: true,
  createdAt: '',
  updatedAt: '',
  items: [
    {
      id: 'item-1',
      catalogId: 'cat-mouse',
      sku: 'LOG-M170',
      brand: 'Logitech',
      model: 'M170',
      categoryName: 'MOUSE',
      isSerialized: false,
      catalogActive: true,
      quantity: 1,
    },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({
    status: 'authenticated',
    user: { id: 'u1', email: 'a@mp.pe', name: 'Admin', role: 'ADMIN', active: true },
  });
  vi.mocked(listGiftKits).mockResolvedValue([kitSample]);
});

describe('GiftKitsPage', () => {
  it('lists kits and allows creating a new gift kit', async () => {
    const user = userEvent.setup();
    vi.mocked(createGiftKit).mockResolvedValue({ ...kitSample, id: 'kit-2', name: 'Kit Nuevo' });

    render(<GiftKitsPage />);
    expect(await screen.findByText('Kit Laptop Básico')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Registrar kit' }));
    await user.type(screen.getByLabelText('Nombre del kit *'), 'Kit Nuevo');
    await user.click(screen.getByRole('button', { name: 'Elegir Mouse Mock' }));
    await user.click(screen.getByRole('button', { name: 'Agregar producto' }));
    await user.click(screen.getByRole('button', { name: 'Crear kit de regalo' }));

    await waitFor(() =>
      expect(createGiftKit).toHaveBeenCalledWith({
        name: 'Kit Nuevo',
        description: null,
        active: true,
        items: [{ catalogId: 'cat-mouse', quantity: 1 }],
      }),
    );
  });

  it('toggles kit active state and warns when an item is inactive in catalog', async () => {
    const user = userEvent.setup();
    vi.mocked(listGiftKits).mockResolvedValue([
      {
        ...kitSample,
        items: [{ ...kitSample.items[0], catalogActive: false }],
      },
    ]);
    vi.mocked(updateGiftKit).mockResolvedValue({ ...kitSample, active: false });

    render(<GiftKitsPage />);
    expect(await screen.findByText('Inactivo en catálogo')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(updateGiftKit).toHaveBeenCalledWith('kit-1', { active: false }));
  });

  it('prevents duplicate submissions on fast double click when toggling or creating a gift kit', async () => {
    let resolveToggle!: (value: typeof kitSample) => void;
    vi.mocked(updateGiftKit).mockImplementation(
      () => new Promise((resolve) => { resolveToggle = resolve; }),
    );

    render(<GiftKitsPage />);
    const toggleBtn = await screen.findByRole('button', { name: 'Desactivar' });
    fireEvent.click(toggleBtn);
    fireEvent.click(toggleBtn);

    expect(updateGiftKit).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Procesando…' })).toBeDisabled();

    resolveToggle({ ...kitSample, active: false });
    expect(await screen.findByText(/desactivado\./i)).toBeInTheDocument();
  });
});
