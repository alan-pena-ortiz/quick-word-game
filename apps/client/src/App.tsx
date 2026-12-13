import { useEffect, useState } from 'react';
import { Route, Routes, useMatch } from 'react-router';
import { NameForm } from './components/NameForm';
import { VersionFooter } from './components/VersionFooter';
import { Toasts } from './components/Toasts';
import { GameProvider } from './game/GameProvider';
import { useVisualViewport } from './hooks/useVisualViewport';
import { loadIdentity, setIdentityName, type Identity } from './lib/identity';
import { installAudioUnlock } from './lib/sounds';
import { HomePage } from './pages/HomePage';
import { RoomPage } from './pages/RoomPage';
import { strings } from './strings';

/** First visit: ask for the name once, then never again. */
function Welcome({ onDone }: { onDone: (identity: Identity) => void }) {
  const invited = useMatch('/s/:code') !== null;
  return (
    <div className="app-shell">
      <main className="screen screen--center" data-testid="welcome">
        <div className="hero-letters" aria-hidden="true">
          <span>Q</span>
          <span>W</span>
          <span>G</span>
        </div>
        <NameForm
          title={invited ? strings.name.invitedTitle : strings.name.welcomeTitle}
          subtitle={invited ? strings.name.invitedSubtitle : strings.tagline}
          submitLabel={strings.name.submit}
          onSubmit={(name) => onDone(setIdentityName(name))}
        />
      </main>
      <VersionFooter />
    </div>
  );
}

export function App() {
  useVisualViewport();
  useEffect(() => installAudioUnlock(), []);
  const [identity, setIdentity] = useState<Identity | null>(loadIdentity);

  if (!identity) {
    return <Welcome onDone={setIdentity} />;
  }

  return (
    <GameProvider identity={identity} onIdentityChange={setIdentity}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/s/:code" element={<RoomPage />} />
        <Route path="*" element={<HomePage />} />
      </Routes>
      <Toasts />
    </GameProvider>
  );
}
