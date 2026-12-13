import { strings } from '../strings';

interface SpecialScreenProps {
  onCreateRoom: () => void;
  onGoHome: () => void;
  creating: boolean;
}

export function RoomFullScreen({ onCreateRoom, onGoHome, creating }: SpecialScreenProps) {
  return (
    <main className="screen screen--center" data-testid="room-full">
      <div className="card stack">
        <p className="emoji-hero" aria-hidden="true">
          🚪
        </p>
        <h1 className="title">{strings.special.roomFullTitle}</h1>
        <p className="subtitle">{strings.special.roomFullBody}</p>
        <button
          type="button"
          className="button button--primary"
          data-testid="create-my-room"
          disabled={creating}
          onClick={onCreateRoom}
        >
          {creating ? strings.home.creating : strings.special.createMine}
        </button>
        <button type="button" className="button button--ghost" onClick={onGoHome}>
          {strings.special.goHome}
        </button>
      </div>
    </main>
  );
}

export function RoomNotFoundScreen({ onCreateRoom, onGoHome, creating }: SpecialScreenProps) {
  return (
    <main className="screen screen--center" data-testid="room-not-found">
      <div className="card stack">
        <p className="emoji-hero" aria-hidden="true">
          👻
        </p>
        <h1 className="title">{strings.special.notFoundTitle}</h1>
        <p className="subtitle">{strings.special.notFoundBody}</p>
        <button
          type="button"
          className="button button--primary"
          data-testid="create-new-room"
          disabled={creating}
          onClick={onCreateRoom}
        >
          {creating ? strings.home.creating : strings.special.createNew}
        </button>
        <button type="button" className="button button--ghost" onClick={onGoHome}>
          {strings.special.goHome}
        </button>
      </div>
    </main>
  );
}
