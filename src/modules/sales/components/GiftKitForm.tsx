import { useRef, useState, type FormEvent } from 'react';
import { CheckboxField } from '../../../components/forms/CheckboxField';
import { Notification } from '../../../components/notifications/Notification';
import { asAppError } from '../../../services/api/errors';
import {
  LABEL_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  TEXT_INPUT_CLASS,
} from '../../../utils/formStyles';
import { CatalogProductPicker, type CatalogItem } from '../../inventory';
import type { GiftKit } from '../giftKitModels';
import { createGiftKit, updateGiftKit } from '../services/giftKitService';

interface DraftKitItem {
  catalogId: string;
  sku: string;
  brand: string;
  model: string;
  categoryName: string;
  isSerialized: boolean;
  catalogActive: boolean;
  quantity: number;
}

interface GiftKitFormProps {
  kit: GiftKit | null;
  onSaved: (saved: GiftKit, isEdit: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  onCancel: () => void;
}

export function GiftKitForm({ kit, onSaved, onBusyChange, onCancel }: GiftKitFormProps) {
  const [name, setName] = useState(kit?.name ?? '');
  const [description, setDescription] = useState(kit?.description ?? '');
  const [active, setActive] = useState(kit?.active ?? true);
  const [items, setItems] = useState<DraftKitItem[]>(() =>
    (kit?.items ?? []).map((item) => ({
      catalogId: item.catalogId,
      sku: item.sku,
      brand: item.brand,
      model: item.model,
      categoryName: item.categoryName,
      isSerialized: item.isSerialized,
      catalogActive: item.catalogActive,
      quantity: item.quantity,
    })),
  );
  const [pickedProduct, setPickedProduct] = useState<CatalogItem | null>(null);
  const [pickerKey, setPickerKey] = useState(0);
  const [pendingQty, setPendingQty] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyLockRef = useRef(false);

  function addItem() {
    setError(null);
    if (!pickedProduct) {
      setError('Selecciona un producto del catálogo para agregar al kit.');
      return;
    }
    if (items.some((entry) => entry.catalogId === pickedProduct.id)) {
      setError(`"${pickedProduct.brand} ${pickedProduct.model}" ya está incluido en el kit.`);
      return;
    }
    const qty = Number(pendingQty);
    if (!Number.isInteger(qty) || qty < 1) {
      setError('La cantidad del producto debe ser un entero mayor o igual a 1.');
      return;
    }
    setItems((current) => [
      ...current,
      {
        catalogId: pickedProduct.id,
        sku: pickedProduct.sku,
        brand: pickedProduct.brand,
        model: pickedProduct.model,
        categoryName: pickedProduct.categoryName ?? '',
        isSerialized: pickedProduct.isSerialized,
        catalogActive: pickedProduct.active,
        quantity: qty,
      },
    ]);
    setPickedProduct(null);
    setPendingQty('1');
    setPickerKey((value) => value + 1);
  }

  function updateItemQuantity(catalogId: string, nextRaw: string) {
    const parsed = Math.floor(Number(nextRaw));
    if (!Number.isFinite(parsed) || parsed < 1) return;
    setItems((current) =>
      current.map((entry) => (entry.catalogId === catalogId ? { ...entry, quantity: parsed } : entry)),
    );
  }

  function removeItem(catalogId: string) {
    setItems((current) => current.filter((entry) => entry.catalogId !== catalogId));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busyLockRef.current || busy) return;
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Ingresa un nombre para el kit de regalo.');
      return;
    }
    if (!items.length) {
      setError('Agrega al menos un producto del catálogo al kit.');
      return;
    }
    const inactiveItem = items.find((item) => !item.catalogActive);
    if (inactiveItem) {
      setError(
        `El producto "${inactiveItem.brand} ${inactiveItem.model}" está inactivo en el catálogo. Quítalo del kit antes de guardar.`,
      );
      return;
    }

    busyLockRef.current = true;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const payloadItems = items.map((item) => ({
        catalogId: item.catalogId,
        quantity: item.quantity,
      }));
      const saved = kit
        ? await updateGiftKit(kit.id, {
            name: trimmedName,
            description: description.trim() || null,
            active,
            items: payloadItems,
          })
        : await createGiftKit({
            name: trimmedName,
            description: description.trim() || null,
            active,
            items: payloadItems,
          });
      onSaved(saved, Boolean(kit));
    } catch (failure) {
      setError(asAppError(failure).message);
    } finally {
      busyLockRef.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      aria-label={kit ? `Editar kit ${kit.name}` : 'Nuevo kit de regalo'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-900">
          {kit ? `Editar kit: ${kit.name}` : 'Registrar nuevo kit de regalo'}
        </h3>
        <button type="button" disabled={busy} className={SECONDARY_BUTTON_CLASS} onClick={onCancel}>
          Cancelar
        </button>
      </div>

      {error && <Notification kind="error">{error}</Notification>}

      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className={LABEL_CLASS}>Nombre del kit *</span>
          <input
            type="text"
            className={TEXT_INPUT_CLASS}
            value={name}
            disabled={busy}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ej. Kit Laptop Básico"
          />
        </label>

        <label>
          <span className={LABEL_CLASS}>Descripción (opcional)</span>
          <input
            type="text"
            className={TEXT_INPUT_CLASS}
            value={description}
            disabled={busy}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Ej. Funda 15.6 + Mouse inalámbrico"
          />
        </label>
      </div>

      <CheckboxField
        id="gift-kit-active"
        label="Kit activo y disponible para usar en ventas"
        checked={active}
        disabled={busy}
        onChange={(event) => setActive(event.target.checked)}
      />

      <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:p-4">
        <h4 className="text-sm font-semibold text-slate-800">Productos incluidos en el kit</h4>
        <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-7">
            <CatalogProductPicker
              key={pickerKey}
              id="gift-kit-product-picker"
              activeOnly={true}
              disabled={busy}
              label="Buscar producto activo"
              onChange={(value) => {
                if (!value) setPickedProduct(null);
              }}
              onSelect={setPickedProduct}
            />
          </div>
          <label className="sm:col-span-2">
            <span className={LABEL_CLASS}>Cantidad</span>
            <input
              type="number"
              min="1"
              step="1"
              disabled={busy}
              className={TEXT_INPUT_CLASS}
              value={pendingQty}
              onChange={(event) => setPendingQty(event.target.value)}
            />
          </label>
          <div className="sm:col-span-3">
            <button
              type="button"
              disabled={busy || !pickedProduct}
              className={`${SECONDARY_BUTTON_CLASS} h-10 w-full`}
              onClick={addItem}
            >
              Agregar producto
            </button>
          </div>
        </div>

        {!items.length ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-3 text-center text-sm text-slate-500">
            Aún no hay productos agregados al kit.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {items.map((item) => (
              <li key={item.catalogId} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">
                    {item.brand} {item.model}{' '}
                    <span className="font-mono text-xs text-slate-500">· {item.sku}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {item.categoryName ? `${item.categoryName} · ` : ''}
                    {item.isSerialized ? 'Control por serie' : 'Control por cantidad'}
                    {!item.catalogActive && (
                      <span className="ml-2 font-semibold text-amber-700">
                        (Producto inactivo en catálogo)
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-600">
                    <span>Cant.</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      disabled={busy}
                      aria-label={`Cantidad de ${item.brand} ${item.model}`}
                      className={`${TEXT_INPUT_CLASS} w-20`}
                      value={item.quantity}
                      onChange={(event) => updateItemQuantity(item.catalogId, event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    className={SECONDARY_BUTTON_CLASS}
                    onClick={() => removeItem(item.catalogId)}
                  >
                    Quitar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <button type="submit" disabled={busy} className={PRIMARY_BUTTON_CLASS}>
          {busy ? 'Guardando…' : kit ? 'Guardar cambios' : 'Crear kit de regalo'}
        </button>
      </div>
    </form>
  );
}
