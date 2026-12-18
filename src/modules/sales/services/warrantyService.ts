import { apiClient } from '../../../services/api/axiosInstance';
import type {
  CreateWarrantyInput,
  CreditNoteQuery,
  CreditNoteReceipt,
  CreditNoteSummary,
  PaginatedResult,
  PendingWarrantyItem,
  PendingWarrantyItemsQuery,
  ResolvedWarrantyItemResult,
  ResolveWarrantyItemInput,
  WarrantyActResponse,
  WarrantyQuery,
  WarrantyRecord,
} from '../models';

/** POST /sales/warranties (ADMIN, ENCARGADO_ALMACEN). */
export async function createWarranty(input: CreateWarrantyInput): Promise<WarrantyRecord> {
  const { data } = await apiClient.post<WarrantyRecord>('/sales/warranties', input, { timeout: 30_000 });
  return data;
}

/** GET /sales/warranties: paginated warranty history. */
export async function listWarranties(
  query: WarrantyQuery = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<WarrantyRecord>> {
  const { data } = await apiClient.get<PaginatedResult<WarrantyRecord>>('/sales/warranties', {
    params: query,
    signal,
    timeout: 15_000,
  });
  return data;
}

/** GET /sales/warranties/:id/act: printable warranty act payload. */
export async function getWarrantyAct(
  warrantyId: string,
  signal?: AbortSignal,
): Promise<WarrantyActResponse> {
  const { data } = await apiClient.get<WarrantyActResponse>(
    `/sales/warranties/${encodeURIComponent(warrantyId)}/act`,
    { signal, timeout: 15_000 },
  );
  return data;
}

/** GET /sales/warranties/pending-items: unified warranty queue (warranty returns + direct inventory). */
export async function listPendingWarrantyItems(
  query: PendingWarrantyItemsQuery = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<PendingWarrantyItem>> {
  const { data } = await apiClient.get<PaginatedResult<PendingWarrantyItem>>(
    '/sales/warranties/pending-items',
    {
      params: query,
      signal,
      timeout: 15_000,
    },
  );
  return data;
}

/** PATCH /sales/warranties/pending-items/:warrantyReturnItemId/resolve (ADMIN, ENCARGADO_ALMACEN). */
export async function resolvePendingWarrantyItem(
  warrantyReturnItemId: string,
  payload: ResolveWarrantyItemInput,
): Promise<ResolvedWarrantyItemResult> {
  const { data } = await apiClient.patch<ResolvedWarrantyItemResult>(
    `/sales/warranties/pending-items/${encodeURIComponent(warrantyReturnItemId)}/resolve`,
    payload,
  );
  return data;
}

/** PATCH /sales/warranties/direct-items/:hardwareItemId/resolve (ADMIN, ENCARGADO_ALMACEN). */
export async function resolveDirectWarrantyItem(
  hardwareItemId: string,
  payload: ResolveWarrantyItemInput,
): Promise<ResolvedWarrantyItemResult> {
  const { data } = await apiClient.patch<ResolvedWarrantyItemResult>(
    `/sales/warranties/direct-items/${encodeURIComponent(hardwareItemId)}/resolve`,
    payload,
  );
  return data;
}

/** GET /sales/credit-notes: paginated electronic credit notes. */
export async function listCreditNotes(
  query: CreditNoteQuery = {},
  signal?: AbortSignal,
): Promise<PaginatedResult<CreditNoteSummary>> {
  const { data } = await apiClient.get<PaginatedResult<CreditNoteSummary>>(
    '/sales/credit-notes',
    {
      params: query,
      signal,
      timeout: 15_000,
    },
  );
  return data;
}

/** GET /sales/credit-notes/:id/receipt: thermal receipt payload for electronic credit note. */
export async function getCreditNoteReceipt(
  creditNoteId: string,
  signal?: AbortSignal,
): Promise<CreditNoteReceipt> {
  const { data } = await apiClient.get<CreditNoteReceipt>(
    `/sales/credit-notes/${encodeURIComponent(creditNoteId)}/receipt`,
    { signal, timeout: 15_000 },
  );
  return data;
}
