import { apiClient } from '../../../../services/api/axiosInstance';
import type { AuditLogFilters, AuditLogPage } from '../models';

/** GET /audit-logs (ADMIN, read-only). */
export async function listAuditLogs(filters: AuditLogFilters = {}, signal?: AbortSignal): Promise<AuditLogPage> {
  const params = {
    ...(filters.module?.trim() ? { module: filters.module.trim() } : {}),
    ...(filters.userId?.trim() ? { userId: filters.userId.trim() } : {}),
    ...(filters.startDate?.trim() ? { startDate: filters.startDate.trim() } : {}),
    ...(filters.endDate?.trim() ? { endDate: filters.endDate.trim() } : {}),
    ...(filters.excludeAction?.trim() ? { excludeAction: filters.excludeAction.trim() } : {}),
    page: Math.max(1, filters.page ?? 1),
    limit: Math.min(100, Math.max(1, filters.limit ?? 20)),
  };
  const { data } = await apiClient.get<AuditLogPage>('/audit-logs', { params, ...(signal ? { signal } : {}) });
  return data;
}
