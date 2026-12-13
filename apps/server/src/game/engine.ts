import { randomUUID } from 'node:crypto';
import {
  ANSWER_GRACE_MS,
  ANSWER_MS,
  BASTA_ALPHABET,
  BASTA_TOPICS,
  COUNTDOWN_SECONDS,
  MAX_PLAYERS,
  PICK_SECONDS,
  firstLetterValidator,
  isLetter,
  isValidName,
  normalizeAnswer,
  normalizeName,
  randomLetter,
  randomLetterFrom,
  randomTopic,
} from '@qwg/shared';
import type {
  AnswerView,
  CancelReason,
  ErrorCode,
  GameMode,
  Letter,
  MatchView,
  Phase,
  PlayerView,
  RoomView,
  RoundEndReason,
  RoundOutcome,
  WordValidator,
} from '@qwg/shared';
import { botWord } from './botWords';
import { TopicHistory } from './topicHistory';

// ---------------------------------------------------------------------------
// Injectable dependencies
// ---------------------------------------------------------------------------

export interface Clock {
  /** Current epoch time in milliseconds. */
  now(): number;
}

export type TimerHandle = unknown;

export interface Scheduler {
  setTimeout(callback: () => void, delayMs: number): TimerHandle;
  clearTimeout(handle: TimerHandle): void;
}

export const systemClock: Clock = { now: () => Date.now() };

export const systemScheduler: Scheduler = {
  setTimeout: (callback, delayMs) => {
    const handle = setTimeout(callback, delayMs);
    // Game timers must never keep the process alive on shutdown.
    handle.unref?.();
    return handle;
  },
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface Timings {
  pickMs: number;
  countdownMs: number;
  answerMs: number;
  answerGraceMs: number;
  reconnectGraceMs: number;
  /** The computer player picks a letter after a random delay in this range. */
  botPickMs: readonly [number, number];
  /** The computer player answers after a random delay in this range (from answer start). */
  botAnswerMs: readonly [number, number];
  /** The computer player presses "Play again" this long after the reveal. */
  botReadyMs: number;
}

export const DEFAULT_TIMINGS: Timings = {
  pickMs: PICK_SECONDS * 1000,
  countdownMs: COUNTDOWN_SECONDS * 1000,
  answerMs: ANSWER_MS,
  answerGraceMs: ANSWER_GRACE_MS,
  reconnectGraceMs: 30_000,
  botPickMs: [800, 2500],
  botAnswerMs: [1500, 2900],
  botReadyMs: 1200,
};

export interface GameRoomListener {
  /** Called after every observable state change. */
  onChange?(room: GameRoom): void;
  /** Called when a round in progress is cancelled (before the matching onChange). */
  onCancelled?(room: GameRoom, reason: CancelReason): void;
  /** Called when a disconnected player's seat is released after the grace period. */
  onSeatReleased?(room: GameRoom, playerId: string): void;
}

/** Settings chosen by the room creator. */
export interface RoomSettings {
  mode: GameMode;
  /** Rounds per match; null keeps v1 behaviour (unlimited rounds, no score). */
  rounds: number | null;
  /** Time each player has to type a word. Overrides Timings.answerMs. */
  answerMs?: number;
}

export const DEFAULT_SETTINGS: RoomSettings = { mode: 'normal', rounds: null };

export interface GameRoomOptions {
  clock?: Clock;
  scheduler?: Scheduler;
  /** Returns a float in [0, 1). Used for random letters. */
  random?: () => number;
  validator?: WordValidator;
  timings?: Partial<Timings>;
  listener?: GameRoomListener;
  settings?: Partial<RoomSettings>;
  /** Shared memory of recent Basta topics per player, across rooms. */
  topicHistory?: TopicHistory;
}

export type EngineResult = { ok: true } | { ok: false; code: ErrorCode; message: string };

const OK: EngineResult = { ok: true };

function fail(code: ErrorCode, message: string): EngineResult {
  return { ok: false, code, message };
}

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

interface PlayerState {
  /** Secret handshake id. Never sent to clients. */
  playerId: string;
  /** Random per-room id that identifies this seat in every client view. */
  publicId: string;
  /** Computer player: always connected, driven by the room's own timers. */
  bot: boolean;
  /** Normalized name as the player typed it. */
  baseName: string;
  /** Name shown to everyone, de-duplicated within the room. */
  displayName: string;
  connected: boolean;
  reconnectDeadline: number | null;
  releaseTimer: TimerHandle | null;
}

interface Pick {
  letter: Letter;
  random: boolean;
}

interface Answer {
  text: string;
  valid: boolean;
}

/** Round result with secret player ids; views map them to public ids. */
interface Outcome {
  reason: RoundEndReason;
  endedBy: string | null;
  winner: string | null;
}

// ---------------------------------------------------------------------------
// GameRoom: one room and its round state machine
// ---------------------------------------------------------------------------

/**
 * Pure room/round state machine. It owns no sockets: callers feed it player
 * actions and render per-player views with `viewFor`. All timing comes from
 * the injected clock and scheduler, so tests can drive it with fake time.
 *
 * Phases: WAITING_PLAYERS → PICKING → COUNTDOWN → ANSWERING → REVEAL →
 * READY_CHECK → PICKING. The first word sent during ANSWERING ends the round
 * for both players: a word with the right letter wins, a wrong one hands the
 * win to the opponent. If nobody sends a word in time, nobody wins. A disconnect or leave during PICKING, COUNTDOWN or
 * ANSWERING cancels the round and returns to WAITING_PLAYERS; the next round
 * starts at PICKING as soon as both seats are filled and connected again.
 *
 * Basta mode skips PICKING: both players get the same random letter (from
 * BASTA_ALPHABET) and a random topic, and the round goes straight to COUNTDOWN.
 *
 * With a round limit, each round won gives 1 point. When the limit is reached
 * and one player leads, the match is finished; on a tie, every further round
 * is sudden death. "Play again" after a finished match starts a new match.
 * A player leaving (or losing their seat) cancels the match.
 */
export class GameRoom {
  readonly code: string;
  readonly createdAt: number;

  private readonly clock: Clock;
  private readonly scheduler: Scheduler;
  private readonly random: () => number;
  private readonly validator: WordValidator;
  private readonly timings: Timings;
  private readonly listener: GameRoomListener;
  private readonly mode: GameMode;
  private readonly topicHistory: TopicHistory;
  private readonly roundsLimit: number | null;

  private players: PlayerState[] = [];
  private phase: Phase = 'WAITING_PLAYERS';
  private round = 0;
  private phaseEndsAt: number | null = null;
  private phaseTimer: TimerHandle | null = null;
  /** Pick made by a player, i.e. the letter their opponent must answer with. */
  private picks = new Map<string, Pick>();
  /** Words sent this round. The first one ends the round, so it holds at most one. */
  private answers = new Map<string, Answer>();
  private outcome: Outcome | null = null;
  private readyIds = new Set<string>();
  private answerStartsAt: number | null = null;
  private answerEndsAt: number | null = null;
  /** Epoch ms since which no player is connected (null while someone is connected). */
  private idleSince: number;
  private disposed = false;
  /** Pending actions of the computer player in the current round. */
  private botTimers = new Set<TimerHandle>();
  /** Basta topic of the current round. */
  private topic: string | null = null;
  /**
   * Basta topics already drawn in this room, across matches. None comes up
   * again until every topic was used.
   */
  private usedTopics = new Set<string>();
  /** Players who voted to skip the current Basta letter and topic. */
  private skipVotes = new Set<string>();
  /** Match points per secret player id (only for rooms with a round limit). */
  private scores = new Map<string, number>();
  private roundsPlayed = 0;
  private matchWinner: string | null = null;
  /** The last match was cancelled because a player left; cleared by the next match. */
  private matchCancelled = false;

  constructor(code: string, options: GameRoomOptions = {}) {
    this.code = code;
    this.clock = options.clock ?? systemClock;
    this.scheduler = options.scheduler ?? systemScheduler;
    this.random = options.random ?? Math.random;
    this.validator = options.validator ?? firstLetterValidator;
    const settings = { ...DEFAULT_SETTINGS, ...options.settings };
    this.mode = settings.mode;
    this.roundsLimit = settings.rounds;
    this.timings = {
      ...DEFAULT_TIMINGS,
      ...options.timings,
      ...(settings.answerMs !== undefined ? { answerMs: settings.answerMs } : {}),
    };
    this.listener = options.listener ?? {};
    this.topicHistory = options.topicHistory ?? new TopicHistory();
    this.createdAt = this.clock.now();
    this.idleSince = this.createdAt;
  }

  // ----- Queries -----------------------------------------------------------

  get currentPhase(): Phase {
    return this.phase;
  }

  get currentRound(): number {
    return this.round;
  }

  get gameMode(): GameMode {
    return this.mode;
  }

  get playerIds(): string[] {
    return this.players.map((p) => p.playerId);
  }

  hasPlayer(playerId: string): boolean {
    return this.findPlayer(playerId) !== undefined;
  }

  isConnected(playerId: string): boolean {
    return this.findPlayer(playerId)?.connected ?? false;
  }

  /** Seats taken, connected or not (a disconnected seat is kept for its grace period). */
  get playerCount(): number {
    return this.players.length;
  }

  /** Seats taken by people (the computer player does not count). */
  get humanCount(): number {
    return this.players.filter((p) => !p.bot).length;
  }

  get hasBot(): boolean {
    return this.players.some((p) => p.bot);
  }

  /** Connected people (the computer player does not count). */
  get connectedCount(): number {
    return this.players.filter((p) => p.connected && !p.bot).length;
  }

  /** Epoch ms since which no person is connected, or null if someone is. */
  get emptySince(): number | null {
    return this.connectedCount === 0 ? this.idleSince : null;
  }

  isExpired(now: number, ttlMs: number): boolean {
    const since = this.emptySince;
    return since !== null && now - since >= ttlMs;
  }

  // ----- Player lifecycle --------------------------------------------------

  /**
   * Seats a new player, or reclaims the seat of a known playerId (reconnection,
   * also from a new socket after a page reload). Marks the player connected.
   */
  join(playerId: string, rawName: string): EngineResult {
    if (this.disposed) return fail('ROOM_NOT_FOUND', 'Room no longer exists');
    const name = normalizeName(rawName);
    if (!isValidName(name)) return fail('INVALID_NAME', 'Name must be 2-20 characters');

    const existing = this.findPlayer(playerId);
    if (existing) {
      let changed = false;
      if (existing.baseName !== name) {
        existing.baseName = name;
        existing.displayName = this.dedupName(name, playerId);
        changed = true;
      }
      if (!existing.connected) {
        this.markConnected(existing);
        changed = true;
      }
      if (this.maybeStartRound()) changed = true;
      if (changed) this.emitChange();
      return OK;
    }

    if (this.players.length >= MAX_PLAYERS) return fail('ROOM_FULL', 'Room is full');

    const player: PlayerState = {
      playerId,
      publicId: randomUUID(),
      bot: false,
      baseName: name,
      displayName: this.dedupName(name, playerId),
      connected: false,
      reconnectDeadline: null,
      releaseTimer: null,
    };
    this.players.push(player);
    this.markConnected(player);
    this.maybeStartRound();
    this.emitChange();
    return OK;
  }

  /**
   * Seats the computer player. Its id cannot collide with a person's: handshake
   * ids are UUIDs and this one is not. It is always connected and never sends
   * events of its own; the room schedules its moves.
   */
  addBot(name: string): EngineResult {
    if (this.disposed) return fail('ROOM_NOT_FOUND', 'Room no longer exists');
    if (this.players.length >= MAX_PLAYERS) return fail('ROOM_FULL', 'Room is full');
    const playerId = `bot:${randomUUID()}`;
    this.players.push({
      playerId,
      publicId: randomUUID(),
      bot: true,
      baseName: name,
      displayName: this.dedupName(name, playerId),
      connected: true,
      reconnectDeadline: null,
      releaseTimer: null,
    });
    this.maybeStartRound();
    this.emitChange();
    return OK;
  }

  /** Reclaims an existing seat without changing the name (e.g. a socket reconnecting). */
  reconnect(playerId: string): EngineResult {
    if (this.disposed) return fail('ROOM_NOT_FOUND', 'Room no longer exists');
    const player = this.findPlayer(playerId);
    if (!player) return fail('NOT_IN_ROOM', 'Player is not in this room');
    if (player.connected) return OK;
    this.markConnected(player);
    this.maybeStartRound();
    this.emitChange();
    return OK;
  }

  /** The player's last socket went away: start the reconnect grace period. */
  disconnect(playerId: string): EngineResult {
    const player = this.findPlayer(playerId);
    if (!player) return fail('NOT_IN_ROOM', 'Player is not in this room');
    if (!player.connected) return OK;

    player.connected = false;
    player.reconnectDeadline = this.clock.now() + this.timings.reconnectGraceMs;
    player.releaseTimer = this.scheduler.setTimeout(
      () => this.releaseSeat(playerId),
      this.timings.reconnectGraceMs,
    );
    if (this.connectedCount === 0) this.idleSince = this.clock.now();

    if (this.isRoundActive()) this.cancelRound('PLAYER_DISCONNECTED');
    this.emitChange();
    return OK;
  }

  /** Explicit leave: the seat is released immediately. */
  leave(playerId: string): EngineResult {
    const player = this.findPlayer(playerId);
    if (!player) return fail('NOT_IN_ROOM', 'Player is not in this room');
    if (this.isRoundActive()) this.cancelRound('PLAYER_LEFT');
    this.removePlayer(player);
    this.emitChange();
    return OK;
  }

  rename(playerId: string, rawName: string): EngineResult {
    const player = this.findPlayer(playerId);
    if (!player) return fail('NOT_IN_ROOM', 'Player is not in this room');
    const name = normalizeName(rawName);
    if (!isValidName(name)) return fail('INVALID_NAME', 'Name must be 2-20 characters');
    if (player.baseName === name) return OK;
    player.baseName = name;
    player.displayName = this.dedupName(name, playerId);
    this.emitChange();
    return OK;
  }

  // ----- Round actions -----------------------------------------------------

  /** Picks the letter the opponent must answer with. Can be changed while PICKING. */
  pickLetter(playerId: string, letter: string): EngineResult {
    if (!this.hasPlayer(playerId)) return fail('NOT_IN_ROOM', 'Player is not in this room');
    if (this.phase !== 'PICKING') return fail('INVALID_PHASE', 'Not picking letters now');
    if (!isLetter(letter)) return fail('INVALID_PAYLOAD', 'Unknown letter');

    const previous = this.picks.get(playerId);
    if (previous?.letter === letter) return OK;
    this.picks.set(playerId, { letter, random: false });
    if (this.picks.size >= MAX_PLAYERS) {
      this.startCountdown();
    }
    this.emitChange();
    return OK;
  }

  /**
   * Sends a word. Accepted from answerStartsAt until answerEndsAt + grace
   * (inclusive). The first word ends the round at once: if it starts with the
   * sender's letter the sender wins, otherwise the opponent wins. A word that
   * arrives after the round already ended (the opponent was faster) is ignored
   * and still acknowledged as ok. An empty word is rejected and changes nothing.
   */
  submitAnswer(playerId: string, rawText: string): EngineResult {
    if (!this.hasPlayer(playerId)) return fail('NOT_IN_ROOM', 'Player is not in this room');
    if (this.phase === 'REVEAL' || this.phase === 'READY_CHECK') return OK;
    if (this.phase !== 'ANSWERING') return fail('INVALID_PHASE', 'Not accepting answers now');
    if (this.clock.now() > this.answerDeadline()) {
      // The close timer is late; enforce the deadline by timestamp.
      this.startReveal({ reason: 'TIME_UP', endedBy: null, winner: null });
      this.emitChange();
      return fail('INVALID_PHASE', 'Answer arrived too late');
    }

    const text = normalizeAnswer(rawText);
    if (text.length === 0) return fail('INVALID_PAYLOAD', 'Empty answer');
    const letter = this.letterFor(playerId);
    const valid = letter !== null && this.validator.validate(text, letter);
    this.answers.set(playerId, { text, valid });

    const opponent = this.players.find((p) => p.playerId !== playerId);
    this.startReveal(
      valid
        ? { reason: 'VALID_WORD', endedBy: playerId, winner: playerId }
        : { reason: 'INVALID_WORD', endedBy: playerId, winner: opponent?.playerId ?? null },
    );
    this.emitChange();
    return OK;
  }

  /** "Play again". The first press moves REVEAL to READY_CHECK; both start a new round. */
  ready(playerId: string): EngineResult {
    if (!this.hasPlayer(playerId)) return fail('NOT_IN_ROOM', 'Player is not in this room');
    if (this.phase !== 'REVEAL' && this.phase !== 'READY_CHECK') {
      return fail('INVALID_PHASE', 'Round is not over');
    }
    if (this.readyIds.has(playerId)) return OK;
    this.readyIds.add(playerId);
    this.phase = 'READY_CHECK';
    this.maybeStartRound();
    this.emitChange();
    return OK;
  }

  /**
   * Basta: votes to skip the current letter and topic, during the countdown
   * or while answering. When every player voted, a new letter and topic are
   * drawn and the countdown starts again; the round number and score do not
   * change.
   */
  skip(playerId: string): EngineResult {
    if (!this.hasPlayer(playerId)) return fail('NOT_IN_ROOM', 'Player is not in this room');
    if (this.mode !== 'basta') return fail('INVALID_PHASE', 'Only Basta rounds can be skipped');
    if (this.phase !== 'COUNTDOWN' && this.phase !== 'ANSWERING') {
      return fail('INVALID_PHASE', 'Nothing to skip now');
    }
    if (this.skipVotes.has(playerId)) return OK;
    this.skipVotes.add(playerId);
    if (this.players.every((p) => this.skipVotes.has(p.playerId))) {
      this.clearPhaseTimer();
      this.answers.clear();
      this.skipVotes.clear();
      this.dealBasta();
      this.startCountdown();
    }
    this.emitChange();
    return OK;
  }

  // ----- Views -------------------------------------------------------------

  /** Builds the room state as seen by one player, without leaking secrets. */
  viewFor(playerId: string): RoomView {
    const opponent = this.players.find((p) => p.playerId !== playerId);
    const phase = this.phase;
    const letterVisible = phase !== 'WAITING_PLAYERS' && phase !== 'PICKING';
    const revealed = phase === 'REVEAL' || phase === 'READY_CHECK';
    const answeringVisible = phase === 'COUNTDOWN' || phase === 'ANSWERING';

    const players: PlayerView[] = this.players.map((p) => ({
      playerId: p.publicId,
      name: p.displayName,
      bot: p.bot,
      connected: p.connected,
      reconnectDeadline: p.connected ? null : p.reconnectDeadline,
    }));

    return {
      code: this.code,
      you: this.publicIdOf(playerId),
      phase,
      round: this.round,
      players,
      phaseEndsAt: this.phaseEndsAt,
      picking:
        phase === 'PICKING'
          ? {
              yourPick: this.picks.get(playerId)?.letter ?? null,
              opponentPicked: opponent ? this.picks.has(opponent.playerId) : false,
            }
          : null,
      yourLetter: letterVisible ? this.letterFor(playerId) : null,
      answering:
        answeringVisible && this.answerStartsAt !== null && this.answerEndsAt !== null
          ? {
              answerStartsAt: this.answerStartsAt,
              answerEndsAt: this.answerEndsAt,
              youAnswered: this.answers.has(playerId),
              opponentAnswered: opponent ? this.answers.has(opponent.playerId) : false,
            }
          : null,
      reveal: revealed ? this.buildReveal() : null,
      outcome: revealed ? this.outcomeView() : null,
      ready: revealed ? [...this.readyIds].map((id) => this.publicIdOf(id)) : [],
      mode: this.mode,
      writeMs: this.timings.answerMs,
      topic: letterVisible ? this.topic : null,
      skip:
        this.mode === 'basta' && answeringVisible
          ? {
              you: this.skipVotes.has(playerId),
              opponent: opponent ? this.skipVotes.has(opponent.playerId) : false,
            }
          : null,
      match: this.matchView(),
      matchCancelled: this.matchCancelled,
    };
  }

  /** Cancels all timers. The room must not be used afterwards. */
  dispose(): void {
    this.disposed = true;
    this.clearPhaseTimer();
    this.clearBotTimers();
    for (const player of this.players) this.clearReleaseTimer(player);
  }

  // ----- Transitions -------------------------------------------------------

  /** Starts PICKING when both seats are connected and the room is waiting for it. */
  private maybeStartRound(): boolean {
    const allConnected =
      this.players.length === MAX_PLAYERS && this.players.every((p) => p.connected);
    if (!allConnected) return false;
    if (this.phase === 'WAITING_PLAYERS') {
      this.startPicking();
      return true;
    }
    if (this.phase === 'READY_CHECK' && this.players.every((p) => this.readyIds.has(p.playerId))) {
      if (this.matchWinner !== null) this.resetMatch();
      this.startPicking();
      return true;
    }
    return false;
  }

  private startPicking(): void {
    this.resetRoundData();
    this.round += 1;
    this.matchCancelled = false;
    if (this.mode === 'basta') {
      // Basta has no pick phase: both players get the same random letter and a topic.
      this.dealBasta();
      this.startCountdown();
      return;
    }
    this.phase = 'PICKING';
    this.schedulePhase(this.timings.pickMs, () => {
      this.fillMissingPicks();
      this.startCountdown();
      this.emitChange();
    });
    for (const bot of this.bots()) {
      const delay = Math.min(this.botDelay(this.timings.botPickMs), this.timings.pickMs - 200);
      this.scheduleBot(delay, () => this.pickLetter(bot.playerId, randomLetter(this.random)));
    }
  }

  private fillMissingPicks(): void {
    for (const player of this.players) {
      if (!this.picks.has(player.playerId)) {
        this.picks.set(player.playerId, { letter: randomLetter(this.random), random: true });
      }
    }
  }

  /**
   * Draws the shared Basta letter and topic. A skip never deals the same
   * letter again. Topics follow the room's deck (no repeats until all were
   * used) and avoid the ones these players saw recently in other rooms.
   */
  private dealBasta(): void {
    const previous = this.picks.values().next().value?.letter;
    const letters = BASTA_ALPHABET.filter((l) => l !== previous);
    const letter = randomLetterFrom(letters, this.random);
    for (const player of this.players) {
      this.picks.set(player.playerId, { letter, random: true });
    }
    if (this.usedTopics.size >= BASTA_TOPICS.length) this.usedTopics.clear();
    const humans = this.players.filter((p) => !p.bot);
    const avoid = new Set(humans.flatMap((p) => this.topicHistory.recent(p.playerId)));
    this.topic = randomTopic(this.random, this.usedTopics, avoid);
    this.usedTopics.add(this.topic);
    for (const player of humans) this.topicHistory.record(player.playerId, this.topic);
  }

  private startCountdown(): void {
    const now = this.clock.now();
    this.phase = 'COUNTDOWN';
    this.answerStartsAt = now + this.timings.countdownMs;
    this.answerEndsAt = this.answerStartsAt + this.timings.answerMs;
    this.schedulePhase(this.timings.countdownMs, () => {
      this.startAnswering();
      this.emitChange();
    });
  }

  private startAnswering(): void {
    this.phase = 'ANSWERING';
    this.clearPhaseTimer();
    this.phaseEndsAt = this.answerEndsAt;
    // Fire just after the inclusive deadline so an answer arriving exactly at
    // answerEndsAt + grace is still accepted.
    const delay = Math.max(0, this.answerDeadline() - this.clock.now() + 1);
    this.phaseTimer = this.scheduler.setTimeout(() => {
      this.phaseTimer = null;
      this.startReveal({ reason: 'TIME_UP', endedBy: null, winner: null });
      this.emitChange();
    }, delay);
    for (const bot of this.bots()) {
      const letter = this.letterFor(bot.playerId);
      if (!letter) continue;
      const answerDelay = Math.min(
        this.botDelay(this.timings.botAnswerMs),
        this.timings.answerMs - 100,
      );
      this.scheduleBot(answerDelay, () =>
        this.submitAnswer(bot.playerId, botWord(letter, this.random)),
      );
    }
  }

  private startReveal(outcome: Outcome): void {
    this.clearPhaseTimer();
    this.phase = 'REVEAL';
    this.phaseEndsAt = null;
    this.outcome = outcome;
    this.scoreRound(outcome);
    this.clearBotTimers();
    for (const bot of this.bots()) {
      this.scheduleBot(this.timings.botReadyMs, () => this.ready(bot.playerId));
    }
  }

  private cancelRound(reason: CancelReason): void {
    this.resetRoundData();
    // The cancelled round is replayed with the same number.
    this.round = Math.max(0, this.round - 1);
    this.phase = 'WAITING_PLAYERS';
    this.listener.onCancelled?.(this, reason);
  }

  /** Adds the round's point and ends the match when it has a winner. */
  private scoreRound(outcome: Outcome): void {
    if (this.roundsLimit === null) return;
    this.roundsPlayed += 1;
    if (outcome.winner !== null) {
      this.scores.set(outcome.winner, (this.scores.get(outcome.winner) ?? 0) + 1);
    }
    if (this.roundsPlayed < this.roundsLimit) return;
    // Limit reached: the leader wins; on a tie the match continues (sudden death).
    const ranked = this.players
      .map((p) => ({ id: p.playerId, points: this.scores.get(p.playerId) ?? 0 }))
      .sort((a, b) => b.points - a.points);
    const [first, second] = ranked;
    if (first && (!second || first.points > second.points)) this.matchWinner = first.id;
  }

  private resetMatch(): void {
    this.scores.clear();
    this.roundsPlayed = 0;
    this.matchWinner = null;
    this.round = 0;
  }

  private matchView(): MatchView | null {
    if (this.roundsLimit === null) return null;
    const scores: Record<string, number> = {};
    for (const player of this.players) {
      scores[player.publicId] = this.scores.get(player.playerId) ?? 0;
    }
    return {
      roundsLimit: this.roundsLimit,
      roundsPlayed: this.roundsPlayed,
      scores,
      suddenDeath: this.roundsPlayed >= this.roundsLimit && this.matchWinner === null,
      finished: this.matchWinner !== null,
      winner: this.matchWinner === null ? null : this.publicIdOf(this.matchWinner),
    };
  }

  private releaseSeat(playerId: string): void {
    const player = this.findPlayer(playerId);
    if (!player || player.connected) return;
    player.releaseTimer = null;
    this.removePlayer(player);
    this.listener.onSeatReleased?.(this, playerId);
    this.emitChange();
  }

  private removePlayer(player: PlayerState): void {
    this.clearReleaseTimer(player);
    const wasConnected = player.connected;
    this.players = this.players.filter((p) => p !== player);
    if (wasConnected && this.connectedCount === 0) this.idleSince = this.clock.now();
    // Losing a player cancels the match: the score only makes sense between the same two.
    if (this.roundsLimit !== null) {
      this.matchCancelled =
        this.roundsPlayed > 0 && this.matchWinner === null && this.players.length > 0;
      this.resetMatch();
    }
    if (this.phase !== 'WAITING_PLAYERS') {
      this.resetRoundData();
      this.phase = 'WAITING_PLAYERS';
    }
  }

  // ----- Helpers -----------------------------------------------------------

  private isRoundActive(): boolean {
    return this.phase === 'PICKING' || this.phase === 'COUNTDOWN' || this.phase === 'ANSWERING';
  }

  private answerDeadline(): number {
    return (this.answerEndsAt ?? 0) + this.timings.answerGraceMs;
  }

  /** The letter `playerId` must answer with: the one their opponent picked. */
  private letterFor(playerId: string): Letter | null {
    const opponent = this.players.find((p) => p.playerId !== playerId);
    if (!opponent) return null;
    return this.picks.get(opponent.playerId)?.letter ?? null;
  }

  /** Public id of a seat; views must never contain the secret playerId. */
  private publicIdOf(playerId: string): string {
    return this.findPlayer(playerId)?.publicId ?? '';
  }

  private buildReveal(): AnswerView[] {
    const result: AnswerView[] = [];
    for (const player of this.players) {
      const opponent = this.players.find((p) => p.playerId !== player.playerId);
      const pick = opponent ? this.picks.get(opponent.playerId) : undefined;
      if (!opponent || !pick) continue;
      const answer = this.answers.get(player.playerId);
      result.push({
        playerId: player.publicId,
        answered: answer !== undefined,
        text: answer?.text ?? '',
        valid: answer?.valid ?? false,
        letter: pick.letter,
        chosenBy: opponent.publicId,
        randomLetter: pick.random,
      });
    }
    return result;
  }

  private outcomeView(): RoundOutcome | null {
    if (!this.outcome) return null;
    const { reason, endedBy, winner } = this.outcome;
    return {
      reason,
      endedBy: endedBy === null ? null : this.publicIdOf(endedBy),
      winner: winner === null ? null : this.publicIdOf(winner),
    };
  }

  private dedupName(name: string, playerId: string): string {
    const taken = new Set(
      this.players
        .filter((p) => p.playerId !== playerId)
        .map((p) => p.displayName.toLocaleLowerCase('es')),
    );
    if (!taken.has(name.toLocaleLowerCase('es'))) return name;
    for (let n = 2; ; n += 1) {
      const candidate = `${name} (${n})`;
      if (!taken.has(candidate.toLocaleLowerCase('es'))) return candidate;
    }
  }

  private markConnected(player: PlayerState): void {
    player.connected = true;
    player.reconnectDeadline = null;
    this.clearReleaseTimer(player);
  }

  private resetRoundData(): void {
    this.clearPhaseTimer();
    this.clearBotTimers();
    this.phaseEndsAt = null;
    this.picks.clear();
    this.answers.clear();
    this.outcome = null;
    this.topic = null;
    this.skipVotes.clear();
    this.readyIds.clear();
    this.answerStartsAt = null;
    this.answerEndsAt = null;
  }

  private schedulePhase(durationMs: number, onEnd: () => void): void {
    this.clearPhaseTimer();
    this.phaseEndsAt = this.clock.now() + durationMs;
    this.phaseTimer = this.scheduler.setTimeout(() => {
      this.phaseTimer = null;
      onEnd();
    }, durationMs);
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer !== null) {
      this.scheduler.clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private bots(): PlayerState[] {
    return this.players.filter((p) => p.bot);
  }

  /** Random delay in [min, max] for a computer player's move. */
  private botDelay([min, max]: readonly [number, number]): number {
    return Math.max(0, Math.round(min + this.random() * (max - min)));
  }

  private scheduleBot(delayMs: number, action: () => void): void {
    const handle = this.scheduler.setTimeout(
      () => {
        this.botTimers.delete(handle);
        if (!this.disposed) action();
      },
      Math.max(0, delayMs),
    );
    this.botTimers.add(handle);
  }

  private clearBotTimers(): void {
    for (const handle of this.botTimers) this.scheduler.clearTimeout(handle);
    this.botTimers.clear();
  }

  private clearReleaseTimer(player: PlayerState): void {
    if (player.releaseTimer !== null) {
      this.scheduler.clearTimeout(player.releaseTimer);
      player.releaseTimer = null;
    }
  }

  private findPlayer(playerId: string): PlayerState | undefined {
    return this.players.find((p) => p.playerId === playerId);
  }

  private emitChange(): void {
    if (!this.disposed) this.listener.onChange?.(this);
  }
}
