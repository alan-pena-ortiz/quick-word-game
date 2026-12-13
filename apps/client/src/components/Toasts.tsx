import { useEffect } from 'react';
import { useGame, type Toast } from '../game/GameContext';
import { strings } from '../strings';

const TOAST_MS = 4500;

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast.id, onDismiss]);

  return (
    <div className="toast" data-testid="toast">
      <span>{toast.message}</span>
      <button
        type="button"
        className="toast__close"
        aria-label={strings.toasts.dismiss}
        onClick={() => onDismiss(toast.id)}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useGame();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={dismissToast} />
      ))}
    </div>
  );
}
