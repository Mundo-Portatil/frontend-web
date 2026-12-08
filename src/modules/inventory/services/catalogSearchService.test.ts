import { beforeEach, expect, it, vi } from 'vitest';
import { searchCatalog } from './catalogSearchService';
import { listCatalog, getCatalogDetail } from './catalogService';
import { scanHardware } from './hardwareItemService';
import type { CatalogItem } from '../catalogModels';
vi.mock('./catalogService', () => ({ listCatalog: vi.fn(), getCatalogDetail: vi.fn() }));
vi.mock('./hardwareItemService', () => ({ scanHardware: vi.fn() }));
const model = { id: 'model', name: 'Lenovo Legion', brand: 'Lenovo', model: 'Legion', categoryId: 'laptops', active: true } as CatalogItem;
beforeEach(() => { vi.resetAllMocks(); vi.mocked(scanHardware).mockRejectedValue({ status: 404 }); });
it('finds a full displayed name across candidate pages and paginates only its real matches', async () => {
  const second = { ...model, id: 'model2', name: 'Lenovo Legion Pro', model: 'Legion Pro' };
  vi.mocked(listCatalog).mockResolvedValueOnce({ items: [model], total: 2, page: 1, limit: 50 })
    .mockResolvedValueOnce({ items: [second], total: 2, page: 2, limit: 50 });
  const signal = new AbortController().signal;
  const actual = await searchCatalog({ search: 'Lenovo Legion', categoryId: 'laptops', active: true, page: 2, limit: 1 }, true, signal);
  expect(actual.result).toEqual({ items: [second], total: 2, page: 2, limit: 1 });
  expect(listCatalog).toHaveBeenLastCalledWith({ search: 'Legion', categoryId: 'laptops', active: true, page: 2, limit: 50 }, signal);
  expect(getCatalogDetail).not.toHaveBeenCalled();
});
it.each([false, true])('finds every partial brand and model match when searching units is %s', async (searchUnits) => {
  const f15 = { ...model, id: 'f15', name: 'Asus TUF F15', brand: 'Asus', model: 'TUF F15', sku: 'MP-CAT-SDXTKD' };
  const other = { ...model, id: 'other', name: 'Asus TUF fatdy', brand: 'Asus', model: 'TUF fatdy', sku: 'MP-CAT-OTHER' };
  const unrelated = { ...model, id: 'unrelated', name: 'Acer TUF', brand: 'Acer', model: 'TUF', sku: 'MP-CAT-ACER' };
  vi.mocked(listCatalog).mockResolvedValue({ items: [f15, unrelated, other], total: 3, page: 1, limit: 50 });
  const signal = new AbortController().signal;
  const query = { search: 'asus tuf', categoryId: 'laptops', active: true, locationId: 'central', page: 1, limit: 10 };
  const actual = await searchCatalog(query, searchUnits, signal);
  expect(actual.result).toEqual({ items: [f15, other], total: 2, page: 1, limit: 10 });
  expect(listCatalog).toHaveBeenCalledTimes(1);
  expect(listCatalog).toHaveBeenCalledWith({ ...query, search: 'tuf', page: 1, limit: 50 }, signal);
});
it('narrows a longer brand and model search without returning other models', async () => {
  const f15 = { ...model, id: 'f15', name: 'Asus TUF F15', brand: 'Asus', model: 'TUF F15', sku: 'MP-CAT-SDXTKD' };
  const other = { ...model, id: 'other', name: 'Asus ROG F15', brand: 'Asus', model: 'ROG F15', sku: 'MP-CAT-OTHER' };
  vi.mocked(listCatalog).mockResolvedValue({ items: [f15, other], total: 2, page: 1, limit: 50 });
  const signal = new AbortController().signal;
  const actual = await searchCatalog({ search: 'asus tuf f15', page: 1, limit: 10 }, false, signal);
  expect(actual.result.items).toEqual([f15]);
  expect(actual.result.total).toBe(1);
  expect(listCatalog).toHaveBeenCalledWith({ search: 'f15', page: 1, limit: 50 }, signal);
});
it('does not perform supplementary detail requests after a pending search is cancelled', async () => {
  let finish!: (value: Awaited<ReturnType<typeof listCatalog>>) => void;
  vi.mocked(listCatalog).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  vi.mocked(scanHardware).mockResolvedValue({ catalogId: model.id } as Awaited<ReturnType<typeof scanHardware>>);
  const controller = new AbortController();
  const pending = searchCatalog({ search: 'old-series' }, true, controller.signal);
  controller.abort(); finish({ items: [], total: 0, page: 1, limit: 50 });
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(getCatalogDetail).not.toHaveBeenCalled();
});
