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
import type { SalesConfig } from '../models';
import * as salesService from '../services/salesService';

const ELIGIBLE_SELLER_ROLES = new Set(['VENDEDOR', 'ENCARGADO_ALMACEN', 'ADMIN']);

export async function fetchSalesConfigSafe(signal?: AbortSignal): Promise<SalesConfig> {
  try {
    if (typeof salesService.getSalesConfig === 'function') {
      const cfg = await salesService.getSalesConfig(signal);
      if (cfg && typeof cfg.strictSingleCompany === 'boolean') {
        return cfg;
      }
    }
  } catch {
    // Fallback to permissive multi-company mode when endpoint is mocked/unavailable
  }
  return { strictSingleCompany: false };
}

export function useSaleBootstrap() {
  const currentUser = useAuthStore((state) => state.user);
  const [locations, setLocations] = useState<Location[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [sellers, setSellers] = useState<User[]>([]);
  const [sellersRestricted, setSellersRestricted] = useState(false);
  const [strictSingleCompany, setStrictSingleCompany] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const fallbackSeller: User[] =
      currentUser && ELIGIBLE_SELLER_ROLES.has(currentUser.role)
        ? [
            {
              id: currentUser.id,
              name: currentUser.name,
              email: currentUser.email,
              role: currentUser.role,
              active: currentUser.active,
              locationId: currentUser.locationId ?? null,
              locationName: currentUser.locationName ?? null,
              createdAt: '',
              updatedAt: '',
            },
          ]
        : [];

    void Promise.all([
      listActiveLocations(),
      listCompanies({ active: true }),
      listUsers()
        .then((users) => ({ users, restricted: false }))
        .catch(() => ({ users: fallbackSeller, restricted: true })),
      fetchSalesConfigSafe(),
    ])
      .then(([locs, comps, sellersResult, cfg]) => {
        if (!active) return;
        setLocations(locs.filter((loc) => loc.active));
        setCompanies(comps.filter((comp) => comp.active));
        const activeSellers = sellersResult.users.filter(
          (u) => u.active && ELIGIBLE_SELLER_ROLES.has(u.role),
        );
        setSellers(activeSellers.length ? activeSellers : fallbackSeller);
        setSellersRestricted(sellersResult.restricted);
        setStrictSingleCompany(Boolean(cfg.strictSingleCompany));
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

  return {
    locations,
    companies,
    sellers,
    sellersRestricted,
    strictSingleCompany,
    loading,
    error,
  };
}

export function useSaleSerialLookup() {
  const request = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => request.current?.abort(), []);

  async function find(
    code: string,
    existingIds: string[],
    fallbackCatalogName?: string,
  ): Promise<HardwareItem | null> {
    if (!code.trim()) return null;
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

export function useCatalogQuantityStocks(catalogId: string) {
  const [state, setState] = useState<{
    key: string;
    rows: QuantityStock[] | null;
    error: string;
  }>({
    key: '',
    rows: null,
    error: '',
  });

  useEffect(() => {
    if (!catalogId) return;
    const controller = new AbortController();
    void listQuantityStock({ catalogItemId: catalogId, page: 1, limit: 100 }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const rows = result.items.filter(
          (item) =>
            item.catalogId === catalogId &&
            Boolean(item.locationId) &&
            Boolean(item.companyId) &&
            item.quantity > 0,
        );
        setState({ key: catalogId, rows, error: '' });
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setState({ key: catalogId, rows: null, error: asAppError(cause).message });
        }
      });
    return () => controller.abort();
  }, [catalogId]);

  const active = Boolean(catalogId);
  return {
    rows: active && state.key === catalogId ? state.rows : null,
    error: active && state.key === catalogId ? state.error : '',
  };
}

export function useSourceCompanyStocks(locationId: string, catalogId: string) {
  const [state, setState] = useState<{
    key: string;
    rows: QuantityStock[] | null;
    error: string;
  }>({
    key: '',
    rows: null,
    error: '',
  });
  const key = `${locationId}/${catalogId}`;

  useEffect(() => {
    if (!locationId || !catalogId) return;
    const controller = new AbortController();
    void listQuantityStock(
      { locationId, catalogItemId: catalogId, page: 1, limit: 100 },
      controller.signal,
    )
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
