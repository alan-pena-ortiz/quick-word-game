import type { MatchView, RoomView } from '@qwg/shared';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CREATE_OPTIONS_STORAGE_KEY } from '../lib/createOptions';
import { HomePage } from '../pages/HomePage';
import { PhaseScreen } from '../pages/RoomPage';
import { strings } from '../strings';
import { ME, OPPONENT, makeGame, makeView, renderWithGame } from '../test/fixtures';

function renderPhase(view: RoomView) {
  return renderWithGame(<PhaseScreen view={view} onLeave={vi.fn()} />, makeGame({ view }));
}

function match(overrides: Partial<MatchView> = {}): MatchView {
  return {
    roundsLimit: 3,
    roundsPlayed: 1,
    scores: { [ME]: 1, [OPPONENT]: 0 },
    suddenDeath: false,
    finished: false,
    winner: null,
    ...overrides,
  };
}

function revealView(overrides: Partial<RoomView> = {}): RoomView {
  return makeView({
    phase: 'REVEAL',
    round: 1,
    reveal: [
      {
        playerId: ME,
        answered: true,
        text: 'Koala',
        valid: true,
        letter: 'K',
        chosenBy: OPPONENT,
        randomLetter: false,
      },
      {
        playerId: OPPONENT,
        answered: false,
        text: '',
        valid: false,
        letter: 'M',
        chosenBy: ME,
        randomLetter: false,
      },
    ],
    outcome: { reason: 'VALID_WORD', endedBy: ME, winner: ME },
    match: match(),
    ...overrides,
  });
}

describe('home create options', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('ok')),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a room with the chosen mode, rounds and write time', async () => {
    const { game } = renderWithGame(<HomePage />);
    expect(screen.getByTestId('mode-normal').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('rounds-5').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('write-3').getAttribute('aria-checked')).toBe('true');

    fireEvent.click(screen.getByTestId('rounds-10'));
    fireEvent.click(screen.getByTestId('write-6'));
    expect(screen.getByTestId('rounds-10').getAttribute('aria-checked')).toBe('true');
    await act(async () => {
      fireEvent.click(screen.getByTestId('create-room'));
    });
    expect(game.createRoom).toHaveBeenCalledWith({ mode: 'normal', rounds: 10, writeSeconds: 6 });
    expect(JSON.parse(localStorage.getItem(CREATE_OPTIONS_STORAGE_KEY) ?? '')).toEqual({
      mode: 'normal',
      rounds: 10,
      writeSeconds: 6,
    });
  });

  it('offers write times from 3 to 6 seconds only', () => {
    renderWithGame(<HomePage />);
    for (const seconds of [3, 4, 5, 6]) expect(screen.getByTestId(`write-${seconds}`)).toBeTruthy();
    expect(screen.queryByTestId('write-2')).toBeNull();
    expect(screen.queryByTestId('write-7')).toBeNull();
  });

  it('hides the computer opponent in Basta mode', async () => {
    const { game } = renderWithGame(<HomePage />);
    expect(screen.getByTestId('play-bot')).toBeTruthy();
    fireEvent.click(screen.getByTestId('mode-basta'));
    expect(screen.queryByTestId('play-bot')).toBeNull();
    expect(screen.getByTestId('mode-hint').textContent).toBe(strings.create.modeHints.basta);
    await act(async () => {
      fireEvent.click(screen.getByTestId('create-room'));
    });
    expect(game.createRoom).toHaveBeenCalledWith({ mode: 'basta', rounds: 5, writeSeconds: 3 });
  });

  it('restores the last options', () => {
    localStorage.setItem(
      CREATE_OPTIONS_STORAGE_KEY,
      JSON.stringify({ mode: 'basta', rounds: 7, writeSeconds: 4 }),
    );
    renderWithGame(<HomePage />);
    expect(screen.getByTestId('mode-basta').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('rounds-7').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('write-4').getAttribute('aria-checked')).toBe('true');
  });
});

describe('waiting room match info', () => {
  it('summarizes the room settings', () => {
    renderPhase(
      makeView({
        players: [makeView().players[0]!],
        mode: 'basta',
        writeMs: 5000,
        match: match({ roundsPlayed: 0, scores: {} }),
      }),
    );
    expect(screen.getByTestId('match-summary').textContent).toBe(
      strings.match.summary('basta', 3, 5),
    );
    expect(screen.queryByTestId('match-cancelled')).toBeNull();
  });

  it('says the match was cancelled when the rival left', () => {
    renderPhase(makeView({ players: [makeView().players[0]!], matchCancelled: true }));
    expect(screen.getByTestId('match-cancelled').textContent).toBe(strings.match.cancelled);
  });
});

describe('round screens with settings', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the room write time for the timer', () => {
    const now = Date.now();
    renderPhase(
      makeView({
        phase: 'ANSWERING',
        writeMs: 6000,
        yourLetter: 'K',
        answering: {
          answerStartsAt: now,
          answerEndsAt: now + 6000,
          youAnswered: false,
          opponentAnswered: false,
        },
      }),
    );
    expect(screen.getByTestId('answer-timer').textContent).toBe('6');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    // Half of a 6 s window is left: the ring is half full.
    const fill = document.querySelector('.ring__fill')!;
    const circumference = Number(fill.getAttribute('stroke-dasharray'));
    const offset = Number(fill.getAttribute('stroke-dashoffset'));
    expect(offset / circumference).toBeCloseTo(0.5, 1);
  });

  it('shows the Basta topic during the countdown, with the letter still hidden', () => {
    const now = Date.now();
    renderPhase(
      makeView({
        phase: 'COUNTDOWN',
        mode: 'basta',
        topic: 'Frutas',
        phaseEndsAt: now + 2500,
        yourLetter: 'M',
        answering: {
          answerStartsAt: now + 2500,
          answerEndsAt: now + 5500,
          youAnswered: false,
          opponentAnswered: false,
        },
      }),
    );
    expect(screen.getByTestId('round-topic').textContent).toContain('Frutas');
    expect(screen.getByTestId('letter-mystery')).toBeTruthy();
    expect(screen.queryByTestId('your-letter')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2600);
    });
    expect(screen.getByTestId('your-letter').textContent).toBe('M');
    expect(screen.getByText(strings.countdown.bastaLetter)).toBeTruthy();
  });

  it('keeps the topic visible while answering', () => {
    const now = Date.now();
    renderPhase(
      makeView({
        phase: 'ANSWERING',
        mode: 'basta',
        topic: 'Ríos',
        yourLetter: 'A',
        answering: {
          answerStartsAt: now,
          answerEndsAt: now + 3000,
          youAnswered: false,
          opponentAnswered: false,
        },
      }),
    );
    expect(screen.getByTestId('round-topic').textContent).toContain('Ríos');
  });

  it('shows no topic in Normal mode', () => {
    const now = Date.now();
    renderPhase(
      makeView({
        phase: 'ANSWERING',
        yourLetter: 'A',
        answering: {
          answerStartsAt: now,
          answerEndsAt: now + 3000,
          youAnswered: false,
          opponentAnswered: false,
        },
      }),
    );
    expect(screen.queryByTestId('round-topic')).toBeNull();
  });
});

describe('Basta skip button', () => {
  function bastaAnswering(skip: RoomView['skip'], overrides: Partial<RoomView> = {}): RoomView {
    const now = Date.now();
    return makeView({
      phase: 'ANSWERING',
      mode: 'basta',
      topic: 'Ríos',
      yourLetter: 'A',
      skip,
      answering: {
        answerStartsAt: now,
        answerEndsAt: now + 3000,
        youAnswered: false,
        opponentAnswered: false,
      },
      ...overrides,
    });
  }

  it('sends a skip vote', () => {
    const view = bastaAnswering({ you: false, opponent: false });
    const game = makeGame({ view });
    renderWithGame(<PhaseScreen view={view} onLeave={vi.fn()} />, game);
    const button = screen.getByTestId('skip-button');
    expect(button.textContent).toBe(strings.skip.button);
    fireEvent.click(button);
    expect(game.skip).toHaveBeenCalledTimes(1);
  });

  it('says when the opponent already wants to skip', () => {
    renderPhase(bastaAnswering({ you: false, opponent: true }));
    expect(screen.getByTestId('skip-button').textContent).toBe(strings.skip.opponentWants);
  });

  it('waits for the opponent after voting', () => {
    renderPhase(bastaAnswering({ you: true, opponent: false }));
    const button = screen.getByTestId('skip-button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe(strings.skip.waiting);
  });

  it('also shows during the countdown', () => {
    const now = Date.now();
    renderPhase(
      bastaAnswering(
        { you: false, opponent: false },
        { phase: 'COUNTDOWN', phaseEndsAt: now + 2000 },
      ),
    );
    expect(screen.getByTestId('skip-button')).toBeTruthy();
  });

  it('is not shown in Normal mode or after sending a word', () => {
    const { unmount } = renderPhase(bastaAnswering(null, { mode: 'normal', topic: null }));
    expect(screen.queryByTestId('skip-button')).toBeNull();
    unmount();
    const now = Date.now();
    renderPhase(
      bastaAnswering(
        { you: false, opponent: false },
        {
          answering: {
            answerStartsAt: now,
            answerEndsAt: now + 3000,
            youAnswered: true,
            opponentAnswered: false,
          },
        },
      ),
    );
    expect(screen.queryByTestId('skip-button')).toBeNull();
  });
});

describe('reveal with a match', () => {
  it('shows the scoreboard and the round progress', () => {
    renderPhase(revealView());
    expect(screen.getByTestId('scoreboard')).toBeTruthy();
    expect(screen.getByTestId(`score-${ME}`).textContent).toBe('1');
    expect(screen.getByTestId(`score-${OPPONENT}`).textContent).toBe('0');
    expect(screen.getByTestId('match-progress').textContent).toBe(strings.match.roundOf(1, 3));
    expect(screen.queryByTestId('sudden-death')).toBeNull();
    expect(screen.queryByTestId('match-winner')).toBeNull();
    expect(screen.getByTestId('play-again').textContent).toBe(strings.reveal.playAgain);
  });

  it('has no scoreboard for rooms without a round limit', () => {
    renderPhase(revealView({ match: null }));
    expect(screen.queryByTestId('scoreboard')).toBeNull();
  });

  it('announces sudden death on a tie at the limit', () => {
    renderPhase(
      revealView({
        outcome: { reason: 'TIME_UP', endedBy: null, winner: null },
        match: match({ roundsPlayed: 3, scores: { [ME]: 1, [OPPONENT]: 1 }, suddenDeath: true }),
      }),
    );
    expect(screen.getByTestId('sudden-death').textContent).toBe(strings.match.suddenDeath);
    expect(screen.getByTestId('match-progress').textContent).toBe(strings.match.roundOf(3, 3));
  });

  it('caps the round progress during sudden death', () => {
    renderPhase(
      revealView({
        match: match({ roundsPlayed: 5, scores: { [ME]: 2, [OPPONENT]: 2 }, suddenDeath: true }),
      }),
    );
    expect(screen.getByTestId('match-progress').textContent).toBe(strings.match.roundOf(3, 3));
  });

  it('announces that you won the match, with confetti and a new-match button', () => {
    const view = revealView({
      match: match({
        roundsPlayed: 3,
        scores: { [ME]: 2, [OPPONENT]: 1 },
        finished: true,
        winner: ME,
      }),
    });
    const { game } = renderWithGame(
      <PhaseScreen view={view} onLeave={vi.fn()} />,
      makeGame({ view }),
    );
    const banner = screen.getByTestId('match-winner');
    expect(banner.dataset.result).toBe('you');
    expect(banner.textContent).toContain(strings.match.youWonMatch);
    expect(banner.textContent).toContain(strings.match.finalScore(2, 1));
    expect(screen.getAllByTestId('confetti')).toHaveLength(1);
    const button = screen.getByTestId('play-again');
    expect(button.textContent).toBe(strings.match.newMatch);
    fireEvent.click(button);
    expect(game.ready).toHaveBeenCalled();
  });

  it('announces that the opponent won the match, without confetti', () => {
    renderPhase(
      revealView({
        outcome: { reason: 'INVALID_WORD', endedBy: ME, winner: OPPONENT },
        match: match({
          roundsPlayed: 3,
          scores: { [ME]: 0, [OPPONENT]: 2 },
          finished: true,
          winner: OPPONENT,
        }),
      }),
    );
    const banner = screen.getByTestId('match-winner');
    expect(banner.dataset.result).toBe('opponent');
    expect(banner.textContent).toContain(strings.match.opponentWonMatch('Andrea'));
    expect(banner.textContent).toContain(strings.match.finalScore(0, 2));
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  it('says the opponent wants a rematch', () => {
    renderPhase(
      revealView({
        phase: 'READY_CHECK',
        ready: [OPPONENT],
        match: match({
          roundsPlayed: 3,
          scores: { [ME]: 2, [OPPONENT]: 1 },
          finished: true,
          winner: ME,
        }),
      }),
    );
    expect(screen.getByTestId('ready-status').textContent).toBe(
      strings.match.opponentReadyMatch('Andrea'),
    );
  });

  it('shows the Basta letter and topic, not who chose the letter', () => {
    renderPhase(
      revealView({
        mode: 'basta',
        topic: 'Animales',
        reveal: [
          {
            playerId: ME,
            answered: true,
            text: 'Koala',
            valid: true,
            letter: 'K',
            chosenBy: OPPONENT,
            randomLetter: true,
          },
          {
            playerId: OPPONENT,
            answered: false,
            text: '',
            valid: false,
            letter: 'K',
            chosenBy: ME,
            randomLetter: true,
          },
        ],
      }),
    );
    expect(screen.getByTestId('reveal-topic').textContent).toBe(
      strings.reveal.bastaLetter('K') + 'Animales',
    );
    expect(document.body.textContent).not.toContain('eligió');
    expect(document.body.textContent).not.toContain('al azar');
  });
});
