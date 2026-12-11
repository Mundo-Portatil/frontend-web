import { useEffect, useRef, useState } from 'react';
import { asAppError } from '../../../services/api/errors';
import { useAuthStore } from '../../../stores/authStore';
import { listCompanies } from '../../foundation/companies/services/companyService';
import type { Company } from '../../foundation/companies/models';
import { listActiveLocations } from '../../foundation/locations/services/locationService';
import type { Location } from '../../foundation/locations/models';
import { listUsers } from '../../foundation/users/services/userService';
import type { User } from '../../foundation/users/models';
import {
  listQuantityStock,
  lookupHardware,
  scanHardware,
  type HardwareItem,
  type QuantityStock,
} from '../../inventory';

const ELIGIBLE_SELLER_ROLES = new Set(['VENDEDOR', 'ENCARGADO_ALMACEN', 'ADMIN']);

export function useSaleBootstrap() {
  const currentUser = useAuthStore((state) => state.user);
  const [locations, setLocations] = useState<Location[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [sellers, setSellers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const canListUsers = currentUser?.role === 'ADMIN';
    const fallbackSeller: User[] = currentUser && ELIGIBLE_SELLER_ROLES.has(currentUser.role)
      ? [{
          id: currentUser.id,
          name: currentUser.name,
          email: currentUser.email,
          role: currentUser.role,
          active: currentUser.active,
          locationId: currentUser.locationId ?? null,
          locationName: currentUser.locationName ?? null,
          createdAt: '',
          updatedAt: '',
        }]
      : [];

    void Promise.all([
      listActiveLocations(),
      listCompanies({ active: true }),
      canListUsers ? listUsers().catch(() => fallbackSeller) : Promise.resolve(fallbackSeller),
    ])
      .then(([locs, comps, users]) => {
        if (!active) return;
        setLocations(locs.filter((loc) => loc.active));
        setCompanies(comps.filter((comp) => comp.active));
        const activeSellers = users.filter((u) => u.active && ELIGIBLE_SELLER_ROLES.has(u.role));
        setSellers(activeSellers.length ? activeSellers : fallbackSeller);
      })
      .catch((cause) => {
        if (active) setError(asAppError(cause).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [currentUser]);

  return { locations, companies, sellers, loading, error };
}

export function useSaleSerialLookup() {
  const request = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => request.current?.abort(), []);

  async function find(
    code: string,
    sourceLocationId: string,
    existingIds: string[],
    fallbackCatalogName?: string,
  ): Promise<HardwareItem | null> {
    if (!code.trim() || !sourceLocationId) return null;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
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
      if (existingIds.includes(item.id)) {
        setError('Esta serie ya está agregada a la venta.');
        return null;
      }
      if (item.status !== 'EN_STOCK') {
        setError('La unidad no está disponible en stock para la venta.');
        return null;
      }
      if (item.locationId !== sourceLocationId) {
        setError('La unidad no se encuentra en la sede de origen seleccionada.');
        return null;
      }
      return item;
    } catch (cause) {
      if (!controller.signal.aborted) setError(asAppError(cause).message);
      return null;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return { find, loading, error, clearError: () => setError('') };
}

export function useSourceCompanyStocks(locationId: string, catalogId: string) {
  const [state, setState] = useState<{ key: string; rows: QuantityStock[] | null; error: string }>({
    key: '',
    rows: null,
    error: '',
  });
  const key = `${locationId}/${catalogId}`;

  useEffect(() => {
    if (!locationId || !catalogId) return;
    const controller = new AbortController();
    void listQuantityStock({ locationId, catalogItemId: catalogId, page: 1, limit: 100 }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const rows = result.items.filter(
          (item) =>
            item.locationId === locationId &&
            item.catalogId === catalogId &&
            Boolean(item.companyId) &&
            item.quantity > 0,
        );
        setState({ key, rows, error: '' });
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setState({ key, rows: null, error: asAppError(cause).message });
        }
      });
    return () => controller.abort();
  }, [locationId, catalogId, key]);

  const active = Boolean(locationId && catalogId);
  return {
    rows: active && state.key === key ? state.rows : null,
    error: active && state.key === key ? state.error : '',
  };
}
