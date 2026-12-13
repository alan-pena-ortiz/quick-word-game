import { useEffect, useState } from 'react';
import { SLOW_SERVER_MS } from '../lib/config';
import { strings } from '../strings';

/** Shown while we wait for the socket or the first room state. */
export function ConnectingScreen({ reconnecting = false }: { reconnecting?: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_SERVER_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <main className="screen screen--center" data-testid="connecting">
      <div className="spinner" aria-hidden="true" />
      <h1 className="title">
        {reconnecting ? strings.connecting.reconnecting : strings.connecting.title}
      </h1>
      {slow && <p className="subtitle">{strings.connecting.slow}</p>}
    </main>
  );
}
