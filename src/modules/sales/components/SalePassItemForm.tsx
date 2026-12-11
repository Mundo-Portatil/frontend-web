import { useState, type FormEvent } from 'react';
import { CheckboxField } from '../../../components/forms/CheckboxField';
import { LABEL_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { PassSaleLine } from '../draftModels';

export function SalePassItemForm({ onAdd }: { onAdd: (line: PassSaleLine) => void }) {
  const [passOriginStore, setPassOriginStore] = useState('');
  const [passBrand, setPassBrand] = useState('');
  const [passModel, setPassModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [passAgreedCost, setPassAgreedCost] = useState('');
  const [isGift, setIsGift] = useState(false);
  const [error, setError] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!passOriginStore.trim() || !passBrand.trim() || !passModel.trim()) {
      setError('Completa tienda de origen, marca y modelo para el producto por pase.');
      return;
    }
    const qty = Number(quantity);
    const price = isGift ? 0 : Number(unitPrice);
    const cost = passAgreedCost.trim() ? Number(passAgreedCost) : null;
    if (!Number.isInteger(qty) || qty <= 0) {
      setError('La cantidad debe ser un entero positivo.');
      return;
    }
    if (!isGift && (!unitPrice.trim() || !Number.isFinite(price) || price < 0)) {
      setError('Ingresa el precio de venta al cliente.');
      return;
    }
    if (cost !== null && (!Number.isFinite(cost) || cost < 0)) {
      setError('El costo acordado debe ser mayor o igual a cero.');
      return;
    }
    onAdd({
      lineId: `pass:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
      kind: 'pass',
      passOriginStore: passOriginStore.trim(),
      passBrand: passBrand.trim(),
      passModel: passModel.trim(),
      serialNumber: serialNumber.trim().toUpperCase(),
      quantity: qty,
      unitPrice: isGift ? 0 : price,
      passAgreedCost: cost,
      isGift,
    });
    setPassOriginStore('');
    setPassBrand('');
    setPassModel('');
    setSerialNumber('');
    setQuantity('1');
    setUnitPrice('');
    setPassAgreedCost('');
    setIsGift(false);
  }

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" aria-label="Agregar producto por pase de terceros">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Producto por pase (terceros)</h2>
        <p className="text-xs text-slate-500">No descuenta stock propio ni revela «pase» en el comprobante impreso.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label>
          <span className={LABEL_CLASS}>Tienda / puesto origen *</span>
          <input className={TEXT_INPUT_CLASS} value={passOriginStore} onChange={(e) => setPassOriginStore(e.target.value)} placeholder="Ej. Puesto 115 - Bolognesi" />
        </label>
        <label>
          <span className={LABEL_CLASS}>Marca *</span>
          <input className={TEXT_INPUT_CLASS} value={passBrand} onChange={(e) => setPassBrand(e.target.value)} />
        </label>
        <label>
          <span className={LABEL_CLASS}>Modelo *</span>
          <input className={TEXT_INPUT_CLASS} value={passModel} onChange={(e) => setPassModel(e.target.value)} />
        </label>
        <label>
          <span className={LABEL_CLASS}>Serie (opcional)</span>
          <input className={TEXT_INPUT_CLASS} value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
        </label>
        <label>
          <span className={LABEL_CLASS}>Cantidad *</span>
          <input type="number" min="1" step="1" className={TEXT_INPUT_CLASS} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </label>
        <label>
          <span className={LABEL_CLASS}>Precio venta (S/) *</span>
          <input type="number" min="0" step="0.01" disabled={isGift} className={TEXT_INPUT_CLASS} value={isGift ? '0' : unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
        </label>
        <label>
          <span className={LABEL_CLASS}>Costo acordado (opcional)</span>
          <input type="number" min="0" step="0.01" className={TEXT_INPUT_CLASS} value={passAgreedCost} onChange={(e) => setPassAgreedCost(e.target.value)} />
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <CheckboxField id="pass-gift" label="Regalo" checked={isGift} onChange={(e) => setIsGift(e.target.checked)} />
          <button type="submit" className={SECONDARY_BUTTON_CLASS}>Agregar pase</button>
        </div>
      </form>
    </section>
  );
}
