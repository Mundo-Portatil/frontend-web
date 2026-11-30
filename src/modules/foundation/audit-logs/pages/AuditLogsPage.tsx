import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { asAppError } from '../../../../services/api/errors';
import type { AppError } from '../../../../services/api/errors';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../../utils/formStyles';
import { formatDate } from '../../../../utils/formatDate';
import { EmptyState } from '../../../../components/feedback/EmptyState';
import { ErrorState } from '../../../../components/feedback/ErrorState';
import { InlineSpinner } from '../../../../components/feedback/InlineSpinner';
import { LoadingState } from '../../../../components/feedback/LoadingState';
import type { AuditLogPage } from '../models';
import { formatAuditAction } from '../actionTranslations';
import { formatAuditModule, resolveModuleFilter } from '../moduleTranslations';
import { listAuditLogs } from '../services/auditLogService';
import { listUsers } from '../../users/services/userService';
import type { User } from '../../users/models';

const EMPTY_RESULT: AuditLogPage = { items: [], total: 0, page: 1, limit: 20 };
const MAX_SUGGESTIONS = 8;

interface AppliedFilters {
  module: string;
  userId: string;
  startDate: string;
  endDate: string;
  includeLogins: boolean;
}

const EMPTY_FILTERS: AppliedFilters = { module: '', userId: '', startDate: '', endDate: '', includeLogins: false };

function maskDateInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function parseDisplayDate(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() + 1 !== Number(month) || date.getUTCDate() !== Number(day)) return null;
  return `${year}-${month}-${day}`;
}

function localDateTime(isoDate: string, endOfDay = false): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0).toISOString();
}

function displayISODate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

function normalizeSearchValue(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Read-only audit log query with administrative-friendly filters. */
export function AuditLogsPage() {
  const [result, setResult] = useState<AuditLogPage>(EMPTY_RESULT);
  const [module, setModule] = useState('');
  const [userQuery, setUserQuery] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [includeLogins, setIncludeLogins] = useState(false);
  const [appliedFilters, setAppliedFilters] = useState<AppliedFilters>(EMPTY_FILTERS);
  const lastRequestRef = useRef<{ page: number; filters: AppliedFilters }>({
    page: 1,
    filters: EMPTY_FILTERS,
  });
  const activeRequest = useRef<AbortController | null>(null);
  const userInputRef = useRef<HTMLInputElement>(null);
  const startDatePickerRef = useRef<HTMLInputElement>(null);
  const endDatePickerRef = useRef<HTMLInputElement>(null);
  const [isUserListOpen, setIsUserListOpen] = useState(false);
  const [highlightedUserIndex, setHighlightedUserIndex] = useState(0);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [dateRangeError, setDateRangeError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<AppError | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [areUsersLoading, setAreUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState(false);

  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const matchingUsers = useMemo(() => {
    const normalizedQuery = normalizeSearchValue(userQuery);
    const matches = normalizedQuery
      ? users.filter(
          (user) =>
            normalizeSearchValue(user.name).includes(normalizedQuery) ||
            normalizeSearchValue(user.email).includes(normalizedQuery),
        )
      : users;
    return matches.slice(0, MAX_SUGGESTIONS);
  }, [userQuery, users]);


  async function load(page = 1, filters: AppliedFilters = appliedFilters) {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    lastRequestRef.current = { page, filters };
    setIsLoading(true);
    setError(null);
    try {
      const data = await listAuditLogs({
        module: filters.module,
        userId: filters.userId,
        ...(filters.startDate ? { startDate: localDateTime(filters.startDate) } : {}),
        ...(filters.endDate ? { endDate: localDateTime(filters.endDate, true) } : {}),
        ...(filters.includeLogins ? {} : { excludeAction: 'LOGIN' }),
        page,
        limit: 20,
      }, controller.signal);
      if (!controller.signal.aborted) setResult(data);
    } catch (reason) {
      if (!controller.signal.aborted) setError(asAppError(reason));
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  }

  useEffect(() => {
    // Data loading requires state updates after the async request finishes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(1, EMPTY_FILTERS);
    return () => activeRequest.current?.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let isCurrent = true;
    void listUsers()
      .then((data) => {
        if (isCurrent) setUsers(data);
      })
      .catch(() => {
        if (isCurrent) setUsersError(true);
      })
      .finally(() => {
        if (isCurrent) setAreUsersLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  function chooseUser(user: User) {
    setUserQuery(user.name);
    setSelectedUserId(user.id);
    setFilterError(null);
    setIsUserListOpen(false);
  }

  function resolveUserFilter(): string | undefined {
    const query = userQuery.trim();
    if (query === '') {
      return '';
    }
    if (selectedUserId) {
      return selectedUserId;
    }
    if (areUsersLoading) {
      setFilterError('Espera a que terminen de cargarse los usuarios.');
      return undefined;
    }
    if (usersError) {
      setFilterError('No se pudieron cargar los usuarios para aplicar el filtro.');
      return undefined;
    }

    const normalizedQuery = normalizeSearchValue(query);
    const exactMatches = users.filter(
      (user) =>
        normalizeSearchValue(user.name) === normalizedQuery ||
        normalizeSearchValue(user.email) === normalizedQuery,
    );
    if (exactMatches.length === 1) {
      chooseUser(exactMatches[0]);
      return exactMatches[0].id;
    }

    const matches = users.filter(
      (user) =>
        normalizeSearchValue(user.name).includes(normalizedQuery) ||
        normalizeSearchValue(user.email).includes(normalizedQuery),
    );
    if (matches.length === 1) {
      chooseUser(matches[0]);
      return matches[0].id;
    }
    if (matches.length > 1) {
      setFilterError('Selecciona un usuario de las coincidencias.');
      setHighlightedUserIndex(0);
      setIsUserListOpen(true);
      userInputRef.current?.focus();
      return undefined;
    }

    setFilterError('No se encontró un usuario con ese nombre o correo.');
    return undefined;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const filterUserId = resolveUserFilter();
    if (filterUserId === undefined) {
      return;
    }
    const parsedStartDate = startDate ? parseDisplayDate(startDate) : '';
    const parsedEndDate = endDate ? parseDisplayDate(endDate) : '';
    if ((startDate && !parsedStartDate) || (endDate && !parsedEndDate)) {
      setDateRangeError('Ingresa cada fecha como DD/MM/YYYY con una fecha válida.');
      return;
    }
    if (parsedStartDate && parsedEndDate && parsedStartDate > parsedEndDate) {
      setDateRangeError('La fecha «Desde» debe ser anterior o igual a «Hasta».');
      return;
    }
    setDateRangeError(null);
    const filters = { module: resolveModuleFilter(module), userId: filterUserId, startDate: parsedStartDate ?? '', endDate: parsedEndDate ?? '', includeLogins };
    setAppliedFilters(filters);
    setIsUserListOpen(false);
    void load(1, filters);
  }

  function clearFilters() {
    setModule('');
    setUserQuery('');
    setSelectedUserId('');
    setStartDate('');
    setEndDate('');
    setIncludeLogins(false);
    setFilterError(null);
    setDateRangeError(null);
    setAppliedFilters(EMPTY_FILTERS);
    setIsUserListOpen(false);
    void load(1, EMPTY_FILTERS);
  }

  function handleUserKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setIsUserListOpen(false);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!isUserListOpen) {
        setIsUserListOpen(true);
        return;
      }
      if (matchingUsers.length === 0) {
        return;
      }
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setHighlightedUserIndex((index) => (index + direction + matchingUsers.length) % matchingUsers.length);
      return;
    }
    if (event.key === 'Enter' && isUserListOpen && matchingUsers.length > 0) {
      event.preventDefault();
      chooseUser(matchingUsers[highlightedUserIndex] ?? matchingUsers[0]);
    }
  }

  function openDatePicker(input: HTMLInputElement | null) {
    if (!input) return;
    if (typeof input.showPicker === 'function') input.showPicker();
    else { input.focus(); input.click(); }
  }

  const canRetry = error !== null;

  function renderUser(userId: string | null) {
    if (!userId) {
      return <span className="text-slate-500">Sistema</span>;
    }
    if (areUsersLoading) {
      return <span className="text-slate-500">Cargando usuario…</span>;
    }
    if (usersError) {
      return <span className="text-slate-500">No disponible</span>;
    }

    const user = usersById.get(userId);
    if (!user) {
      return <span className="text-slate-500">Usuario desconocido</span>;
    }

    return (
      <span className="block min-w-44">
        <span className="block font-medium text-slate-900">{user.name}</span>
        <span className="block text-xs text-slate-500">{user.email}</span>
      </span>
    );
  }

  const hasActiveFilters =
    module.trim() !== '' ||
    userQuery.trim() !== '' ||
    selectedUserId !== '' ||
    startDate !== '' ||
    endDate !== '' ||
    includeLogins ||
    appliedFilters.module !== '' ||
    appliedFilters.userId !== '' ||
    appliedFilters.startDate !== '' ||
    appliedFilters.endDate !== '' ||
    appliedFilters.includeLogins;
  const optionId = (userId: string) => `audit-user-option-${userId}`;

  return (
    <section className="mx-auto w-full max-w-6xl">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">Bitácora</h1>
        <p className="mt-2 text-sm text-slate-500">Consulta de solo lectura de los eventos del sistema.</p>
      </header>

      <form
        onSubmit={submit}
        className="mb-6 grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] gap-x-4 gap-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="min-w-0">
          <label htmlFor="audit-module" className={LABEL_CLASS}>Módulo</label>
          <input
            id="audit-module"
            className={TEXT_INPUT_CLASS}
            value={module}
            onChange={(event) => setModule(event.target.value)}
            placeholder="Ej. Usuarios o Equipos y piezas…"
            autoComplete="off"
            name="module"
          />
        </div>

        <div className="min-w-0">
          <label htmlFor="audit-start-date" className={LABEL_CLASS}>Desde</label>
          <div className="relative min-w-0">
            <input id="audit-start-date" name="startDate" type="text" inputMode="numeric" autoComplete="off" spellCheck={false} className={`${dateRangeError ? `${TEXT_INPUT_CLASS} border-red-500` : TEXT_INPUT_CLASS} pr-10`} value={startDate} placeholder="DD/MM/YYYY" aria-invalid={Boolean(dateRangeError)} aria-describedby={dateRangeError ? 'audit-date-error' : undefined} onChange={(event) => { setStartDate(maskDateInput(event.target.value)); setDateRangeError(null); }} />
            <button type="button" aria-label="Abrir calendario para fecha Desde" onClick={() => openDatePicker(startDatePickerRef.current)} className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4"><rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M8 3v4M16 3v4M3.5 10h17" /></svg>
            </button>
            <input ref={startDatePickerRef} type="date" tabIndex={-1} aria-hidden="true" className="sr-only" value={parseDisplayDate(startDate) ?? ''} onChange={(event) => { setStartDate(displayISODate(event.target.value)); setDateRangeError(null); }} />
          </div>
        </div>

        <div className="min-w-0">
          <label htmlFor="audit-end-date" className={LABEL_CLASS}>Hasta</label>
          <div className="relative min-w-0">
            <input id="audit-end-date" name="endDate" type="text" inputMode="numeric" autoComplete="off" spellCheck={false} className={`${dateRangeError ? `${TEXT_INPUT_CLASS} border-red-500` : TEXT_INPUT_CLASS} pr-10`} value={endDate} placeholder="DD/MM/YYYY" aria-invalid={Boolean(dateRangeError)} aria-describedby={dateRangeError ? 'audit-date-error' : undefined} onChange={(event) => { setEndDate(maskDateInput(event.target.value)); setDateRangeError(null); }} />
            <button type="button" aria-label="Abrir calendario para fecha Hasta" onClick={() => openDatePicker(endDatePickerRef.current)} className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4"><rect x="3.5" y="5" width="17" height="16" rx="2" /><path d="M8 3v4M16 3v4M3.5 10h17" /></svg>
            </button>
            <input ref={endDatePickerRef} type="date" tabIndex={-1} aria-hidden="true" className="sr-only" value={parseDisplayDate(endDate) ?? ''} onChange={(event) => { setEndDate(displayISODate(event.target.value)); setDateRangeError(null); }} />
          </div>
        </div>

        {dateRangeError && <p id="audit-date-error" role="alert" className="col-span-full text-sm text-red-600">{dateRangeError}</p>}

        <div
          className="relative min-w-0"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setIsUserListOpen(false);
            }
          }}
        >
          <label htmlFor="audit-user" className={LABEL_CLASS}>Usuario</label>
          <input
            id="audit-user"
            ref={userInputRef}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isUserListOpen}
            aria-controls={isUserListOpen ? 'audit-user-options' : undefined}
            aria-activedescendant={
              isUserListOpen && matchingUsers[highlightedUserIndex]
                ? optionId(matchingUsers[highlightedUserIndex].id)
                : undefined
            }
            aria-invalid={filterError ? true : undefined}
            aria-describedby={filterError ? 'audit-user-error' : undefined}
            name="user"
            className={`${TEXT_INPUT_CLASS} ${selectedUserId ? 'pr-10' : 'pr-9'}`}
            value={userQuery}
            onChange={(event) => {
              setUserQuery(event.target.value);
              setSelectedUserId('');
              setFilterError(null);
              setHighlightedUserIndex(0);
              setIsUserListOpen(true);
            }}
            onFocus={() => setIsUserListOpen(true)}
            onKeyDown={handleUserKeyDown}
            placeholder="Buscar por nombre o correo…"
            autoComplete="off"
          />
          {selectedUserId ? (
            <button
              type="button"
              aria-label="Quitar usuario seleccionado"
              title="Quitar usuario"
              onClick={() => { setUserQuery(''); setSelectedUserId(''); setFilterError(null); setIsUserListOpen(false); userInputRef.current?.focus(); }}
              className="absolute right-1.5 top-[2.05rem] flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <span aria-hidden="true" className="text-lg leading-none">×</span>
            </button>
          ) : (
            <span aria-hidden="true" className="pointer-events-none absolute right-3 top-[2.35rem] text-slate-400">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" strokeLinecap="round" />
              </svg>
            </span>
          )}
          {filterError && (
            <p id="audit-user-error" role="alert" className="mt-1 text-sm text-red-600">
              {filterError}
            </p>
          )}

          {isUserListOpen && (
            <ul
              id="audit-user-options"
              role="listbox"
              aria-label="Usuarios disponibles"
              className="absolute left-0 top-full z-20 mt-1 max-h-60 w-full overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
            >
              {areUsersLoading ? (
                <li className="px-3 py-2 text-sm text-slate-500">Cargando usuarios…</li>
              ) : usersError ? (
                <li className="px-3 py-2 text-sm text-slate-500">
                  No se pudieron cargar los usuarios.
                </li>
              ) : matchingUsers.length === 0 ? (
                <li className="px-3 py-2 text-sm text-slate-500">Sin coincidencias.</li>
              ) : (
                matchingUsers.map((user, index) => (
                  <li
                    key={user.id}
                    id={optionId(user.id)}
                    role="option"
                    aria-selected={user.id === selectedUserId}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseUser(user)}
                    className={`cursor-pointer px-3 py-2 text-sm ${
                      index === highlightedUserIndex ? 'bg-brand-50 text-brand-900' : 'text-slate-700'
                    }`}
                  >
                    <span className="block font-medium">{user.name}</span>
                    <span className="block break-all text-xs text-slate-500">{user.email}</span>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>

        <div className="col-span-full flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <button type="button" role="switch" aria-checked={includeLogins} aria-label="Incluir inicios de sesión" onClick={() => setIncludeLogins((value) => !value)} className="group inline-flex min-h-10 items-center gap-2 rounded-md text-left text-sm text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2">
            <span aria-hidden="true" className={`relative h-5 w-9 shrink-0 rounded-full transition-colors motion-reduce:transition-none ${includeLogins ? 'bg-brand-700' : 'bg-slate-300'}`}>
              <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none ${includeLogins ? 'translate-x-4' : 'translate-x-0'}`} />
            </span>
            <span className="min-w-0 leading-5">Incluir inicios de sesión</span>
          </button>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="submit" className={`${PRIMARY_BUTTON_CLASS} inline-flex items-center gap-2`} disabled={isLoading}>
              {isLoading && <InlineSpinner className="border-white" />}
              {isLoading ? 'Consultando...' : 'Filtrar'}
            </button>
            {hasActiveFilters && (
              <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={clearFilters} disabled={isLoading}>
                Limpiar
              </button>
            )}
          </div>
        </div>
      </form>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Registros</h2>
          <span className="text-sm text-slate-500">{result.total} resultado(s)</span>
        </div>

        {usersError && !isLoading && !error && result.items.length > 0 && (
          <p role="status" className="mb-3 text-sm text-amber-700">
            No se pudieron cargar los nombres de usuario.
          </p>
        )}

        {error ? (
          <ErrorState
            error={error}
            onRetry={
              canRetry
                ? () => void load(lastRequestRef.current.page, lastRequestRef.current.filters)
                : undefined
            }
          />
        ) : isLoading ? (
          <LoadingState message="Cargando registros..." />
        ) : result.items.length === 0 ? (
          <EmptyState message="No existen registros de auditoría para los filtros aplicados." />
        ) : (
          <div
            role="region"
            aria-label="Registros de auditoría"
            tabIndex={0}
            className="overflow-x-auto rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/50"
          >
            <table className="w-full min-w-[42rem] text-sm">
              <thead>
                <tr className="border-b text-left text-slate-600">
                  <th scope="col" className="p-2">Fecha</th>
                  <th scope="col" className="p-2">Acción</th>
                  <th scope="col" className="p-2">Módulo</th>
                  <th scope="col" className="p-2">Usuario</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item) => (
                  <tr key={item.id} className="border-b border-slate-100 align-top">
                    <td className="whitespace-nowrap p-2 py-3 text-slate-700">
                      {formatDate(item.createdAt)}
                    </td>
                    <td className="break-words p-2 py-3 text-slate-900">{formatAuditAction(item)}</td>
                    <td className="break-words p-2 py-3 text-slate-700">{formatAuditModule(item.module)}</td>
                    <td className="p-2 py-3">{renderUser(item.userId)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!isLoading && !error && result.total > result.limit && (
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className={SECONDARY_BUTTON_CLASS}
              disabled={result.page <= 1}
              onClick={() => void load(result.page - 1, appliedFilters)}
            >
              Anterior
            </button>
            <button
              type="button"
              className={SECONDARY_BUTTON_CLASS}
              disabled={result.page * result.limit >= result.total}
              onClick={() => void load(result.page + 1, appliedFilters)}
            >
              Siguiente
            </button>
          </div>
        )}
      </section>
    </section>
  );
}
