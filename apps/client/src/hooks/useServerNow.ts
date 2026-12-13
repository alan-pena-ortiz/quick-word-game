import { useEffect, useState } from 'react';
import { useGame } from '../game/GameContext';

/**
 * Current server time (epoch ms), re-rendering every `intervalMs` while
 * mounted. Uses requestAnimationFrame so timers pause in background tabs.
 */
export function useServerNow(intervalMs = 50): number {
  const { clockOffset } = useGame();
  const [now, setNow] = useState(() => Date.now() + clockOffset);
  useEffect(() => {
    let frame = 0;
    let last = 0;
    const tick = (time: number) => {
      if (time - last >= intervalMs) {
        last = time;
        setNow(Date.now() + clockOffset);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [clockOffset, intervalMs]);
  return now;
}
