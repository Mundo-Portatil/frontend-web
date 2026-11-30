import type { ReactNode } from 'react';
import { StatusIndicator, type StatusTone } from '../../../components/status/StatusIndicator';
export type BadgeTone = StatusTone;

export function InventoryBadge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return <StatusIndicator tone={tone}>{children}</StatusIndicator>;
}
