import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { CatalogDetail, CatalogItem } from '../catalogModels';
import { getCatalogDetail } from '../services/catalogService';
import { CatalogDetailPanel } from './CatalogDetailPanel';

vi.mock('../services/catalogService', () => ({ getCatalogDetail: vi.fn() }));
const item: CatalogItem = {
  id: 'product', name: 'Memoria 16GB', sku: 'RAM-16', brand: 'Kingston', model: 'K16', categoryId: 'category',
  processor: null, ramCapacity: '16 GB', storageCapacity: null, gpu: null, screenSize: null,
  isSerialized: true, minStockThreshold: 0, isSecondHand: false, active: true, createdAt: '',
};
const detail: CatalogDetail = {
  item, categoryName: 'Memorias', totalStockOverall: 3,
  stockSummary: [{ locationId: 'central', locationName: 'Central', locationType: 'ALMACEN_CENTRAL', serializedCount: 3, quantityCount: 99, totalAvailable: 3 }],
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getCatalogDetail).mockResolvedValue(detail);
});

it('shows only populated RAM characteristics and preserves zero general values', async () => {
  const user = userEvent.setup();
  render(<CatalogDetailPanel id="product" onClose={vi.fn()} />);
  await screen.findByText('Memoria 16GB');
  expect(screen.getByText('Código de producto: RAM-16')).toBeInTheDocument();
  const general = screen.getByRole('region', { name: 'Información general' });
  expect(within(general).getAllByText('0')).toHaveLength(1);
  await user.click(screen.getByText('Características técnicas'));
  expect(screen.getByText('Memoria RAM')).toBeInTheDocument();
  expect(screen.getByText('16 GB')).toBeInTheDocument();
  for (const label of ['Procesador', 'Tarjeta gráfica', 'Pantalla', 'Almacenamiento']) {
    expect(screen.queryByText(label)).not.toBeInTheDocument();
  }
  expect(screen.getByText('Stock total disponible: 3')).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: '3' })).toBeInTheDocument();
  expect(screen.queryByRole('cell', { name: '99' })).not.toBeInTheDocument();
});

it('keeps laptop technical values in a compact expandable section regardless of category name', async () => {
  vi.mocked(getCatalogDetail).mockResolvedValue({ ...detail, categoryName: 'Portátiles de trabajo', item: {
    ...item, name: 'Laptop de trabajo', processor: 'Intel i5', ramCapacity: '16 GB', storageCapacity: '512 GB', gpu: 'Iris Xe', screenSize: '15.6 pulgadas', description: 'Chasis metálico',
  } });
  const user = userEvent.setup();
  render(<CatalogDetailPanel id="product" onClose={vi.fn()} />);
  await screen.findByText('Laptop de trabajo');
  const summary = screen.getByText('Características técnicas');
  expect(summary.tagName).toBe('SUMMARY');
  expect(summary).toHaveClass('w-full', 'cursor-pointer', 'hover:bg-slate-50');
  expect(summary.closest('details')).not.toHaveAttribute('open');
  await user.click(summary);
  for (const value of ['Intel i5', '16 GB', '512 GB', 'Iris Xe', '15.6 pulgadas', 'Chasis metálico']) {
    expect(screen.getByText(value)).toBeVisible();
  }
});

it('omits the technical section when there are no characteristics and retains close action', async () => {
  vi.mocked(getCatalogDetail).mockResolvedValue({ ...detail, totalStockOverall: 0, stockSummary: [], item: { ...item, ramCapacity: '   ' } });
  const close = vi.fn();
  render(<CatalogDetailPanel id="product" onClose={close} />);
  expect(await screen.findByText('Stock total disponible: 0')).toBeInTheDocument();
  expect(screen.queryByText('Características técnicas')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar ficha' }));
  expect(close).toHaveBeenCalledTimes(1);
});

it('does not present a fabricated zero while loading or after a failed detail request', async () => {
  vi.mocked(getCatalogDetail).mockRejectedValue({ kind: 'network', message: 'Sin conexión' });
  render(<CatalogDetailPanel id="product" onClose={vi.fn()} />);
  expect(screen.getByText('Cargando ficha…')).toBeInTheDocument();
  expect(screen.queryByText('Stock total disponible: 0')).not.toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
  expect(screen.queryByText('Stock total disponible: 0')).not.toBeInTheDocument();
});


it('identifies second-hand components without presenting their stored minimum as applicable', async () => {
  vi.mocked(getCatalogDetail).mockResolvedValue({ ...detail, item: { ...item, isSecondHand: true, minStockThreshold: 2 } });
  render(<CatalogDetailPanel id="product" onClose={vi.fn()} />);
  await screen.findByText('Memoria 16GB');
  const general = screen.getByRole('region', { name: 'Información general' });
  expect(within(general).getByText('Segunda mano')).toBeInTheDocument();
  expect(within(general).getByText('No aplica')).toBeInTheDocument();
  expect(within(general).queryByText('2')).not.toBeInTheDocument();
  expect(screen.getByText('Stock total disponible: 3')).toBeInTheDocument();
});

it('displays serializedCount per location for serialized products even when backend totalAvailable reflects stale QuantityStock', async () => {
  vi.mocked(getCatalogDetail).mockResolvedValue({
    item: { ...item, name: 'Lenovo LOQ 15arp10', isSerialized: true },
    categoryName: 'Laptops',
    totalStockOverall: 4,
    stockSummary: [
      { locationId: 'central', locationName: 'Almacén Central', locationType: 'ALMACEN_CENTRAL', serializedCount: 3, quantityCount: 4, totalAvailable: 4 },
      { locationId: 'puesto-102', locationName: 'Puesto 102', locationType: 'PUESTO', serializedCount: 1, quantityCount: 0, totalAvailable: 0 },
      { locationId: 'puesto-105', locationName: 'Puesto 105', locationType: 'PUESTO', serializedCount: 0, quantityCount: 0, totalAvailable: 0 },
    ],
  });
  render(<CatalogDetailPanel id="product" onClose={vi.fn()} />);
  await screen.findByText('Lenovo LOQ 15arp10');
  expect(screen.getByText('Stock total disponible: 4')).toBeInTheDocument();
  const centralRow = screen.getByText('Almacén Central').closest('tr')!;
  const puesto102Row = screen.getByText('Puesto 102').closest('tr')!;
  const puesto105Row = screen.getByText('Puesto 105').closest('tr')!;
  expect(within(centralRow).getByRole('cell', { name: '3' })).toBeInTheDocument();
  expect(within(puesto102Row).getByRole('cell', { name: '1' })).toBeInTheDocument();
  expect(within(puesto105Row).getByRole('cell', { name: '0' })).toBeInTheDocument();
});

it('reuses the confirmed page detail instead of requesting the same product again', async () => {
  render(<CatalogDetailPanel id="product" initialDetail={detail} onClose={vi.fn()} />);
  expect(screen.getByText('Stock total disponible: 3')).toBeInTheDocument();
  expect(getCatalogDetail).not.toHaveBeenCalled();
});

it('renders header, general info and technical characteristics immediately from previewItem while loading only Stock por ubicación', async () => {
  let resolveDetail!: (value: CatalogDetail) => void;
  vi.mocked(getCatalogDetail).mockImplementation(
    () =>
      new Promise((resolve) => {
        resolveDetail = resolve;
      }),
  );

  const preview: CatalogItem = {
    ...item,
    id: 'lap-preview',
    name: 'Lenovo LOQ 15IRH8',
    sku: 'NB-LOQ-15',
    brand: 'Lenovo',
    model: 'LOQ 15IRH8',
    categoryName: 'Laptops Gamer',
    processor: 'Core i7 13620H',
    ramCapacity: '16 GB',
  };

  const user = userEvent.setup();
  render(
    <CatalogDetailPanel
      id={preview.id}
      previewItem={preview}
      onClose={vi.fn()}
    />,
  );

  // Al instante (antes de responder GET /catalog/:id): cabecera, info general y características técnicas ya visibles
  expect(screen.getByText('Lenovo LOQ 15IRH8')).toBeInTheDocument();
  expect(screen.getByText('Código de producto: NB-LOQ-15')).toBeInTheDocument();
  const general = screen.getByRole('region', { name: 'Información general' });
  expect(within(general).getByText('Laptops Gamer')).toBeInTheDocument();
  expect(within(general).getByText('Lenovo')).toBeInTheDocument();

  await user.click(screen.getByText('Características técnicas'));
  expect(screen.getByText('Core i7 13620H')).toBeVisible();

  // Solo la sección de Stock por ubicación muestra su skeleton/loader sin inventar Stock total disponible: 0
  expect(screen.getByText('Cargando existencias por ubicación…')).toBeInTheDocument();
  expect(screen.queryByText('Stock total disponible: 0')).not.toBeInTheDocument();
  expect(screen.queryByText('Cargando ficha…')).not.toBeInTheDocument();

  resolveDetail({
    item: preview,
    categoryName: 'Laptops Gamer',
    totalStockOverall: 5,
    stockSummary: [
      {
        locationId: 'central',
        locationName: 'Almacén Central',
        locationType: 'ALMACEN_CENTRAL',
        serializedCount: 5,
        quantityCount: 0,
        totalAvailable: 5,
      },
    ],
  });

  expect(await screen.findByText('Stock total disponible: 5')).toBeInTheDocument();
  expect(screen.getByText('Almacén Central')).toBeInTheDocument();
});

it('ignores stale GET /catalog/:id responses when switching quickly between products', async () => {
  let resolveFirst!: (value: CatalogDetail) => void;
  let resolveSecond!: (value: CatalogDetail) => void;

  const firstItem: CatalogItem = {
    ...item,
    id: 'prod-1',
    name: 'Laptop Uno',
    sku: 'SKU-1',
    categoryName: 'Laptops',
    isSerialized: false,
  };
  const secondItem: CatalogItem = {
    ...item,
    id: 'prod-2',
    name: 'Mouse Dos',
    sku: 'SKU-2',
    categoryName: 'Accesorios',
    isSerialized: false,
  };

  vi.mocked(getCatalogDetail)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
    );

  const { rerender } = render(
    <CatalogDetailPanel id="prod-1" previewItem={firstItem} onClose={vi.fn()} />,
  );
  expect(screen.getByText('Laptop Uno')).toBeInTheDocument();

  // Cambia rápidamente al producto 2 antes de que resuelva el 1
  rerender(
    <CatalogDetailPanel id="prod-2" previewItem={secondItem} onClose={vi.fn()} />,
  );
  expect(screen.getByText('Mouse Dos')).toBeInTheDocument();
  expect(screen.getByText('Cargando existencias por ubicación…')).toBeInTheDocument();

  // Llega tarde la respuesta del producto 1 -> debe ignorarse por completo
  resolveFirst({
    item: firstItem,
    categoryName: 'Laptops',
    totalStockOverall: 99,
    stockSummary: [
      {
        locationId: 'central',
        locationName: 'Sede Antigua',
        locationType: 'ALMACEN_CENTRAL',
        serializedCount: 0,
        quantityCount: 99,
        totalAvailable: 99,
      },
    ],
  });
  await Promise.resolve();

  expect(screen.queryByText('Stock total disponible: 99')).not.toBeInTheDocument();
  expect(screen.queryByText('Sede Antigua')).not.toBeInTheDocument();

  // Llega la respuesta del producto 2 -> sí se renderiza
  resolveSecond({
    item: secondItem,
    categoryName: 'Accesorios',
    totalStockOverall: 4,
    stockSummary: [
      {
        locationId: 'puesto-1',
        locationName: 'Puesto 102',
        locationType: 'PUESTO',
        serializedCount: 0,
        quantityCount: 4,
        totalAvailable: 4,
      },
    ],
  });

  expect(await screen.findByText('Stock total disponible: 4')).toBeInTheDocument();
  expect(screen.getByText('Puesto 102')).toBeInTheDocument();
});
