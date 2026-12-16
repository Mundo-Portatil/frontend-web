import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { InventoryLabelsPage } from './InventoryLabelsPage';
import { listCatalog } from '../services/catalogService';
import { useLocationStore } from '../../../stores/locationStore';
import { getBatchLabels, getModelLabels } from '../services/barcodeLabelService';
import { listHardwareUnits } from '../services/hardwareReadService';
import { listQuantityStock } from '../services/quantityStockService';
import { createLabelsPreviewPages, downloadLabelsPdf } from '../../../services/printer/labelPdfService';
import type { CatalogItem } from '../catalogModels';
import type { HardwareItem } from '../hardwareModels';
vi.mock('../services/catalogService', () => ({ listCatalog: vi.fn() }));
vi.mock('../services/barcodeLabelService', () => ({ getBatchLabels: vi.fn(), getModelLabels: vi.fn() }));
vi.mock('../services/hardwareReadService', () => ({ listHardwareUnits: vi.fn() }));
vi.mock('../services/quantityStockService', () => ({ listQuantityStock: vi.fn() }));
vi.mock('../../../services/printer/labelPdfService', () => ({ createLabelsPreviewPages: vi.fn(), downloadLabelsPdf: vi.fn(), printLabelSheets: vi.fn() }));
const product = { id: 'model', name: 'Logitech M170', sku: 'MO-1', brand: 'Logitech', model: 'M170', isSerialized: false, active: true } as CatalogItem;
const unit = { id: 'unit-a', serialNumber: 'SN-A', catalogId: 'model', status: 'EN_STOCK', createdAt: '2026-11-10T12:00:00.000Z' } as HardwareItem;
const label = { hardwareItemId: 'unit-a', barcodeValue: 'SN-A', title: 'Laptop A', specsSummary: '16 GB', locationName: 'Central', purchasePrice: 1000, entryDate: '2026-11-10T12:00:00.000Z', color: 'Negro', companyName: 'Mundo Portátil S.A.C.', companyRuc: '20601234567' };
beforeEach(() => {
  vi.resetAllMocks(); useLocationStore.getState().reset();
  vi.mocked(createLabelsPreviewPages).mockReturnValue(['<svg xmlns="http://www.w3.org/2000/svg"></svg>']);
  vi.mocked(listCatalog).mockResolvedValue({ items: [product], total: 1, page: 1, limit: 50 });
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [unit], total: 1, page: 1, limit: 50 });
  vi.mocked(listQuantityStock).mockResolvedValue({ items: [{ id: 'stock', catalogId: 'model', locationId: 'central', locationName: 'Central', companyId: 'company-1', companyName: 'Mundo Portátil S.A.C.', companyRuc: '20601234567', quantity: 5, purchasePrice: null, lastInboundAt: '2026-11-25T12:00:00.000Z', updatedAt: '2026-11-30T12:00:00.000Z' }], total: 1, page: 1, limit: 100 });
  vi.mocked(getBatchLabels).mockResolvedValue([label]);
  vi.mocked(getModelLabels).mockResolvedValue([{ catalogId: product.id, barcodeValue: product.sku, title: product.name, specsSummary: '', locationName: 'Central', purchasePrice: null, copyNumber: 1, totalCopies: 1, entryDate: '2026-11-25T12:00:00.000Z' }]);
});
afterEach(() => vi.unstubAllGlobals());
async function choose(serialized = false) {
  if (serialized) vi.mocked(listCatalog).mockResolvedValue({ items: [{ ...product, isSerialized: true }], total: 1, page: 1, limit: 50 });
  const user = userEvent.setup(); render(<InventoryLabelsPage />);
  await user.click(screen.getByRole('combobox', { name: 'Buscar producto para etiquetas' }));
  await user.click(await screen.findByRole('option', { name: 'Logitech M170' }));
  return user;
}
it('uses the fixed label size and blocks generation when quantity stock has no date', async () => {
  const labels = [1, 2].map((copyNumber) => ({ catalogId: product.id, barcodeValue: product.sku, title: product.name, copyNumber, totalCopies: 2 }));
  vi.mocked(getModelLabels).mockResolvedValue(labels as Awaited<ReturnType<typeof getModelLabels>>);
  vi.mocked(listQuantityStock).mockResolvedValue({ items: [], total: 0, page: 1, limit: 100 });
  const user = await choose();
  expect(screen.getByText(/Etiqueta horizontal · 62 × 29 mm/)).toBeInTheDocument();
  expect(screen.getByLabelText('Formato de etiqueta')).toHaveValue('dk-1209');
  await user.clear(screen.getByLabelText('Número de copias')); await user.type(screen.getByLabelText('Número de copias'), '101');
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  expect(screen.getByRole('alert')).toHaveTextContent('entre 1 y 100');
  expect(getModelLabels).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('Número de copias')); await user.type(screen.getByLabelText('Número de copias'), '2');
  await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('no proporcionó la fecha de ingreso');
  expect(getModelLabels).toHaveBeenCalledTimes(1);
  expect(downloadLabelsPdf).not.toHaveBeenCalled(); expect(createLabelsPreviewPages).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
it('uses each selected serialized unit createdAt without offering unavailable states', async () => {
  const user = await choose(true);
  const unitCheckbox = await screen.findByRole('checkbox', { name: /SN-A/ });
  expect(screen.getByRole('list', { name: 'Unidades para imprimir' })).toHaveClass('sm:grid-cols-2', 'lg:grid-cols-3', 'max-h-72');
  await user.click(unitCheckbox);
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  await waitFor(() => expect(createLabelsPreviewPages).toHaveBeenCalled());
  expect(createLabelsPreviewPages).toHaveBeenCalledWith([expect.objectContaining({ ingressDate: unit.createdAt, serialNumber: 'SN-A' })], expect.objectContaining({ widthMm: 62, heightMm: 29 }));
  expect(getBatchLabels).toHaveBeenCalledWith(['unit-a']);
  expect(screen.queryByText('Incluir unidades vendidas y otros estados para reimprimir')).not.toBeInTheDocument();
  expect(listHardwareUnits).toHaveBeenCalledWith({ catalogItemId: 'model', status: 'EN_STOCK', page: 1, limit: 50 }, expect.any(AbortSignal));
  expect(listQuantityStock).not.toHaveBeenCalled();
});
it('selects all matching units across pages rather than only the visible page', async () => {
  const second = { ...unit, id: 'unit-b', serialNumber: 'SN-B', createdAt: '2026-11-20T12:00:00.000Z' };
  vi.mocked(listHardwareUnits).mockResolvedValueOnce({ items: [unit], total: 51, page: 1, limit: 50 })
    .mockResolvedValueOnce({ items: [unit], total: 2, page: 1, limit: 50 })
    .mockResolvedValueOnce({ items: [second], total: 2, page: 2, limit: 50 });
  vi.mocked(getBatchLabels).mockResolvedValue([
    label,
    { ...label, hardwareItemId: second.id, barcodeValue: second.serialNumber, entryDate: second.createdAt },
  ]);
  const user = await choose(true);
  await user.click(await screen.findByRole('button', { name: 'Seleccionar todas (51)' }));
  expect(await screen.findByText('2 etiquetas para imprimir')).toBeInTheDocument();
  expect(listHardwareUnits).toHaveBeenLastCalledWith({ catalogItemId: 'model', status: 'EN_STOCK', page: 2, limit: 50 });
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  await waitFor(() => expect(createLabelsPreviewPages).toHaveBeenCalledWith(expect.arrayContaining([
    expect.objectContaining({ serialNumber: 'SN-A', ingressDate: unit.createdAt }),
    expect.objectContaining({ serialNumber: 'SN-B', ingressDate: second.createdAt }),
  ]), expect.any(Object)));
});
it('reports failed requests and mismatched unit labels without generating a PDF', async () => {
  vi.mocked(getBatchLabels).mockResolvedValue([{ ...label, hardwareItemId: 'another-unit' }]);
  const user = await choose(true);
  await user.click(await screen.findByRole('checkbox', { name: /SN-A/ }));
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('no coinciden');
  expect(createLabelsPreviewPages).not.toHaveBeenCalled();
  vi.mocked(getBatchLabels).mockRejectedValue({ kind: 'network', message: 'Sin conexión' });
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
});

it('retains validated quantity label and entryDate without using updatedAt or repeating HTTP calls', async () => {
  const labels = [{ catalogId: product.id, barcodeValue: product.sku, title: product.name, specsSummary: '', locationName: 'Central', purchasePrice: 100, copyNumber: 1, totalCopies: 1, entryDate: '2026-11-25T12:00:00.000Z' }];
  vi.mocked(getModelLabels).mockResolvedValue(labels);
  const user = await choose();
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  await waitFor(() => expect(createLabelsPreviewPages).toHaveBeenCalledTimes(1));
  expect(createLabelsPreviewPages).toHaveBeenLastCalledWith([expect.objectContaining({ ingressDate: '2026-11-25T12:00:00.000Z' })], expect.objectContaining({ widthMm: 62, heightMm: 29 }));
  await user.click(screen.getByRole('button', { name: 'Cerrar vista previa' }));
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  await waitFor(() => expect(createLabelsPreviewPages).toHaveBeenCalledTimes(2));
  expect(getModelLabels).toHaveBeenCalledTimes(1);
  expect(listQuantityStock).toHaveBeenCalledTimes(1);
});

it('searches serials through the server across all model pages and preserves selections', async () => {
  const found = { ...unit, id: 'unit-100', serialNumber: 'SN-100' };
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [unit], total: 100, page: 1, limit: 50 });
  const user = await choose(true);
  await user.click(await screen.findByRole('checkbox', { name: /SN-A/ }));
  await user.click(screen.getByRole('button', { name: 'Siguiente' }));
  await waitFor(() => expect(listHardwareUnits).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }), expect.any(AbortSignal)));
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [found], total: 1, page: 1, limit: 50 });
  await user.type(screen.getByLabelText('Buscar por número de serie'), 'SN-100{Enter}');
  await waitFor(() => expect(listHardwareUnits).toHaveBeenLastCalledWith({ catalogItemId: 'model', status: 'EN_STOCK', search: 'SN-100', page: 1, limit: 50 }, expect.any(AbortSignal)));
  await user.click(await screen.findByRole('checkbox', { name: /SN-100/ }));
  expect(screen.getByText('2 etiquetas para imprimir')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Ver todas las series' }));
  await waitFor(() => expect(listHardwareUnits).toHaveBeenLastCalledWith({ catalogItemId: 'model', status: 'EN_STOCK', page: 1, limit: 50 }, expect.any(AbortSignal)));
  expect(screen.getByText('2 etiquetas para imprimir')).toBeInTheDocument();
});


it('does not make a preview when the label contract omits ingress date', async () => {
  vi.mocked(getModelLabels).mockResolvedValue([{ catalogId: product.id, barcodeValue: product.sku, title: product.name, specsSummary: '', locationName: 'Central', purchasePrice: null, copyNumber: 1, totalCopies: 1 }]);
  const user = await choose();
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('no proporcionó la fecha de ingreso');
  expect(createLabelsPreviewPages).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('allows selecting a billing company when a quantity model has stock from multiple companies', async () => {
  vi.mocked(listQuantityStock).mockResolvedValue({
    items: [
      { id: 's1', catalogId: product.id, locationId: 'central', locationName: 'Central', companyId: 'company-1', companyName: 'Mundo Portátil S.A.C.', companyRuc: '20601234567', quantity: 5, purchasePrice: null, updatedAt: '2026-11-30T12:00:00.000Z' },
      { id: 's2', catalogId: product.id, locationId: 'central', locationName: 'Central', companyId: 'company-2', companyName: 'Importadora Tacna', companyRuc: '20607654321', quantity: 3, purchasePrice: null, updatedAt: '2026-11-30T12:00:00.000Z' },
    ],
    total: 2,
    page: 1,
    limit: 100,
  });
  vi.mocked(getModelLabels).mockResolvedValue([{ catalogId: product.id, barcodeValue: product.sku, title: product.name, specsSummary: '', locationName: 'Central', purchasePrice: null, copyNumber: 1, totalCopies: 1, entryDate: '2026-11-18T09:00:00.000Z', companyId: 'company-2' }]);
  const user = await choose();
  const companySelect = await screen.findByLabelText('Empresa de facturación (opcional)');
  await user.selectOptions(companySelect, 'company-2');
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  await waitFor(() => expect(getModelLabels).toHaveBeenCalledWith({ catalogId: product.id, copies: 1, companyId: 'company-2' }));
  expect(createLabelsPreviewPages).toHaveBeenCalledWith([expect.objectContaining({ ingressDate: '2026-11-18T09:00:00.000Z' })], expect.any(Object));
  await user.click(screen.getByRole('button', { name: 'Cerrar vista previa' }));
  vi.mocked(getModelLabels).mockResolvedValue([{ catalogId: product.id, barcodeValue: product.sku, title: product.name, specsSummary: '', locationName: 'Central', purchasePrice: null, copyNumber: 1, totalCopies: 1, entryDate: '2026-11-29T10:00:00.000Z', companyId: 'company-1' }]);
  await user.selectOptions(companySelect, 'company-1');
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  await waitFor(() => expect(getModelLabels).toHaveBeenLastCalledWith({ catalogId: product.id, copies: 1, companyId: 'company-1' }));
  expect(createLabelsPreviewPages).toHaveBeenLastCalledWith([expect.objectContaining({ ingressDate: '2026-11-29T10:00:00.000Z' })], expect.any(Object));
});

it('includes model, technical specs, and description when generating printable labels', async () => {
  const laptopWithSpecs: CatalogItem = {
    ...product,
    id: 'laptop-specs',
    name: 'Lenovo LOQ 15IAX9',
    brand: 'Lenovo',
    model: 'LOQ 15IAX9',
    sku: 'LOQ-15',
    processor: 'i5 12450HX',
    ramCapacity: '8GB DDR5',
    storageCapacity: '512GB SSD',
    gpu: 'RTX 3050',
    screenSize: '15.6"',
    description: 'Teclado español retroiluminado',
    isSerialized: false,
  };
  vi.mocked(listCatalog).mockResolvedValue({ items: [laptopWithSpecs], total: 1, page: 1, limit: 50 });
  vi.mocked(getModelLabels).mockResolvedValue([
    {
      catalogId: laptopWithSpecs.id,
      barcodeValue: laptopWithSpecs.sku,
      title: 'Lenovo LOQ 15IAX9',
      specsSummary: 'i5 12450HX | 8GB DDR5 | 512GB SSD | RTX 3050 | 15.6"',
      description: 'Teclado español retroiluminado',
      locationName: 'Central',
      purchasePrice: null,
      copyNumber: 1,
      totalCopies: 1,
      entryDate: '2026-11-25T12:00:00.000Z',
    },
  ]);

  const user = userEvent.setup();
  render(<InventoryLabelsPage />);
  await user.click(screen.getByRole('combobox', { name: 'Buscar producto para etiquetas' }));
  await user.click(await screen.findByRole('option', { name: /Lenovo LOQ 15IAX9/ }));
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));

  await waitFor(() => expect(createLabelsPreviewPages).toHaveBeenCalled());
  const [sentLabels] = vi.mocked(createLabelsPreviewPages).mock.calls[0];
  expect(sentLabels[0]).toEqual(
    expect.objectContaining({
      title: 'Lenovo',
      reference: 'LOQ 15IAX9',
      specsSummary: 'i5 12450HX | 8GB DDR5 | 512GB SSD | RTX 3050 | 15.6"',
      description: 'Teclado español retroiluminado',
    }),
  );
});

it('prefers entryDate returned by getBatchLabels for serialized units', async () => {
  vi.mocked(getBatchLabels).mockResolvedValue([{ ...label, entryDate: '2026-12-01T08:00:00.000Z' }]);
  const user = await choose(true);
  await user.click(await screen.findByRole('checkbox', { name: /SN-A/ }));
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  await waitFor(() =>
    expect(createLabelsPreviewPages).toHaveBeenCalledWith(
      [expect.objectContaining({ ingressDate: '2026-12-01T08:00:00.000Z', companyName: 'Mundo Portátil S.A.C.' })],
      expect.any(Object),
    ),
  );
});

it('does not require a format selection before requesting labels', async () => {
  const user = userEvent.setup(); render(<InventoryLabelsPage />);
  await user.click(screen.getByRole('combobox', { name: 'Buscar producto para etiquetas' }));
  await user.click(await screen.findByRole('option', { name: 'Logitech M170' }));
  await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
  await waitFor(() => expect(getModelLabels).toHaveBeenCalled());
});

it('includes the actual brand when the commercial name does not already contain it', async () => {
  const named = { ...product, name: 'LOQ', brand: 'Lenovo', model: '15ARP10' };
  const data = [{ catalogId: named.id, barcodeValue: named.sku, title: 'Old label title', specsSummary: '', locationName: 'Central', copyNumber: 1, totalCopies: 1, entryDate: '2026-11-25T12:00:00.000Z' }];
  vi.mocked(listCatalog).mockResolvedValue({ items: [named], total: 1, page: 1, limit: 50 });
  vi.mocked(getModelLabels).mockResolvedValue(data as Awaited<ReturnType<typeof getModelLabels>>);
  const user = userEvent.setup(); render(<InventoryLabelsPage />);
  await user.click(screen.getByRole('combobox', { name: 'Buscar producto para etiquetas' }));
  await user.click(await screen.findByRole('option', { name: 'LOQ' }));
  await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
  await waitFor(() => expect(downloadLabelsPdf).toHaveBeenCalledWith([expect.objectContaining({ title: 'Lenovo', reference: '15ARP10', ingressDate: '2026-11-25T12:00:00.000Z' })], undefined, expect.objectContaining({ widthMm: 62, heightMm: 29 })));
  await user.selectOptions(screen.getByLabelText('Formato de etiqueta'), 'dk-11201');
  expect(screen.getByText(/Etiqueta horizontal · 90 × 29 mm/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
  await waitFor(() => expect(downloadLabelsPdf).toHaveBeenLastCalledWith(expect.any(Array), undefined, expect.objectContaining({ widthMm: 90, heightMm: 29 })));
});
