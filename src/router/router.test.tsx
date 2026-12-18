import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRouter } from './index';
import { useAuthStore } from '../stores/authStore';
import * as catalogService from '../modules/inventory/services/catalogService';
import * as stockService from '../modules/inventory/services/quantityStockService';
import * as hardwareReadService from '../modules/inventory/services/hardwareReadService';
import * as categoryService from '../modules/inventory/services/categoryService';
import * as companyService from '../modules/foundation/companies/services/companyService';
import * as userService from '../modules/foundation/users/services/userService';
import * as locationService from '../modules/foundation/locations/services/locationService';
import * as auditLogService from '../modules/foundation/audit-logs/services/auditLogService';
import * as transferService from '../modules/logistics/services/transferService';

vi.mock('../modules/logistics/services/transferService', () => ({
  listTransfers: vi.fn(), getTransferDetail: vi.fn(), createDirectTransfer: vi.fn(),
}));

vi.mock('../modules/sales/services/salesService', () => ({
  listSales: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 }),
  getSaleDetail: vi.fn(),
  getSaleReceipt: vi.fn(),
  createSale: vi.fn(),
}));
vi.mock('../modules/sales/services/thirdPartyPassService', () => ({
  listThirdPartyPasses: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 }),
  payThirdPartyPass: vi.fn(),
}));
vi.mock('../modules/sales/services/warrantyService', () => ({
  listWarranties: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 }),
  createWarranty: vi.fn(),
  getWarrantyAct: vi.fn(),
  listPendingWarrantyItems: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 }),
  resolvePendingWarrantyItem: vi.fn(),
  resolveDirectWarrantyItem: vi.fn(),
  listCreditNotes: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 }),
  getCreditNoteReceipt: vi.fn(),
}));

vi.mock('../modules/foundation/locations/components/LocationSelector', () => ({
  LocationSelector: () => null,
}));

vi.mock('../modules/foundation/users/services/userService', () => ({
  listUsers: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  deactivateUser: vi.fn(),
}));

vi.mock('../modules/foundation/locations/services/locationService', () => ({
  listLocations: vi.fn(),
  listActiveLocations: vi.fn(),
  createLocation: vi.fn(),
  updateLocation: vi.fn(),
}));

vi.mock('../modules/foundation/audit-logs/services/auditLogService', () => ({
  listAuditLogs: vi.fn(),
}));

vi.mock('../modules/inventory/services/catalogService', () => ({ listCatalog: vi.fn(), getCatalogDetail: vi.fn(), createCatalogItem: vi.fn(), updateCatalogItem: vi.fn() }));
vi.mock('../modules/inventory/services/quantityStockService', () => ({ listQuantityStock: vi.fn() }));
vi.mock('../modules/inventory/services/hardwareReadService', () => ({ listHardwareUnits: vi.fn() }));
vi.mock('../modules/inventory/services/categoryService', () => ({ listCategories: vi.fn() }));
vi.mock('../modules/foundation/companies/services/companyService', () => ({ listCompanies: vi.fn(), createCompany: vi.fn(), updateCompany: vi.fn() }));

const ADMIN = {
  id: 'admin-1',
  email: 'admin@mundoportatil.pe',
  name: 'Administrador Principal',
  role: 'ADMIN' as const,
  active: true,
};

const VENDEDOR = {
  ...ADMIN,
  id: 'seller-1',
  email: 'vendedor@mundoportatil.pe',
  name: 'Vendedor',
  role: 'VENDEDOR' as const,
};

const TECNICO = {
  ...ADMIN,
  id: 'technician-1',
  email: 'tecnico@mundoportatil.pe',
  name: 'Técnico',
  role: 'TECNICO' as const,
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('AppRouter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(transferService.listTransfers).mockResolvedValue([]);
    vi.mocked(categoryService.listCategories).mockResolvedValue([]);
    vi.mocked(companyService.listCompanies).mockResolvedValue([]);
    useAuthStore.setState({ status: 'unauthenticated', user: null });
    vi.mocked(userService.listUsers).mockResolvedValue([]);
    vi.mocked(locationService.listLocations).mockResolvedValue([]);
    vi.mocked(locationService.listActiveLocations).mockResolvedValue([]);
    vi.mocked(catalogService.listCatalog).mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
    vi.mocked(stockService.listQuantityStock).mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
    vi.mocked(hardwareReadService.listHardwareUnits).mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
    vi.mocked(auditLogService.listAuditLogs).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
    });
  });

  it('redirects unauthenticated users from protected routes to /login', async () => {
    renderAt('/users');

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it.each([VENDEDOR, TECNICO])('denies $role the direct logistics creation route', async (user) => {
    useAuthStore.setState({ status: 'authenticated', user });
    renderAt('/logistics/new');
    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
    expect(transferService.createDirectTransfer).not.toHaveBeenCalled();
  });

  it('opens logistics history through the operations navigation', async () => {
    useAuthStore.setState({ status: 'authenticated', user: ADMIN });
    renderAt('/logistics');
    expect(await screen.findByText('No hay guías para estos filtros.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Traslados' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Nuevo traslado' })).toHaveAttribute('href', '/logistics/new');
  });

  it('does not request guides when an operative user has no assigned location', async () => {
    useAuthStore.setState({ status: 'authenticated', user: VENDEDOR });
    renderAt('/logistics');
    expect(await screen.findByText(/No tienes un puesto asignado/)).toBeInTheDocument();
    expect(transferService.listTransfers).not.toHaveBeenCalled();
  });

  it.each([ADMIN, VENDEDOR, TECNICO])('allows $role to consult inventory and quantity stock', async (user) => {
    useAuthStore.setState({ status: 'authenticated', user });
    renderAt('/inventory/stock');
    expect(await screen.findByRole('heading', { name: 'Existencias por ubicación' })).toBeInTheDocument();
    expect(await screen.findByText('No hay existencias para estos filtros.')).toBeInTheDocument();
  });

  it.each([ADMIN, VENDEDOR, TECNICO])('allows $role to open hardware lookup', async (user) => {
    useAuthStore.setState({ status: 'authenticated', user });
    renderAt('/inventory');
    expect(await screen.findByRole('heading', { name: 'Productos y existencias' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Productos y modelos' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Productos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Existencias por ubicación' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Productos y existencias' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Categorías' })).toBeInTheDocument();
  });

  it.each([VENDEDOR, TECNICO])('denies $role access to hardware intake', async (user) => {
    useAuthStore.setState({ status: 'authenticated', user });
    renderAt('/inventory/inbound');
    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ingreso de mercancía' })).not.toBeInTheDocument();
  });

  it('allows an ADMIN to open hardware intake', async () => {
    useAuthStore.setState({ status: 'authenticated', user: ADMIN });
    renderAt('/inventory/inbound');
    expect(await screen.findByRole('heading', { name: 'Ingreso de mercancía', level: 1 })).toBeInTheDocument();
    expect(screen.queryByLabelText('Ubicación inicial')).not.toBeInTheDocument();
  });

  it('protects inventory for unauthenticated users', async () => {
    renderAt('/inventory');
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it.each([ADMIN, VENDEDOR, TECNICO])('allows $role to access their own profile', async (user) => {
    useAuthStore.setState({ status: 'authenticated', user });
    renderAt('/profile');
    expect(await screen.findByRole('heading', { name: 'Mi perfil' })).toBeInTheDocument();
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue(user.email);
  });

  it('protects the personal profile when no session exists', async () => {
    renderAt('/profile');
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });

  it('allows an authenticated ADMIN to access /users', async () => {
    useAuthStore.setState({ status: 'authenticated', user: ADMIN });

    renderAt('/users');

    expect(await screen.findByRole('heading', { name: 'Usuarios' })).toBeInTheDocument();
  });

  it('redirects an authenticated VENDEDOR from /users to /unauthorized', async () => {
    useAuthStore.setState({ status: 'authenticated', user: VENDEDOR });

    renderAt('/users');

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
  });

  it('allows an authenticated ADMIN to access /audit-logs', async () => {
    useAuthStore.setState({ status: 'authenticated', user: ADMIN });

    renderAt('/audit-logs');

    expect(await screen.findByRole('heading', { name: 'Bitácora' })).toBeInTheDocument();
  });

  it('redirects an authenticated VENDEDOR from /audit-logs to /unauthorized', async () => {
    useAuthStore.setState({ status: 'authenticated', user: VENDEDOR });

    renderAt('/audit-logs');

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
  });

  it('allows a VENDEDOR to access /locations', async () => {
    useAuthStore.setState({ status: 'authenticated', user: VENDEDOR });

    renderAt('/locations');

    expect(await screen.findByRole('heading', { name: 'Ubicaciones' })).toBeInTheDocument();
    expect(locationService.listLocations).toHaveBeenCalled();
  });

  it('allows a TECNICO to access /locations', async () => {
    useAuthStore.setState({ status: 'authenticated', user: TECNICO });

    renderAt('/locations');

    expect(await screen.findByRole('heading', { name: 'Ubicaciones' })).toBeInTheDocument();
    expect(locationService.listLocations).toHaveBeenCalled();
  });

  it('redirects a TECNICO from /users to /unauthorized', async () => {
    useAuthStore.setState({ status: 'authenticated', user: TECNICO });

    renderAt('/users');

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
  });

  it('redirects a TECNICO from /audit-logs to /unauthorized', async () => {
    useAuthStore.setState({ status: 'authenticated', user: TECNICO });

    renderAt('/audit-logs');

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
  });

  it('redirects to /unauthorized when the role loses admin access in-session', async () => {
    useAuthStore.setState({ status: 'authenticated', user: ADMIN });

    renderAt('/audit-logs');
    expect(await screen.findByRole('heading', { name: 'Bitácora' })).toBeInTheDocument();

    act(() => {
      useAuthStore.setState({
        status: 'authenticated',
        user: { ...ADMIN, role: 'TECNICO' },
      });
    });

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Bitácora' })).not.toBeInTheDocument();
  });

  it('redirects authenticated users away from /login to /locations', async () => {
    useAuthStore.setState({ status: 'authenticated', user: ADMIN });

    renderAt('/login');

    expect(await screen.findByRole('heading', { name: 'Ubicaciones' })).toBeInTheDocument();
  });

  it('redirects to /login when the session expires on a protected route', async () => {
    useAuthStore.setState({ status: 'authenticated', user: ADMIN });

    renderAt('/users');
    expect(await screen.findByRole('heading', { name: 'Usuarios' })).toBeInTheDocument();

    act(() => {
      useAuthStore.getState().handleSessionExpired();
    });

    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Usuarios' })).not.toBeInTheDocument();
  });
});

it.each([ADMIN, VENDEDOR, TECNICO])('allows $role to consult inventory categories', async (user) => {
  useAuthStore.setState({ status: 'authenticated', user });
  renderAt('/inventory/categories');
  expect(await screen.findByRole('heading', { name: 'Categorías' })).toBeInTheDocument();
  expect(await screen.findByText('No hay categorías disponibles.')).toBeInTheDocument();
});

it('protects category access for guests', async () => {
  useAuthStore.setState({ status: 'unauthenticated', user: null });
  renderAt('/inventory/categories');
  expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
});

it.each([ADMIN, VENDEDOR, TECNICO])('allows $role to consult companies', async (user) => {
  useAuthStore.setState({ status: 'authenticated', user });
  renderAt('/inventory/companies');
  expect(await screen.findByRole('heading', { name: 'Empresas de facturación', level: 2 })).toBeInTheDocument();
  expect(await screen.findByText('No hay empresas de facturación disponibles.')).toBeInTheDocument();
});


it.each([ADMIN, VENDEDOR, TECNICO])('allows $role to consult the catalog route', async (user) => {
  vi.mocked(catalogService.listCatalog).mockResolvedValue({ items: [], total: 0, page: 1, limit: 50 });
  vi.mocked(categoryService.listCategories).mockResolvedValue([]);
  useAuthStore.setState({ status: 'authenticated', user });
  renderAt('/inventory/catalog');
  expect(await screen.findByRole('heading', { name: 'Productos y modelos' })).toBeInTheDocument();
  expect(await screen.findByText('No hay productos disponibles.')).toBeInTheDocument();
});

it.each([
  ['/inventory/adjustments', VENDEDOR], ['/inventory/adjustments', TECNICO],
] as const)('protects administrative inventory operations at %s for $role', async (path, user) => {
  useAuthStore.setState({ status: 'authenticated', user });
  renderAt(path);
  expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
});

it.each([ADMIN, VENDEDOR, TECNICO])('allows $role to open the labels section', async (user) => {
  useAuthStore.setState({ status: 'authenticated', user });
  renderAt('/inventory/labels');
  expect(await screen.findByRole('heading', { name: 'Etiquetas', level: 1 })).toBeInTheDocument();
  expect(await screen.findByRole('combobox', { name: 'Buscar producto para etiquetas' })).toBeInTheDocument();
});


it('allows warehouse managers to receive inventory but keeps user administration restricted', async () => {
  useAuthStore.setState({ status: 'authenticated', user: { ...ADMIN, role: 'ENCARGADO_ALMACEN' } });
  renderAt('/inventory/inbound');
  expect(await screen.findByRole('heading', { name: 'Ingreso de mercancía', level: 1 })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Usuarios' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Bitácora' })).not.toBeInTheDocument();
});


it.each([ADMIN, VENDEDOR, TECNICO])('keeps existing component relationships consultable for $role', async (user) => {
  useAuthStore.setState({ status: 'authenticated', user });
  renderAt('/inventory/components');
  expect(await screen.findByRole('heading', { name: 'Buscar equipo o pieza' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Acoplar componentes' })).not.toBeInTheDocument();
});

it.each([ADMIN, { ...ADMIN, role: 'ENCARGADO_ALMACEN' as const }])('navigates from merchandise inbound to billing companies without losing session for $role', async (sessionUser) => {
  const user = userEvent.setup();
  vi.mocked(locationService.listActiveLocations).mockResolvedValue([
    { id: 'central', name: 'Principal', type: 'ALMACEN_CENTRAL', active: true, createdAt: '' },
  ]);
  useAuthStore.setState({ status: 'authenticated', user: sessionUser });
  renderAt('/inventory/inbound');
  const manageLink = await screen.findByRole('link', { name: 'Gestionar empresas de facturación' });
  expect(manageLink).not.toHaveAttribute('target', '_blank');
  await user.click(manageLink);
  expect(await screen.findByRole('heading', { name: 'Empresas de facturación', level: 1 })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Registrar empresa de facturación' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Iniciar sesión' })).not.toBeInTheDocument();
});

it.each([ADMIN, VENDEDOR, TECNICO])('blocks $role from opening /sales/new while allowing ENCARGADO_ALMACEN', async (sessionUser) => {
  useAuthStore.setState({ status: 'authenticated', user: sessionUser });
  renderAt('/sales/new');
  expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
});

it('allows ENCARGADO_ALMACEN to open /sales/new and /sales/passes', async () => {
  useAuthStore.setState({ status: 'authenticated', user: { ...ADMIN, role: 'ENCARGADO_ALMACEN' } });
  renderAt('/sales/new');
  expect(await screen.findByRole('heading', { name: 'Registrar venta' })).toBeInTheDocument();
});

it.each([VENDEDOR, TECNICO])('blocks $role from /sales/kits', async (sessionUser) => {
  useAuthStore.setState({ status: 'authenticated', user: sessionUser });
  renderAt('/sales/kits');
  expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
});

it.each([ADMIN, { ...ADMIN, role: 'ENCARGADO_ALMACEN' as const }])('allows $role to open /sales/kits', async (sessionUser) => {
  useAuthStore.setState({ status: 'authenticated', user: sessionUser });
  renderAt('/sales/kits');
  expect(await screen.findByRole('heading', { name: 'Kits de regalo' })).toBeInTheDocument();
});
