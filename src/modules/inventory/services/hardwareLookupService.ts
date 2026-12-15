import { listLocations } from '../../foundation/locations/services/locationService';
import { formatCatalogExtendedSpecs } from '../catalogModels';
import { getCatalogDetail } from './catalogService';
import { scanHardware } from './hardwareItemService';
import type { HardwareItem } from '../hardwareModels';

/** Scan returns IDs and relationships; resolve human-readable context separately. */
export async function lookupHardware(code: string, signal?: AbortSignal): Promise<HardwareItem> {
  const item = signal ? await scanHardware(code, signal) : await scanHardware(code);
  const needsCatalog = !item.catalogName || item.specsSummary === undefined;
  const [catalog, locations] = await Promise.allSettled([
    needsCatalog ? Promise.resolve().then(() => getCatalogDetail(item.catalogId, signal)) : Promise.resolve(null),
    item.locationName ? Promise.resolve(null) : Promise.resolve().then(() => listLocations(undefined, { signal, timeout: 10_000 })),
  ]);
  const resolvedSpecs =
    catalog.status === 'fulfilled' && catalog.value?.item
      ? (formatCatalogExtendedSpecs(catalog.value.item) ?? undefined)
      : undefined;
  return {
    ...item,
    catalogName: item.catalogName ?? (catalog.status === 'fulfilled' ? catalog.value?.item.name : undefined),
    catalogSku: item.catalogSku ?? (catalog.status === 'fulfilled' ? catalog.value?.item.sku : undefined),
    specsSummary: item.specsSummary ?? resolvedSpecs,
    locationName: item.locationName ?? (locations.status === 'fulfilled' ? locations.value?.find((location) => location.id === item.locationId)?.name : undefined),
  };
}
