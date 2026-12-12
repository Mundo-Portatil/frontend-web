import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../../../../services/api/axiosInstance';
import { createCompany, listCompanies, updateCompany } from './companyService';

vi.mock('../../../../services/api/axiosInstance', () => ({
  apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

describe('companyService', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists companies with the documented active and search filters', async () => {
    const companies = [{ id: 'company-1' }];
    const signal = new AbortController().signal;
    vi.mocked(apiClient.get).mockResolvedValue({ data: companies });

    expect(await listCompanies({ active: false, search: '20601234567' }, signal)).toEqual(companies);
    expect(apiClient.get).toHaveBeenCalledWith('/companies', {
      params: { active: false, search: '20601234567' }, signal,
    });
  });

  it('creates and partially updates companies using the documented routes', async () => {
    const company = { id: 'company-1', name: 'Importadora', ruc: '20601234567', address: 'Tacna', active: true };
    vi.mocked(apiClient.post).mockResolvedValue({ data: company });
    vi.mocked(apiClient.patch).mockResolvedValue({ data: { ...company, active: false } });

    expect(await createCompany({ name: company.name, ruc: company.ruc, address: company.address })).toEqual(company);
    expect(apiClient.post).toHaveBeenCalledWith('/companies', {
      name: company.name, ruc: company.ruc, address: company.address,
    });
    expect(await updateCompany('company/1', { active: false })).toMatchObject({ active: false });
    expect(apiClient.patch).toHaveBeenCalledWith('/companies/company%2F1', { active: false });
  });

  it('propagates normalized API errors', async () => {
    const error = { kind: 'validation', status: 409, message: 'RUC ya registrado.' };
    vi.mocked(apiClient.post).mockRejectedValue(error);
    await expect(createCompany({ name: 'Importadora', ruc: '20601234567', address: 'Tacna' })).rejects.toEqual(error);
  });
});
