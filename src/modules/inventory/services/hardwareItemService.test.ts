import { beforeEach, expect, it, vi } from 'vitest';
import { decommissionHardwareItem, scanHardware, updateHardwareItem, validateSerials } from './hardwareItemService';
import { apiClient } from '../../../services/api/axiosInstance';

vi.mock('../../../services/api/axiosInstance', () => ({
  apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

beforeEach(() => vi.clearAllMocks());

it('validates serial numbers through the contracted endpoint', async () => {
  vi.mocked(apiClient.post).mockResolvedValue({ data: { allValid: true, existingSerials: [] } });
  await expect(validateSerials(['P1'])).resolves.toEqual({ allValid: true, existingSerials: [] });
  expect(apiClient.post).toHaveBeenCalledWith('/hardware-items/validate-serials', { serialNumbers: ['P1'] });
});

it('encodes the scan path and forwards an abort signal', async () => {
  const controller = new AbortController();
  vi.mocked(apiClient.get).mockResolvedValue({ data: { id: 'unit' } });
  await scanHardware('A/B', controller.signal);
  expect(apiClient.get).toHaveBeenCalledWith('/hardware-items/scan/A%2FB', { signal: controller.signal });
});

it('patches a serialized hardware item with edited fields', async () => {
  const payload = { serialNumber: 'SN-NEW', color: 'Negro', companyId: 'company-2', purchasePrice: 1200 };
  vi.mocked(apiClient.patch).mockResolvedValue({ data: { id: 'unit-1', ...payload } });
  await expect(updateHardwareItem('unit/1', payload)).resolves.toMatchObject({ id: 'unit-1', ...payload });
  expect(apiClient.patch).toHaveBeenCalledWith('/hardware-items/unit%2F1', payload);
});

it('decommissions a serialized unit with a reason through the contracted endpoint', async () => {
  vi.mocked(apiClient.patch).mockResolvedValue({ data: { id: 'unit-1', status: 'DE_BAJA' } });
  await expect(decommissionHardwareItem('unit/1', 'Ingreso duplicado')).resolves.toMatchObject({ status: 'DE_BAJA' });
  expect(apiClient.patch).toHaveBeenCalledWith('/hardware-items/unit%2F1/decommission', { reason: 'Ingreso duplicado' });
});
