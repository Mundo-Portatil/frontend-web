import type { Role } from '../foundation/auth/models';

export const SALES_VIEW_ROLES: Role[] = ['ADMIN', 'ENCARGADO_ALMACEN', 'VENDEDOR', 'TECNICO'];
export const SALES_REGISTER_ROLES: Role[] = ['ENCARGADO_ALMACEN'];
export const SALES_MANAGEMENT_ROLES: Role[] = ['ADMIN', 'ENCARGADO_ALMACEN'];

/**
 * Only ENCARGADO_ALMACEN is permitted by product rules to register new sales
 * and emit receipts in the POS UI.
 */
export const canRegisterSale = (role?: Role) => role === 'ENCARGADO_ALMACEN';
export const canManagePasses = (role?: Role) => Boolean(role && SALES_MANAGEMENT_ROLES.includes(role));
export const canManageWarranties = (role?: Role) => Boolean(role && SALES_MANAGEMENT_ROLES.includes(role));
export const canViewSales = (role?: Role) => Boolean(role && SALES_VIEW_ROLES.includes(role));
