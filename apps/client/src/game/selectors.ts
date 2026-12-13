import type { PlayerView, RoomView } from '@qwg/shared';

export function getMe(view: RoomView): PlayerView | undefined {
  return view.players.find((player) => player.playerId === view.you);
}

export function getOpponent(view: RoomView): PlayerView | undefined {
  return view.players.find((player) => player.playerId !== view.you);
}

export function playerName(view: RoomView, playerId: string): string {
  return view.players.find((player) => player.playerId === playerId)?.name ?? '?';
}

/** Whole seconds left until `deadline` (server ms), never negative. */
export function secondsLeft(deadline: number, serverNow: number): number {
  return Math.max(0, Math.ceil((deadline - serverNow) / 1000));
}

/** Fraction of a window of `totalMs` ending at `endsAt` that is still left, in [0, 1]. */
export function fractionLeft(endsAt: number, totalMs: number, serverNow: number): number {
  if (totalMs <= 0) return 0;
  return Math.min(1, Math.max(0, (endsAt - serverNow) / totalMs));
}
