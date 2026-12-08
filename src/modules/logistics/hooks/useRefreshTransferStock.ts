import { useEffect, useRef, useState } from 'react';
import { quantityLineKey, type QuantityLine } from '../draftModels';
import { readAvailable } from './useTransferResources';
export function useRefreshTransferStock() {
  const request = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  async function refresh(originId: string, lines: QuantityLine[]): Promise<Record<string, number | null> | null> {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller; setLoading(true);
    const results = await Promise.all(lines.map(async line => {
      const key = quantityLineKey(line.catalog.id, line.companyId);
      try { return [key, await readAvailable(originId, line.catalog.id, line.companyId, controller.signal)] as const; }
      catch { return [key, null] as const; }
    }));
    if (controller.signal.aborted) return null;
    setLoading(false); return Object.fromEntries(results);
  }
  return { refresh, loading };
}
