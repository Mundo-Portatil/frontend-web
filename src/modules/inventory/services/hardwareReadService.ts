import { apiClient } from '../../../services/api/axiosInstance';
import type { HardwareLifecycle, HardwareListQuery, HardwareListResult } from '../hardwareReadModels';

export interface AvailableSerialItem {
  id: string;
  serialNumber: string;
  companyId?: string | null;
  companyName?: string | null;
  companyRuc?: string | null;
  catalogId: string;
  locationId: string;
  purchasePrice: number | null;
  createdAt: string;
}

export async function listHardwareUnits(query: HardwareListQuery, signal?: AbortSignal): Promise<HardwareListResult> {
  const { data } = await apiClient.get<HardwareListResult>('/hardware-items', { params: query, signal });
  return data;
}

export async function getHardwareLifecycle(id: string, signal?: AbortSignal): Promise<HardwareLifecycle> {
  const { data } = await apiClient.get<HardwareLifecycle>(`/hardware-items/${encodeURIComponent(id)}/lifecycle`, { signal });
  return data;
}

export async function getAvailableSerials(catalogId: string, locationId?: string, signal?: AbortSignal): Promise<AvailableSerialItem[]> {
  const { data } = await apiClient.get<AvailableSerialItem[]>('/hardware-items/available-serials', {
    params: { catalogId, locationId },
    signal,
  });
  return data;
}
