import type { RoomView } from '@qwg/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ConnectingScreen } from '../components/ConnectingScreen';
import { MatchInfo } from '../components/MatchInfo';
import { RevealScreen } from '../components/RevealScreen';
import { RoundScreen } from '../components/RoundScreen';
import { RoomFullScreen, RoomNotFoundScreen } from '../components/SpecialScreens';
import { StatusBanners } from '../components/StatusBanners';
import { TopBar } from '../components/TopBar';
import { VersionFooter } from '../components/VersionFooter';
import { WaitingRoom } from '../components/WaitingRoom';
import { useGame } from '../game/GameContext';
import { loadCreateOptions } from '../lib/createOptions';
import { isRoomCode } from '../lib/roomCode';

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
      {/* Nothing should distract from a round in progress. */}
      {!inRound && <VersionFooter />}
    </div>
  );
}

/** Scrolling page frame for the screens shown before the room state arrives. */
function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell">
      {children}
      <VersionFooter />
    </div>
  );
}

export function RoomPage() {
  // Room codes are lowercase on the server; accept links typed in any case.
  const code = (useParams().code ?? '').toLowerCase();
  // Links from before codes became 6 characters (or mistyped ones) can never
  // match a room: say so at once instead of waiting on the server.
  const validCode = isRoomCode(code);
  const { status, view, roomProblem, joinRoom, leaveRoom, createRoom } = useGame();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (validCode) joinRoom(code);
  }, [code, validCode, joinRoom]);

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
      <Shell>
        <RoomFullScreen
          creating={creating}
          onCreateRoom={() => void createOwnRoom()}
          onGoHome={goHome}
        />
      </Shell>
    );
  }
  if (!validCode || roomProblem === 'ROOM_NOT_FOUND') {
    return (
      <Shell>
        <RoomNotFoundScreen
          creating={creating}
          onCreateRoom={() => void createOwnRoom()}
          onGoHome={goHome}
        />
      </Shell>
    );
  }
  if (!view || view.code !== code) {
    return (
      <Shell>
        <ConnectingScreen reconnecting={status === 'reconnecting'} />
      </Shell>
    );
  }
  return <PhaseScreen view={view} onLeave={goHome} />;
}
