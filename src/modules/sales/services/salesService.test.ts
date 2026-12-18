import { beforeEach, expect, it, vi } from 'vitest';
import { apiClient } from '../../../services/api/axiosInstance';
import { createSale, getSaleDetail, getSaleReceipt, listSales } from './salesService';
import { listThirdPartyPasses, payThirdPartyPass } from './thirdPartyPassService';
import {
  createWarranty,
  getCreditNoteReceipt,
  getWarrantyAct,
  listCreditNotes,
  listPendingWarrantyItems,
  listWarranties,
  resolveDirectWarrantyItem,
  resolvePendingWarrantyItem,
} from './warrantyService';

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

it('calls third-party passes, warranty, pending-items, direct-items and credit-note endpoints cleanly', async () => {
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
    reason: 'Falla de placa',
    locationId: 'loc-1',
    items: [{ saleItemId: 'si-1', quantity: 1, disposition: 'EN_GARANTIA' }],
  });
  expect(apiClient.post).toHaveBeenCalledWith('/sales/warranties', expect.any(Object), { timeout: 30_000 });

  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { items: [], total: 0, page: 1, limit: 20 } });
  await listWarranties({ search: 'GAR-' });
  expect(apiClient.get).toHaveBeenCalledWith('/sales/warranties', { params: { search: 'GAR-' }, signal: undefined, timeout: 15_000 });

  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { warrantyId: 'war-1' } });
  await getWarrantyAct('war-1');
  expect(apiClient.get).toHaveBeenCalledWith('/sales/warranties/war-1/act', { signal: undefined, timeout: 15_000 });

  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { items: [], total: 0, page: 1, limit: 20 } });
  await listPendingWarrantyItems({ resolutionStatus: 'PENDIENTE' });
  expect(apiClient.get).toHaveBeenCalledWith('/sales/warranties/pending-items', {
    params: { resolutionStatus: 'PENDIENTE' },
    signal: undefined,
    timeout: 15_000,
  });

  vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: { source: 'WARRANTY_RETURN' } });
  await resolvePendingWarrantyItem('wri/1', { resolution: 'REINGRESO_STOCK', locationId: 'loc-1', notes: 'Reparado' });
  expect(apiClient.patch).toHaveBeenCalledWith('/sales/warranties/pending-items/wri%2F1/resolve', {
    resolution: 'REINGRESO_STOCK',
    locationId: 'loc-1',
    notes: 'Reparado',
  });

  vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: { source: 'DIRECT_INVENTORY' } });
  await resolveDirectWarrantyItem('hw/1', { resolution: 'DE_BAJA', notes: 'Sin arreglo' });
  expect(apiClient.patch).toHaveBeenCalledWith('/sales/warranties/direct-items/hw%2F1/resolve', {
    resolution: 'DE_BAJA',
    notes: 'Sin arreglo',
  });

  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { items: [], total: 0, page: 1, limit: 20 } });
  await listCreditNotes({ search: 'BC01' });
  expect(apiClient.get).toHaveBeenCalledWith('/sales/credit-notes', {
    params: { search: 'BC01' },
    signal: undefined,
    timeout: 15_000,
  });

  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { creditNoteId: 'cn-1' } });
  await getCreditNoteReceipt('cn-1');
  expect(apiClient.get).toHaveBeenCalledWith('/sales/credit-notes/cn-1/receipt', {
    signal: undefined,
    timeout: 15_000,
  });
});
