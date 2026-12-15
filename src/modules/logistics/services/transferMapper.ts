import type { Location } from '../../foundation/locations/models';
import type { TransferDraft } from '../draftModels';
import type { CreateDirectTransferInput, TransferDetail } from '../models';
import { toTransferInput } from '../validation';

/**
 * Map a draft into the DTO required by the backend to create a transfer.
 * Converts both serials (hardwareItemIds) and quantities.
 */
export function draftToInput(draft: TransferDraft, locations: Location[]): CreateDirectTransferInput {
  return toTransferInput(draft, locations);
}

/**
 * Transform the backend response into a shape suitable for UI consumption.
 */
export function mapTransferDetail(detail: TransferDetail): TransferDetail {
  return detail;
}
