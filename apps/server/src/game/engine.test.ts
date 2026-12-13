import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CancelReason, RoomView } from '@qwg/shared';
import { FakeTime } from '../test-utils/fakeTime';
import { BOT_WORDS } from './botWords';
import { GameRoom } from './engine';
import type { GameRoomOptions } from './engine';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

interface Harness {
  time: FakeTime;
  room: GameRoom;
  changes: number;
  cancels: CancelReason[];
  released: string[];
}

function setup(overrides: Partial<GameRoomOptions> = {}): Harness {
  const time = new FakeTime();
  const harness = { time, changes: 0, cancels: [], released: [] } as unknown as Harness;
  harness.room = new GameRoom('abcdefgh', {
    clock: time,
    scheduler: time,
    random: () => 0, // always 'A'
    timings: { reconnectGraceMs: 30_000 },
    listener: {
      onChange: () => {
        harness.changes += 1;
      },
      onCancelled: (_room, reason) => harness.cancels.push(reason),
      onSeatReleased: (_room, playerId) => harness.released.push(playerId),
    },
    ...overrides,
  });
  return harness;
}

/** Two players joined: the room is in PICKING. */
function setupPicking(overrides: Partial<GameRoomOptions> = {}): Harness {
  const h = setup(overrides);
  expect(h.room.join(A, 'Alan').ok).toBe(true);
  expect(h.room.join(B, 'Andrea').ok).toBe(true);
  return h;
}

/** Both picked: A must answer with K (picked by B), B with M (picked by A). */
function setupCountdown(): Harness {
  const h = setupPicking();
  h.room.pickLetter(A, 'M');
  h.room.pickLetter(B, 'K');
  return h;
}

function setupAnswering(): Harness {
  const h = setupCountdown();
  h.time.advance(3000);
  expect(h.room.currentPhase).toBe('ANSWERING');
  return h;
}

function view(h: Harness, playerId: string): RoomView {
  return h.room.viewFor(playerId);
}

/** Public per-room id of a seat, as other players see it. */
function pub(h: Harness, playerId: string): string {
  return h.room.viewFor(playerId).you;
}

describe('joining', () => {
  it('starts in WAITING_PLAYERS with one player', () => {
    const h = setup();
    expect(h.room.join(A, 'Alan')).toEqual({ ok: true });
    const v = view(h, A);
    expect(v.phase).toBe('WAITING_PLAYERS');
    expect(v.round).toBe(0);
    expect(v.players).toEqual([
      { playerId: pub(h, A), name: 'Alan', bot: false, connected: true, reconnectDeadline: null },
    ]);
    expect(v.phaseEndsAt).toBeNull();
  });

  it('moves to PICKING when the second player joins', () => {
    const h = setupPicking();
    const v = view(h, B);
    expect(v.phase).toBe('PICKING');
    expect(v.round).toBe(1);
    expect(v.phaseEndsAt).toBe(h.time.now() + 5000);
    expect(v.picking).toEqual({ yourPick: null, opponentPicked: false });
  });

  it('rejects a third player with ROOM_FULL', () => {
    const h = setupPicking();
    expect(h.room.join(C, 'Carla')).toMatchObject({ ok: false, code: 'ROOM_FULL' });
    expect(h.room.playerIds).toEqual([A, B]);
  });

  it('rejects invalid names', () => {
    const h = setup();
    expect(h.room.join(A, ' x ')).toMatchObject({ ok: false, code: 'INVALID_NAME' });
    expect(h.room.join(A, '\u200B')).toMatchObject({ ok: false, code: 'INVALID_NAME' });
  });

  it('normalizes names (control chars, whitespace, length)', () => {
    const h = setup();
    h.room.join(A, '  Alan\u0000   Peña ');
    expect(view(h, A).players[0]?.name).toBe('Alan Peña');
  });

  it('de-duplicates display names with " (2)", case-insensitively', () => {
    const h = setup();
    h.room.join(A, 'Alan');
    h.room.join(B, 'alan');
    expect(view(h, A).players.map((p) => p.name)).toEqual(['Alan', 'alan (2)']);
  });

  it('de-duplicates on rename and keeps a unique name untouched', () => {
    const h = setupPicking();
    expect(h.room.rename(B, 'Alan')).toEqual({ ok: true });
    expect(view(h, A).players.map((p) => p.name)).toEqual(['Alan', 'Alan (2)']);
    expect(h.room.rename(B, 'Bea')).toEqual({ ok: true });
    expect(view(h, A).players.map((p) => p.name)).toEqual(['Alan', 'Bea']);
    expect(h.room.rename(B, 'x')).toMatchObject({ ok: false, code: 'INVALID_NAME' });
    expect(h.room.rename(C, 'Carla')).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
  });

  it('rejoining with the same playerId reclaims the seat (no duplicate)', () => {
    const h = setupPicking();
    const before = h.changes;
    expect(h.room.join(A, 'Alan')).toEqual({ ok: true });
    expect(h.room.playerIds).toEqual([A, B]);
    expect(h.room.currentPhase).toBe('PICKING');
    expect(h.changes).toBe(before); // nothing changed
  });
});

describe('PICKING', () => {
  it('goes to COUNTDOWN as soon as both picked', () => {
    const h = setupPicking();
    h.time.advance(1200);
    h.room.pickLetter(A, 'M');
    expect(h.room.currentPhase).toBe('PICKING');
    h.room.pickLetter(B, 'K');
    expect(h.room.currentPhase).toBe('COUNTDOWN');
  });

  it('allows changing the pick while waiting for the opponent', () => {
    const h = setupPicking();
    h.room.pickLetter(A, 'M');
    h.room.pickLetter(A, 'Ñ');
    expect(view(h, A).picking).toEqual({ yourPick: 'Ñ', opponentPicked: false });
    h.room.pickLetter(B, 'K');
    expect(view(h, B).yourLetter).toBe('Ñ');
  });

  it('rejects letters outside the alphabet and wrong phases', () => {
    const h = setup();
    h.room.join(A, 'Alan');
    expect(h.room.pickLetter(A, 'M')).toMatchObject({ ok: false, code: 'INVALID_PHASE' });
    h.room.join(B, 'Andrea');
    expect(h.room.pickLetter(A, 'm')).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' });
    expect(h.room.pickLetter(A, '1')).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' });
    expect(h.room.pickLetter(C, 'M')).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
  });

  it('assigns a random letter after 5 s when a player did not pick', () => {
    const h = setupPicking({ random: () => 0.5 }); // index 13 → 'N'
    h.room.pickLetter(A, 'M');
    h.time.advance(4999);
    expect(h.room.currentPhase).toBe('PICKING');
    h.time.advance(1);
    expect(h.room.currentPhase).toBe('COUNTDOWN');
    expect(view(h, A).yourLetter).toBe('N');
    expect(view(h, B).yourLetter).toBe('M');
  });

  it('assigns random letters to both when nobody picks', () => {
    const h = setupPicking();
    h.time.advance(5000);
    expect(view(h, A).yourLetter).toBe('A');
    expect(view(h, B).yourLetter).toBe('A');
    h.time.advance(3000 + 3701);
    const reveal = view(h, A).reveal ?? [];
    expect(reveal.every((r) => r.randomLetter)).toBe(true);
  });

  it('flags randomLetter only for the letter that was random', () => {
    const h = setupPicking();
    h.room.pickLetter(A, 'M');
    h.time.advance(5000);
    h.time.advance(3000);
    h.room.submitAnswer(A, 'Árbol');
    const reveal = view(h, A).reveal ?? [];
    expect(reveal).toEqual([
      {
        playerId: pub(h, A),
        answered: true,
        text: 'Árbol',
        valid: true,
        letter: 'A',
        chosenBy: pub(h, B),
        randomLetter: true,
      },
      {
        playerId: pub(h, B),
        answered: false,
        text: '',
        valid: false,
        letter: 'M',
        chosenBy: pub(h, A),
        randomLetter: false,
      },
    ]);
  });
});

describe('COUNTDOWN and ANSWERING', () => {
  it('runs a 3 s countdown with announced answer times', () => {
    const h = setupCountdown();
    const start = h.time.now();
    const v = view(h, A);
    expect(v.phase).toBe('COUNTDOWN');
    expect(v.phaseEndsAt).toBe(start + 3000);
    expect(v.yourLetter).toBe('K');
    expect(v.picking).toBeNull();
    expect(v.outcome).toBeNull();
    expect(v.answering).toEqual({
      answerStartsAt: start + 3000,
      answerEndsAt: start + 6000,
      youAnswered: false,
      opponentAnswered: false,
    });
    h.time.advance(2999);
    expect(h.room.currentPhase).toBe('COUNTDOWN');
    h.time.advance(1);
    expect(h.room.currentPhase).toBe('ANSWERING');
    expect(view(h, A).phaseEndsAt).toBe(start + 6000);
    expect(view(h, A).outcome).toBeNull();
  });

  it('rejects words during COUNTDOWN and the round goes on', () => {
    const h = setupCountdown();
    expect(h.room.submitAnswer(A, 'Koala')).toMatchObject({ ok: false, code: 'INVALID_PHASE' });
    expect(h.room.currentPhase).toBe('COUNTDOWN');
    h.time.advance(3000);
    expect(h.room.currentPhase).toBe('ANSWERING');
    // The rejected word was not kept.
    h.time.advance(3701);
    expect(view(h, A).outcome?.reason).toBe('TIME_UP');
  });

  it('rejects words during PICKING and from people outside the room', () => {
    const h = setupPicking();
    expect(h.room.submitAnswer(A, 'Koala')).toMatchObject({ ok: false, code: 'INVALID_PHASE' });
    const a = setupAnswering();
    expect(a.room.submitAnswer(C, 'Koala')).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
    expect(a.room.currentPhase).toBe('ANSWERING');
  });

  it('rejects an empty or blank word without ending the round', () => {
    const h = setupAnswering();
    for (const blank of ['', '   ', '\u200B\u200B', '\n\t']) {
      expect(h.room.submitAnswer(A, blank)).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' });
    }
    expect(h.room.currentPhase).toBe('ANSWERING');
    expect(view(h, B).answering?.opponentAnswered).toBe(false);
    // A can still send a real word afterwards and win.
    expect(h.room.submitAnswer(A, 'Koala')).toEqual({ ok: true });
    expect(view(h, A).outcome?.winner).toBe(pub(h, A));
  });

  it('accepts a word at exactly 3700 ms (3000 + 700 grace)', () => {
    const h = setupAnswering();
    h.time.advance(3700);
    expect(h.room.currentPhase).toBe('ANSWERING');
    expect(h.room.submitAnswer(A, 'Koala')).toEqual({ ok: true });
    expect(h.room.currentPhase).toBe('REVEAL');
    expect(view(h, A).outcome).toEqual({
      reason: 'VALID_WORD',
      endedBy: pub(h, A),
      winner: pub(h, A),
    });
  });

  it('ends with nobody winning at 3701 ms and rejects later words', () => {
    const h = setupAnswering();
    h.time.advance(3701);
    expect(h.room.currentPhase).toBe('REVEAL');
    expect(view(h, A).outcome).toEqual({ reason: 'TIME_UP', endedBy: null, winner: null });
    // After the reveal a late word is ignored: it cannot change the result.
    expect(h.room.submitAnswer(A, 'Koala')).toEqual({ ok: true });
    expect(view(h, A).outcome).toEqual({ reason: 'TIME_UP', endedBy: null, winner: null });
    expect(view(h, A).reveal?.every((r) => !r.answered && r.text === '')).toBe(true);
  });

  it('rejects late words by timestamp even if the close timer is late', () => {
    const time = new FakeTime();
    // A scheduler that never fires, simulating an overloaded event loop.
    const lazyScheduler = { setTimeout: () => 0, clearTimeout: () => {} };
    const h = setup({ clock: time, scheduler: lazyScheduler });
    h.room.join(A, 'Alan');
    h.room.join(B, 'Andrea');
    h.room.pickLetter(A, 'M');
    h.room.pickLetter(B, 'K');
    // Manually push the phase forward: countdown timer would have fired.
    (h.room as unknown as { startAnswering(): void }).startAnswering();
    time.advance(3000 + 3701);
    expect(h.room.submitAnswer(A, 'Koala')).toMatchObject({ ok: false, code: 'INVALID_PHASE' });
    expect(h.room.currentPhase).toBe('REVEAL');
    // The late word does not win: time ran out first.
    expect(view(h, A).outcome).toEqual({ reason: 'TIME_UP', endedBy: null, winner: null });
    expect(view(h, B).reveal?.find((r) => r.playerId === pub(h, A))?.answered).toBe(false);
  });

  it('normalizes the word before judging it (trim, control chars, max 30 chars)', () => {
    const h = setupAnswering();
    h.room.submitAnswer(A, `  \u200Bk${'a'.repeat(50)}  `);
    const mine = view(h, A).reveal?.find((r) => r.playerId === pub(h, A));
    expect(mine?.text).toBe(`k${'a'.repeat(29)}`);
    expect(mine?.valid).toBe(true);
    expect(view(h, A).outcome?.winner).toBe(pub(h, A));
  });

  it('judges with the injected WordValidator', () => {
    const validate = vi.fn(() => false);
    const h = setupPicking({ validator: { validate } });
    h.room.pickLetter(A, 'M');
    h.room.pickLetter(B, 'K');
    h.time.advance(3000);
    h.room.submitAnswer(A, 'Koala');
    expect(validate).toHaveBeenCalledWith('Koala', 'K');
    expect(validate).toHaveBeenCalledTimes(1);
    // The validator said no, so the opponent wins.
    expect(view(h, A).outcome).toEqual({
      reason: 'INVALID_WORD',
      endedBy: pub(h, A),
      winner: pub(h, B),
    });
  });
});

describe('the first word ends the round', () => {
  // In setupAnswering, A must answer with K (picked by B) and B with M (picked by A).
  type Case = {
    title: string;
    sender: string;
    word: string;
    reason: 'VALID_WORD' | 'INVALID_WORD';
    winner: string;
  };
  const cases: Case[] = [
    { title: 'A, right letter', sender: A, word: 'Koala', reason: 'VALID_WORD', winner: A },
    { title: 'A, wrong letter', sender: A, word: 'Mesa', reason: 'INVALID_WORD', winner: B },
    { title: 'B, right letter', sender: B, word: 'Mango', reason: 'VALID_WORD', winner: B },
    { title: 'B, wrong letter', sender: B, word: 'Kiwi', reason: 'INVALID_WORD', winner: A },
  ];

  it.each(cases)('$title: ends at once and decides the winner', (c) => {
    const h = setupAnswering();
    h.time.advance(1200);
    const changesBefore = h.changes;
    expect(h.room.submitAnswer(c.sender, c.word)).toEqual({ ok: true });

    // Ends immediately, with one notification, and no timers left running.
    expect(h.room.currentPhase).toBe('REVEAL');
    expect(h.changes).toBe(changesBefore + 1);
    expect(h.time.pendingTimers).toBe(0);

    const expected = {
      reason: c.reason,
      endedBy: pub(h, c.sender),
      winner: pub(h, c.winner),
    };
    // Both players see the same result.
    for (const player of [A, B]) {
      const v = view(h, player);
      expect(v.phase).toBe('REVEAL');
      expect(v.phaseEndsAt).toBeNull();
      expect(v.answering).toBeNull();
      expect(v.outcome).toEqual(expected);
    }

    const other = c.sender === A ? B : A;
    const reveal = view(h, A).reveal ?? [];
    expect(reveal.find((r) => r.playerId === pub(h, c.sender))).toMatchObject({
      answered: true,
      text: c.word,
      valid: c.reason === 'VALID_WORD',
    });
    // The other player did not get to send anything.
    expect(reveal.find((r) => r.playerId === pub(h, other))).toMatchObject({
      answered: false,
      text: '',
      valid: false,
    });
  });

  it.each(cases)('$title: a later word from either player changes nothing', (c) => {
    const h = setupAnswering();
    h.room.submitAnswer(c.sender, c.word);
    const before = JSON.stringify([view(h, A), view(h, B)]);
    const changesBefore = h.changes;
    const other = c.sender === A ? B : A;
    // The slower player's word arrives a moment later; the sender retries too.
    expect(h.room.submitAnswer(other, 'Kiwi')).toEqual({ ok: true });
    expect(h.room.submitAnswer(other, 'Mango')).toEqual({ ok: true });
    expect(h.room.submitAnswer(c.sender, 'Otra')).toEqual({ ok: true });
    expect(JSON.stringify([view(h, A), view(h, B)])).toBe(before);
    expect(h.changes).toBe(changesBefore);
  });

  it('a word sent in READY_CHECK changes nothing either', () => {
    const h = setupAnswering();
    h.room.submitAnswer(A, 'Koala');
    h.room.ready(B);
    expect(h.room.currentPhase).toBe('READY_CHECK');
    expect(h.room.submitAnswer(B, 'Mango')).toEqual({ ok: true });
    expect(view(h, A).outcome?.winner).toBe(pub(h, A));
  });

  it('nobody sends a word: the round ends when time is up with no winner', () => {
    const h = setupAnswering();
    h.time.advance(3700);
    expect(h.room.currentPhase).toBe('ANSWERING');
    h.time.advance(1);
    expect(h.room.currentPhase).toBe('REVEAL');
    for (const player of [A, B]) {
      expect(view(h, player).outcome).toEqual({
        reason: 'TIME_UP',
        endedBy: null,
        winner: null,
      });
      expect(view(h, player).reveal?.map((r) => r.answered)).toEqual([false, false]);
    }
  });

  it('accepts accents and case for the first letter (Árbol for A, ñandú for Ñ)', () => {
    const h = setupPicking();
    h.room.pickLetter(A, 'Ñ'); // B answers with Ñ
    h.room.pickLetter(B, 'A'); // A answers with A
    h.time.advance(3000);
    h.room.submitAnswer(B, '  ñandú');
    expect(view(h, A).outcome).toEqual({
      reason: 'VALID_WORD',
      endedBy: pub(h, B),
      winner: pub(h, B),
    });

    h.room.ready(A);
    h.room.ready(B);
    h.room.pickLetter(A, 'Ñ');
    h.room.pickLetter(B, 'A');
    h.time.advance(3000);
    h.room.submitAnswer(A, 'árbol');
    expect(view(h, B).outcome?.winner).toBe(pub(h, A));
  });

  it('N is not Ñ: a word with N for Ñ loses', () => {
    const h = setupPicking();
    h.room.pickLetter(A, 'Ñ');
    h.room.pickLetter(B, 'K');
    h.time.advance(3000);
    h.room.submitAnswer(B, 'Nube');
    expect(view(h, A).outcome).toEqual({
      reason: 'INVALID_WORD',
      endedBy: pub(h, B),
      winner: pub(h, A),
    });
  });

  it('works with random letters (nobody picked)', () => {
    const h = setupPicking(); // random() = 0 → both letters are 'A'
    h.time.advance(5000 + 3000);
    expect(view(h, A).yourLetter).toBe('A');
    h.room.submitAnswer(B, 'Zapato');
    expect(view(h, A).outcome).toEqual({
      reason: 'INVALID_WORD',
      endedBy: pub(h, B),
      winner: pub(h, A),
    });
    expect(view(h, A).reveal?.every((r) => r.randomLetter)).toBe(true);
  });

  it('the result is cleared when the next round starts', () => {
    const h = setupAnswering();
    h.room.submitAnswer(A, 'Koala');
    h.room.ready(A);
    expect(view(h, B).outcome?.winner).toBe(pub(h, A));
    h.room.ready(B);
    const v = view(h, A);
    expect(v.phase).toBe('PICKING');
    expect(v.outcome).toBeNull();
    expect(v.reveal).toBeNull();
    // The next round can have a different winner.
    h.room.pickLetter(A, 'M');
    h.room.pickLetter(B, 'K');
    h.time.advance(3000);
    h.room.submitAnswer(B, 'Mango');
    expect(view(h, A).outcome?.winner).toBe(pub(h, B));
  });

  it('a disconnect during ANSWERING cancels the round without a winner', () => {
    const h = setupAnswering();
    h.room.disconnect(B);
    expect(h.cancels).toEqual(['PLAYER_DISCONNECTED']);
    expect(view(h, A).outcome).toBeNull();
    expect(h.room.submitAnswer(A, 'Koala')).toMatchObject({ ok: false, code: 'INVALID_PHASE' });
    h.room.join(B, 'Andrea');
    expect(h.room.currentPhase).toBe('PICKING');
    expect(view(h, A).outcome).toBeNull();
  });
});

describe('REVEAL and READY_CHECK', () => {
  let h: Harness;
  beforeEach(() => {
    h = setupAnswering();
    h.room.submitAnswer(A, 'Koala');
  });

  it('REVEAL has no deadline and exposes both answers', () => {
    const v = view(h, A);
    expect(v.phase).toBe('REVEAL');
    expect(v.phaseEndsAt).toBeNull();
    expect(v.answering).toBeNull();
    expect(v.yourLetter).toBe('K');
    expect(v.reveal).toHaveLength(2);
    expect(v.ready).toEqual([]);
  });

  it('first ready moves to READY_CHECK, both ready start a new round', () => {
    expect(h.room.ready(A)).toEqual({ ok: true });
    expect(h.room.currentPhase).toBe('READY_CHECK');
    expect(view(h, B).ready).toEqual([pub(h, A)]);
    expect(view(h, B).reveal).toHaveLength(2);
    expect(h.room.ready(A)).toEqual({ ok: true }); // idempotent
    expect(h.room.currentPhase).toBe('READY_CHECK');
    h.room.ready(B);
    const v = view(h, A);
    expect(v.phase).toBe('PICKING');
    expect(v.round).toBe(2);
    expect(v.picking).toEqual({ yourPick: null, opponentPicked: false });
    expect(v.reveal).toBeNull();
    expect(v.yourLetter).toBeNull();
    expect(v.ready).toEqual([]);
  });

  it('rejects ready outside REVEAL / READY_CHECK', () => {
    const p = setupPicking();
    expect(p.room.ready(A)).toMatchObject({ ok: false, code: 'INVALID_PHASE' });
    expect(p.room.ready(C)).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
  });

  it('disconnecting in REVEAL does not cancel anything', () => {
    h.room.disconnect(B);
    expect(h.cancels).toEqual([]);
    expect(h.room.currentPhase).toBe('REVEAL');
    expect(view(h, A).reveal).toHaveLength(2);
  });

  it('does not start a round while a ready player is disconnected; resumes on reconnect', () => {
    h.room.ready(B);
    h.room.disconnect(B);
    h.room.ready(A);
    expect(h.room.currentPhase).toBe('READY_CHECK');
    h.time.advance(10_000);
    h.room.join(B, 'Andrea');
    expect(h.room.currentPhase).toBe('PICKING');
    expect(h.room.currentRound).toBe(2);
  });
});

describe('disconnection and reconnection', () => {
  it.each(['PICKING', 'COUNTDOWN', 'ANSWERING'] as const)(
    'disconnect during %s cancels the round and resumes at PICKING on reconnect',
    (phase) => {
      const h =
        phase === 'PICKING'
          ? setupPicking()
          : phase === 'COUNTDOWN'
            ? setupCountdown()
            : setupAnswering();
      expect(h.room.currentPhase).toBe(phase);

      h.room.disconnect(B);
      expect(h.cancels).toEqual(['PLAYER_DISCONNECTED']);
      const v = view(h, A);
      expect(v.phase).toBe('WAITING_PLAYERS');
      expect(v.round).toBe(0);
      expect(v.picking).toBeNull();
      expect(v.answering).toBeNull();
      expect(v.yourLetter).toBeNull();
      expect(v.players[1]).toEqual({
        playerId: pub(h, B),
        name: 'Andrea',
        bot: false,
        connected: false,
        reconnectDeadline: h.time.now() + 30_000,
      });
      // No phase timers keep running, only the seat release timer.
      expect(h.time.pendingTimers).toBe(1);

      h.time.advance(29_999);
      expect(h.room.join(B, 'Andrea')).toEqual({ ok: true });
      const after = view(h, B);
      expect(after.phase).toBe('PICKING');
      expect(after.round).toBe(1);
      expect(after.players.every((p) => p.connected && p.reconnectDeadline === null)).toBe(true);
      expect(h.released).toEqual([]);
      // Only the new pick timer remains.
      expect(h.time.pendingTimers).toBe(1);
    },
  );

  it('reconnect() reclaims the seat without a name', () => {
    const h = setupPicking();
    h.room.disconnect(A);
    expect(h.room.reconnect(A)).toEqual({ ok: true });
    expect(h.room.currentPhase).toBe('PICKING');
    expect(h.room.reconnect(C)).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
  });

  it('a disconnected player still holds the seat against newcomers', () => {
    const h = setupPicking();
    h.room.disconnect(B);
    expect(h.room.join(C, 'Carla')).toMatchObject({ ok: false, code: 'ROOM_FULL' });
  });

  it('releases the seat after the grace period; the other player sees WAITING_PLAYERS', () => {
    const h = setupAnswering();
    h.room.disconnect(B);
    h.time.advance(30_000);
    expect(h.released).toEqual([B]);
    const v = view(h, A);
    expect(v.phase).toBe('WAITING_PLAYERS');
    expect(v.players.map((p) => p.playerId)).toEqual([pub(h, A)]);
    // The seat is free for someone else, and a new round starts.
    expect(h.room.join(C, 'Carla')).toEqual({ ok: true });
    expect(h.room.currentPhase).toBe('PICKING');
  });

  it('releases the seat from REVEAL too and clears the round', () => {
    const h = setupAnswering();
    h.room.submitAnswer(A, 'Koala');
    h.room.submitAnswer(B, 'Mesa');
    h.room.disconnect(B);
    h.time.advance(30_000);
    const v = view(h, A);
    expect(v.phase).toBe('WAITING_PLAYERS');
    expect(v.reveal).toBeNull();
  });

  it('a returning player after release joins as a new player', () => {
    const h = setupPicking();
    h.room.disconnect(B);
    h.time.advance(30_000);
    expect(h.room.join(B, 'Andrea')).toEqual({ ok: true });
    expect(h.room.currentPhase).toBe('PICKING');
  });

  it('leave cancels the round with PLAYER_LEFT and frees the seat immediately', () => {
    const h = setupCountdown();
    expect(h.room.leave(B)).toEqual({ ok: true });
    expect(h.cancels).toEqual(['PLAYER_LEFT']);
    expect(view(h, A).phase).toBe('WAITING_PLAYERS');
    expect(h.room.playerIds).toEqual([A]);
    expect(h.time.pendingTimers).toBe(0);
    expect(h.room.leave(B)).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
  });

  it('disconnecting twice is harmless', () => {
    const h = setupPicking();
    h.room.disconnect(B);
    expect(h.room.disconnect(B)).toEqual({ ok: true });
    expect(h.cancels).toHaveLength(1);
    expect(h.room.disconnect(C)).toMatchObject({ ok: false, code: 'NOT_IN_ROOM' });
  });
});

describe('room expiry bookkeeping', () => {
  it('is not expired while someone is connected', () => {
    const h = setup();
    h.room.join(A, 'Alan');
    h.time.advance(60 * 60_000);
    expect(h.room.emptySince).toBeNull();
    expect(h.room.isExpired(h.time.now(), 30 * 60_000)).toBe(false);
  });

  it('expires TTL after the last player disconnected', () => {
    const h = setup();
    h.room.join(A, 'Alan');
    h.time.advance(1000);
    const since = h.time.now();
    h.room.disconnect(A);
    expect(h.room.emptySince).toBe(since);
    h.time.advance(30 * 60_000 - 1);
    expect(h.room.isExpired(h.time.now(), 30 * 60_000)).toBe(false);
    h.time.advance(1);
    expect(h.room.isExpired(h.time.now(), 30 * 60_000)).toBe(true);
  });

  it('dispose cancels all timers and stops notifications', () => {
    const h = setupPicking();
    h.room.disconnect(B);
    expect(h.time.pendingTimers).toBe(1);
    h.room.dispose();
    expect(h.time.pendingTimers).toBe(0);
    expect(h.room.join(C, 'Carla')).toMatchObject({ ok: false, code: 'ROOM_NOT_FOUND' });
  });
});

describe('views never leak secrets', () => {
  it('hides the opponent pick during PICKING', () => {
    const h = setupPicking();
    h.room.pickLetter(A, 'Q');
    const vb = view(h, B);
    expect(vb.picking).toEqual({ yourPick: null, opponentPicked: true });
    expect(vb.yourLetter).toBeNull();
    expect(JSON.stringify(vb)).not.toContain('"Q"');
    expect(view(h, A).picking).toEqual({ yourPick: 'Q', opponentPicked: false });
  });

  it('reveals only your own letter at COUNTDOWN, not the one you picked for the opponent', () => {
    const h = setupPicking();
    h.room.pickLetter(A, 'Q');
    h.room.pickLetter(B, 'Z');
    const va = view(h, A);
    expect(va.yourLetter).toBe('Z');
    expect(va.reveal).toBeNull();
    expect(JSON.stringify(va)).not.toContain('"Q"');
  });

  it('shows no result before REVEAL', () => {
    const h = setupAnswering();
    for (const player of [A, B]) {
      expect(view(h, player).outcome).toBeNull();
      expect(view(h, player).reveal).toBeNull();
    }
  });

  it('the result uses public ids, never the secret ones', () => {
    for (const [sender, word] of [
      [A, 'Koala'],
      [A, 'Mesa'],
    ] as const) {
      const h = setupAnswering();
      h.room.submitAnswer(sender, word);
      for (const player of [A, B]) {
        const json = JSON.stringify(view(h, player));
        expect(json).not.toContain(A);
        expect(json).not.toContain(B);
      }
      const { outcome } = view(h, B);
      expect([pub(h, A), pub(h, B)]).toContain(outcome?.winner);
      expect(outcome?.endedBy).toBe(pub(h, A));
    }
  });

  it('every view is addressed to its player', () => {
    const h = setupPicking();
    const a = view(h, A);
    const b = view(h, B);
    // Views carry random public ids, never the secret handshake ids.
    expect(a.you).not.toBe(A);
    expect(b.you).not.toBe(B);
    expect(a.you).not.toBe(b.you);
    expect(a.players.map((p) => p.playerId)).toEqual([a.you, b.you]);
    expect(b.players.map((p) => p.playerId)).toEqual([a.you, b.you]);
    expect(JSON.stringify(a)).not.toContain(B);
    expect(JSON.stringify(b)).not.toContain(A);
    expect(view(h, A).code).toBe('abcdefgh');
  });
});

describe('full game loop', () => {
  it('plays several rounds back to back', () => {
    const h = setupPicking();
    for (let round = 1; round <= 3; round += 1) {
      expect(h.room.currentRound).toBe(round);
      h.room.pickLetter(A, 'M');
      h.room.pickLetter(B, 'K');
      h.time.advance(3000);
      h.room.submitAnswer(A, 'Koala');
      h.time.advance(3701);
      expect(h.room.currentPhase).toBe('REVEAL');
      h.room.ready(A);
      h.room.ready(B);
    }
    expect(h.room.currentPhase).toBe('PICKING');
    expect(h.room.currentRound).toBe(4);
  });
});

describe('computer player', () => {
  /** A alone against the computer. random() = 0 → the bot always picks 'A'. */
  function setupBot(overrides: Partial<GameRoomOptions> = {}): Harness {
    const h = setup(overrides);
    expect(h.room.join(A, 'Alan').ok).toBe(true);
    expect(h.room.addBot('Compu 🤖')).toEqual({ ok: true });
    return h;
  }

  function botId(h: Harness): string {
    const bot = view(h, A).players.find((p) => p.bot);
    if (!bot) throw new Error('no bot seat');
    return bot.playerId;
  }

  it('takes the second seat and starts the round at once', () => {
    const h = setupBot();
    const v = view(h, A);
    expect(v.phase).toBe('PICKING');
    expect(v.players.map((p) => [p.name, p.bot, p.connected])).toEqual([
      ['Alan', false, true],
      ['Compu 🤖', true, true],
    ]);
    expect(h.room.humanCount).toBe(1);
    expect(h.room.hasBot).toBe(true);
  });

  it('cannot be added to a full room', () => {
    const h = setupPicking();
    expect(h.room.addBot('Compu 🤖')).toMatchObject({ ok: false, code: 'ROOM_FULL' });
  });

  /** Bot room in ANSWERING: the person must answer with 'A' (bot pick), the bot with 'Z'. */
  function setupBotAnswering(): Harness {
    const h = setupBot();
    h.time.advance(800); // botPickMs min with random() = 0
    h.room.pickLetter(A, 'Z');
    h.time.advance(3000);
    expect(h.room.currentPhase).toBe('ANSWERING');
    return h;
  }

  it('picks a letter, answers with a right word and wins if the person is slower', () => {
    const h = setupBot();
    expect(view(h, A).picking?.opponentPicked).toBe(false);
    h.time.advance(800); // botPickMs min with random() = 0
    expect(view(h, A).picking?.opponentPicked).toBe(true);

    h.room.pickLetter(A, 'Z');
    expect(h.room.currentPhase).toBe('COUNTDOWN');
    expect(view(h, A).yourLetter).toBe('A');

    h.time.advance(3000);
    expect(h.room.currentPhase).toBe('ANSWERING');
    h.time.advance(1499);
    expect(h.room.currentPhase).toBe('ANSWERING');
    h.time.advance(1); // botAnswerMs min
    const reveal = view(h, A);
    expect(reveal.phase).toBe('REVEAL');
    expect(reveal.outcome).toEqual({ reason: 'VALID_WORD', endedBy: botId(h), winner: botId(h) });
    const botAnswer = reveal.reveal?.find((a) => a.playerId === botId(h));
    expect(botAnswer?.letter).toBe('Z');
    expect(botAnswer?.valid).toBe(true);
    expect(BOT_WORDS.Z).toContain(botAnswer?.text);

    // Too late: the person's word changes nothing.
    expect(h.room.submitAnswer(A, 'Abeja')).toEqual({ ok: true });
    expect(view(h, A).outcome?.winner).toBe(botId(h));

    h.time.advance(1200); // botReadyMs
    expect(h.room.currentPhase).toBe('READY_CHECK');
    expect(view(h, A).ready).toEqual([botId(h)]);
    h.room.ready(A);
    expect(h.room.currentPhase).toBe('PICKING');
    expect(h.room.currentRound).toBe(2);
  });

  it('loses to a faster right word, and never answers after the round ended', () => {
    const h = setupBotAnswering();
    h.time.advance(900);
    h.room.submitAnswer(A, 'Abeja');
    expect(view(h, A).outcome).toEqual({
      reason: 'VALID_WORD',
      endedBy: pub(h, A),
      winner: pub(h, A),
    });
    // Only the bot's "play again" is pending; its answer was cancelled.
    expect(h.time.pendingTimers).toBe(1);
    h.time.advance(5000);
    const botCard = view(h, A).reveal?.find((a) => a.playerId === botId(h));
    expect(botCard).toMatchObject({ answered: false, text: '' });
    expect(view(h, A).outcome?.winner).toBe(pub(h, A));
  });

  it('wins when the person sends a wrong word first', () => {
    const h = setupBotAnswering();
    h.room.submitAnswer(A, 'Zorro'); // the person had to use A
    expect(view(h, A).outcome).toEqual({
      reason: 'INVALID_WORD',
      endedBy: pub(h, A),
      winner: botId(h),
    });
    expect(view(h, A).reveal?.find((a) => a.playerId === botId(h))?.answered).toBe(false);
  });

  it('plays on its own when the person does nothing, then waits for them', () => {
    const h = setupBot();
    h.time.advance(5000 + 3000 + 1500);
    expect(h.room.currentPhase).toBe('REVEAL');
    expect(view(h, A).outcome?.winner).toBe(botId(h));
    h.time.advance(60_000);
    expect(h.room.currentPhase).toBe('READY_CHECK');
    // Nothing else is scheduled: no rounds without the person.
    expect(h.time.pendingTimers).toBe(0);
  });

  it('answers within the time limit even with the slowest delay', () => {
    const h = setup({ random: () => 0.999999 });
    h.room.join(A, 'Alan');
    h.room.addBot('Compu 🤖');
    h.room.pickLetter(A, 'Z');
    h.time.advance(5000); // bot picks before the 5 s limit
    expect(h.room.currentPhase).toBe('COUNTDOWN');
    h.time.advance(3000);
    h.time.advance(2900); // botAnswerMs max, capped below answerMs
    expect(view(h, A).outcome?.reason).toBe('VALID_WORD');
  });

  it('stops its moves when the person disconnects and resumes on reconnect', () => {
    const h = setupBot();
    h.room.disconnect(A);
    expect(h.cancels).toEqual(['PLAYER_DISCONNECTED']);
    expect(h.room.currentPhase).toBe('WAITING_PLAYERS');
    // Only the seat release timer is left.
    expect(h.time.pendingTimers).toBe(1);
    expect(h.room.emptySince).toBe(h.time.now());

    h.room.reconnect(A);
    expect(h.room.currentPhase).toBe('PICKING');
  });

  it('does not keep the room alive: only people count as connected', () => {
    const h = setupBot();
    h.room.leave(A);
    expect(h.room.humanCount).toBe(0);
    expect(h.room.connectedCount).toBe(0);
    expect(h.room.isExpired(h.time.now() + 30 * 60_000, 30 * 60_000)).toBe(true);
    expect(h.time.pendingTimers).toBe(0);
  });
});
