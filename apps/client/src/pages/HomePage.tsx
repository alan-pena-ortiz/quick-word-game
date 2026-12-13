import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { TopBar } from '../components/TopBar';
import { useGame } from '../game/GameContext';
import { useServerHealth } from '../hooks/useServerHealth';
import { strings } from '../strings';

function ServerNotice({ connected, onRetry }: { connected: boolean; onRetry: () => void }) {
  const health = useServerHealth();
  if (connected || health === 'ok' || health === 'checking') return null;
  if (health === 'error') {
    return (
      <div className="notice notice--danger" role="status" data-testid="server-notice">
        <p>{strings.home.serverDown}</p>
        <button type="button" className="button button--secondary" onClick={onRetry}>
          {strings.home.retry}
        </button>
      </div>
    );
  }
  return (
    <div className="notice" role="status" data-testid="server-notice">
      <span className="spinner spinner--small" aria-hidden="true" />
      <p>{strings.home.serverWaking}</p>
    </div>
  );
}

export function HomePage() {
  const { identity, status, view, createRoom, leaveRoom } = useGame();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [healthAttempt, setHealthAttempt] = useState(0);
  const connected = status === 'connected';
  // Coming back home (e.g. browser Back) frees the seat in the previous room.
  // Captured on mount only: creating a room from here must not leave it again.
  const [cameFromRoom] = useState(() => view !== null);
  useEffect(() => {
    if (cameFromRoom) leaveRoom();
  }, [cameFromRoom, leaveRoom]);

  const handleCreate = async () => {
    setCreating(true);
    const code = await createRoom();
    setCreating(false);
    if (code) void navigate(`/s/${code}`);
  };

  return (
    <div className="app-shell">
      <TopBar />
      <main className="screen screen--center home" data-testid="home">
        <div className="hero-letters" aria-hidden="true">
          <span>Q</span>
          <span>W</span>
          <span>G</span>
        </div>
        <h1 className="title title--xl">{strings.home.greeting(identity.name)}</h1>
        <p className="subtitle">{strings.tagline}</p>
        <p className="subtitle">{strings.home.pitch}</p>
        <button
          type="button"
          className="button button--primary button--big"
          data-testid="create-room"
          disabled={!connected || creating}
          onClick={() => void handleCreate()}
        >
          {!connected
            ? strings.home.connecting
            : creating
              ? strings.home.creating
              : strings.home.createRoom}
        </button>
        <ServerNotice
          key={healthAttempt}
          connected={connected}
          onRetry={() => setHealthAttempt((n) => n + 1)}
        />
        <p className="footnote">{strings.home.privacy}</p>
      </main>
    </div>
  );
}
