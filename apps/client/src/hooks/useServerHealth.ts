import { useEffect, useState } from 'react';
import { SERVER_URL, SLOW_SERVER_MS } from '../lib/config';

export type HealthStatus = 'checking' | 'slow' | 'ok' | 'error';

const RETRY_MS = 3000;
const GIVE_UP_MS = 90_000;

/**
 * Pings `GET /health` to wake the server up (Render's free tier sleeps).
 * Reports `slow` once it takes longer than SLOW_SERVER_MS so the UI can tell
 * the user why nothing is happening yet. Remount the caller (e.g. via `key`)
 * to start a fresh check.
 */
export function useServerHealth(): HealthStatus {
  const [status, setStatus] = useState<HealthStatus>('checking');
  useEffect(() => {
    let cancelled = false;
    let retryTimer = 0;
    const startedAt = Date.now();
    const slowTimer = window.setTimeout(() => {
      if (!cancelled) setStatus((current) => (current === 'checking' ? 'slow' : current));
    }, SLOW_SERVER_MS);

    const check = async () => {
      try {
        const response = await fetch(`${SERVER_URL}/health`, { cache: 'no-store' });
        if (cancelled) return;
        if (response.ok) {
          window.clearTimeout(slowTimer);
          setStatus('ok');
          return;
        }
      } catch {
        // Network error or the server is still booting.
      }
      if (cancelled) return;
      if (Date.now() - startedAt > GIVE_UP_MS) {
        setStatus('error');
        return;
      }
      retryTimer = window.setTimeout(() => void check(), RETRY_MS);
    };
    void check();

    return () => {
      cancelled = true;
      window.clearTimeout(slowTimer);
      window.clearTimeout(retryTimer);
    };
  }, []);
  return status;
}
