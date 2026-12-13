import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { asAppError, type AppError } from '../../../services/api/errors';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS, LABEL_CLASS } from '../../../utils/formStyles';
import { listCatalog } from '../services/catalogService';
import { getCatalogPickerLabel, type CatalogItem } from '../catalogModels';

interface CatalogProductPickerProps {
  id: string;
  onChange: (value: string) => void;
  onSelect?: (item: CatalogItem | null) => void;
  disabled?: boolean;
  serialized?: boolean;
  label?: string;
  searchLabel?: string;
  /** Entry forms require active products; stock queries may include inactive ones. */
  activeOnly?: boolean;
  /** Optional location filter: only shows products with available stock in this location */
  locationId?: string;
  /** Optional custom stock provider to determine availability in location */
  checkAvailability?: (catalogItem: CatalogItem, locationId: string, signal: AbortSignal) => Promise<number>;
}

interface ProductResults {
  term: string;
  items: CatalogItem[];
  nextPage: number;
  hasMore: boolean;
  hasOtherType: boolean;
  hasInactive: boolean;
  hasNoStockInLocation: boolean;
  stockMap: Record<string, number>;
}

const EMPTY_RESULTS: ProductResults = {
  term: '', items: [], nextPage: 1, hasMore: false, hasOtherType: false, hasInactive: false, hasNoStockInLocation: false, stockMap: {},
};

function normalizeSearch(value?: string | null): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
}

/** The API searches each field separately, so a brand + model phrase needs one server token and local matching. */
function searchParts(term: string): { serverTerm: string; words: string[] } {
  const words = normalizeSearch(term).split(/\s+/).filter(Boolean);
  const tokens = term.trim().split(/\s+/).filter(Boolean);
  const modelWords = tokens.length > 1 ? tokens.slice(1) : tokens;
  const serverTerm = modelWords.reduce((longest, word) => word.length >= longest.length ? word : longest, '');
  return { serverTerm, words };
}

function matchesWords(item: CatalogItem, words: string[]): boolean {
  const searchable = normalizeSearch(
    [item.brand, item.model, item.sku, item.processor, item.ramCapacity, item.storageCapacity]
      .filter(Boolean)
      .join(' '),
  );
  return words.every((word) => searchable.includes(word));
}

/** Skip pages without selectable products instead of announcing a false empty result. */
async function findProducts(
  term: string,
  firstPage: number,
  serialized: boolean | undefined,
  activeOnly: boolean,
  locationId: string | undefined,
  checkAvailability: ((catalogItem: CatalogItem, locationId: string, signal: AbortSignal) => Promise<number>) | undefined,
  signal: AbortSignal,
): Promise<ProductResults> {
  const found: ProductResults = { ...EMPTY_RESULTS, term, items: [], nextPage: firstPage, stockMap: {} };
  const { serverTerm, words } = searchParts(term);
  do {
    const page = found.nextPage;
    const result = await listCatalog({ page, limit: 50, ...(activeOnly ? { active: true } : {}), ...(serverTerm ? { search: serverTerm } : {}) }, signal);
    if (signal.aborted) return found;
    found.nextPage = page + 1;
    found.hasMore = result.items.length > 0 && page * (result.limit > 0 ? result.limit : 50) < result.total;
    for (const item of result.items) {
      if (words.length > 1 && !matchesWords(item, words)) {
        continue;
      } else if (serialized !== undefined && item.isSerialized !== serialized) {
        found.hasOtherType = true;
      } else if (activeOnly && item.active !== true) {
        found.hasInactive = true;
      } else if (locationId && checkAvailability) {
        try {
          const avail = await checkAvailability(item, locationId, signal);
          if (signal.aborted) return found;
          if (avail > 0) {
            found.items.push(item);
            found.stockMap[item.id] = avail;
          } else {
            found.hasNoStockInLocation = true;
          }
        } catch {
          found.hasNoStockInLocation = true;
        }
      } else {
        found.items.push(item);
      }
    }
  } while (!found.items.length && found.hasMore && !signal.aborted);
  return found;
}

/** One searchable selection control for both entry forms and stock filters. */
export function CatalogProductPicker({
  id,
  onChange,
  onSelect,
  disabled = false,
  serialized,
  label,
  searchLabel,
  activeOnly = true,
  locationId,
  checkAvailability,
}: CatalogProductPickerProps) {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [committedTerm, setCommittedTerm] = useState<string | null>(null);
  const [results, setResults] = useState<ProductResults>(EMPTY_RESULTS);
  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const controllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const searching = !selected && search.trim() !== term;
  const busy = loading || searching;
  const expanded = open && !disabled;
  const visibleOptions = expanded && !busy ? results.items : [];
  const inputLabel = label ?? (serialized === false ? 'Producto por cantidad' : serialized === true ? 'Producto con serie' : searchLabel ?? 'Producto');

  useEffect(() => {
    if (selected) return;
    const timeout = setTimeout(() => setTerm(search.trim()), 250);
    return () => clearTimeout(timeout);
  }, [search, selected]);

  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setResults(EMPTY_RESULTS);
    setError(null);
    setActiveIndex(-1);
    void findProducts(term, 1, serialized, activeOnly, locationId, checkAvailability, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResults(data); })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setError(asAppError(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [term, revision, serialized, activeOnly, locationId, checkAvailability]);

  useEffect(() => {
    if (expanded && activeIndex >= 0) {
      document.getElementById(`${id}-option-${activeIndex}`)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [activeIndex, expanded, id]);

  const choose = useCallback((item: CatalogItem) => {
    if (disabled) return;
    setSelected(item);
    setSearch(getCatalogPickerLabel(item));
    setCommittedTerm(null);
    setActiveIndex(-1);
    onChange(item.id);
    onSelect?.(item);
    inputRef.current?.focus();
    setOpen(false);
  }, [disabled, onChange, onSelect]);

  useEffect(() => {
    if (selected || disabled || busy || error || !term || results.term !== term) return;
    const normalizedTerm = normalizeSearch(term);
    const exactSku = results.items.filter((item) => normalizeSearch(item.sku) === normalizedTerm);
    const exactName = results.hasMore ? [] : results.items.filter((item) => normalizeSearch(item.name) === normalizedTerm || normalizeSearch(item.model) === normalizedTerm);
    const candidate = exactSku.length === 1 ? exactSku[0]
      : exactName.length === 1 ? exactName[0]
        : committedTerm === term && results.items.length === 1 && !results.hasMore ? results.items[0] : null;
    if (!candidate) return;
    const timeout = window.setTimeout(() => choose(candidate), 0);
    return () => window.clearTimeout(timeout);
  }, [busy, choose, committedTerm, disabled, error, results, selected, term]);

  function clear() {
    if (disabled) return;
    setSelected(null);
    setSearch('');
    setCommittedTerm(null);
    setOpen(true);
    setActiveIndex(-1);
    onChange('');
    onSelect?.(null);
    inputRef.current?.focus();
  }

  async function loadMore() {
    const controller = controllerRef.current;
    if (!controller || controller.signal.aborted || busy || !results.hasMore || disabled) return;
    setLoading(true);
    setError(null);
    try {
      const next = await findProducts(term, results.nextPage, serialized, activeOnly, locationId, checkAvailability, controller.signal);
      if (!controller.signal.aborted) {
        setResults((current) => ({
          ...next,
          items: [...new Map([...current.items, ...next.items].map((item) => [item.id, item])).values()],
          hasOtherType: current.hasOtherType || next.hasOtherType,
          hasInactive: current.hasInactive || next.hasInactive,
          hasNoStockInLocation: current.hasNoStockInLocation || next.hasNoStockInLocation,
          stockMap: { ...current.stockMap, ...next.stockMap },
        }));
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(asAppError(failure));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (!busy && results.items.length) {
        setActiveIndex((current) => event.key === 'ArrowDown'
          ? (current + 1) % results.items.length
          : (current <= 0 ? results.items.length - 1 : current - 1));
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (expanded && !busy && activeIndex >= 0 && results.items[activeIndex]) {
        choose(results.items[activeIndex]);
      } else if (!selected) {
        setCommittedTerm(search.trim());
        setTerm(search.trim());
        setRevision((value) => value + 1);
        setOpen(true);
        setActiveIndex(-1);
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  const emptyMessage = results.hasInactive
    ? 'Los productos encontrados están inactivos. Solicita su activación para registrar unidades.'
    : results.hasOtherType
      ? serialized === false ? 'Los productos encontrados se registran por serie o código.' : 'Los productos encontrados se registran por cantidad.'
      : results.hasNoStockInLocation
        ? 'No hay productos de este tipo con existencias disponibles en la ubicación de origen.'
        : activeOnly ? 'No se encontraron productos activos. Prueba otro nombre o código.' : 'No se encontraron productos. Prueba otro nombre o código.';

  return (
    <div className="min-w-0 space-y-2" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setActiveIndex(-1); }
    }}>
      <label htmlFor={id} className={LABEL_CLASS}>{inputLabel}</label>
      <div className="flex min-w-0 items-start gap-2">
        <input
          ref={inputRef}
          id={id}
          name={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={`${id}-options`}
          aria-activedescendant={visibleOptions[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
          aria-describedby={`${id}-feedback`}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setCommittedTerm(null);
            setOpen(true);
            setActiveIndex(-1);
            if (selected) { setSelected(null); onChange(''); onSelect?.(null); }
          }}
          onFocus={() => { if (!selected) setOpen(true); }}
          onClick={() => { if (!selected) setOpen(true); }}
          onKeyDown={handleKey}
          className={`${TEXT_INPUT_CLASS} min-w-0 flex-1`}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          placeholder="Busca por marca, modelo o código…"
        />
        {selected && <button type="button" disabled={disabled} onClick={clear} className={`${SECONDARY_BUTTON_CLASS} shrink-0`}>Cambiar producto</button>}
      </div>
      {expanded && (
        <div className="space-y-2">
          {serialized !== undefined && (
            <p className="text-xs text-slate-500">
              {activeOnly ? 'Productos activos' : 'Productos activos e inactivos'} {serialized ? 'por serie o código' : 'por cantidad'}
            </p>
          )}
          <ul id={`${id}-options`} role="listbox" aria-label={`Resultados de ${inputLabel.toLowerCase()}`} className={visibleOptions.length ? 'max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1' : undefined}>
            {visibleOptions.map((item, index) => {
              const stockCount = results.stockMap[item.id];
              const optionLabel = getCatalogPickerLabel(item);
              return (
                <li key={item.id} role="none">
                  <button
                    id={`${id}-option-${index}`}
                    type="button"
                    role="option"
                    aria-selected={selected?.id === item.id}
                    tabIndex={-1}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(item)}
                    className={`w-full break-words rounded-md px-3 py-2 text-left text-sm text-slate-900 hover:bg-brand-50 ${activeIndex === index ? 'bg-brand-50 ring-1 ring-inset ring-brand-300' : ''}`}
                  >
                    <span>{optionLabel}{!item.active && !activeOnly ? ' (inactivo)' : ''}</span>
                    {stockCount !== undefined && (
                      <span className="ml-2 inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {stockCount} disponible{stockCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          {results.hasMore && !busy && <button type="button" disabled={disabled} onClick={() => void loadMore()} className={SECONDARY_BUTTON_CLASS}>Más productos</button>}
        </div>
      )}
      <div id={`${id}-feedback`}>
        {error ? <ErrorState error={error} onRetry={disabled ? undefined : () => setRevision((value) => value + 1)} />
          : busy && expanded ? <p role="status" className="text-sm text-slate-500">Buscando productos…</p>
          : expanded && !selected && !results.items.length ? <p role="status" className="text-sm text-slate-600">{emptyMessage}</p>
          : selected ? <p role="status" className="sr-only">Seleccionado: {getCatalogPickerLabel(selected)}</p> : null}
      </div>
    </div>
  );
}
