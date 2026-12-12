import { apiClient } from '../../../services/api/axiosInstance';
import type { HardwareItem } from '../../inventory/hardwareModels';
import type {
  CreateWarrantyInput,
  PaginatedResult,
  ResolveWarrantyItemInput,
  WarrantyQuery,
  WarrantyRecord,
} from '../models';

/** POST /sales/warranties (ADMIN, ENCARGADO_ALMACEN). */
export async function createWarranty(input: CreateWarrantyInput): Promise<WarrantyRecord> {
  const { data } = await apiClient.post<WarrantyRecord>('/sales/warranties', input, { timeout: 30_000 });
  return data;
}

/** GET /sales/warranties: paginated warranty history. */
export async function listWarranties(
  query: WarrantyQuery = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<WarrantyRecord>> {
  const { data } = await apiClient.get<PaginatedResult<WarrantyRecord>>('/sales/warranties', {
    params: query,
    signal,
    timeout: 15_000,
  });
  return data;
}

/** PATCH /sales/warranties/items/:hardwareItemId/resolve (ADMIN, ENCARGADO_ALMACEN). */
export async function resolveWarrantyItem(
  hardwareItemId: string,
  payload: ResolveWarrantyItemInput,
): Promise<HardwareItem> {
  const { data } = await apiClient.patch<HardwareItem>(
    `/sales/warranties/items/${encodeURIComponent(hardwareItemId)}/resolve`,
    payload,
  );
  return data;
}
