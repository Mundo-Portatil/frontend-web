import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Can } from '../../../../components/guards/Can';
import { EmptyState } from '../../../../components/feedback/EmptyState';
import { ErrorState } from '../../../../components/feedback/ErrorState';
import { LoadingState } from '../../../../components/feedback/LoadingState';
import { StatusIndicator } from '../../../../components/status/StatusIndicator';
import { Notification } from '../../../../components/notifications/Notification';
import { useRestoreFocus } from '../../../../hooks/useRestoreFocus';
import { asAppError, type AppError } from '../../../../services/api/errors';
import { getAccessToken } from '../../../../config/authToken';
import { useAuthStore } from '../../../../stores/authStore';
import {
  LABEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  TEXT_INPUT_CLASS,
  TEXT_INPUT_INVALID_CLASS,
} from '../../../../utils/formStyles';
import { formatDate } from '../../../../utils/formatDate';
import type { Company, CompanyQuery, UpdateCompanyInput } from '../models';
import { createCompany, listCompanies, updateCompany } from '../services/companyService';

type ActiveFilter = 'all' | 'active' | 'inactive';
interface FieldErrors { name?: string; ruc?: string; address?: string }

export function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [revision, setRevision] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [screenError, setScreenError] = useState<AppError | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [name, setName] = useState('');
  const [ruc, setRuc] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [receiptTerms, setReceiptTerms] = useState('');
  const [active, setActive] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const mounted = useRef(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const restoreFocus = useRestoreFocus(showForm, createButton);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    // A new filter replaces the prior request; its stale response is ignored.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoading(true);
    setScreenError(null);
    const query: CompanyQuery = {
      ...(activeFilter === 'all' ? {} : { active: activeFilter === 'active' }),
      ...(search ? { search } : {}),
    };
    void listCompanies(query, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setCompanies(data); })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setScreenError(asAppError(reason)); })
      .finally(() => { if (!controller.signal.aborted) setIsLoading(false); });
    return () => controller.abort();
  }, [activeFilter, revision, search]);

  function resetForm() {
    setEditing(null);
    setName(''); setRuc(''); setAddress(''); setPhone(''); setReceiptTerms(''); setActive(true);
    setFieldErrors({}); setShowForm(false);
    restoreFocus();
  }

  function startCreate() {
    setEditing(null);
    setName(''); setRuc(''); setAddress(''); setPhone(''); setReceiptTerms(''); setActive(true);
    setFieldErrors({}); setFeedback(null); setShowForm(true);
  }

  function startEdit(company: Company) {
    if (saving.current) return;
    setEditing(company);
    setName(company.name); setRuc(company.ruc); setAddress(company.address);
    setPhone(company.phone ?? ''); setReceiptTerms(company.receiptTerms ?? '');
    setActive(company.active);
    setFieldErrors({}); setFeedback(null); setShowForm(true);
  }

  function validate(): boolean {
    const errors: FieldErrors = {};
    if (!name.trim()) errors.name = 'El nombre es obligatorio.';
    if (!/^\d{11}$/.test(ruc.trim())) errors.ruc = 'El RUC debe tener exactamente 11 dígitos numéricos.';
    if (!address.trim()) errors.address = 'La dirección fiscal es obligatoria.';
    setFieldErrors(errors);
    if (errors.name) nameInput.current?.focus();
    return Object.keys(errors).length === 0;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const role = useAuthStore.getState().user?.role;
    if (saving.current || !['ADMIN', 'ENCARGADO_ALMACEN'].includes(role ?? '') || !validate()) return;

    const cleanPhone = phone.trim();
    const cleanTerms = receiptTerms.trim();
    const clean = {
      name: name.trim(),
      ruc: ruc.trim(),
      address: address.trim(),
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      ...(cleanTerms ? { receiptTerms: cleanTerms } : {}),
    };
    const payload: UpdateCompanyInput = editing ? {
      ...(clean.name !== editing.name ? { name: clean.name } : {}),
      ...(clean.ruc !== editing.ruc ? { ruc: clean.ruc } : {}),
      ...(clean.address !== editing.address ? { address: clean.address } : {}),
      ...(cleanPhone !== (editing.phone ?? '') ? { phone: cleanPhone || null } : {}),
      ...(cleanTerms !== (editing.receiptTerms ?? '') ? { receiptTerms: cleanTerms || null } : {}),
      ...(active !== editing.active ? { active } : {}),
    } : clean;
    if (editing && !Object.keys(payload).length) {
      setFeedback({ kind: 'success', message: 'No hay cambios para guardar.' });
      resetForm();
      return;
    }

    saving.current = true;
    setIsSaving(true); setFeedback(null);
    const token = getAccessToken();
    const accountId = useAuthStore.getState().user?.id;
    try {
      const savedCompany = editing
        ? await updateCompany(editing.id, payload)
        : await createCompany(clean);
      if (!mounted.current || getAccessToken() !== token || useAuthStore.getState().user?.id !== accountId) return;
      setFeedback({ kind: 'success', message: !editing
        ? 'Empresa de facturación creada correctamente.'
        : editing.active !== savedCompany.active
          ? savedCompany.active ? 'Empresa de facturación reactivada correctamente.' : 'Empresa de facturación desactivada correctamente.'
          : 'Empresa de facturación actualizada correctamente.' });
      resetForm();
      reload();
    } catch (reason) {
      if (mounted.current && getAccessToken() === token && useAuthStore.getState().user?.id === accountId) {
        setFeedback({ kind: 'error', message: asAppError(reason).message });
      }
    } finally {
      saving.current = false;
      if (mounted.current) setIsSaving(false);
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchDraft.trim());
  }

  const canEdit = Boolean(editing);
  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Empresas de facturación</h2>
          <p className="mt-1 text-sm text-slate-500">Administra las empresas propietarias de la mercancía y emisoras de comprobantes.</p>
        </div>
        <Can roles={['ADMIN', 'ENCARGADO_ALMACEN']}>
          <button ref={createButton} type="button" disabled={isSaving} aria-expanded={showForm} aria-controls="company-form-panel" onClick={showForm ? resetForm : startCreate} className={showForm ? SECONDARY_BUTTON_CLASS : PRIMARY_BUTTON_CLASS}>
            {showForm ? 'Cerrar formulario' : 'Registrar empresa de facturación'}
          </button>
        </Can>
      </header>

      <Can roles={['ADMIN', 'ENCARGADO_ALMACEN']}>
        <div id="company-form-panel" hidden={!showForm}>
          <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <h3 className="text-lg font-semibold text-slate-900">{canEdit ? 'Editar empresa de facturación' : 'Registrar empresa de facturación'}</h3>
            <p className="mt-1 text-sm text-slate-500">Registra la razón social, el RUC y la dirección fiscal.</p>
            {feedback?.kind === 'error' && <div className="mt-3"><Notification kind="error">{feedback.message}</Notification></div>}
            <form className="mt-4" onSubmit={(event) => void submit(event)} noValidate>
              <fieldset disabled={isSaving} className="grid min-w-0 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="company-name" className={LABEL_CLASS}>Razón social o nombre comercial</label>
                  <input ref={nameInput} id="company-name" autoComplete="organization" value={name} onChange={(event) => { setName(event.target.value); setFieldErrors((current) => ({ ...current, name: undefined })); }} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? 'company-name-error' : undefined} className={fieldErrors.name ? `${TEXT_INPUT_CLASS} ${TEXT_INPUT_INVALID_CLASS}` : TEXT_INPUT_CLASS} />
                  {fieldErrors.name && <p id="company-name-error" className="mt-1 text-sm text-red-600">{fieldErrors.name}</p>}
                </div>
                <div>
                  <label htmlFor="company-ruc" className={LABEL_CLASS}>RUC</label>
                  <input id="company-ruc" inputMode="numeric" autoComplete="off" maxLength={11} value={ruc} onChange={(event) => { setRuc(event.target.value); setFieldErrors((current) => ({ ...current, ruc: undefined })); }} aria-invalid={Boolean(fieldErrors.ruc)} aria-describedby={fieldErrors.ruc ? 'company-ruc-error' : undefined} className={fieldErrors.ruc ? `${TEXT_INPUT_CLASS} ${TEXT_INPUT_INVALID_CLASS}` : TEXT_INPUT_CLASS} />
                  {fieldErrors.ruc && <p id="company-ruc-error" className="mt-1 text-sm text-red-600">{fieldErrors.ruc}</p>}
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="company-address" className={LABEL_CLASS}>Dirección fiscal</label>
                  <textarea id="company-address" autoComplete="street-address" rows={2} value={address} onChange={(event) => { setAddress(event.target.value); setFieldErrors((current) => ({ ...current, address: undefined })); }} aria-invalid={Boolean(fieldErrors.address)} aria-describedby={fieldErrors.address ? 'company-address-error' : undefined} className={`${TEXT_INPUT_CLASS} h-24 resize-none overflow-y-auto${fieldErrors.address ? ` ${TEXT_INPUT_INVALID_CLASS}` : ''}`} />
                  {fieldErrors.address && <p id="company-address-error" className="mt-1 text-sm text-red-600">{fieldErrors.address}</p>}
                </div>
                <div>
                  <label htmlFor="company-phone" className={LABEL_CLASS}>Teléfono / WhatsApp (opcional)</label>
                  <input id="company-phone" autoComplete="tel" maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} className={TEXT_INPUT_CLASS} placeholder="Ej. 952 000 000" />
                </div>
                <div className={editing ? '' : 'sm:col-span-2'}>
                  <label htmlFor="company-receipt-terms" className={LABEL_CLASS}>Términos de garantía en ticket (opcional)</label>
                  <textarea id="company-receipt-terms" rows={2} maxLength={500} value={receiptTerms} onChange={(event) => setReceiptTerms(event.target.value)} className={`${TEXT_INPUT_CLASS} h-20 resize-none overflow-y-auto`} placeholder="Ej. Garantía de 12 meses por fallas de fábrica." />
                </div>
                {editing && <div className="sm:col-span-2"><label htmlFor="company-active" className={LABEL_CLASS}>Estado de la empresa</label><select id="company-active" value={String(active)} onChange={(event) => setActive(event.target.value === 'true')} className={TEXT_INPUT_CLASS}><option value="true">Activa</option><option value="false">Inactiva</option></select></div>}
                <div className="flex flex-wrap gap-2 sm:col-span-2">
                  <button disabled={isSaving} className={PRIMARY_BUTTON_CLASS}>{isSaving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Crear empresa de facturación'}</button>
                  <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={resetForm} disabled={isSaving}>Cancelar</button>
                </div>
              </fieldset>
            </form>
          </section>
        </div>
      </Can>

      {feedback?.kind === 'success' && <Notification kind="success">{feedback.message}</Notification>}

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <form onSubmit={submitSearch} className="flex w-full min-w-0 flex-wrap items-end gap-3 lg:w-auto">
            <div className="min-w-48 flex-1">
              <label htmlFor="company-search" className={LABEL_CLASS}>Buscar por razón social o RUC</label>
              <input id="company-search" type="search" value={searchDraft} onChange={(event) => { const val = event.target.value; setSearchDraft(val); if (!val.trim() && search) setSearch(''); }} className={TEXT_INPUT_CLASS} />
            </div>
            <button type="submit" className={SECONDARY_BUTTON_CLASS} disabled={isLoading}>Buscar</button>
            {search && <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={() => { setSearchDraft(''); setSearch(''); }}>Limpiar búsqueda</button>}
          </form>
          <div className="flex flex-wrap items-end gap-3">
            <div><label htmlFor="company-filter" className={LABEL_CLASS}>Estado de empresas de facturación</label><select id="company-filter" value={activeFilter} onChange={(event) => setActiveFilter(event.target.value as ActiveFilter)} className={TEXT_INPUT_CLASS}><option value="all">Todas</option><option value="active">Activas</option><option value="inactive">Inactivas</option></select></div>
            <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={reload} disabled={isLoading || isSaving}>Recargar</button>
          </div>
        </div>

        {screenError ? (
          <ErrorState error={screenError} onRetry={isSaving ? undefined : reload} />
        ) : isLoading ? (
          <LoadingState message="Cargando empresas de facturación..." />
        ) : !companies.length ? (
          <EmptyState message={search || activeFilter !== 'all' ? 'No se encontraron empresas de facturación con estos filtros.' : 'No hay empresas de facturación disponibles.'} />
        ) : (
          <div role="region" aria-label="Listado de empresas de facturación" tabIndex={0} className="overflow-x-auto rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50"><tr className="text-left text-slate-600">
                <th scope="col" className="px-3 py-2 font-medium">Razón social o nombre</th>
                <th scope="col" className="px-3 py-2 font-medium">RUC</th>
                <th scope="col" className="px-3 py-2 font-medium">Dirección fiscal</th>
                <th scope="col" className="px-3 py-2 font-medium">Estado</th>
                <th scope="col" className="px-3 py-2 font-medium">Registrada</th>
                <Can roles={['ADMIN', 'ENCARGADO_ALMACEN']}><th scope="col" className="px-3 py-2 font-medium">Acciones</th></Can>
              </tr></thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {companies.map((company) => <tr key={company.id}>
                  <td className="px-3 py-2 text-slate-900">{company.name}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-700">{company.ruc}</td>
                  <td className="max-w-sm px-3 py-2 text-slate-700">{company.address}</td>
                  <td className="px-3 py-2"><StatusIndicator tone={company.active ? 'success' : 'neutral'}>{company.active ? 'Activa' : 'Inactiva'}</StatusIndicator></td>
                  <td className="whitespace-nowrap px-3 py-2 text-slate-700">{formatDate(company.createdAt)}</td>
                  <Can roles={['ADMIN', 'ENCARGADO_ALMACEN']}><td className="px-3 py-2"><button type="button" className={SECONDARY_BUTTON_CLASS} onClick={() => startEdit(company)} disabled={isSaving}>Editar</button></td></Can>
                </tr>)}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
