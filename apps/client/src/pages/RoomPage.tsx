import type { RoomView } from '@qwg/shared';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ConnectingScreen } from '../components/ConnectingScreen';
import { MatchInfo } from '../components/MatchInfo';
import { RevealScreen } from '../components/RevealScreen';
import { RoundScreen } from '../components/RoundScreen';
import { RoomFullScreen, RoomNotFoundScreen } from '../components/SpecialScreens';
import { StatusBanners } from '../components/StatusBanners';
import { TopBar } from '../components/TopBar';
import { WaitingRoom } from '../components/WaitingRoom';
import { useGame } from '../game/GameContext';
import { loadCreateOptions } from '../lib/createOptions';

/** Renders the screen for the current phase. Pure function of the view. */
export function PhaseScreen({ view, onLeave }: { view: RoomView; onLeave: () => void }) {
  const { ready } = useGame();
  const inRound =
    view.phase === 'PICKING' || view.phase === 'COUNTDOWN' || view.phase === 'ANSWERING';
  return (
    <div className={inRound ? 'app-shell app-shell--round' : 'app-shell'}>
      {!inRound && <TopBar />}
      <StatusBanners view={view} />
      <main className="screen phase" data-testid="phase" data-phase={view.phase}>
        {view.phase === 'WAITING_PLAYERS' && (
          <>
            <MatchInfo view={view} />
            <WaitingRoom view={view} onLeave={onLeave} />
          </>
        )}
        {inRound && <RoundScreen key={view.round} view={view} />}
        {(view.phase === 'REVEAL' || view.phase === 'READY_CHECK') && (
          <RevealScreen view={view} onReady={ready} onLeave={onLeave} />
        )}
      </main>
    </div>
  );
}

export function RoomPage() {
  // Room codes are lowercase on the server; accept links typed in any case.
  const code = (useParams().code ?? '').toLowerCase();
  const { status, view, roomProblem, joinRoom, leaveRoom, createRoom } = useGame();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (code) joinRoom(code);
  }, [code, joinRoom]);

  const goHome = () => {
    leaveRoom();
    void navigate('/');
  };

  const createOwnRoom = async () => {
    setCreating(true);
    const newCode = await createRoom(loadCreateOptions());
    setCreating(false);
    if (newCode) void navigate(`/s/${newCode}`);
  };

  if (roomProblem === 'ROOM_FULL') {
    return (
      <RoomFullScreen
        creating={creating}
        onCreateRoom={() => void createOwnRoom()}
        onGoHome={goHome}
      />
    );
  }
  if (roomProblem === 'ROOM_NOT_FOUND') {
    return (
      <RoomNotFoundScreen
        creating={creating}
        onCreateRoom={() => void createOwnRoom()}
        onGoHome={goHome}
      />
    );
  }
  if (!view || view.code !== code) {
    return <ConnectingScreen reconnecting={status === 'reconnecting'} />;
  }
  return <PhaseScreen view={view} onLeave={goHome} />;
}
