import { Component, Suspense, type ReactNode } from 'react';
import { LoadingState } from '../components/feedback/LoadingState';
import { SECONDARY_BUTTON_CLASS } from '../utils/formStyles';

/** A failed route download keeps navigation available instead of blanking the app. */
export class DeferredRoute extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <div role="alert" className="space-y-3 p-4 text-sm text-slate-700">
      <p>No se pudo abrir esta pantalla. Recarga la página para volver a intentarlo.</p>
      <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={() => window.location.reload()}>Recargar página</button>
    </div>;
    return <Suspense fallback={<LoadingState message="Abriendo pantalla…" className="p-4" />}>{this.props.children}</Suspense>;
  }
}
