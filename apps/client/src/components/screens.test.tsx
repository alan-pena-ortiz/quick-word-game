import { ALPHABET } from '@qwg/shared';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhaseScreen } from '../pages/RoomPage';
import { HomePage } from '../pages/HomePage';
import { ME, OPPONENT, makeGame, makeView, renderWithGame } from '../test/fixtures';
import { strings } from '../strings';

function renderPhase(view: ReturnType<typeof makeView>, gameOverrides = {}) {
  const game = makeGame({ view, ...gameOverrides });
  return renderWithGame(<PhaseScreen view={view} onLeave={vi.fn()} />, game);
}

describe('waiting room', () => {
  it('shows the room link and copies it', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const view = makeView({ players: [makeView().players[0]!] });
    renderPhase(view);

    expect(screen.getByTestId('phase').dataset.phase).toBe('WAITING_PLAYERS');
    expect(screen.getByTestId('room-link').textContent).toBe(`${location.origin}/s/abcd2345`);
    expect(screen.getByText(strings.waiting.waitingFriend)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByTestId('copy-link-button'));
    });
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/s/abcd2345`);
    expect(screen.getByTestId('copy-feedback').textContent).toBe(strings.waiting.copied);
  });
});

describe('picking', () => {
  it('renders the 27-letter keyboard and picks a letter', () => {
    const view = makeView({
      phase: 'PICKING',
      phaseEndsAt: Date.now() + 2500,
      picking: { yourPick: null, opponentPicked: false },
    });
    const { game } = renderPhase(view);

    expect(screen.getByTestId('pick-title').textContent).toBe('Elige la letra para Andrea');
    for (const letter of ALPHABET) expect(screen.getByTestId(`letter-${letter}`)).toBeTruthy();
    expect(screen.getByTestId('letter-Ñ').textContent).toBe('Ñ');
    expect(screen.getByTestId('opponent-pick-status').textContent).toBe('Andrea está eligiendo…');

    const progress = Number(screen.getByTestId('pick-progress').getAttribute('aria-valuenow'));
    expect(progress).toBeGreaterThan(40);
    expect(progress).toBeLessThanOrEqual(50);

    fireEvent.click(screen.getByTestId('letter-K'));
    expect(game.pickLetter).toHaveBeenCalledWith('K');
  });

  it('shows your pick and that the opponent already picked', () => {
    const view = makeView({
      phase: 'PICKING',
      phaseEndsAt: Date.now() + 4000,
      picking: { yourPick: 'K', opponentPicked: true },
    });
    renderPhase(view);
    expect(screen.getByTestId('your-pick').textContent).toBe('✔ Elegiste la K');
    expect(screen.getByTestId('opponent-pick-status').textContent).toBe(
      'Andrea ya eligió tu letra',
    );
    // Picks can be changed while PICKING lasts.
    expect((screen.getByTestId('letter-A') as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId('letter-K').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('countdown and answering', () => {
  it('hides the letter during the countdown and ignores typing', () => {
    const now = Date.now();
    const view = makeView({
      phase: 'COUNTDOWN',
      phaseEndsAt: now + 2500,
      yourLetter: 'Ñ',
      answering: {
        answerStartsAt: now + 2500,
        answerEndsAt: now + 5500,
        youAnswered: false,
        opponentAnswered: false,
      },
    });
    renderPhase(view);
    expect(screen.getByTestId('phase').dataset.phase).toBe('COUNTDOWN');
    expect(screen.queryByTestId('your-letter')).toBeNull();
    expect(screen.getByTestId('letter-mystery').textContent).toBe('?');
    expect(screen.getByText(strings.countdown.mysteryLabel)).toBeTruthy();
    expect(screen.getByTestId('countdown-number').textContent).toBe('3');
    const input = screen.getByTestId('answer-input') as HTMLInputElement;
    // Not even the input's accessible name gives the letter away.
    expect(input.getAttribute('aria-label')).not.toContain('Ñ');
    expect(document.body.textContent).not.toContain('Ñ');
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'ñu' } });
    expect(input.value).toBe('');
  });

  it('reveals the letter the moment the countdown ends, before the server says ANSWERING', () => {
    vi.useFakeTimers();
    try {
      const now = Date.now();
      const view = makeView({
        phase: 'COUNTDOWN',
        phaseEndsAt: now + 1000,
        yourLetter: 'Ñ',
        answering: {
          answerStartsAt: now + 1000,
          answerEndsAt: now + 4000,
          youAnswered: false,
          opponentAnswered: false,
        },
      });
      renderPhase(view);
      expect(screen.queryByTestId('your-letter')).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1100);
      });
      expect(screen.getByTestId('your-letter').textContent).toBe('Ñ');
      expect(screen.queryByTestId('letter-mystery')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('answering', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    function answeringView() {
      const now = Date.now();
      return makeView({
        phase: 'ANSWERING',
        phaseEndsAt: now + 3000,
        yourLetter: 'K',
        answering: {
          answerStartsAt: now,
          answerEndsAt: now + 3000,
          youAnswered: false,
          opponentAnswered: false,
        },
      });
    }

    it('previews validity and submits on Enter', () => {
      const { game } = renderPhase(answeringView());
      const input = screen.getByTestId('answer-input') as HTMLInputElement;
      expect(input.maxLength).toBe(30);

      fireEvent.change(input, { target: { value: 'mesa' } });
      expect(screen.getByTestId('answer-feedback').textContent).toBe('❌ Tiene que empezar con K');

      fireEvent.change(input, { target: { value: 'Koala' } });
      expect(screen.getByTestId('answer-feedback').textContent).toBe(
        strings.answering.validPreview,
      );

      fireEvent.submit(input.form!);
      expect(game.submitAnswer).toHaveBeenCalledWith('Koala');
      expect(input.readOnly).toBe(true);
      expect(screen.getByTestId('answer-feedback').textContent).toContain(strings.answering.sent);

      act(() => {
        vi.advanceTimersByTime(3500);
      });
      expect(game.submitAnswer).toHaveBeenCalledTimes(1);
    });

    it('auto-submits whatever is typed when the timer hits 0', () => {
      const { game } = renderPhase(answeringView());
      fireEvent.change(screen.getByTestId('answer-input'), { target: { value: 'kil' } });
      expect(game.submitAnswer).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(3001);
      });
      expect(game.submitAnswer).toHaveBeenCalledWith('kil');
    });

    it('does not send an empty answer at the end of time', () => {
      const { game } = renderPhase(answeringView());
      act(() => {
        vi.advanceTimersByTime(3500);
      });
      expect(game.submitAnswer).not.toHaveBeenCalled();
    });
  });
});

describe('reveal', () => {
  const reveal = (meValid: boolean) =>
    makeView({
      phase: 'REVEAL',
      round: 3,
      reveal: [
        {
          playerId: OPPONENT,
          text: '',
          valid: false,
          letter: 'M',
          chosenBy: ME,
          randomLetter: false,
        },
        {
          playerId: ME,
          text: meValid ? 'Koala' : 'Mesa',
          valid: meValid,
          letter: 'K',
          chosenBy: OPPONENT,
          randomLetter: true,
        },
      ],
    });

  it('lets the player leave from the results', () => {
    const view = reveal(true);
    const onLeave = vi.fn();
    renderWithGame(<PhaseScreen view={view} onLeave={onLeave} />, makeGame({ view }));
    fireEvent.click(screen.getByTestId('reveal-leave'));
    expect(onLeave).toHaveBeenCalled();
  });

  it('renders both cards with validity and who chose what', () => {
    const { game } = renderPhase(reveal(true));
    const mine = screen.getByTestId(`reveal-card-${ME}`);
    const theirs = screen.getByTestId(`reveal-card-${OPPONENT}`);
    expect(mine.dataset.valid).toBe('true');
    expect(theirs.dataset.valid).toBe('false');
    expect(mine.textContent).toContain('“Koala”');
    expect(mine.textContent).toContain('Andrea eligió K para Alan');
    expect(mine.textContent).toContain(strings.reveal.randomLetter('Andrea'));
    expect(theirs.textContent).toContain(strings.reveal.noAnswer);
    expect(theirs.textContent).toContain('Alan eligió M para Andrea');
    expect(screen.queryByTestId('confetti')).toBeNull();

    fireEvent.click(screen.getByTestId('play-again'));
    expect(game.ready).toHaveBeenCalled();
  });

  it('waits for the opponent after pressing play again', () => {
    renderPhase({ ...reveal(false), phase: 'READY_CHECK', ready: [ME] });
    expect((screen.getByTestId('play-again') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('ready-status').textContent).toBe('Esperando a Andrea…');
  });

  it('throws confetti when both answers are valid', () => {
    const view = reveal(true);
    view.reveal = view.reveal!.map((answer) => ({ ...answer, text: 'Kiwi', valid: true }));
    renderPhase(view);
    expect(screen.getByTestId('confetti')).toBeTruthy();
  });
});

describe('special states', () => {
  it('shows the opponent-disconnected banner with a countdown', () => {
    const base = makeView({ phase: 'REVEAL', reveal: [] });
    const view = makeView({
      ...base,
      players: [
        base.players[0]!,
        { ...base.players[1]!, connected: false, reconnectDeadline: Date.now() + 20_500 },
      ],
    });
    renderPhase(view);
    expect(screen.getByTestId('opponent-disconnected').textContent).toBe(
      'Andrea se desconectó. Esperándolo 21 s…',
    );
  });
});

describe('home', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('ok')),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('greets the player and creates a room', async () => {
    const { game } = renderWithGame(<HomePage />);
    expect(screen.getByText('¡Hola, Alan!')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByTestId('create-room'));
    });
    expect(game.createRoom).toHaveBeenCalled();
  });

  it('starts a game against the computer', async () => {
    const { game } = renderWithGame(<HomePage />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('play-bot'));
    });
    expect(game.createRoom).toHaveBeenCalledWith({ vsBot: true });
  });

  it('disables room creation while connecting', () => {
    renderWithGame(<HomePage />, makeGame({ status: 'connecting' }));
    const button = screen.getByTestId('create-room') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe(strings.home.connecting);
    expect((screen.getByTestId('play-bot') as HTMLButtonElement).disabled).toBe(true);
  });
});
