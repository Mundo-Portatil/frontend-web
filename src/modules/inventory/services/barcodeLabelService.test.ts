import { beforeEach, expect, it, vi } from 'vitest';
import { apiClient } from '../../../services/api/axiosInstance';
import { getBatchLabels, getModelLabels } from './barcodeLabelService';
vi.mock('../../../services/api/axiosInstance', () => ({ apiClient: { post: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());
it('requests model labels with optional companyId and preserves entryDate and ownership fields', async () => {
  const payload = { catalogId: 'model', copies: 3, locationId: 'central', companyId: 'company-1' };
  const labels = [{
    catalogId: 'model',
    barcodeValue: 'SKU-ORIGINAL',
    copyNumber: 1,
    totalCopies: 3,
    entryDate: '2026-11-20T10:00:00.000Z',
    companyId: 'company-1',
    companyName: 'Mundo Portátil S.A.C.',
    companyRuc: '20601234567',
  }];
  vi.mocked(apiClient.post).mockResolvedValue({ data: labels });
  expect(await getModelLabels(payload)).toBe(labels);
  expect(apiClient.post).toHaveBeenCalledWith('/inventory/barcode-labels/by-model', payload);
});
it('preserves the unit-label endpoint and propagates rejected model requests', async () => {
  vi.mocked(apiClient.post).mockResolvedValueOnce({ data: [] }).mockRejectedValueOnce({ status: 403 });
  expect(await getBatchLabels(['unit'])).toEqual([]);
  expect(apiClient.post).toHaveBeenCalledWith('/hardware-items/barcode-labels/batch', { hardwareItemIds: ['unit'] });
  await expect(getModelLabels({ catalogId: 'model', copies: 1 })).rejects.toEqual({ status: 403 });
});
