import { beforeEach, expect, it, vi } from 'vitest';
import { apiClient } from '../../../services/api/axiosInstance';
import { createSale, getSaleDetail, getSaleReceipt, listSales } from './salesService';
import { listThirdPartyPasses, payThirdPartyPass } from './thirdPartyPassService';
import { createWarranty, listWarranties, resolveWarrantyItem } from './warrantyService';

vi.mock('../../../services/api/axiosInstance', () => ({
  apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

beforeEach(() => vi.clearAllMocks());

it('calls sales endpoints with expected routes, params and timeouts', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { id: 'sale-1' } });
  await createSale({
    receiptType: 'BOLETA',
    locationId: 'loc-1',
    sellerUserId: 'user-1',
    customerDocType: 'SIN_DOC',
    customerName: 'Cliente',
    paymentMethod: 'EFECTIVO',
    items: [],
  });
  expect(apiClient.post).toHaveBeenCalledWith('/sales', expect.any(Object), { timeout: 30_000 });

  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { items: [], total: 0, page: 1, limit: 20 } });
  await listSales({ search: 'B001', page: 1 }, signal);
  expect(apiClient.get).toHaveBeenCalledWith('/sales', { params: { search: 'B001', page: 1 }, signal, timeout: 15_000 });

  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { id: 'sale-1' } });
  await getSaleDetail('B001-00000001', 'comp-1', signal);
  expect(apiClient.get).toHaveBeenCalledWith('/sales/B001-00000001', { params: { companyId: 'comp-1' }, signal, timeout: 15_000 });

  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { saleId: 'sale-1' } });
  await getSaleReceipt('sale-1');
  expect(apiClient.get).toHaveBeenCalledWith('/sales/sale-1/receipt', { params: undefined, signal: undefined, timeout: 15_000 });
});

it('calls third-party passes and warranty endpoints cleanly', async () => {
  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { items: [], total: 0, page: 1, limit: 20 } });
  await listThirdPartyPasses({ paid: false });
  expect(apiClient.get).toHaveBeenCalledWith('/sales/third-party-passes', { params: { paid: false }, signal: undefined, timeout: 15_000 });

  vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: { saleItemId: 'si-1', passPaid: true } });
  await payThirdPartyPass('si/1', { passAgreedCost: 900, passPaidNotes: 'Yapeado' });
  expect(apiClient.patch).toHaveBeenCalledWith('/sales/third-party-passes/si%2F1/pay', { passAgreedCost: 900, passPaidNotes: 'Yapeado' });

  vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { id: 'war-1', code: 'GAR-000001' } });
  await createWarranty({
    type: 'DEVOLUCION_DINERO',
    originalSaleId: 'sale-1',
    returnedHardwareItemId: 'hw-1',
    reason: 'Falla de placa',
    locationId: 'loc-1',
  });
  expect(apiClient.post).toHaveBeenCalledWith('/sales/warranties', expect.any(Object), { timeout: 30_000 });

  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { items: [], total: 0, page: 1, limit: 20 } });
  await listWarranties({ search: 'GAR-' });
  expect(apiClient.get).toHaveBeenCalledWith('/sales/warranties', { params: { search: 'GAR-' }, signal: undefined, timeout: 15_000 });

  vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: { id: 'hw-1', status: 'EN_STOCK' } });
  await resolveWarrantyItem('hw/1', { resolution: 'REINGRESO_STOCK', locationId: 'loc-1', notes: 'Reparado' });
  expect(apiClient.patch).toHaveBeenCalledWith('/sales/warranties/items/hw%2F1/resolve', {
    resolution: 'REINGRESO_STOCK',
    locationId: 'loc-1',
    notes: 'Reparado',
  });
});
