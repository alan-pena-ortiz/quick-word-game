import { ALPHABET, type RoomView, type RoundEndReason } from '@qwg/shared';
import { act, fireEvent, screen } from '@testing-library/react';
import { Route, Routes, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhaseScreen } from '../pages/RoomPage';
import { HomePage } from '../pages/HomePage';
import { ME, OPPONENT, makeGame, makeView, renderWithGame } from '../test/fixtures';
import { strings } from '../strings';

function RouteCode() {
  return <p data-testid="route-code">{useParams().code}</p>;
}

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
    expect(screen.getByTestId('room-link').textContent).toBe(`${location.origin}/s/abcd23`);
    expect(screen.getByText(strings.waiting.waitingFriend)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByTestId('copy-link-button'));
    });
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/s/abcd23`);
    expect(screen.getByTestId('copy-feedback').textContent).toBe(strings.waiting.copied);
  });

  it('shows the room code in uppercase and copies it', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderPhase(makeView({ players: [makeView().players[0]!] }));

    expect(screen.getByTestId('room-code').textContent).toBe('ABCD23');
    await act(async () => {
      fireEvent.click(screen.getByTestId('copy-code'));
    });
    expect(writeText).toHaveBeenCalledWith('ABCD23');
    expect(screen.getByTestId('copy-feedback').textContent).toBe(strings.waiting.codeCopied);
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

    it('does not auto-submit typed text when time runs out', () => {
      const { game } = renderPhase(answeringView());
      const input = screen.getByTestId('answer-input') as HTMLInputElement;
      fireEvent.change(input, { target: { value: 'kil' } });
      act(() => {
        vi.advanceTimersByTime(3500);
      });
      // Only a word sent on purpose counts: the first one ends the round.
      expect(game.submitAnswer).not.toHaveBeenCalled();
      expect(screen.getByTestId('answer-feedback').textContent).toBe(strings.answering.timeUp);
      expect((screen.getByTestId('answer-submit') as HTMLButtonElement).disabled).toBe(true);
      // Typing after the time is up changes nothing.
      fireEvent.change(input, { target: { value: 'kiwi' } });
      expect(input.value).toBe('kil');
      fireEvent.submit(input.form!);
      expect(game.submitAnswer).not.toHaveBeenCalled();
    });

    it('sends a word only once, even with repeated Enter presses', () => {
      const { game } = renderPhase(answeringView());
      const input = screen.getByTestId('answer-input') as HTMLInputElement;
      fireEvent.change(input, { target: { value: 'Kiwi' } });
      fireEvent.submit(input.form!);
      fireEvent.submit(input.form!);
      expect(game.submitAnswer).toHaveBeenCalledTimes(1);
    });

    it('does not send a blank word', () => {
      const { game } = renderPhase(answeringView());
      const input = screen.getByTestId('answer-input') as HTMLInputElement;
      fireEvent.change(input, { target: { value: '   ' } });
      fireEvent.submit(input.form!);
      expect(game.submitAnswer).not.toHaveBeenCalled();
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
  type Scenario = {
    reason: RoundEndReason;
    endedBy: string | null;
    winner: string | null;
  };

  /**
   * I had to answer with K (chosen by Andrea at random), Andrea with M.
   * Only the player who ended the round has a word.
   */
  function reveal({ reason, endedBy, winner }: Scenario): RoomView {
    const word = (playerId: string) => {
      if (endedBy !== playerId) return { answered: false, text: '', valid: false };
      const valid = reason === 'VALID_WORD';
      const text = playerId === ME ? (valid ? 'Koala' : 'Mesa') : valid ? 'Mango' : 'Kiwi';
      return { answered: true, text, valid };
    };
    return makeView({
      phase: 'REVEAL',
      round: 3,
      reveal: [
        { playerId: OPPONENT, ...word(OPPONENT), letter: 'M', chosenBy: ME, randomLetter: false },
        { playerId: ME, ...word(ME), letter: 'K', chosenBy: OPPONENT, randomLetter: true },
      ],
      outcome: { reason, endedBy, winner },
    });
  }

  const outcome = () => screen.getByTestId('round-outcome');
  const card = (playerId: string) => screen.getByTestId(`reveal-card-${playerId}`);

  it('you send a right word first: you win, with confetti', () => {
    renderPhase(reveal({ reason: 'VALID_WORD', endedBy: ME, winner: ME }));
    expect(outcome().dataset.result).toBe('you');
    expect(outcome().dataset.reason).toBe('VALID_WORD');
    expect(outcome().textContent).toContain(strings.reveal.youWon);
    expect(outcome().textContent).toContain(strings.reveal.reasonValidYou);
    expect(card(ME).dataset.state).toBe('valid');
    expect(card(ME).dataset.winner).toBe('true');
    expect(card(ME).textContent).toContain('“Koala”');
    expect(card(ME).textContent).toContain(strings.reveal.winnerMark);
    expect(card(OPPONENT).dataset.state).toBe('none');
    expect(card(OPPONENT).dataset.winner).toBe('false');
    expect(card(OPPONENT).textContent).toContain(strings.reveal.noAnswer);
    expect(card(OPPONENT).textContent).not.toContain(strings.reveal.invalid);
    expect(screen.getByTestId('confetti')).toBeTruthy();
  });

  it('you send a wrong word first: the opponent wins although they wrote nothing', () => {
    renderPhase(reveal({ reason: 'INVALID_WORD', endedBy: ME, winner: OPPONENT }));
    expect(outcome().dataset.result).toBe('opponent');
    expect(outcome().textContent).toContain(strings.reveal.opponentWon('Andrea'));
    expect(outcome().textContent).toContain(strings.reveal.reasonInvalidYou('K'));
    expect(card(ME).dataset.state).toBe('invalid');
    expect(card(ME).dataset.winner).toBe('false');
    expect(card(ME).textContent).toContain('“Mesa”');
    expect(card(OPPONENT).dataset.state).toBe('none');
    expect(card(OPPONENT).dataset.winner).toBe('true');
    expect(card(OPPONENT).textContent).toContain(strings.reveal.winnerMark);
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  it('the opponent sends a right word first: they win', () => {
    renderPhase(reveal({ reason: 'VALID_WORD', endedBy: OPPONENT, winner: OPPONENT }));
    expect(outcome().dataset.result).toBe('opponent');
    expect(outcome().textContent).toContain(strings.reveal.opponentWon('Andrea'));
    expect(outcome().textContent).toContain(strings.reveal.reasonValidOther('Andrea'));
    expect(card(OPPONENT).dataset.state).toBe('valid');
    expect(card(OPPONENT).dataset.winner).toBe('true');
    expect(card(ME).dataset.state).toBe('none');
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  it('the opponent sends a wrong word first: you win without writing anything', () => {
    renderPhase(reveal({ reason: 'INVALID_WORD', endedBy: OPPONENT, winner: ME }));
    expect(outcome().dataset.result).toBe('you');
    expect(outcome().textContent).toContain(strings.reveal.youWon);
    expect(outcome().textContent).toContain(strings.reveal.reasonInvalidOther('Andrea', 'M'));
    expect(card(OPPONENT).dataset.state).toBe('invalid');
    expect(card(OPPONENT).textContent).toContain('“Kiwi”');
    expect(card(ME).dataset.state).toBe('none');
    expect(card(ME).dataset.winner).toBe('true');
    expect(screen.getByTestId('confetti')).toBeTruthy();
  });

  it('nobody sends a word in time: nobody wins', () => {
    renderPhase(reveal({ reason: 'TIME_UP', endedBy: null, winner: null }));
    expect(outcome().dataset.result).toBe('none');
    expect(outcome().textContent).toContain(strings.reveal.nobodyWon);
    expect(outcome().textContent).toContain(strings.reveal.reasonTimeUp);
    for (const id of [ME, OPPONENT]) {
      expect(card(id).dataset.state).toBe('none');
      expect(card(id).dataset.winner).toBe('false');
      expect(card(id).textContent).not.toContain(strings.reveal.winnerMark);
    }
    expect(screen.queryByTestId('confetti')).toBeNull();
  });

  it('shows who chose each letter and when it was random', () => {
    renderPhase(reveal({ reason: 'VALID_WORD', endedBy: ME, winner: ME }));
    expect(card(ME).textContent).toContain('Andrea eligió K para Alan');
    expect(card(ME).textContent).toContain(strings.reveal.randomLetter('Andrea'));
    expect(card(OPPONENT).textContent).toContain('Alan eligió M para Andrea');
  });

  it('plays again and waits for the opponent', () => {
    const view = reveal({ reason: 'VALID_WORD', endedBy: ME, winner: ME });
    const { game } = renderPhase(view);
    fireEvent.click(screen.getByTestId('play-again'));
    expect(game.ready).toHaveBeenCalled();
  });

  it('waits for the opponent after pressing play again', () => {
    renderPhase({
      ...reveal({ reason: 'TIME_UP', endedBy: null, winner: null }),
      phase: 'READY_CHECK',
      ready: [ME],
    });
    expect((screen.getByTestId('play-again') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('ready-status').textContent).toBe('Esperando a Andrea…');
  });

  it('lets the player leave from the results', () => {
    const view = reveal({ reason: 'VALID_WORD', endedBy: ME, winner: ME });
    const onLeave = vi.fn();
    renderWithGame(<PhaseScreen view={view} onLeave={onLeave} />, makeGame({ view }));
    fireEvent.click(screen.getByTestId('reveal-leave'));
    expect(onLeave).toHaveBeenCalled();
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
    expect(game.createRoom).toHaveBeenCalledWith({
      mode: 'normal',
      rounds: 5,
      writeSeconds: 3,
      vsBot: true,
    });
  });

  it('enables joining only with a well-formed code', () => {
    renderWithGame(<HomePage />);
    const input = screen.getByTestId('join-code-input');
    const submit = screen.getByTestId('join-code-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    // Too short.
    fireEvent.change(input, { target: { value: 'k7m2' } });
    expect(submit.disabled).toBe(true);
    // 'o' and '1' are not in the code alphabet.
    fireEvent.change(input, { target: { value: 'k7mo21' } });
    expect(submit.disabled).toBe(true);
    expect(screen.getByText(strings.home.joinCodeInvalid)).toBeTruthy();
    // Uppercase, spaces and dashes are fine.
    fireEvent.change(input, { target: { value: ' K7M-2QX ' } });
    expect(submit.disabled).toBe(false);
  });

  it('opens the room route for a typed code', () => {
    renderWithGame(
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/s/:code" element={<RouteCode />} />
      </Routes>,
    );
    fireEvent.change(screen.getByTestId('join-code-input'), { target: { value: 'K7M 2QX' } });
    fireEvent.submit(screen.getByTestId('join-code-form'));
    expect(screen.getByTestId('route-code').textContent).toBe('k7m2qx');
  });

  it('disables room creation while connecting', () => {
    renderWithGame(<HomePage />, makeGame({ status: 'connecting' }));
    const button = screen.getByTestId('create-room') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe(strings.home.connecting);
    expect((screen.getByTestId('play-bot') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('join-code-submit') as HTMLButtonElement).disabled).toBe(true);
  });
});
