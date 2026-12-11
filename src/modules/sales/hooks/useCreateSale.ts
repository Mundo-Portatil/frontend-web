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

  async function submit(draft: SaleDraft) {
    if (locked.current) return;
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
      return;
    }

    let input;
    try {
      input = toCreateSaleInput(draft);
    } catch (cause) {
      setError((cause as Error).message);
      return;
    }

    locked.current = true;
    setPhase('submitting');
    setError('');
    try {
      const result = await createSale(input);
      if (getAccessToken() !== session.current.token || useAuthStore.getState().user?.id !== session.current.id) {
        setPhase('unknown');
        return;
      }
      if (!matchesSaleResponse(result, input)) {
        setPhase('unknown');
        return;
      }
      setSale(result);
      setPhase('completed');
    } catch (cause) {
      const failure = asAppError(cause);
      if (failure.status !== undefined && failure.status >= 400 && failure.status < 500) {
        locked.current = false;
        setPhase('rejected');
        setError(failure.message);
      } else {
        setPhase('unknown');
      }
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
