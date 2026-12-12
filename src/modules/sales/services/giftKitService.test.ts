import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../../../services/api/axiosInstance';
import {
  createGiftKit,
  getGiftKitDetail,
  listGiftKits,
  updateGiftKit,
} from './giftKitService';

vi.mock('../../../services/api/axiosInstance', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('giftKitService', () => {
  it('lists gift kits with query params', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ data: [] });
    await expect(listGiftKits({ active: true, search: 'laptop' })).resolves.toEqual([]);
    expect(apiClient.get).toHaveBeenCalledWith('/gift-kits', {
      params: { active: true, search: 'laptop' },
      signal: undefined,
      timeout: 15_000,
    });
  });

  it('gets detail, creates and updates a gift kit', async () => {
    const kit = { id: 'kit-1', name: 'Kit Básico', description: null, active: true, createdAt: '', updatedAt: '', items: [] };
    vi.mocked(apiClient.get).mockResolvedValue({ data: kit });
    vi.mocked(apiClient.post).mockResolvedValue({ data: kit });
    vi.mocked(apiClient.patch).mockResolvedValue({ data: kit });

    await expect(getGiftKitDetail('kit-1')).resolves.toEqual(kit);
    await expect(createGiftKit({ name: 'Kit Básico', items: [{ catalogId: 'c1', quantity: 1 }] })).resolves.toEqual(kit);
    await expect(updateGiftKit('kit-1', { active: false })).resolves.toEqual(kit);

    expect(apiClient.post).toHaveBeenCalledWith(
      '/gift-kits',
      { name: 'Kit Básico', items: [{ catalogId: 'c1', quantity: 1 }] },
      { timeout: 15_000 },
    );
    expect(apiClient.patch).toHaveBeenCalledWith(
      '/gift-kits/kit-1',
      { active: false },
      { timeout: 15_000 },
    );
  });
});
