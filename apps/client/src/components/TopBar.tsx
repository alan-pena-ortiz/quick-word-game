import { useState } from 'react';
import { useGame } from '../game/GameContext';
import { isSoundOn, setSoundOn } from '../lib/sounds';
import { strings } from '../strings';
import { NameForm } from './NameForm';

/** App header with the player's name and the ✏️ rename button. */
export function TopBar() {
  const { identity, rename } = useGame();
  const [editing, setEditing] = useState(false);
  const [soundOn, setSoundState] = useState(isSoundOn);
  const toggleSound = () => {
    setSoundOn(!soundOn);
    setSoundState(!soundOn);
  };

  return (
    <header className="top-bar">
      <span className="brand" aria-hidden="true">
        Q<span className="brand__accent">W</span>G
      </span>
      <div className="top-bar__player">
        <button
          type="button"
          className="icon-button"
          data-testid="sound-toggle"
          aria-pressed={soundOn}
          aria-label={soundOn ? strings.sound.on : strings.sound.off}
          title={soundOn ? strings.sound.on : strings.sound.off}
          onClick={toggleSound}
        >
          <span aria-hidden="true">{soundOn ? strings.sound.onIcon : strings.sound.offIcon}</span>
        </button>
        <span className="top-bar__name" data-testid="player-name">
          {identity.name}
        </span>
        <button
          type="button"
          className="icon-button"
          data-testid="rename-button"
          aria-label={strings.name.editLabel}
          onClick={() => setEditing(true)}
        >
          <span aria-hidden="true">{strings.name.editIcon}</span>
        </button>
      </div>
      {editing && (
        <div
          className="overlay"
          role="dialog"
          aria-modal="true"
          aria-label={strings.name.renameTitle}
        >
          <NameForm
            title={strings.name.renameTitle}
            initialName={identity.name}
            submitLabel={strings.name.save}
            onCancel={() => setEditing(false)}
            onSubmit={(name) => {
              rename(name);
              setEditing(false);
            }}
          />
        </div>
      )}
    </header>
  );
}
