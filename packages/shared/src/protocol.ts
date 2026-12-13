import type { Letter } from './alphabet';

export type Phase =
  'WAITING_PLAYERS' | 'PICKING' | 'COUNTDOWN' | 'ANSWERING' | 'REVEAL' | 'READY_CHECK';

export interface PlayerView {
  /**
   * Public, random per-room id of this seat. It is NOT the secret playerId sent
   * in the handshake, which the server never reveals to other players.
   */
  playerId: string;
  /** Display name, de-duplicated within the room (e.g. "Alan (2)"). */
  name: string;
  /** True for the computer player of a "play against the computer" room. */
  bot: boolean;
  connected: boolean;
  /** Epoch ms when a disconnected player's seat is released. */
  reconnectDeadline: number | null;
}

export interface AnswerView {
  /** Public per-room id (see PlayerView.playerId). */
  playerId: string;
  /** False when this player did not send a word (the round ended first). */
  answered: boolean;
  text: string;
  /** Whether the word starts with the right letter. Always false when not answered. */
  valid: boolean;
  /** Letter this player had to answer with. */
  letter: Letter;
  /** Player who chose that letter. */
  chosenBy: string;
  /** True when the letter was assigned randomly because the opponent did not pick. */
  randomLetter: boolean;
}

/** Why a round ended. */
export type RoundEndReason =
  /** A player sent a word with the right letter first: they win. */
  | 'VALID_WORD'
  /** A player sent a word with the wrong letter first: their opponent wins. */
  | 'INVALID_WORD'
  /** Nobody sent a word in time: nobody wins. */
  | 'TIME_UP';

/**
 * Result of a round. The first word sent ends the round for both players.
 * Ids are public per-room ids (see PlayerView.playerId).
 */
export interface RoundOutcome {
  reason: RoundEndReason;
  /** Player whose word ended the round; null when time ran out. */
  endedBy: string | null;
  /** Round winner; null when time ran out. */
  winner: string | null;
}

/**
 * Room state as seen by one specific player. Secret data (the opponent's
 * letter before the countdown, the opponent's answer before the reveal) is
 * never included.
 */
export interface RoomView {
  code: string;
  /** Your own public per-room id (see PlayerView.playerId). */
  you: string;
  phase: Phase;
  round: number;
  players: PlayerView[];
  /** Server epoch ms when the current phase ends (null when it has no deadline). */
  phaseEndsAt: number | null;
  /** Non-null only during PICKING. */
  picking: {
    /** Letter you chose for the opponent, if any. */
    yourPick: Letter | null;
    opponentPicked: boolean;
  } | null;
  /** Letter you must answer with (from COUNTDOWN onwards). */
  yourLetter: Letter | null;
  /** Non-null during COUNTDOWN and ANSWERING. */
  answering: {
    answerStartsAt: number;
    answerEndsAt: number;
    youAnswered: boolean;
    opponentAnswered: boolean;
  } | null;
  /** Available in REVEAL and READY_CHECK. */
  reveal: AnswerView[] | null;
  /** Who won the round and why. Available in REVEAL and READY_CHECK. */
  outcome: RoundOutcome | null;
  /** Player ids who pressed "Play again". */
  ready: string[];
}

export type ErrorCode =
  | 'ROOM_FULL'
  | 'ROOM_NOT_FOUND'
  | 'INVALID_NAME'
  | 'INVALID_PAYLOAD'
  | 'INVALID_PHASE'
  | 'NOT_IN_ROOM'
  | 'RATE_LIMITED'
  | 'TOO_MANY_ROOMS'
  /** Handshake rejected; delivered as a `connect_error` message, not via ack. */
  | 'INVALID_AUTH'
  /** Too many simultaneous connections from one IP; delivered as `connect_error`. */
  | 'TOO_MANY_CONNECTIONS';

export interface ErrorPayload {
  code: ErrorCode;
  message?: string;
}

export type CancelReason = 'PLAYER_DISCONNECTED' | 'PLAYER_LEFT';

export type Ack<T> = (response: { ok: true; data: T } | { ok: false; error: ErrorPayload }) => void;

export interface HandshakeAuth {
  /** Secret bearer id kept in localStorage. Never shown to other players. */
  playerId: string;
  name: string;
}

export interface ClientToServerEvents {
  /** `vsBot` seats the computer player as the opponent, so the round starts at once. */
  'room:create': (payload: { name: string; vsBot?: boolean }, ack: Ack<RoomView>) => void;
  'room:join': (payload: { code: string; name: string }, ack: Ack<RoomView>) => void;
  'room:leave': (payload: Record<string, never>, ack?: Ack<null>) => void;
  'player:rename': (payload: { name: string }, ack?: Ack<null>) => void;
  'round:pickLetter': (payload: { letter: Letter }, ack?: Ack<null>) => void;
  'round:answer': (payload: { text: string }, ack?: Ack<null>) => void;
  'round:ready': (payload: Record<string, never>, ack?: Ack<null>) => void;
  /** Clock sync: server answers with its current epoch ms. */
  'time:ping': (payload: { clientSentAt: number }, ack: (serverNow: number) => void) => void;
}

export interface ServerToClientEvents {
  /** Full room state for this player; sent on every change. */
  'room:state': (view: RoomView) => void;
  'room:error': (error: ErrorPayload) => void;
  'round:cancelled': (payload: { reason: CancelReason }) => void;
}
