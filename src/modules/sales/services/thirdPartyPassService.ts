import { apiClient } from '../../../services/api/axiosInstance';
import type {
  PaginatedResult,
  PayThirdPartyPassInput,
  ThirdPartyPassItem,
  ThirdPartyPassQuery,
} from '../models';

/** GET /sales/third-party-passes (ADMIN, ENCARGADO_ALMACEN). */
export async function listThirdPartyPasses(
  query: ThirdPartyPassQuery = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<ThirdPartyPassItem>> {
  const { data } = await apiClient.get<PaginatedResult<ThirdPartyPassItem>>('/sales/third-party-passes', {
    params: query,
    signal,
    timeout: 15_000,
  });
  return data;
}

/** PATCH /sales/third-party-passes/:saleItemId/pay (ADMIN, ENCARGADO_ALMACEN). */
export async function payThirdPartyPass(
  saleItemId: string,
  payload: PayThirdPartyPassInput = {},
): Promise<ThirdPartyPassItem> {
  const { data } = await apiClient.patch<ThirdPartyPassItem>(
    `/sales/third-party-passes/${encodeURIComponent(saleItemId)}/pay`,
    payload,
  );
  return data;
}
