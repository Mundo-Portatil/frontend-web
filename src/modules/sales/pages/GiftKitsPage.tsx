import { useCallback, useEffect, useRef, useState } from 'react';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ErrorState } from '../../../components/feedback/ErrorState';
import { FloatingModal } from '../../../components/feedback/FloatingModal';
import { LoadingState } from '../../../components/feedback/LoadingState';
import { Can } from '../../../components/guards/Can';
import { Notification } from '../../../components/notifications/Notification';
import { useRestoreFocus } from '../../../hooks/useRestoreFocus';
import { asAppError, type AppError } from '../../../services/api/errors';
import {
  LABEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  TEXT_INPUT_CLASS,
} from '../../../utils/formStyles';
import { GiftKitForm } from '../components/GiftKitForm';
import type { GiftKit } from '../giftKitModels';
import { SALES_MANAGEMENT_ROLES } from '../permissions';
import { listGiftKits, updateGiftKit } from '../services/giftKitService';

type StatusFilter = 'all' | 'active' | 'inactive';

export function GiftKitsPage() {
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [revision, setRevision] = useState(0);
  const queryKey = `${statusFilter}|${search}|${revision}`;
  const [fetchState, setFetchState] = useState<{
    key: string;
    kits: GiftKit[];
    error: AppError | null;
  }>({ key: '', kits: [], error: null });

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<GiftKit | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const toggleLockRef = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRestoreFocus(showForm, triggerRef);

  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    void listGiftKits(
      {
        ...(statusFilter === 'active' ? { active: true } : statusFilter === 'inactive' ? { active: false } : {}),
        ...(search ? { search } : {}),
      },
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setFetchState({ key: queryKey, kits: data, error: null });
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setFetchState({ key: queryKey, kits: [], error: asAppError(failure) });
        }
      });
    return () => controller.abort();
  }, [statusFilter, search, queryKey]);

  const loading = fetchState.key !== queryKey;
  const kits = fetchState.kits;
  const error = fetchState.key === queryKey ? fetchState.error : null;

  function startCreate() {
    setEditing(null);
    setShowForm(true);
    setMessage(null);
    setActionError(null);
  }

  function startEdit(kit: GiftKit) {
    setEditing(kit);
    setShowForm(true);
    setMessage(null);
    setActionError(null);
  }

  function closeForm() {
    setEditing(null);
    setShowForm(false);
    restoreFocus();
  }

  function handleSaved(saved: GiftKit, isEdit: boolean) {
    setMessage(
      isEdit
        ? `Kit "${saved.name}" actualizado correctamente.`
        : `Kit "${saved.name}" creado correctamente.`,
    );
    closeForm();
    reload();
  }

  async function toggleActive(kit: GiftKit) {
    if (toggleLockRef.current || togglingId || saving) return;
    toggleLockRef.current = true;
    setTogglingId(kit.id);
    setActionError(null);
    setMessage(null);
    try {
      const updated = await updateGiftKit(kit.id, { active: !kit.active });
      setMessage(
        updated.active
          ? `Kit "${updated.name}" activado.`
          : `Kit "${updated.name}" desactivado.`,
      );
      reload();
    } catch (failure) {
      setActionError(asAppError(failure).message);
    } finally {
      toggleLockRef.current = false;
      setTogglingId(null);
    }
  }

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Kits de regalo</h1>
          <p className="mt-1 text-sm text-slate-600">
            Combina productos del catálogo para agregarlos como regalo al registrar una venta.
          </p>
        </div>
        <Can roles={SALES_MANAGEMENT_ROLES}>
          <button
            ref={triggerRef}
            type="button"
            disabled={saving}
            aria-expanded={showForm}
            onClick={showForm ? closeForm : startCreate}
            className={showForm ? SECONDARY_BUTTON_CLASS : PRIMARY_BUTTON_CLASS}
          >
            {showForm ? 'Cerrar formulario' : 'Registrar kit'}
          </button>
        </Can>
      </header>

      <Can roles={SALES_MANAGEMENT_ROLES}>
        {showForm && (
          <FloatingModal
            ariaLabel={editing ? `Editar kit ${editing.name}` : 'Nuevo kit de regalo'}
            onClose={closeForm}
            busy={saving}
            maxWidthClass="max-w-3xl"
          >
            <GiftKitForm
              key={editing?.id ?? 'new-kit'}
              kit={editing}
              onSaved={handleSaved}
              onBusyChange={setSaving}
              onCancel={closeForm}
            />
          </FloatingModal>
        )}
      </Can>

      {message && <Notification kind="success">{message}</Notification>}
      {actionError && <Notification kind="error">{actionError}</Notification>}

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(searchDraft.trim());
          }}
          className="flex flex-wrap items-end gap-3"
        >
          <label className="min-w-52 flex-1">
            <span className={LABEL_CLASS}>Buscar kit o producto</span>
            <input
              type="search"
              className={TEXT_INPUT_CLASS}
              value={searchDraft}
              onChange={(event) => {
                const val = event.target.value;
                setSearchDraft(val);
                if (!val.trim() && search) setSearch('');
              }}
              placeholder="Nombre del kit, marca, modelo o SKU…"
            />
          </label>
          <label className="w-44">
            <span className={LABEL_CLASS}>Estado</span>
            <select
              className={TEXT_INPUT_CLASS}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            >
              <option value="all">Todos</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </label>
          <button type="submit" className={SECONDARY_BUTTON_CLASS}>
            Buscar
          </button>
          {search && (
            <button
              type="button"
              className={SECONDARY_BUTTON_CLASS}
              onClick={() => {
                setSearchDraft('');
                setSearch('');
              }}
            >
              Limpiar
            </button>
          )}
          <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={reload} disabled={loading}>
            Recargar
          </button>
        </form>

        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading ? (
          <LoadingState message="Cargando kits de regalo…" />
        ) : !kits.length ? (
          <EmptyState message="No hay kits de regalo registrados para estos filtros." />
        ) : (
          <div className="overflow-x-auto rounded-md">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Kit</th>
                  <th scope="col" className="px-3 py-2 font-medium">Productos incluidos</th>
                  <th scope="col" className="px-3 py-2 font-medium">Estado</th>
                  <Can roles={SALES_MANAGEMENT_ROLES}>
                    <th scope="col" className="px-3 py-2 font-medium">Acciones</th>
                  </Can>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {kits.map((kit) => {
                  const hasInactiveItem = kit.items.some((item) => !item.catalogActive);
                  return (
                    <tr key={kit.id}>
                      <td className="px-3 py-3 align-top">
                        <p className="font-semibold text-slate-900">{kit.name}</p>
                        {kit.description && (
                          <p className="mt-0.5 text-xs text-slate-500">{kit.description}</p>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <ul className="space-y-1">
                          {kit.items.map((item) => (
                            <li key={item.id} className="text-xs text-slate-700">
                              <span className="font-semibold tabular-nums">{item.quantity}×</span>{' '}
                              {item.brand} {item.model}{' '}
                              <span className="font-mono text-slate-500">({item.sku})</span>
                              {!item.catalogActive && (
                                <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                                  Inactivo en catálogo
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                        {hasInactiveItem && (
                          <p className="mt-1 text-[11px] text-amber-700">
                            Contiene productos desactivados; edita el kit antes de usarlo en ventas.
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            kit.active
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {kit.active ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <Can roles={SALES_MANAGEMENT_ROLES}>
                        <td className="px-3 py-3 align-top">
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              className={SECONDARY_BUTTON_CLASS}
                              disabled={saving || Boolean(togglingId)}
                              onClick={() => startEdit(kit)}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className={SECONDARY_BUTTON_CLASS}
                              disabled={saving || Boolean(togglingId)}
                              onClick={() => void toggleActive(kit)}
                            >
                              {togglingId === kit.id ? 'Procesando…' : kit.active ? 'Desactivar' : 'Activar'}
                            </button>
                          </div>
                        </td>
                      </Can>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
