import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../../../services/api/axiosInstance';
import { listQuantityStock, inboundQuantityStock, adjustQuantityStock, updateQuantityStock } from './quantityStockService';
vi.mock('../../../services/api/axiosInstance', () => ({ apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
beforeEach(() => vi.resetAllMocks());
describe('quantityStockService', () => {
  it('forwards exact filters and cancellation signal', async () => {
    const result = { items: [], total: 0, page: 2, limit: 10 };
    vi.mocked(apiClient.get).mockResolvedValue({ data: result });
    const query = { page: 2, limit: 10, locationId: 'place', categoryId: 'category', catalogItemId: 'product', lowStock: true };
    const signal = new AbortController().signal;
    expect(await listQuantityStock(query, signal)).toEqual(result);
    expect(apiClient.get).toHaveBeenCalledWith('/quantity-stock', { params: query, signal });
  });
  it('uses inbound increment, absolute adjustment and update endpoints with companyId', async () => {
    vi.mocked(apiClient.post).mockResolvedValue({ data: { quantity: 8 } });
    vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: { quantity: 0 } }).mockResolvedValueOnce({ data: { id: 'stock-1', companyId: 'company-2', quantity: 10 } });
    const inbound = { catalogId: 'product', locationId: 'place', companyId: 'company-1', quantity: 3, costPrice: 0, salePrice: 25 };
    const adjustment = { catalogId: 'product', locationId: 'place', companyId: 'company-1', newQuantity: 0, reason: 'Conteo físico' };
    const update = { companyId: 'company-2', salePrice: 30 };
    expect(await inboundQuantityStock(inbound)).toEqual({ quantity: 8 });
    expect(await adjustQuantityStock(adjustment)).toEqual({ quantity: 0 });
    expect(await updateQuantityStock('stock-1', update)).toEqual({ id: 'stock-1', companyId: 'company-2', quantity: 10 });
    expect(apiClient.post).toHaveBeenCalledWith('/quantity-stock/inbound', inbound);
    expect(apiClient.patch).toHaveBeenCalledWith('/quantity-stock/adjust', adjustment);
    expect(apiClient.patch).toHaveBeenCalledWith('/quantity-stock/stock-1', update);
  });
  it('propagates API rejection', async () => {
    const failure = new Error('Sin conexión'); vi.mocked(apiClient.get).mockRejectedValue(failure);
    await expect(listQuantityStock()).rejects.toBe(failure);
  });
});
