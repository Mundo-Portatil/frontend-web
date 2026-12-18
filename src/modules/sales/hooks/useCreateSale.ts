import { useRef, useState } from 'react';
import { getAccessToken } from '../../../config/authToken';
import { asAppError } from '../../../services/api/errors';
import { useAuthStore } from '../../../stores/authStore';
import type { SaleDraft } from '../draftModels';
import type { SaleDetail } from '../models';
import { canRegisterSale } from '../permissions';
import { createSale } from '../services/salesService';
import { matchesSaleResponse, toCreateSaleInput } from '../validation';

export function useCreateSale() {
  const [phase, setPhase] = useState<'editing' | 'submitting' | 'completed' | 'rejected' | 'unknown'>('editing');
  const [error, setError] = useState('');
  const [sale, setSale] = useState<SaleDetail | null>(null);
  const locked = useRef(false);
  const session = useRef({ token: getAccessToken(), id: useAuthStore.getState().user?.id });

  async function submit(
    draft: SaleDraft,
    strictSingleCompany = false,
  ): Promise<SaleDetail | null> {
    if (locked.current) return null;
    const auth = useAuthStore.getState();
    if (
      auth.status !== 'authenticated' ||
      !auth.user?.active ||
      !canRegisterSale(auth.user.role) ||
      auth.user.id !== session.current.id ||
      getAccessToken() !== session.current.token ||
      !session.current.token
    ) {
      setError('No cuentas con permisos vigentes o la sesión cambió.');
      return null;
    }

    let input;
    try {
      input = toCreateSaleInput(draft, strictSingleCompany);
    } catch (cause) {
      setError((cause as Error).message);
      return null;
    }

    locked.current = true;
    setPhase('submitting');
    setError('');
    try {
      const result = await createSale(input);
      if (useAuthStore.getState().user?.id !== session.current.id) {
        setError('La sesión cambió durante el envío. Revisa el historial antes de reintentar.');
        setPhase('unknown');
        return null;
      }
      if (!matchesSaleResponse(result, input)) {
        setError('La respuesta del servidor no coincide con el comprobante enviado. Revisa el historial antes de reintentar.');
        setPhase('unknown');
        return null;
      }
      setSale(result);
      setPhase('completed');
      return result;
    } catch (cause) {
      const failure = asAppError(cause);
      if (failure.status !== undefined && failure.status >= 400 && failure.status < 500) {
        locked.current = false;
        setPhase('rejected');
        setError(failure.message);
      } else {
        setError(`No se pudo confirmar si la venta se emitió (${failure.message}). Revisa el historial antes de reintentar.`);
        setPhase('unknown');
      }
      return null;
    }
  }

  function reset() {
    if (phase !== 'completed') return;
    locked.current = false;
    setSale(null);
    setError('');
    setPhase('editing');
    session.current = { token: getAccessToken(), id: useAuthStore.getState().user?.id };
  }

  return { phase, error, sale, submit, reset };
}
