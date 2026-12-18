import { lazy } from 'react';
import { DeferredRoute } from './DeferredRoute';
import { Navigate, Route, Routes } from 'react-router-dom';
import { LoadingScreen } from '../components/feedback/LoadingScreen';
import { AppLayout } from '../components/layout/AppLayout';
import { LoginPage } from '../modules/foundation/auth/pages/LoginPage';
import { UnauthorizedPage } from '../modules/foundation/auth/pages/UnauthorizedPage';
const AuditLogsPage = lazy(() => import('../modules/foundation/audit-logs/pages/AuditLogsPage').then(module => ({ default: module.AuditLogsPage })));
const LocationsPage = lazy(() => import('../modules/foundation/locations/pages/LocationsPage').then(module => ({ default: module.LocationsPage })));
const ProfilePage = lazy(() => import('../modules/foundation/users/pages/ProfilePage').then(module => ({ default: module.ProfilePage })));
const UsersPage = lazy(() => import('../modules/foundation/users/pages/UsersPage').then(module => ({ default: module.UsersPage })));
const InventoryPage = lazy(() => import('../modules/inventory/pages/InventoryPage').then(module => ({ default: module.InventoryPage })));
const MerchandiseInboundPage = lazy(() => import('../modules/inventory/pages/MerchandiseInboundPage').then(module => ({ default: module.MerchandiseInboundPage })));
const InventoryLabelsPage = lazy(() => import('../modules/inventory/pages/InventoryLabelsPage').then(module => ({ default: module.InventoryLabelsPage })));
const QuantityAdjustmentPage = lazy(() => import('../modules/inventory/pages/QuantityAdjustmentPage').then(module => ({ default: module.QuantityAdjustmentPage })));
const QuantityStockPage = lazy(() => import('../modules/inventory/pages/QuantityStockPage').then(module => ({ default: module.QuantityStockPage })));
import { InventoryLayout } from '../modules/inventory/components/InventoryLayout';
const CategoriesPage = lazy(() => import('../modules/inventory/pages/CategoriesPage').then(module => ({ default: module.CategoriesPage })));
const CompaniesPage = lazy(() => import('../modules/foundation/companies/pages/CompaniesPage').then(module => ({ default: module.CompaniesPage })));
import { useAuthStore } from '../stores/authStore';
import { ProtectedRoute } from './ProtectedRoute';
import { RoleGuard } from './RoleGuard';
import { ROUTES } from './routes';
const TransferHistoryPage = lazy(() => import('../modules/logistics/pages/TransferHistoryPage').then(module => ({ default: module.TransferHistoryPage })));
const TransferDetailPage = lazy(() => import('../modules/logistics/pages/TransferDetailPage').then(module => ({ default: module.TransferDetailPage })));
const TransferCreatePage = lazy(() => import('../modules/logistics/pages/TransferCreatePage').then(module => ({ default: module.TransferCreatePage })));
import { TRANSFER_EXECUTOR_ROLES } from '../modules/logistics/permissions';
const SaleCreatePage = lazy(() => import('../modules/sales/pages/SaleCreatePage').then(module => ({ default: module.SaleCreatePage })));
const GiftKitsPage = lazy(() => import('../modules/sales/pages/GiftKitsPage').then(module => ({ default: module.GiftKitsPage })));
const SalesHistoryPage = lazy(() => import('../modules/sales/pages/SalesHistoryPage').then(module => ({ default: module.SalesHistoryPage })));
const SaleDetailPage = lazy(() => import('../modules/sales/pages/SaleDetailPage').then(module => ({ default: module.SaleDetailPage })));
const ThirdPartyPassesPage = lazy(() => import('../modules/sales/pages/ThirdPartyPassesPage').then(module => ({ default: module.ThirdPartyPassesPage })));
const WarrantiesPage = lazy(() => import('../modules/sales/pages/WarrantiesPage').then(module => ({ default: module.WarrantiesPage })));
const WarrantyDocumentPage = lazy(() => import('../modules/sales/pages/WarrantyDocumentPage').then(module => ({ default: module.WarrantyDocumentPage })));
const CreditNoteDetailPage = lazy(() => import('../modules/sales/pages/CreditNoteDetailPage').then(module => ({ default: module.CreditNoteDetailPage })));
import { SALES_MANAGEMENT_ROLES, SALES_REGISTER_ROLES } from '../modules/sales/permissions';

/**
 * Public route for guests: shows the loading screen while the session is
 * being restored, redirects already-authenticated users to /locations, and
 * otherwise renders the public page.
 */
function PublicOnlyRoute() {
  const status = useAuthStore((state) => state.status);

  if (status === 'initializing') {
    return <LoadingScreen />;
  }

  if (status === 'authenticated') {
    return <Navigate to={ROUTES.locations} replace />;
  }

  return <LoginPage />;
}

/**
 * Wildcard fallback: sends authenticated users to the operative route and
 * unauthenticated users to the login page.
 */
function WildcardRedirect() {
  const status = useAuthStore((state) => state.status);

  if (status === 'initializing') {
    return <LoadingScreen />;
  }

  return <Navigate to={status === 'authenticated' ? ROUTES.locations : ROUTES.login} replace />;
}

/**
 * Centralized route configuration for the application.
 *
 * - Public routes: /login.
 * - Protected routes (session required): rendered inside AppLayout.
 * - ADMIN-only routes: wrapped with RoleGuard.
 */
export function AppRouter() {
  return (
    <Routes>
      <Route path={ROUTES.login} element={<PublicOnlyRoute />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path={ROUTES.inventory} element={<InventoryLayout />}>
            <Route index element={<Navigate to={ROUTES.inventoryCatalog} replace />} />
            <Route path="stock" element={<DeferredRoute><QuantityStockPage /></DeferredRoute>} />
            <Route
              path="inbound"
              element={
                <RoleGuard allowedRoles={['ADMIN', 'ENCARGADO_ALMACEN']}>
                  <DeferredRoute><MerchandiseInboundPage /></DeferredRoute>
                </RoleGuard>
              }
            />
            <Route path="components" element={<DeferredRoute><InventoryPage allowManagement /></DeferredRoute>} />
            <Route path="adjustments" element={<RoleGuard allowedRoles={['ADMIN', 'ENCARGADO_ALMACEN']}><DeferredRoute><QuantityAdjustmentPage /></DeferredRoute></RoleGuard>} />
            <Route path="labels" element={<DeferredRoute><InventoryLabelsPage /></DeferredRoute>} />
            <Route path="catalog" element={<DeferredRoute><InventoryPage /></DeferredRoute>} />
            <Route path="categories" element={<DeferredRoute><CategoriesPage /></DeferredRoute>} />
            <Route path="companies" element={<DeferredRoute><CompaniesPage /></DeferredRoute>} />
          </Route>
          <Route path={ROUTES.logistics} element={<DeferredRoute><TransferHistoryPage /></DeferredRoute>} />
          <Route path={ROUTES.logisticsNew} element={<RoleGuard allowedRoles={TRANSFER_EXECUTOR_ROLES}><DeferredRoute><TransferCreatePage /></DeferredRoute></RoleGuard>} />
          <Route path={`${ROUTES.logistics}/:id`} element={<DeferredRoute><TransferDetailPage /></DeferredRoute>} />
          <Route path={ROUTES.sales} element={<DeferredRoute><SalesHistoryPage /></DeferredRoute>} />
          <Route path={ROUTES.salesNew} element={<RoleGuard allowedRoles={SALES_REGISTER_ROLES}><DeferredRoute><SaleCreatePage /></DeferredRoute></RoleGuard>} />
          <Route path={ROUTES.salesKits} element={<RoleGuard allowedRoles={SALES_MANAGEMENT_ROLES}><DeferredRoute><GiftKitsPage /></DeferredRoute></RoleGuard>} />
          <Route path={ROUTES.salesPasses} element={<RoleGuard allowedRoles={SALES_MANAGEMENT_ROLES}><DeferredRoute><ThirdPartyPassesPage /></DeferredRoute></RoleGuard>} />
          <Route path={ROUTES.salesWarranties} element={<DeferredRoute><WarrantiesPage /></DeferredRoute>} />
          <Route path={`${ROUTES.salesWarranties}/:id/act`} element={<DeferredRoute><WarrantyDocumentPage /></DeferredRoute>} />
          <Route path={`${ROUTES.salesCreditNotes}/:id`} element={<DeferredRoute><CreditNoteDetailPage /></DeferredRoute>} />
          <Route path={`${ROUTES.sales}/:id`} element={<DeferredRoute><SaleDetailPage /></DeferredRoute>} />
          <Route path={ROUTES.profile} element={<DeferredRoute><ProfilePage /></DeferredRoute>} />
          <Route path={ROUTES.locations} element={<DeferredRoute><LocationsPage /></DeferredRoute>} />
          <Route path={ROUTES.unauthorized} element={<UnauthorizedPage />} />
          <Route
            path={ROUTES.users}
            element={
              <RoleGuard allowedRoles={['ADMIN']}>
                <DeferredRoute><UsersPage /></DeferredRoute>
              </RoleGuard>
            }
          />
          <Route
            path={ROUTES.auditLogs}
            element={
              <RoleGuard allowedRoles={['ADMIN']}>
                <DeferredRoute><AuditLogsPage /></DeferredRoute>
              </RoleGuard>
            }
          />
        </Route>
      </Route>

      <Route path="*" element={<WildcardRedirect />} />
    </Routes>
  );
}
