import type { Letter } from './alphabet';

export type Phase =
  'WAITING_PLAYERS' | 'PICKING' | 'COUNTDOWN' | 'ANSWERING' | 'REVEAL' | 'READY_CHECK';

/** Normal: each player picks the opponent's letter. Basta: shared letter and topic. */
export type GameMode = 'normal' | 'basta';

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

/** Score and progress of the current match. Ids are public per-room ids. */
export interface MatchView {
  /** Number of rounds in the match. */
  roundsLimit: number;
  /** Rounds finished so far (time-up rounds count). */
  roundsPlayed: number;
  /** Points per player, keyed by public id. */
  scores: Record<string, number>;
  /** The round limit was reached with a tie: the next point wins. */
  suddenDeath: boolean;
  /** True once the match has a winner; "Play again" then starts a new match. */
  finished: boolean;
  /** Match winner (set when finished). */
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
  mode: GameMode;
  /** Time each player has to type a word, in ms. */
  writeMs: number;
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
  /** Basta topic of the current round (from COUNTDOWN onwards); null in Normal mode. */
  topic: string | null;
  /**
   * Basta "skip" votes for the current letter and topic (COUNTDOWN and
   * ANSWERING only). When every player voted, a new letter and topic are drawn.
   */
  skip: { you: boolean; opponent: boolean } | null;
  /** Current match; null for rooms with unlimited rounds (old clients). */
  match: MatchView | null;
  /** True when the last match was cancelled because a player left; cleared when a new match starts. */
  matchCancelled: boolean;
}

/** Room settings chosen by the creator. */
export interface CreateRoomPayload {
  name: string;
  /** Seats the computer player as the opponent, so the round starts at once. Not allowed in Basta. */
  vsBot?: boolean;
  /** Defaults to 'normal'. */
  mode?: GameMode;
  /** One of ROUND_OPTIONS. Omitted by old clients: unlimited rounds without score. */
  rounds?: number;
  /** Whole seconds in [WRITE_SECONDS_MIN, WRITE_SECONDS_MAX]. Defaults to 3. */
  writeSeconds?: number;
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
  'room:create': (payload: CreateRoomPayload, ack: Ack<RoomView>) => void;
  'room:join': (payload: { code: string; name: string }, ack: Ack<RoomView>) => void;
  'room:leave': (payload: Record<string, never>, ack?: Ack<null>) => void;
  'player:rename': (payload: { name: string }, ack?: Ack<null>) => void;
  'round:pickLetter': (payload: { letter: Letter }, ack?: Ack<null>) => void;
  'round:answer': (payload: { text: string }, ack?: Ack<null>) => void;
  'round:ready': (payload: Record<string, never>, ack?: Ack<null>) => void;
  /** Basta only: vote to skip the current letter and topic. */
  'round:skip': (payload: Record<string, never>, ack?: Ack<null>) => void;
  /** Clock sync: server answers with its current epoch ms. */
  'time:ping': (payload: { clientSentAt: number }, ack: (serverNow: number) => void) => void;
}

export interface ServerToClientEvents {
  /** Full room state for this player; sent on every change. */
  'room:state': (view: RoomView) => void;
  'room:error': (error: ErrorPayload) => void;
  'round:cancelled': (payload: { reason: CancelReason }) => void;
}
