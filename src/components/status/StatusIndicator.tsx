import type { ReactNode } from 'react';

export type StatusTone = 'success' | 'neutral' | 'warning' | 'danger' | 'info';
const DOT_COLOR: Record<StatusTone, string> = {
  success: 'bg-emerald-600', neutral: 'bg-slate-400', warning: 'bg-amber-600',
  danger: 'bg-red-600', info: 'bg-sky-600',
};

/** The text conveys the status; the small decorative dot is supplemental. */
export function StatusIndicator({ tone = 'neutral', children }: { tone?: StatusTone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${tone === 'danger' ? 'text-red-700' : 'text-slate-700'}`}>
    <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_COLOR[tone]}`} />
    {children}
  </span>;
}
