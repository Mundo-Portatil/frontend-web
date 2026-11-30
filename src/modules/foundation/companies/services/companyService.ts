import { apiClient } from '../../../../services/api/axiosInstance';
import type { Company, CompanyQuery, CreateCompanyInput, UpdateCompanyInput } from '../models';

/** GET /companies: optionally filter by active state and name/RUC search. */
export async function listCompanies(query: CompanyQuery = {}, signal?: AbortSignal): Promise<Company[]> {
  const { data } = await apiClient.get<Company[]>('/companies', { params: query, signal });
  return data;
}

/** POST /companies (ADMIN, ENCARGADO_ALMACEN). */
export async function createCompany(payload: CreateCompanyInput): Promise<Company> {
  const { data } = await apiClient.post<Company>('/companies', payload);
  return data;
}

/** PATCH /companies/:id (ADMIN, ENCARGADO_ALMACEN). */
export async function updateCompany(id: string, payload: UpdateCompanyInput): Promise<Company> {
  const { data } = await apiClient.patch<Company>(`/companies/${encodeURIComponent(id)}`, payload);
  return data;
}
