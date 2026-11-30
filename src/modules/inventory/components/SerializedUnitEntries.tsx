import { useMemo, useState, type RefObject } from 'react';
import type { Company } from '../../foundation/companies/models';
import { LABEL_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { ColorSelector } from './ColorSelector';

export interface SerializedEntry {
  serialNumber: string;
  color: string;
  companyId: string;
}

type BulkField = 'color' | 'companyId';
interface PendingBulkChange { field: BulkField; value: string; overwriteCount: number }
interface SerializedUnitEntriesProps {
  count: number;
  entries: SerializedEntry[];
  companies: Company[];
  seriesInputs: RefObject<(HTMLInputElement | null)[]>;
  onChange: (index: number, field: keyof SerializedEntry, value: string) => void;
  onBulkChange: (field: BulkField, value: string, count: number) => void;
  onLastSeriesEnter: () => void;
}

export function SerializedUnitEntries({ count, entries, companies, seriesInputs, onChange, onBulkChange, onLastSeriesEnter }: SerializedUnitEntriesProps) {
  const [bulkColor, setBulkColor] = useState('');
  const [bulkCompany, setBulkCompany] = useState('');
  const [pending, setPending] = useState<PendingBulkChange | null>(null);
  const knownColors = useMemo(() => entries.map((entry) => entry.color).filter(Boolean), [entries]);

  function apply(field: BulkField, value: string) {
    if (!value) return;
    const overwriteCount = entries.slice(0, count).filter((entry) => Boolean(entry[field]) && entry[field] !== value).length;
    if (overwriteCount) setPending({ field, value, overwriteCount });
    else { onBulkChange(field, value, count); setPending(null); }
  }

  function confirmOverwrite() {
    if (!pending) return;
    onBulkChange(pending.field, pending.value, count);
    setPending(null);
  }

  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-2 font-medium text-slate-900">Series, colores y empresas de las unidades</legend>
      <div className="grid min-w-0 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <ColorSelector id="intake-bulk-color" label="Color para todas las unidades" value={bulkColor} knownColors={knownColors} onChange={setBulkColor} />
          <button type="button" className={SECONDARY_BUTTON_CLASS} disabled={!bulkColor} onClick={() => apply('color', bulkColor)}>Aplicar color a todas</button>
        </div>
        <div className="min-w-0 space-y-2">
          <label htmlFor="intake-bulk-company" className={LABEL_CLASS}>Empresa para todas las unidades</label>
          <select id="intake-bulk-company" value={bulkCompany} onChange={(event) => setBulkCompany(event.target.value)} className={TEXT_INPUT_CLASS}>
            <option value="">Selecciona una empresa</option>
            {companies.map((company) => <option key={company.id} value={company.id}>{company.name} · RUC {company.ruc}</option>)}
          </select>
          <button type="button" className={SECONDARY_BUTTON_CLASS} disabled={!bulkCompany} onClick={() => apply('companyId', bulkCompany)}>Aplicar empresa a todas</button>
        </div>
        {pending && (
          <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm sm:col-span-2" role="alert">
            <p>Esto reemplazará {pending.overwriteCount} {pending.overwriteCount === 1 ? 'valor ya configurado' : 'valores ya configurados'}. ¿Quieres continuar?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={() => setPending(null)}>Cancelar</button>
              <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={confirmOverwrite}>Confirmar aplicación</button>
            </div>
          </div>
        )}
      </div>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: count }, (_, index) => (
          <div key={index} role="group" aria-label={`Datos de la unidad ${index + 1}`} className="grid min-w-0 gap-x-3 gap-y-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-2">
            <div className="min-w-0 sm:col-span-2">
              <label htmlFor={`intake-serial-${index}`} className={LABEL_CLASS}>Unidad {index + 1}: serie</label>
              <input id={`intake-serial-${index}`} ref={(node) => { seriesInputs.current[index] = node; }} value={entries[index]?.serialNumber ?? ''} onChange={(event) => onChange(index, 'serialNumber', event.target.value)} onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                if (index + 1 < count) seriesInputs.current[index + 1]?.focus();
                else onLastSeriesEnter();
              }} className={TEXT_INPUT_CLASS} autoComplete="off" spellCheck={false} required />
            </div>
            <div className="min-w-0"><ColorSelector id={`intake-color-${index}`} value={entries[index]?.color ?? ''} knownColors={knownColors} onChange={(value) => onChange(index, 'color', value)} /></div>
            <div className="min-w-0">
              <label htmlFor={`intake-company-${index}`} className={LABEL_CLASS}>Empresa / sistema de facturación *</label>
              <select id={`intake-company-${index}`} value={entries[index]?.companyId ?? ''} onChange={(event) => onChange(index, 'companyId', event.target.value)} className={TEXT_INPUT_CLASS} required>
                <option value="">Selecciona una empresa</option>
                {companies.map((company) => <option key={company.id} value={company.id}>{company.name} · RUC {company.ruc}</option>)}
              </select>
            </div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
