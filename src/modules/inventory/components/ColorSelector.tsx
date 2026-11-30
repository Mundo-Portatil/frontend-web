import { useId, useMemo, useRef, useState } from 'react';
import { SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { canonicalColorName, findEquivalentColor, mergeColorOptions } from './colorOptions';

interface ColorSelectorProps {
  id: string;
  label?: string;
  value: string;
  knownColors: string[];
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function ColorSelector({ id, label = 'Color (opcional)', value, knownColors, onChange, disabled = false }: ColorSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const listId = useId();
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const options = useMemo(() => mergeColorOptions([...knownColors, value]), [knownColors, value]);
  const matches = options.filter((option) => option.name.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es')));
  const equivalent = findEquivalentColor(query, options);
  const canAddCustom = Boolean(query.trim()) && !equivalent;

  function choose(name: string) {
    onChange(name);
    setQuery('');
    setOpen(false);
  }

  return (
    <div className="relative min-w-0">
      <div className="flex min-w-0 gap-2">
        <div className="relative min-w-0 flex-1">
          <label className="sr-only" htmlFor={id}>{label}</label>
          <input
            id={id}
            role="combobox"
            aria-label={label}
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={listId}
            autoComplete="off"
            className={TEXT_INPUT_CLASS}
            disabled={disabled}
            maxLength={100}
            placeholder="Sin especificar"
            value={open ? query : value}
            onFocus={() => { setQuery(''); setOpen(true); }}
            onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
            onBlur={(event) => {
              if (!event.currentTarget.parentElement?.contains(event.relatedTarget as Node | null)) setOpen(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') { setOpen(false); setQuery(''); }
              if (event.key === 'ArrowDown' && open) { event.preventDefault(); optionRefs.current[0]?.focus(); }
              if (event.key === 'Enter' && open) {
                event.preventDefault();
                const match = findEquivalentColor(query, options);
                if (match) choose(match.name);
                else if (query.trim()) choose(canonicalColorName(query));
                else if (matches[0]) choose(matches[0].name);
              }
            }}
          />
          {open && (
            <div id={listId} role="listbox" aria-label="Colores disponibles" className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
              {matches.map((option, index) => (
                <button
                  key={option.name}
                  ref={(node) => { optionRefs.current[index] = node; }}
                  type="button"
                  role="option"
                  aria-selected={findEquivalentColor(value, [option]) !== undefined}
                  className="flex min-h-10 w-full items-center gap-2 rounded px-2 text-left text-sm text-slate-800 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option.name)}
                >
                  <span aria-hidden="true" className="size-3 shrink-0 rounded-full border border-slate-300" style={{ backgroundColor: option.swatch }} />
                  <span className="truncate">{option.name}</span>
                </button>
              ))}
              {canAddCustom && (
                <button
                  type="button"
                  className="flex min-h-10 w-full items-center rounded px-2 text-left text-sm font-medium text-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(canonicalColorName(query))}
                >
                  Agregar color «{canonicalColorName(query)}»
                </button>
              )}
              {matches.length === 0 && !canAddCustom && <p className="px-2 py-3 text-sm text-slate-500">Escribe un color para agregarlo.</p>}
            </div>
          )}
        </div>
        {value && <button type="button" className={`${SECONDARY_BUTTON_CLASS} shrink-0`} onClick={() => { onChange(''); setQuery(''); setOpen(false); }} disabled={disabled}>Quitar</button>}
      </div>
      {value && <p className="mt-1 flex items-center gap-2 text-xs text-slate-600"><span aria-hidden="true" className="size-2.5 rounded-full border border-slate-300" style={{ backgroundColor: findEquivalentColor(value, options)?.swatch ?? '#64748b' }} />{value}</p>}
    </div>
  );
}
