import type { RoomView } from '@qwg/shared';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { GameContext, type GameApi } from '../game/GameContext';

export const ME = 'player-me';
export const OPPONENT = 'player-opp';

export function makeView(overrides: Partial<RoomView> = {}): RoomView {
  return {
    code: 'abcd23',
    you: ME,
    phase: 'WAITING_PLAYERS',
    round: 1,
    players: [
      { playerId: ME, name: 'Alan', bot: false, connected: true, reconnectDeadline: null },
      { playerId: OPPONENT, name: 'Andrea', bot: false, connected: true, reconnectDeadline: null },
    ],
    phaseEndsAt: null,
    picking: null,
    yourLetter: null,
    answering: null,
    reveal: null,
    outcome: null,
    ready: [],
    mode: 'normal',
    writeMs: 3000,
    topic: null,
    match: null,
    matchCancelled: false,
    skip: null,
    ...overrides,
  };
}

export function makeGame(overrides: Partial<GameApi> = {}): GameApi {
  return {
    identity: { playerId: ME, name: 'Alan' },
    status: 'connected',
    clockOffset: 0,
    view: null,
    roomProblem: null,
    toasts: [],
    createRoom: vi.fn(async () => 'newroom1'),
    joinRoom: vi.fn(),
    leaveRoom: vi.fn(),
    pickLetter: vi.fn(),
    submitAnswer: vi.fn(),
    ready: vi.fn(),
    skip: vi.fn(),
    rename: vi.fn(),
    dismissToast: vi.fn(),
    ...overrides,
  };
}

export function renderWithGame(ui: ReactElement, game: GameApi = makeGame(), route = '/') {
  const result = render(
    <MemoryRouter initialEntries={[route]}>
      <GameContext.Provider value={game}>{ui}</GameContext.Provider>
    </MemoryRouter>,
  );
  return { ...result, game };
}
