import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../../../stores/authStore';
import { CompaniesPage } from './CompaniesPage';
import * as service from '../services/companyService';

vi.mock('../services/companyService', () => ({ listCompanies: vi.fn(), createCompany: vi.fn(), updateCompany: vi.fn() }));

const session = { id: 'admin-1', email: 'admin@mundoportatil.pe', name: 'Admin', role: 'ADMIN' as const, active: true };
const company = {
  id: 'company-1', name: 'Importadora Tacna Tech S.A.C.', ruc: '20601234567', address: 'Av. Bolognesi 123, Tacna',
  active: true, createdAt: '2026-11-25T10:00:00.000Z', updatedAt: '2026-11-25T10:00:00.000Z',
};

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ status: 'authenticated', user: session });
  vi.mocked(service.listCompanies).mockResolvedValue([company]);
});

afterEach(() => act(() => useAuthStore.setState({ status: 'unauthenticated', user: null })));

describe('CompaniesPage', () => {
  it.each(['ADMIN', 'ENCARGADO_ALMACEN', 'VENDEDOR', 'TECNICO'] as const)('lets %s read and limits mutations to inventory managers', async (role) => {
    useAuthStore.setState({ status: 'authenticated', user: { ...session, role } });
    render(<CompaniesPage />);

    expect(await screen.findByText(company.name)).toBeInTheDocument();
    expect(screen.getByText(company.ruc)).toBeInTheDocument();
    expect(screen.getByText(company.address)).toBeInTheDocument();
    if (role === 'ADMIN' || role === 'ENCARGADO_ALMACEN') {
      expect(screen.getByRole('button', { name: 'Registrar empresa de facturación' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument();
    } else {
      expect(screen.queryByRole('button', { name: 'Registrar empresa de facturación' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    }
  });

  it('shows loading, empty, error and retry states', async () => {
    vi.mocked(service.listCompanies).mockReturnValueOnce(new Promise(() => {}));
    const pending = render(<CompaniesPage />);
    expect(screen.getByText('Cargando empresas de facturación...')).toBeInTheDocument();
    pending.unmount();

    vi.mocked(service.listCompanies).mockRejectedValueOnce({ kind: 'network', message: 'Sin conexión' }).mockResolvedValueOnce([]);
    render(<CompaniesPage />);
    expect(await screen.findByText('Sin conexión')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('No hay empresas de facturación disponibles.')).toBeInTheDocument();
  });

  it('filters by active status and submits server search without inventing query fields', async () => {
    const user = userEvent.setup(); render(<CompaniesPage />);
    await screen.findByText(company.name);
    await user.selectOptions(screen.getByLabelText('Estado de empresas de facturación'), 'inactive');
    await waitFor(() => expect(service.listCompanies).toHaveBeenLastCalledWith({ active: false }, expect.any(AbortSignal)));

    await user.type(screen.getByLabelText('Buscar por razón social o RUC'), ' 20601234567 ');
    await user.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(service.listCompanies).toHaveBeenLastCalledWith({ active: false, search: '20601234567' }, expect.any(AbortSignal)));
  });

  it('validates required fields and creates an active company using only contract fields', async () => {
    vi.mocked(service.createCompany).mockResolvedValue(company);
    const user = userEvent.setup(); render(<CompaniesPage />);
    await screen.findByText(company.name);
    await user.click(screen.getByRole('button', { name: 'Registrar empresa de facturación' }));
    await user.click(screen.getByRole('button', { name: 'Crear empresa de facturación' }));
    expect(screen.getByText('El nombre es obligatorio.')).toBeInTheDocument();
    expect(screen.getByText('El RUC debe tener exactamente 11 dígitos numéricos.')).toBeInTheDocument();
    expect(screen.getByText('La dirección fiscal es obligatoria.')).toBeInTheDocument();
    expect(service.createCompany).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Razón social o nombre comercial'), company.name);
    await user.type(screen.getByLabelText('RUC'), company.ruc);
    await user.type(screen.getByLabelText('Dirección fiscal'), company.address);
    await user.click(screen.getByRole('button', { name: 'Crear empresa de facturación' }));
    expect(await screen.findByText('Empresa de facturación creada correctamente.')).toBeInTheDocument();
    expect(service.createCompany).toHaveBeenCalledWith({ name: company.name, ruc: company.ruc, address: company.address });
    expect(service.listCompanies).toHaveBeenCalledTimes(2);
  });

  it('sends a partial update to edit data and deactivate the company', async () => {
    vi.mocked(service.updateCompany).mockResolvedValue({ ...company, name: 'Tacna Importaciones', active: false });
    const user = userEvent.setup(); render(<CompaniesPage />);
    await user.click(await screen.findByRole('button', { name: 'Editar' }));
    await user.clear(screen.getByLabelText('Razón social o nombre comercial'));
    await user.type(screen.getByLabelText('Razón social o nombre comercial'), 'Tacna Importaciones');
    await user.selectOptions(screen.getByLabelText('Estado de la empresa'), 'false');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Empresa de facturación desactivada correctamente.')).toBeInTheDocument();
    expect(service.updateCompany).toHaveBeenCalledWith(company.id, { name: 'Tacna Importaciones', active: false });
    expect(service.listCompanies).toHaveBeenCalledTimes(2);
  });

  it('preserves form values and shows duplicate RUC errors returned by the API', async () => {
    vi.mocked(service.createCompany).mockRejectedValue({ kind: 'validation', status: 409, message: 'Ya existe una empresa con ese RUC.' });
    const user = userEvent.setup(); render(<CompaniesPage />);
    await screen.findByText(company.name);
    await user.click(screen.getByRole('button', { name: 'Registrar empresa de facturación' }));
    await user.type(screen.getByLabelText('Razón social o nombre comercial'), 'Otra empresa');
    await user.type(screen.getByLabelText('RUC'), company.ruc);
    await user.type(screen.getByLabelText('Dirección fiscal'), 'Av. Grau 10');
    await user.click(screen.getByRole('button', { name: 'Crear empresa de facturación' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe una empresa con ese RUC.');
    expect(screen.getByLabelText('Razón social o nombre comercial')).toHaveValue('Otra empresa');
  });

  it('ignores stale list responses after changing filters', async () => {
    let finish!: (value: typeof company[]) => void;
    vi.mocked(service.listCompanies).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce([]);
    render(<CompaniesPage />);
    await userEvent.selectOptions(screen.getByLabelText('Estado de empresas de facturación'), 'inactive');
    expect(await screen.findByText('No se encontraron empresas de facturación con estos filtros.')).toBeInTheDocument();
    await act(async () => finish([company]));
    expect(screen.queryByText(company.name)).not.toBeInTheDocument();
  });

  it('creates and edits optional phone and receiptTerms for thermal receipts', async () => {
    vi.mocked(service.createCompany).mockResolvedValue({ ...company, phone: '952111222', receiptTerms: 'Garantía 12 meses' });
    const user = userEvent.setup();
    render(<CompaniesPage />);
    await screen.findByText(company.name);
    await user.click(screen.getByRole('button', { name: 'Registrar empresa de facturación' }));
    await user.type(screen.getByLabelText('Razón social o nombre comercial'), company.name);
    await user.type(screen.getByLabelText('RUC'), company.ruc);
    await user.type(screen.getByLabelText('Dirección fiscal'), company.address);
    await user.type(screen.getByLabelText('Teléfono / WhatsApp (opcional)'), '952111222');
    await user.type(screen.getByLabelText('Términos de garantía en ticket (opcional)'), 'Garantía 12 meses');
    await user.click(screen.getByRole('button', { name: 'Crear empresa de facturación' }));

    expect(service.createCompany).toHaveBeenCalledWith({
      name: company.name,
      ruc: company.ruc,
      address: company.address,
      phone: '952111222',
      receiptTerms: 'Garantía 12 meses',
    });
  });
});
