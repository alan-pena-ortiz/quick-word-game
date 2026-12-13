import { describe, expect, it } from 'vitest';
import { BASTA_ALPHABET, BASTA_TOPICS } from '@qwg/shared';
import type { RoomView } from '@qwg/shared';
import { FakeTime } from '../test-utils/fakeTime';
import { GameRoom } from './engine';
import type { RoomSettings } from './engine';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

interface Harness {
  time: FakeTime;
  room: GameRoom;
}

function setup(settings: Partial<RoomSettings> = {}, random: () => number = () => 0): Harness {
  const time = new FakeTime();
  const room = new GameRoom('abcdef', {
    clock: time,
    scheduler: time,
    random,
    timings: { reconnectGraceMs: 30_000 },
    settings,
  });
  return { time, room };
}

function setupMatch(rounds: number, settings: Partial<RoomSettings> = {}): Harness {
  const h = setup({ rounds, ...settings });
  h.room.join(A, 'Alan');
  h.room.join(B, 'Andrea');
  return h;
}

function view(h: Harness, playerId: string): RoomView {
  return h.room.viewFor(playerId);
}

function pub(h: Harness, playerId: string): string {
  return view(h, playerId).you;
}

/** Normal mode: A answers with K, B with M. */
function startAnswering(h: Harness): void {
  expect(h.room.currentPhase).toBe('PICKING');
  h.room.pickLetter(A, 'M');
  h.room.pickLetter(B, 'K');
  h.time.advance(3000);
  expect(h.room.currentPhase).toBe('ANSWERING');
}

type RoundResult = 'A' | 'B' | 'none';

/** Plays one Normal round with the given winner, then both press "Play again". */
function playRound(h: Harness, winner: RoundResult, { again = true } = {}): void {
  startAnswering(h);
  if (winner === 'A') h.room.submitAnswer(A, 'Koala');
  if (winner === 'B') h.room.submitAnswer(B, 'Mango');
  if (winner === 'none') h.time.advance(3000 + 700 + 1);
  expect(h.room.currentPhase).toBe('REVEAL');
  if (again) {
    h.room.ready(A);
    h.room.ready(B);
  }
}

function scores(h: Harness): [number, number] {
  const match = view(h, A).match;
  if (!match) throw new Error('no match');
  return [match.scores[pub(h, A)] ?? -1, match.scores[pub(h, B)] ?? -1];
}

describe('room settings in the view', () => {
  it('defaults to Normal mode, 3 s and no match (old clients)', () => {
    const h = setup();
    h.room.join(A, 'Alan');
    const v = view(h, A);
    expect(v.mode).toBe('normal');
    expect(v.writeMs).toBe(3000);
    expect(v.match).toBeNull();
    expect(v.topic).toBeNull();
    expect(v.matchCancelled).toBe(false);
  });

  it('shows the round limit and zero scores before the first round ends', () => {
    const h = setupMatch(5);
    expect(view(h, A).match).toEqual({
      roundsLimit: 5,
      roundsPlayed: 0,
      scores: { [pub(h, A)]: 0, [pub(h, B)]: 0 },
      suddenDeath: false,
      finished: false,
      winner: null,
    });
  });

  it('never exposes secret player ids in the scores', () => {
    const h = setupMatch(3);
    playRound(h, 'A', { again: false });
    const json = JSON.stringify(view(h, B));
    expect(json).not.toContain(A);
    expect(json).not.toContain(B);
  });
});

describe('match scoring', () => {
  it('gives a point to the player with the right first word', () => {
    const h = setupMatch(3);
    playRound(h, 'A', { again: false });
    expect(scores(h)).toEqual([1, 0]);
    expect(view(h, A).match?.roundsPlayed).toBe(1);
  });

  it('gives the point to the opponent of a wrong first word', () => {
    const h = setupMatch(3);
    startAnswering(h);
    h.room.submitAnswer(A, 'Manzana'); // A needed K
    expect(scores(h)).toEqual([0, 1]);
  });

  it('counts a time-up round but gives no point', () => {
    const h = setupMatch(3);
    playRound(h, 'none', { again: false });
    expect(scores(h)).toEqual([0, 0]);
    expect(view(h, A).match?.roundsPlayed).toBe(1);
  });

  it('finishes when the limit is reached and one player leads', () => {
    const h = setupMatch(3);
    playRound(h, 'A');
    playRound(h, 'none');
    playRound(h, 'B', { again: false });
    const match = view(h, B).match;
    expect(match?.roundsPlayed).toBe(3);
    expect(scores(h)).toEqual([1, 1]);
    expect(match?.finished).toBe(false);
    expect(match?.suddenDeath).toBe(true);
  });

  it('ends at the limit with the leader as winner', () => {
    const h = setupMatch(3);
    playRound(h, 'A');
    playRound(h, 'A');
    playRound(h, 'B', { again: false });
    const match = view(h, B).match;
    expect(match?.finished).toBe(true);
    expect(match?.winner).toBe(pub(h, A));
    expect(match?.suddenDeath).toBe(false);
  });

  it('does not end early even when the lead cannot be caught', () => {
    const h = setupMatch(3);
    playRound(h, 'A');
    playRound(h, 'A', { again: false });
    expect(view(h, A).match?.finished).toBe(false);
  });

  it('plays sudden death rounds until a round gives a point', () => {
    const h = setupMatch(3);
    playRound(h, 'A');
    playRound(h, 'B');
    playRound(h, 'none');
    expect(view(h, A).match?.suddenDeath).toBe(true);
    // A time-up round in sudden death does not end the match.
    playRound(h, 'none');
    expect(view(h, A).match?.suddenDeath).toBe(true);
    expect(h.room.currentRound).toBe(5);
    playRound(h, 'B', { again: false });
    const match = view(h, A).match;
    expect(match?.finished).toBe(true);
    expect(match?.winner).toBe(pub(h, B));
    expect(match?.roundsPlayed).toBe(5);
  });

  it('"Play again" after a finished match starts a new match', () => {
    const h = setupMatch(3);
    playRound(h, 'A');
    playRound(h, 'A');
    playRound(h, 'A');
    expect(h.room.currentPhase).toBe('PICKING');
    expect(h.room.currentRound).toBe(1);
    expect(view(h, A).match).toMatchObject({
      roundsPlayed: 0,
      finished: false,
      winner: null,
      suddenDeath: false,
    });
    expect(scores(h)).toEqual([0, 0]);
  });

  it('keeps the score while the match goes on', () => {
    const h = setupMatch(5);
    playRound(h, 'A');
    playRound(h, 'B');
    expect(h.room.currentPhase).toBe('PICKING');
    expect(h.room.currentRound).toBe(3);
    expect(scores(h)).toEqual([1, 1]);
  });
});

describe('match and disconnections', () => {
  it('keeps the score when a player comes back within the grace period', () => {
    const h = setupMatch(3);
    playRound(h, 'A');
    h.room.disconnect(B);
    h.time.advance(10_000);
    h.room.reconnect(B);
    expect(h.room.currentPhase).toBe('PICKING');
    expect(h.room.currentRound).toBe(2);
    expect(scores(h)).toEqual([1, 0]);
    expect(view(h, A).matchCancelled).toBe(false);
  });

  it('cancels the match when the seat is released', () => {
    const h = setupMatch(3);
    playRound(h, 'A');
    h.room.disconnect(B);
    h.time.advance(30_000);
    const v = view(h, A);
    expect(v.phase).toBe('WAITING_PLAYERS');
    expect(v.matchCancelled).toBe(true);
    expect(v.match).toMatchObject({ roundsPlayed: 0, finished: false });
    expect(v.match?.scores).toEqual({ [v.you]: 0 });
  });

  it('cancels the match when a player leaves', () => {
    const h = setupMatch(3);
    playRound(h, 'B');
    h.room.leave(B);
    expect(view(h, A).matchCancelled).toBe(true);
  });

  it('clears the notice when a new match starts', () => {
    const h = setupMatch(3);
    playRound(h, 'B');
    h.room.leave(B);
    h.room.join(C, 'Carla');
    const v = view(h, A);
    expect(v.phase).toBe('PICKING');
    expect(v.round).toBe(1);
    expect(v.matchCancelled).toBe(false);
    expect(v.match?.roundsPlayed).toBe(0);
  });

  it('does not report a cancelled match when the match was already finished', () => {
    const h = setupMatch(3);
    playRound(h, 'A');
    playRound(h, 'A');
    playRound(h, 'A', { again: false });
    h.room.leave(B);
    expect(view(h, A).matchCancelled).toBe(false);
  });

  it('does not report a cancelled match when no round was finished yet', () => {
    const h = setupMatch(3);
    expect(h.room.currentPhase).toBe('PICKING');
    h.room.leave(B);
    expect(view(h, A).matchCancelled).toBe(false);
  });

  it('keeps no score in rooms without a round limit', () => {
    const h = setup();
    h.room.join(A, 'Alan');
    h.room.join(B, 'Andrea');
    playRound(h, 'A');
    expect(view(h, A).match).toBeNull();
    h.room.leave(B);
    expect(view(h, A).matchCancelled).toBe(false);
  });
});

describe('write time', () => {
  it('uses the chosen write time for the answer window', () => {
    const h = setupMatch(3, { answerMs: 6000 });
    expect(view(h, A).writeMs).toBe(6000);
    startAnswering(h);
    const answering = view(h, A).answering;
    expect(answering && answering.answerEndsAt - answering.answerStartsAt).toBe(6000);
    h.time.advance(5900);
    expect(h.room.submitAnswer(A, 'Kiwi').ok).toBe(true);
    expect(view(h, A).outcome?.reason).toBe('VALID_WORD');
  });

  it('ends a long round by time only after the chosen time and grace', () => {
    const h = setupMatch(3, { answerMs: 5000 });
    startAnswering(h);
    h.time.advance(5000 + 700);
    expect(h.room.currentPhase).toBe('ANSWERING');
    h.time.advance(1);
    expect(h.room.currentPhase).toBe('REVEAL');
    expect(view(h, A).outcome?.reason).toBe('TIME_UP');
  });

  it('keeps the computer player within the chosen write time', () => {
    const time = new FakeTime();
    const room = new GameRoom('abcdef', {
      clock: time,
      scheduler: time,
      random: () => 0.999,
      settings: { answerMs: 3000, rounds: 3 },
    });
    room.join(A, 'Alan');
    room.addBot('Compu');
    time.advance(5000 + 3000 + 2999);
    expect(room.currentPhase).toBe('REVEAL');
    expect(room.viewFor(A).outcome?.reason).not.toBe('TIME_UP');
  });
});

describe('Basta mode', () => {
  function setupBasta(random: () => number = () => 0): Harness {
    const h = setup({ mode: 'basta', rounds: 3 }, random);
    h.room.join(A, 'Alan');
    h.room.join(B, 'Andrea');
    return h;
  }

  it('skips letter picking and goes straight to the countdown', () => {
    const h = setupBasta();
    expect(h.room.currentPhase).toBe('COUNTDOWN');
    expect(view(h, A).picking).toBeNull();
    expect(view(h, A).mode).toBe('basta');
    expect(h.room.pickLetter(A, 'M').ok).toBe(false);
  });

  it('gives both players the same letter and topic', () => {
    const h = setupBasta(() => 0.5);
    const a = view(h, A);
    const b = view(h, B);
    expect(a.yourLetter).not.toBeNull();
    expect(a.yourLetter).toBe(b.yourLetter);
    expect(a.topic).not.toBeNull();
    expect(a.topic).toBe(b.topic);
    expect(BASTA_TOPICS).toContain(a.topic);
  });

  it('never uses the rare letters', () => {
    for (const letter of ['K', 'Q', 'W', 'X', 'Y', 'Ñ']) {
      expect(BASTA_ALPHABET).not.toContain(letter);
    }
    expect(BASTA_ALPHABET).toHaveLength(21);
    // Sweep the random source: every drawn letter is a Basta letter.
    for (let i = 0; i < 100; i += 1) {
      const h = setupBasta(() => i / 100);
      expect(BASTA_ALPHABET).toContain(view(h, A).yourLetter);
    }
  });

  it('can draw the last topic and the last letter', () => {
    const h = setupBasta(() => 0.9999999);
    expect(view(h, A).yourLetter).toBe('Z');
    expect(view(h, A).topic).toBe(BASTA_TOPICS[BASTA_TOPICS.length - 1]);
  });

  it('has 78 distinct topics', () => {
    expect(BASTA_TOPICS).toHaveLength(78);
    expect(new Set(BASTA_TOPICS).size).toBe(78);
    expect(BASTA_TOPICS).toContain('Comida mexicana');
    expect(BASTA_TOPICS).toContain('Personajes de Nickelodeon');
    for (const topic of BASTA_TOPICS) expect(topic).toBe(topic.trim());
  });

  it('hides the topic outside a round', () => {
    const h = setup({ mode: 'basta', rounds: 3 });
    h.room.join(A, 'Alan');
    expect(view(h, A).topic).toBeNull();
  });

  it('applies the first-word rule and scoring', () => {
    const h = setupBasta(); // random 0: letter A
    expect(view(h, A).yourLetter).toBe('A');
    h.time.advance(3000);
    expect(h.room.submitAnswer(B, 'Aguacate').ok).toBe(true);
    expect(view(h, A).outcome).toMatchObject({ reason: 'VALID_WORD', winner: pub(h, B) });
    expect(view(h, A).match?.scores[pub(h, B)]).toBe(1);
    // The topic stays visible on the reveal.
    expect(view(h, A).topic).not.toBeNull();
  });

  it('hands the point to the opponent of a wrong word', () => {
    const h = setupBasta();
    h.time.advance(3000);
    h.room.submitAnswer(A, 'Banana');
    expect(view(h, A).outcome).toMatchObject({ reason: 'INVALID_WORD', winner: pub(h, B) });
  });

  it('draws a new letter and topic for the next round', () => {
    let n = 0;
    const values = [0, 0, 0.5, 0.5];
    const h = setupBasta(() => values[n++ % values.length] ?? 0);
    const first = view(h, A);
    h.time.advance(3000 + 3000 + 700 + 1);
    h.room.ready(A);
    h.room.ready(B);
    expect(h.room.currentPhase).toBe('COUNTDOWN');
    const second = view(h, A);
    expect(second.round).toBe(2);
    expect(second.yourLetter).not.toBe(first.yourLetter);
    expect(second.topic).not.toBe(first.topic);
  });

  /** Lets a Basta round end by time and starts the next one. */
  function nextBastaRound(h: Harness): void {
    h.time.advance(3000 + 3000 + 700 + 1);
    expect(h.room.currentPhase).toBe('REVEAL');
    h.room.ready(A);
    h.room.ready(B);
  }

  it('never repeats a topic within a match, sudden death included', () => {
    // A constant random source would pick the same topic every time without the rule.
    const h = setupBasta(() => 0.37);
    const seen: (string | null)[] = [];
    // 3 time-up rounds lead to sudden death; keep playing a while in it.
    for (let round = 1; round <= 12; round += 1) {
      seen.push(view(h, A).topic);
      if (round === 4) expect(view(h, A).match?.suddenDeath).toBe(true);
      nextBastaRound(h);
    }
    expect(new Set(seen).size).toBe(12);
  });

  it('allows the topics again in a new match', () => {
    const h = setupBasta(() => 0);
    const first = view(h, A).topic;
    // A wins three rounds: the match ends 3-0.
    for (let round = 1; round <= 3; round += 1) {
      if (round > 1) expect(view(h, A).topic).not.toBe(first);
      h.time.advance(3000);
      h.room.submitAnswer(A, 'Ardilla');
      if (round < 3) {
        h.room.ready(A);
        h.room.ready(B);
      }
    }
    expect(view(h, A).match?.finished).toBe(true);
    h.room.ready(A);
    h.room.ready(B);
    expect(view(h, A).match?.roundsPlayed).toBe(0);
    expect(view(h, A).topic).toBe(first);
  });

  it('starts over once every topic was used', () => {
    const h = setup({ mode: 'basta', rounds: null }, () => 0);
    h.room.join(A, 'Alan');
    h.room.join(B, 'Andrea');
    const seen: (string | null)[] = [];
    for (let round = 1; round <= BASTA_TOPICS.length; round += 1) {
      seen.push(view(h, A).topic);
      nextBastaRound(h);
    }
    expect(new Set(seen).size).toBe(BASTA_TOPICS.length);
    expect(view(h, A).topic).toBe(BASTA_TOPICS[0]);
  });
});
