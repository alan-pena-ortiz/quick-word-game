import type { RoomView } from '@qwg/shared';
import { strings } from '../strings';

/** Settings summary and match-cancelled notice shown while waiting for a player. */
export function MatchInfo({ view }: { view: RoomView }) {
  return (
    <>
      {view.matchCancelled && (
        <div className="notice notice--danger" role="status" data-testid="match-cancelled">
          <p>{strings.match.cancelled}</p>
        </div>
      )}
      <p className="match-summary" data-testid="match-summary">
        {strings.match.summary(view.mode, view.match?.roundsLimit ?? null, view.writeMs / 1000)}
      </p>
    </>
  );
}
