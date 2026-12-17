import { useRef, useState, type FormEvent } from 'react';
import { CheckboxField } from '../../../components/forms/CheckboxField';
import { Notification } from '../../../components/notifications/Notification';
import { asAppError } from '../../../services/api/errors';
import { LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, TEXT_INPUT_CLASS } from '../../../utils/formStyles';
import type { Location } from '../../foundation/locations/models';
import { lookupHardware, scanHardware } from '../../inventory';
import type { PaymentMethod, ReceiptType, SaleDetail, WarrantyRecord, WarrantyType } from '../models';
import { getSaleDetail } from '../services/salesService';
import { createWarranty } from '../services/warrantyService';
import { PAYMENT_METHOD_LABELS, RECEIPT_TYPE_LABELS } from '../validation';

export function WarrantyCreatePanel({
  locations,
  defaultLocationId,
  onCancel,
  onCreated,
}: {
  locations: Location[];
  defaultLocationId: string;
  onCancel: () => void;
  onCreated: (record: WarrantyRecord) => void;
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [searching, setSearching] = useState(false);
  const [sale, setSale] = useState<SaleDetail | null>(null);
  const [returnedItemId, setReturnedItemId] = useState('');
  const [type, setType] = useState<WarrantyType>('DEVOLUCION_DINERO');
  const [locationId, setLocationId] = useState(defaultLocationId || (locations[0]?.id ?? ''));
  const [reason, setReason] = useState('');
  const [restockIds, setRestockIds] = useState<string[]>([]);

  // Replacement sale fields when CAMBIO_EQUIPO is chosen
  const [repSerialCode, setRepSerialCode] = useState('');
  const [repHardwareId, setRepHardwareId] = useState('');
  const [repLabel, setRepLabel] = useState('');
  const [repLocationId, setRepLocationId] = useState(defaultLocationId || (locations[0]?.id ?? ''));
  const [repPrice, setRepPrice] = useState('');
  const [repReceiptType, setRepReceiptType] = useState<ReceiptType>('BOLETA');
  const [repPaymentMethod, setRepPaymentMethod] = useState<PaymentMethod>('EFECTIVO');

  const [searchingSerial, setSearchingSerial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saleSearchLockRef = useRef(false);
  const repLookupLockRef = useRef(false);
  const submitLockRef = useRef(false);

  async function findSale(event: FormEvent) {
    event.preventDefault();
    if (saleSearchLockRef.current || searching || !searchTerm.trim()) return;
    saleSearchLockRef.current = true;
    setSearching(true);
    setError('');
    setSale(null);
    setReturnedItemId('');
    setRestockIds([]);
    try {
      const found = await getSaleDetail(searchTerm.trim());
      if (found.status === 'ANULADA') {
        setError('Esta venta ya fue anulada previamente.');
        return;
      }
      setSale(found);
      const firstSerial = found.items.find((i) => i.itemId);
      if (firstSerial?.itemId) setReturnedItemId(firstSerial.itemId);
      setRepReceiptType(found.receiptType);
    } catch (cause) {
      setError(asAppError(cause).message);
    } finally {
      saleSearchLockRef.current = false;
      setSearching(false);
    }
  }

  async function findReplacementSerial() {
    if (repLookupLockRef.current || searchingSerial || !repSerialCode.trim()) return;
    repLookupLockRef.current = true;
    setSearchingSerial(true);
    setError('');
    try {
      const unit = await lookupHardware(repSerialCode.trim()).catch(() => scanHardware(repSerialCode.trim()));
      if (unit.status !== 'EN_STOCK') {
        setError('La unidad de reemplazo no está disponible en stock.');
        return;
      }
      setRepHardwareId(unit.id);
      setRepLabel(`${unit.catalogName ?? 'Equipo'} (${unit.serialNumber})`);
      setRepLocationId(unit.locationId);
    } catch (cause) {
      setError(asAppError(cause).message);
    } finally {
      repLookupLockRef.current = false;
      setSearchingSerial(false);
    }
  }

  async function submitWarranty() {
    if (submitLockRef.current || busy) return;
    if (!sale || !returnedItemId || !locationId || !reason.trim()) {
      setError('Selecciona el comprobante, equipo devuelto, sede y motivo.');
      return;
    }
    if (type === 'CAMBIO_EQUIPO') {
      const price = Number(repPrice);
      if (!repHardwareId || !Number.isFinite(price) || price <= 0) {
        setError('Busca un equipo de reemplazo válido e ingresa un precio mayor a 0.');
        return;
      }
    }

    submitLockRef.current = true;
    setBusy(true);
    setError('');
    try {
      const record = await createWarranty({
        type,
        originalSaleId: sale.id,
        returnedHardwareItemId: returnedItemId,
        reason: reason.trim(),
        locationId,
        ...(restockIds.length ? { restockSaleItemIds: restockIds } : {}),
        ...(type === 'CAMBIO_EQUIPO'
          ? {
              replacementSale: {
                receiptType: repReceiptType,
                companyId: sale.companyId,
                locationId: sale.locationId,
                sellerUserId: sale.sellerUserId,
                customerDocType: sale.customerDocType,
                ...(sale.customerDocNumber ? { customerDocNumber: sale.customerDocNumber } : {}),
                ...(sale.customerName ? { customerName: sale.customerName } : {}),
                ...(sale.customerAddress ? { customerAddress: sale.customerAddress } : {}),
                paymentMethod: repPaymentMethod,
                items: [
                  {
                    isThirdPartyPass: false,
                    sourceLocationId: repLocationId,
                    hardwareItemId: repHardwareId,
                    quantity: 1,
                    unitPrice: Number(repPrice),
                    isGift: false,
                  },
                ],
              },
            }
          : {}),
      });
      onCreated(record);
    } catch (cause) {
      setError(asAppError(cause).message);
    } finally {
      submitLockRef.current = false;
      setBusy(false);
    }
  }

  const serialItems = sale?.items.filter((i) => i.itemId) ?? [];
  const otherOwnItems = sale?.items.filter((i) => !i.isThirdPartyPass && i.itemId !== returnedItemId) ?? [];

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" aria-label="Registrar garantía">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">Registrar operación de garantía</h2>
        <button type="button" disabled={busy} className={SECONDARY_BUTTON_CLASS} onClick={onCancel}>Cerrar</button>
      </div>

      {error && <Notification kind="error">{error}</Notification>}

      <form onSubmit={(e) => void findSale(e)} className="flex flex-wrap items-end gap-2">
        <label className="min-w-60 flex-1">
          <span className={LABEL_CLASS}>N° de comprobante o ID de venta *</span>
          <input
            className={TEXT_INPUT_CLASS}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Ej. B001-00000001"
          />
        </label>
        <button type="submit" disabled={searching} className={SECONDARY_BUTTON_CLASS}>
          {searching ? 'Buscando…' : 'Buscar venta'}
        </button>
      </form>

      {sale && (
        <div className="space-y-4 border-t border-slate-100 pt-4">
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <p className="font-semibold text-slate-900">
              {sale.receiptNumber}{sale.customerName ? ` · ${sale.customerName}` : ''} · Total S/ {sale.totalAmount.toFixed(2)}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className={LABEL_CLASS}>Modalidad *</span>
              <select className={TEXT_INPUT_CLASS} value={type} onChange={(e) => setType(e.target.value as WarrantyType)}>
                <option value="DEVOLUCION_DINERO">Devolución de dinero</option>
                <option value="CAMBIO_EQUIPO">Cambio por otro equipo</option>
              </select>
            </label>

            <label>
              <span className={LABEL_CLASS}>Equipo serializado devuelto *</span>
              <select className={TEXT_INPUT_CLASS} value={returnedItemId} onChange={(e) => setReturnedItemId(e.target.value)}>
                {!serialItems.length && <option value="">Sin series en esta venta</option>}
                {serialItems.map((i) => (
                  <option key={i.id} value={i.itemId ?? ''}>
                    {i.descriptionSnapshot} ({i.serialNumberSnapshot})
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className={LABEL_CLASS}>Sede de recepción *</span>
              <select className={TEXT_INPUT_CLASS} value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>{loc.name}</option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className={LABEL_CLASS}>Motivo de la garantía *</span>
            <textarea
              rows={2}
              className={`${TEXT_INPUT_CLASS} h-20 resize-none`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Describe la falla reportada"
            />
          </label>

          {otherOwnItems.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Otros ítems que regresan a stock (opcional)</p>
              {otherOwnItems.map((i) => (
                <CheckboxField
                  key={i.id}
                  id={`restock-${i.id}`}
                  label={`${i.descriptionSnapshot} (x${i.quantity})`}
                  checked={restockIds.includes(i.id)}
                  onChange={(e) =>
                    setRestockIds((curr) =>
                      e.target.checked ? [...curr, i.id] : curr.filter((id) => id !== i.id),
                    )
                  }
                />
              ))}
            </div>
          )}

          {type === 'CAMBIO_EQUIPO' && (
            <div className="space-y-3 rounded-lg border border-brand-200 bg-brand-50/40 p-3">
              <h3 className="text-sm font-semibold text-slate-900">Equipo de reemplazo (nueva venta)</h3>
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-48 flex-1">
                  <span className={LABEL_CLASS}>Serie de reemplazo *</span>
                  <input className={TEXT_INPUT_CLASS} value={repSerialCode} onChange={(e) => setRepSerialCode(e.target.value)} placeholder="Escanea o escribe serie" />
                </label>
                <button type="button" disabled={searchingSerial || busy} className={SECONDARY_BUTTON_CLASS} onClick={() => void findReplacementSerial()}>
                  {searchingSerial ? 'Validando…' : 'Validar serie'}
                </button>
              </div>
              {repLabel && <p className="text-xs font-medium text-emerald-800">Seleccionado: {repLabel}</p>}
              <div className="grid gap-3 sm:grid-cols-3">
                <label>
                  <span className={LABEL_CLASS}>Comprobante nuevo *</span>
                  <select className={TEXT_INPUT_CLASS} value={repReceiptType} onChange={(e) => setRepReceiptType(e.target.value as ReceiptType)}>
                    {(Object.keys(RECEIPT_TYPE_LABELS) as ReceiptType[]).map((t) => (
                      <option key={t} value={t}>{RECEIPT_TYPE_LABELS[t]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className={LABEL_CLASS}>Precio nuevo (S/) *</span>
                  <input type="number" min="0" step="0.01" className={TEXT_INPUT_CLASS} value={repPrice} onChange={(e) => setRepPrice(e.target.value)} />
                </label>
                <label>
                  <span className={LABEL_CLASS}>Método de pago *</span>
                  <select className={TEXT_INPUT_CLASS} value={repPaymentMethod} onChange={(e) => setRepPaymentMethod(e.target.value as PaymentMethod)}>
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).filter((m) => m !== 'MIXTO').map((m) => (
                      <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !returnedItemId} className={PRIMARY_BUTTON_CLASS} onClick={() => void submitWarranty()}>
              {busy ? 'Procesando…' : 'Confirmar garantía'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
