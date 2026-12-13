import type { RoomView } from '@qwg/shared';
import { useGame } from '../game/GameContext';
import { getOpponent, secondsLeft } from '../game/selectors';
import { useServerNow } from '../hooks/useServerNow';
import { strings } from '../strings';

function OpponentDisconnected({ name, deadline }: { name: string; deadline: number | null }) {
  const now = useServerNow(250);
  const text =
    deadline === null
      ? strings.special.opponentGone(name)
      : strings.special.opponentDisconnected(name, secondsLeft(deadline, now));
  return (
    <div className="banner banner--warning" role="status" data-testid="opponent-disconnected">
      {text}
    </div>
  );
}

/** Connection problems: ours (socket reconnecting) and the opponent's. */
export function StatusBanners({ view }: { view: RoomView }) {
  const { status } = useGame();
  const opponent = getOpponent(view);
  return (
    <div className="banners">
      {status === 'reconnecting' && (
        <div className="banner banner--danger" role="status" data-testid="self-reconnecting">
          {strings.special.selfReconnecting}
        </div>
      )}
      {opponent && !opponent.connected && (
        <OpponentDisconnected name={opponent.name} deadline={opponent.reconnectDeadline} />
      )}
    </div>
  );
}
