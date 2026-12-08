import { apiClient } from '../../../services/api/axiosInstance';
import type { HardwareItem, SerialValidation, UpdateHardwareItemInput } from '../hardwareModels';
export async function validateSerials(serialNumbers: string[]): Promise<SerialValidation> { return (await apiClient.post<SerialValidation>('/hardware-items/validate-serials', { serialNumbers })).data; }
export async function scanHardware(code: string, signal?: AbortSignal): Promise<HardwareItem> { return (await apiClient.get<HardwareItem>(`/hardware-items/scan/${encodeURIComponent(code)}`, { signal })).data; }
export async function updateHardwareItem(id: string, payload: UpdateHardwareItemInput): Promise<HardwareItem> {
  return (await apiClient.patch<HardwareItem>(`/hardware-items/${encodeURIComponent(id)}`, payload)).data;
}
export async function decommissionHardwareItem(id: string, reason: string): Promise<HardwareItem> {
  return (await apiClient.patch<HardwareItem>(`/hardware-items/${encodeURIComponent(id)}/decommission`, { reason })).data;
}
