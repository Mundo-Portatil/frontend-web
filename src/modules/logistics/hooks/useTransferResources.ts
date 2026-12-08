import { useEffect, useRef, useState } from 'react';
import { listQuantityStock, lookupHardware, scanHardware, type HardwareItem, type QuantityStock } from '../../inventory';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import type { Location } from '../../foundation/locations/models';
import { asAppError } from '../../../services/api/errors';
export async function readOriginCompanyStocks(locationId: string, catalogItemId: string, signal?: AbortSignal): Promise<QuantityStock[]> {
  const rows: QuantityStock[] = [];
  let loaded = 0;
  for (let page = 1; ; page += 1) {
    if (signal?.aborted) throw new DOMException('Search cancelled', 'AbortError');
    const result = await listQuantityStock({ locationId, catalogItemId, page, limit: 100 }, signal);
    if (!result || !Array.isArray(result.items)) throw new Error('Invalid stock response');
    rows.push(...result.items.filter(item => item.locationId === locationId && item.catalogId === catalogItemId && item.companyId && item.quantity > 0));
    loaded += result.items.length;
    if (loaded >= result.total) break;
    if (!result.items.length) throw new Error('Incomplete stock response');
  }
  return rows;
}
export async function readAvailable(locationId: string, catalogItemId: string, companyId: string, signal?: AbortSignal): Promise<number> {
  const result = await listQuantityStock({ locationId, catalogItemId, companyId, page: 1, limit: 1 }, signal);
  if (!result || !Array.isArray(result.items)) throw new Error('Invalid stock response');
  const row = result.items.find(item => item.locationId === locationId && item.catalogId === catalogItemId && item.companyId === companyId);
  const quantity = row?.quantity ?? 0;
  if (!Number.isFinite(quantity) || quantity < 0) throw new Error('Invalid stock balance');
  return quantity;
}
export function useTransferLocations() {
  const [data, setData] = useState<Location[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    listActiveLocations().then(items => { if (active) setData(items); }).catch(cause => { if (active) setError(asAppError(cause).message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return { data, error, loading };
}
export function useOriginCompanyStocks(locationId: string, catalogId: string, revision: number) {
  const [state, setState] = useState<{ key: string; rows: QuantityStock[] | null; error: string }>({ key: '', rows: null, error: '' });
  const key = `${locationId}/${catalogId}/${revision}`;
  useEffect(() => {
    if (!locationId || !catalogId) return;
    const controller = new AbortController();
    readOriginCompanyStocks(locationId, catalogId, controller.signal).then(rows => { if (!controller.signal.aborted) setState({ key, rows, error: '' }); }).catch(cause => { if (!controller.signal.aborted) setState({ key, rows: null, error: asAppError(cause).message }); });
    return () => controller.abort();
  }, [locationId, catalogId, key]);
  return state.key === key ? state : { key, rows: null, error: '' };
}
export function useSerializedLookup() {
  const request = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => request.current?.abort(), []);
  async function find(code: string, originId: string, existingIds: string[], fallbackCatalogName?: string): Promise<HardwareItem | null> {
    if (!code.trim()) return null;
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError('');
    try {
      let item: HardwareItem;
      try {
        item = await lookupHardware(code.trim(), controller.signal);
      } catch {
        item = await scanHardware(code.trim(), controller.signal);
      }
      if (fallbackCatalogName && !item.catalogName) {
        item = { ...item, catalogName: fallbackCatalogName };
      }
      if (controller.signal.aborted) return null;
      if (existingIds.includes(item.id)) { setError('Esta unidad ya está agregada.'); return null; }
      if (item.locationId !== originId || item.status !== 'EN_STOCK') { setError('La unidad no está disponible para salir de este origen.'); return null; }
      return item;
    } catch (cause) { if (!controller.signal.aborted) setError(asAppError(cause).message); return null; }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  return { find, error, loading };
}
