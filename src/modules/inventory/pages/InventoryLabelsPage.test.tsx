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
const label = { hardwareItemId: 'unit-a', barcodeValue: 'SN-A', title: 'Laptop A', specsSummary: '16 GB', locationName: 'Central', price: 1000 };
beforeEach(() => {
  vi.resetAllMocks(); useLocationStore.getState().reset();
  vi.mocked(createLabelsPreviewPages).mockReturnValue(['<svg xmlns="http://www.w3.org/2000/svg"></svg>']);
  vi.mocked(listCatalog).mockResolvedValue({ items: [product], total: 1, page: 1, limit: 50 });
  vi.mocked(listHardwareUnits).mockResolvedValue({ items: [unit], total: 1, page: 1, limit: 50 });
  vi.mocked(listQuantityStock).mockResolvedValue({ items: [{ id: 'stock', catalogId: 'model', locationId: 'central', locationName: 'Central', quantity: 5, costPrice: null, salePrice: null, updatedAt: '2026-11-25T12:00:00.000Z' }], total: 1, page: 1, limit: 100 });
  vi.mocked(getBatchLabels).mockResolvedValue([label]);
  vi.mocked(getModelLabels).mockResolvedValue([{ catalogId: product.id, barcodeValue: product.sku, title: product.name, specsSummary: '', locationName: 'Central', price: null, copyNumber: 1, totalCopies: 1 }]);
});
afterEach(() => vi.unstubAllGlobals());
async function choose(serialized = false) {
  if (serialized) vi.mocked(listCatalog).mockResolvedValue({ items: [{ ...product, isSerialized: true }], total: 1, page: 1, limit: 50 });
  const user = userEvent.setup(); render(<InventoryLabelsPage />);
  await user.click(screen.getByRole('combobox', { name: 'Buscar producto para etiquetas' }));
  await user.click(await screen.findByRole('option', { name: 'Logitech M170 · MO-1' }));
  await user.selectOptions(screen.getByLabelText('Formato de etiqueta'), 'DK-22205');
  return user;
}
it('offers Brother formats and blocks label generation when quantity stock has no date', async () => {
  const labels = [1, 2].map((copyNumber) => ({ catalogId: product.id, barcodeValue: product.sku, title: product.name, copyNumber, totalCopies: 2 }));
  vi.mocked(getModelLabels).mockResolvedValue(labels as Awaited<ReturnType<typeof getModelLabels>>);
  vi.mocked(listQuantityStock).mockResolvedValue({ items: [], total: 0, page: 1, limit: 100 });
  const user = await choose();
  expect(screen.getByLabelText('Largo (mm)')).toHaveValue(50);
  expect(screen.queryByLabelText('Ancho (mm)')).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Formato de etiqueta'), 'DK-11209');
  expect(screen.queryByLabelText('Largo (mm)')).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Formato de etiqueta'), 'DK-22205');
  await user.clear(screen.getByLabelText('Número de copias')); await user.type(screen.getByLabelText('Número de copias'), '101');
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  expect(screen.getByRole('alert')).toHaveTextContent('entre 1 y 100');
  expect(getModelLabels).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('Número de copias')); await user.type(screen.getByLabelText('Número de copias'), '2');
  await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('no hay una fecha de stock disponible');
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
  expect(createLabelsPreviewPages).toHaveBeenCalledWith([expect.objectContaining({ ingressDate: unit.createdAt, serialNumber: 'SN-A' })], expect.objectContaining({ widthMm: 62, heightMm: 50 }));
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
    { ...label, hardwareItemId: second.id, barcodeValue: second.serialNumber },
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

it('retains validated quantity label and stock date without repeating HTTP calls', async () => {
  const labels = [{ catalogId: product.id, barcodeValue: product.sku, title: product.name, specsSummary: '', locationName: 'Central', price: 100, copyNumber: 1, totalCopies: 1 }];
  vi.mocked(getModelLabels).mockResolvedValue(labels);
  const user = await choose();
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  await waitFor(() => expect(createLabelsPreviewPages).toHaveBeenCalledTimes(1));
  expect(createLabelsPreviewPages).toHaveBeenLastCalledWith([expect.objectContaining({ ingressDate: '2026-11-25T12:00:00.000Z' })], expect.objectContaining({ widthMm: 62, heightMm: 50 }));
  await user.click(screen.getByRole('button', { name: 'Cerrar vista previa' }));
  await user.clear(screen.getByLabelText('Largo (mm)')); await user.type(screen.getByLabelText('Largo (mm)'), '60');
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
  vi.mocked(listQuantityStock).mockResolvedValue({ items: [], total: 0, page: 1, limit: 100 });
  const user = await choose();
  await user.click(screen.getByRole('button', { name: 'Vista previa' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('no hay una fecha de stock disponible');
  expect(createLabelsPreviewPages).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('requires a Brother format selection before requesting labels', async () => {
  const user = userEvent.setup(); render(<InventoryLabelsPage />);
  await user.click(screen.getByRole('combobox', { name: 'Buscar producto para etiquetas' }));
  await user.click(await screen.findByRole('option', { name: 'Logitech M170 · MO-1' }));
  await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Selecciona el formato de etiqueta');
  expect(getModelLabels).not.toHaveBeenCalled();
});

it('includes the actual brand when the commercial name does not already contain it', async () => {
  const named = { ...product, name: 'LOQ', brand: 'Lenovo', model: '15ARP10' };
  const data = [{ catalogId: named.id, barcodeValue: named.sku, title: 'Old label title', locationName: 'Central', copyNumber: 1, totalCopies: 1 }];
  vi.mocked(listQuantityStock).mockResolvedValue({ items: [{ id: 'stock', catalogId: named.id, locationId: 'central', locationName: 'Central', quantity: 5, costPrice: null, salePrice: null, updatedAt: '2026-11-25T12:00:00.000Z' }], total: 1, page: 1, limit: 100 });
  vi.mocked(listCatalog).mockResolvedValue({ items: [named], total: 1, page: 1, limit: 50 });
  vi.mocked(getModelLabels).mockResolvedValue(data as Awaited<ReturnType<typeof getModelLabels>>);
  const user = userEvent.setup(); render(<InventoryLabelsPage />);
  await user.click(screen.getByRole('combobox', { name: 'Buscar producto para etiquetas' }));
  await user.click(await screen.findByRole('option', { name: 'LOQ · MO-1' }));
  await user.selectOptions(screen.getByLabelText('Formato de etiqueta'), 'DK-22205');
  await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
  await waitFor(() => expect(downloadLabelsPdf).toHaveBeenCalledWith([expect.objectContaining({ title: 'Lenovo', reference: '15ARP10', ingressDate: '2026-11-25T12:00:00.000Z' })], undefined, expect.objectContaining({ widthMm: 62, heightMm: 50 })));
});
