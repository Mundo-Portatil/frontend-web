import { useState, type FormEvent } from 'react';
import { LABEL_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { PassSaleLine } from '../draftModels';

export function SalePassItemForm({ onAdd }: { onAdd: (line: PassSaleLine) => void }) {
  const [passOriginStore, setPassOriginStore] = useState('');
  const [passBrand, setPassBrand] = useState('');
  const [passModel, setPassModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [passAgreedCost, setPassAgreedCost] = useState('');
  const [error, setError] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!passOriginStore.trim() || !passBrand.trim() || !passModel.trim()) {
      setError('Completa tienda de origen, marca y modelo para el producto por pase.');
      return;
    }
    const qty = Number(quantity);
    const cost = passAgreedCost.trim() ? Number(passAgreedCost) : null;
    if (!Number.isInteger(qty) || qty <= 0) {
      setError('La cantidad debe ser un entero positivo.');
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
      unitPrice: 0,
      passAgreedCost: cost,
      isGift: false,
    });
    setPassOriginStore('');
    setPassBrand('');
    setPassModel('');
    setSerialNumber('');
    setQuantity('1');
    setPassAgreedCost('');
  }

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" aria-label="Agregar producto por pase de terceros">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Producto por pase (terceros)</h2>
        <p className="text-xs text-slate-500">No descuenta stock propio ni muestra «pase» en el ticket.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
          <span className={LABEL_CLASS}>Costo acordado (opcional)</span>
          <input type="number" min="0" step="0.01" className={TEXT_INPUT_CLASS} value={passAgreedCost} onChange={(e) => setPassAgreedCost(e.target.value)} />
        </label>
        <div className="sm:col-span-2 lg:col-span-3">
          <button type="submit" className={`${SECONDARY_BUTTON_CLASS} h-10`}>Agregar pase</button>
        </div>
      </form>
    </section>
  );
}
