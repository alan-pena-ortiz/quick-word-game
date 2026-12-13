import type { MatchView } from '@qwg/shared';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TopBar } from '../components/TopBar';
import { ME, OPPONENT, makeView, renderWithGame } from '../test/fixtures';
import {
  isSoundOn,
  outcomeSound,
  playOutcomeSoundOnce,
  resetSoundMemory,
  setSoundOn,
} from './sounds';

const match = (overrides: Partial<MatchView> = {}): MatchView => ({
  roundsLimit: 3,
  roundsPlayed: 1,
  scores: { [ME]: 1, [OPPONENT]: 0 },
  suddenDeath: false,
  finished: false,
  winner: null,
  ...overrides,
});

function reveal(winner: string | null, extra: Parameters<typeof makeView>[0] = {}) {
  return makeView({
    phase: 'REVEAL',
    outcome: {
      reason: winner === null ? 'TIME_UP' : 'VALID_WORD',
      endedBy: winner,
      winner,
    },
    ...extra,
  });
}

describe('outcomeSound', () => {
  it('plays the win sound when you win the round', () => {
    expect(outcomeSound(reveal(ME))).toBe('win');
  });

  it('plays the loss sound when the opponent wins, also after your wrong word', () => {
    expect(outcomeSound(reveal(OPPONENT))).toBe('lose');
    const wrongWord = makeView({
      phase: 'REVEAL',
      outcome: { reason: 'INVALID_WORD', endedBy: ME, winner: OPPONENT },
    });
    expect(outcomeSound(wrongWord)).toBe('lose');
  });

  it('stays silent when time ran out with no winner', () => {
    expect(outcomeSound(reveal(null))).toBeNull();
    expect(outcomeSound(makeView())).toBeNull();
  });

  it('uses the bigger sounds for the round that ends the match', () => {
    expect(outcomeSound(reveal(ME, { match: match({ finished: true, winner: ME }) }))).toBe(
      'matchWin',
    );
    expect(
      outcomeSound(reveal(OPPONENT, { match: match({ finished: true, winner: OPPONENT }) })),
    ).toBe('matchLose');
    expect(outcomeSound(reveal(ME, { match: match() }))).toBe('win');
  });
});

describe('playing sounds', () => {
  const started: number[] = [];

  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 44100;
    destination = {};
    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: (t: number) => started.push(t),
        stop: vi.fn(),
      };
    }
    resume() {
      return Promise.resolve();
    }
  }

  beforeEach(() => {
    started.length = 0;
    localStorage.clear();
    resetSoundMemory();
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('plays once per round end, even when the view re-renders', () => {
    const view = reveal(ME);
    playOutcomeSoundOnce(view);
    const notes = started.length;
    expect(notes).toBeGreaterThan(0);
    playOutcomeSoundOnce({ ...view, phase: 'READY_CHECK', ready: [ME] });
    expect(started.length).toBe(notes);
    playOutcomeSoundOnce(reveal(OPPONENT, { round: 2 }));
    expect(started.length).toBeGreaterThan(notes);
  });

  it('makes no sound when the player turned sound off', () => {
    setSoundOn(false);
    playOutcomeSoundOnce(reveal(ME));
    expect(started).toHaveLength(0);
  });
});

describe('sound toggle', () => {
  beforeEach(() => {
    localStorage.clear();
    resetSoundMemory();
  });

  it('is on by default and remembers the choice', () => {
    expect(isSoundOn()).toBe(true);
    renderWithGame(<TopBar />);
    const toggle = screen.getByTestId('sound-toggle');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Sonido desactivado');
    expect(isSoundOn()).toBe(false);
    fireEvent.click(toggle);
    expect(isSoundOn()).toBe(true);
  });
});
