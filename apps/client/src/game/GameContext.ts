import type { CreateRoomPayload, Letter, RoomView } from '@qwg/shared';
import { createContext, useContext } from 'react';
import type { Identity } from '../lib/identity';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

/** Join failures that replace the room screen with a dedicated special state. */
export type RoomProblem = 'ROOM_FULL' | 'ROOM_NOT_FOUND';

export interface Toast {
  id: number;
  message: string;
}

/** Everything the UI needs from the game connection. The UI only renders `view`. */
export interface GameApi {
  identity: Identity;
  status: ConnectionStatus;
  /** Milliseconds to add to `Date.now()` to get server time. */
  clockOffset: number;
  view: RoomView | null;
  roomProblem: RoomProblem | null;
  toasts: Toast[];
  /**
   * Creates a room and resolves with its code, or null on failure. With `vsBot`
   * the computer player takes the other seat and the round starts at once.
   * Omitted settings use the server defaults (Normal, unlimited rounds, 3 s).
   */
  createRoom: (options?: CreateRoomOptions) => Promise<string | null>;
  joinRoom: (code: string) => void;
  leaveRoom: () => void;
  pickLetter: (letter: Letter) => void;
  submitAnswer: (text: string) => void;
  ready: () => void;
  /** Basta: vote to skip the current letter and topic. */
  skip: () => void;
  rename: (name: string) => void;
  dismissToast: (id: number) => void;
}

export type CreateRoomOptions = Omit<CreateRoomPayload, 'name'>;

export const GameContext = createContext<GameApi | null>(null);

export function useGame(): GameApi {
  const game = useContext(GameContext);
  if (!game) throw new Error('useGame must be used inside <GameProvider>');
  return game;
}
