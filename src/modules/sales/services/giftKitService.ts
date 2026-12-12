import { apiClient } from '../../../services/api/axiosInstance';
import type {
  CreateGiftKitInput,
  GiftKit,
  GiftKitQuery,
  UpdateGiftKitInput,
} from '../giftKitModels';

export async function listGiftKits(
  query: GiftKitQuery = {},
  signal?: AbortSignal,
): Promise<GiftKit[]> {
  const { data } = await apiClient.get<GiftKit[]>('/gift-kits', {
    params: query,
    signal,
    timeout: 15_000,
  });
  return data;
}

export async function getGiftKitDetail(id: string, signal?: AbortSignal): Promise<GiftKit> {
  const { data } = await apiClient.get<GiftKit>(`/gift-kits/${encodeURIComponent(id)}`, {
    signal,
    timeout: 15_000,
  });
  return data;
}

export async function createGiftKit(input: CreateGiftKitInput): Promise<GiftKit> {
  const { data } = await apiClient.post<GiftKit>('/gift-kits', input, {
    timeout: 15_000,
  });
  return data;
}

export async function updateGiftKit(id: string, input: UpdateGiftKitInput): Promise<GiftKit> {
  const { data } = await apiClient.patch<GiftKit>(
    `/gift-kits/${encodeURIComponent(id)}`,
    input,
    { timeout: 15_000 },
  );
  return data;
}
