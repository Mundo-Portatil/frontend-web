import { apiClient } from '../../../services/api/axiosInstance';
import type {
  CreateSaleInput,
  PaginatedResult,
  ReceiptResponse,
  SaleDetail,
  SaleListQuery,
  SalesConfig,
  SaleSummary,
} from '../models';

/** GET /sales/config: active multi-company / strict SUNAT rules flag. */
export async function getSalesConfig(signal?: AbortSignal): Promise<SalesConfig> {
  const { data } = await apiClient.get<SalesConfig>('/sales/config', {
    signal,
    timeout: 10_000,
  });
  return data;
}

/** POST /sales (ENCARGADO_ALMACEN in UI; backend validates role, stock and single company). */
export async function createSale(input: CreateSaleInput): Promise<SaleDetail> {
  const { data } = await apiClient.post<SaleDetail>('/sales', input, { timeout: 30_000 });
  return data;
}

/** GET /sales: paginated history scoped automatically for VENDEDOR/TECNICO on backend. */
export async function listSales(query: SaleListQuery = {}, signal?: AbortSignal): Promise<PaginatedResult<SaleSummary>> {
  const { data } = await apiClient.get<PaginatedResult<SaleSummary>>('/sales', {
    params: query,
    signal,
    timeout: 15_000,
  });
  return data;
}

/** GET /sales/:id (accepts UUIDv4 or receiptNumber, optional companyId for disambiguation). */
export async function getSaleDetail(id: string, companyId?: string, signal?: AbortSignal): Promise<SaleDetail> {
  const { data } = await apiClient.get<SaleDetail>(`/sales/${encodeURIComponent(id)}`, {
    params: companyId ? { companyId } : undefined,
    signal,
    timeout: 15_000,
  });
  return data;
}

/** GET /sales/:id/receipt: SUNAT-ready thermal receipt payload. */
export async function getSaleReceipt(id: string, companyId?: string, signal?: AbortSignal): Promise<ReceiptResponse> {
  const { data } = await apiClient.get<ReceiptResponse>(`/sales/${encodeURIComponent(id)}/receipt`, {
    params: companyId ? { companyId } : undefined,
    signal,
    timeout: 15_000,
  });
  return data;
}
