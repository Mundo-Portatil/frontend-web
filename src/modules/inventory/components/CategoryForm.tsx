import { useRef, useState, type FormEvent } from 'react';
import { CheckboxField } from '../../../components/forms/CheckboxField';
import { Notification } from '../../../components/notifications/Notification';
import { asAppError } from '../../../services/api/errors';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import { useAuthStore } from '../../../stores/authStore';
import type { Category } from '../models';
import { createCategory, updateCategory } from '../services/categoryService';

export function CategoryForm({ category, onSaved, onCancel, onBusyChange }: { category: Category | null; onSaved: () => void; onCancel: () => void; onBusyChange: (busy: boolean) => void }) {
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [active, setActive] = useState(category?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sendingRef = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendingRef.current || busy || !['ADMIN', 'ENCARGADO_ALMACEN'].includes(useAuthStore.getState().user?.role ?? '')) return;
    if (!name.trim()) { setError('El nombre es obligatorio.'); return; }
    sendingRef.current = true;
    setError(null); setBusy(true); onBusyChange(true);
    try {
      const payload = { name: name.trim(), description: description.trim(), active: category ? active : true };
      if (category) await updateCategory(category.id, payload);
      else await createCategory(payload);
      setName(''); setDescription(''); setActive(true);
      onSaved();
    } catch (reason) { setError(asAppError(reason).message); }
    finally { sendingRef.current = false; setBusy(false); onBusyChange(false); }
  }
  return <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
    <h2 className="text-lg font-semibold text-slate-900">{category ? 'Editar categoría' : 'Registrar categoría'}</h2>
    <p className="mt-1 text-sm text-slate-500">{category ? 'Actualiza el nombre, la descripción o el estado de la categoría.' : 'Crea una categoría para clasificar los productos del catálogo.'}</p>
    {error && <div className="mt-3"><Notification kind="error">{error}</Notification></div>}
    <form onSubmit={(event) => void submit(event)} noValidate className="mt-4">
      <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div><label htmlFor="category-name" className={LABEL_CLASS}>Nombre</label><input id="category-name" required value={name} onChange={(event) => setName(event.target.value)} className={TEXT_INPUT_CLASS} /></div>
        <div><label htmlFor="category-description" className={LABEL_CLASS}>Descripción</label><input id="category-description" value={description} onChange={(event) => setDescription(event.target.value)} className={TEXT_INPUT_CLASS} /></div>
        {category && (
          <div className="sm:col-span-2">
            <CheckboxField
              id="category-active"
              label="Activa"
              description="Las categorías inactivas no se pueden asignar a nuevos productos."
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
            />
          </div>
        )}
        <div className="flex flex-wrap gap-2 sm:col-span-2"><button disabled={busy} className={PRIMARY_BUTTON_CLASS}>{busy ? 'Guardando...' : category ? 'Guardar cambios' : 'Crear categoría'}</button>{category && <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={onCancel}>Cancelar</button>}</div>
      </fieldset>
    </form>
  </section>;
}
