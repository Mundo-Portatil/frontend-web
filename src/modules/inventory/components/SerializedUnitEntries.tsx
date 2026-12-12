import type { RefObject } from 'react';
import type { Company } from '../../foundation/companies/models';
import { LABEL_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { canonicalColorName } from './colorOptions';

export interface SerializedEntry {
  serialNumber: string;
  color: string;
  companyId: string;
}

interface SerializedUnitEntriesProps {
  count: number;
  entries: SerializedEntry[];
  companies: Company[];
  seriesInputs: RefObject<(HTMLInputElement | null)[]>;
  companySelects?: RefObject<(HTMLSelectElement | null)[]>;
  onChange: (index: number, field: keyof SerializedEntry, value: string) => void;
  onLastSeriesEnter: () => void;
}

export function SerializedUnitEntries({ count, entries, companies, seriesInputs, companySelects, onChange, onLastSeriesEnter }: SerializedUnitEntriesProps) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: count }, (_, index) => {
        const entry = entries[index];
        return (
          <div
            key={index}
            role="group"
            aria-label={`Unidad ${index + 1}`}
            className="rounded-lg border border-slate-200 bg-slate-50/50 p-3"
          >
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-[5.5rem_minmax(0,1.2fr)_minmax(0,0.95fr)_minmax(0,1.35fr)] lg:items-end">
              <div className="flex items-center sm:col-span-2 lg:col-span-1 lg:h-10">
                <span className="inline-flex items-center rounded-md bg-slate-200/80 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700">
                  Unidad {index + 1}
                </span>
              </div>
              <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                <label htmlFor={`intake-serial-${index}`} className={LABEL_CLASS}>
                  Número de serie * <span className="sr-only">(Unidad {index + 1})</span>
                </label>
                <input
                  id={`intake-serial-${index}`}
                  ref={(node) => { seriesInputs.current[index] = node; }}
                  value={entry?.serialNumber ?? ''}
                  onChange={(event) => onChange(index, 'serialNumber', event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    if (index + 1 < count) seriesInputs.current[index + 1]?.focus();
                    else onLastSeriesEnter();
                  }}
                  placeholder="Ej. SN-001234"
                  className={TEXT_INPUT_CLASS}
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
              </div>
              <div className="min-w-0">
                <label htmlFor={`intake-color-${index}`} className={LABEL_CLASS}>
                  Color (opcional)
                </label>
                <input
                  id={`intake-color-${index}`}
                  type="text"
                  value={entry?.color ?? ''}
                  onChange={(event) => onChange(index, 'color', event.target.value)}
                  onBlur={(event) => {
                    const normalized = canonicalColorName(event.target.value);
                    if (normalized !== event.target.value) {
                      onChange(index, 'color', normalized);
                    }
                  }}
                  placeholder="Ej. Negro, plateado o blanco"
                  maxLength={100}
                  autoComplete="off"
                  className={TEXT_INPUT_CLASS}
                />
              </div>
              <div className="min-w-0">
                <label htmlFor={`intake-company-${index}`} className={LABEL_CLASS}>
                  Empresa de facturación *
                </label>
                <select
                  id={`intake-company-${index}`}
                  ref={(node) => { if (companySelects) companySelects.current[index] = node; }}
                  value={entry?.companyId ?? ''}
                  onChange={(event) => onChange(index, 'companyId', event.target.value)}
                  className={TEXT_INPUT_CLASS}
                  required
                >
                  <option value="">Selecciona una empresa</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.name} · RUC {company.ruc}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
