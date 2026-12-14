import { apiClient } from '../../../services/api/axiosInstance';
import type { UnifiedInboundInput, UnifiedInboundResult } from '../unifiedInboundModels';

/** Atomic inventory inbound endpoint for the selected active location (or central warehouse by default). */
export async function receiveInventory(payload: UnifiedInboundInput): Promise<UnifiedInboundResult> {
  const { data } = await apiClient.post<UnifiedInboundResult>('/inventory/inbound', payload);
  return data;
}
