import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getCatalogItemAvailabilityDisplay, type CatalogItem } from '../catalogModels';
import { CatalogAvailabilityCell } from './CatalogAvailabilityCell';

const baseItem = {
  id: 'laptop',
  sku: 'NB-1',
  name: 'Acer Aspire',
  brand: 'Acer',
  model: 'Aspire',
  categoryId: 'cat-1',
  processor: null,
  ramCapacity: null,
  storageCapacity: null,
  gpu: null,
  screenSize: null,
  isSerialized: true,
  minStockThreshold: 2,
  basePrice: 2000,
  isSecondHand: false,
  active: true,
  createdAt: '',
} satisfies CatalogItem;

describe('CatalogAvailabilityCell', () => {
  it('maps catalog item stock totals without inventing zero for missing or invalid data', () => {
    expect(getCatalogItemAvailabilityDisplay(baseItem)).toEqual({ status: 'error' });
    expect(getCatalogItemAvailabilityDisplay({ ...baseItem, totalStock: -1 })).toEqual({ status: 'error' });
    expect(getCatalogItemAvailabilityDisplay({ ...baseItem, totalStock: Number.NaN })).toEqual({ status: 'error' });
    expect(getCatalogItemAvailabilityDisplay({ ...baseItem, totalStock: 0 })).toEqual({ status: 'empty' });
    expect(getCatalogItemAvailabilityDisplay({ ...baseItem, totalStock: 7 })).toEqual({ status: 'ready', quantity: 7 });
  });

  it('renders only the total quantity without breakdown subtitles', () => {
    render(
      <CatalogAvailabilityCell
        itemName="Acer Aspire"
        display={{ status: 'ready', quantity: 7 }}
      />,
    );
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.queryByText(/Almacén:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Puestos:/)).not.toBeInTheDocument();
  });

  it('renders 0 when confirmed empty and error text when totals are missing', () => {
    const { rerender } = render(
      <CatalogAvailabilityCell itemName="Acer Aspire" display={{ status: 'empty' }} />,
    );
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.queryByText('Sin existencias')).not.toBeInTheDocument();

    rerender(<CatalogAvailabilityCell itemName="Acer Aspire" display={{ status: 'error' }} />);
    expect(screen.getByText('No se pudo obtener')).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });
});
