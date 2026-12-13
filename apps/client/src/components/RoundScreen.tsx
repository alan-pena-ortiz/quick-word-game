import {
  ALPHABET,
  COUNTDOWN_SECONDS,
  MAX_WORD,
  PICK_SECONDS,
  isValidAnswer,
  normalizeAnswer,
  type Letter,
  type RoomView,
} from '@qwg/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useGame } from '../game/GameContext';
import { fractionLeft, getOpponent, secondsLeft } from '../game/selectors';
import { useServerNow } from '../hooks/useServerNow';
import { strings } from '../strings';

/*
 * PICKING, COUNTDOWN and ANSWERING share this component so the answer <input>
 * stays the same DOM element across the three phases. That is how we get the
 * mobile keyboard open in time:
 *
 * - iOS Safari only opens the keyboard when focus() runs inside a user gesture.
 *   Tapping a letter in PICKING is that gesture, so the tap handler focuses the
 *   (already rendered) answer input and the keyboard stays open through the
 *   3-2-1 into ANSWERING.
 * - Typing is ignored until answerStartsAt (the input is controlled and rejects
 *   changes), instead of `readOnly`/`disabled`, because iOS will not show the
 *   keyboard for a read-only input and a disabled one cannot hold focus.
 * - If the player never tapped a letter (random letter), the whole countdown
 *   screen is a tap target that focuses the input, and we also call focus() on
 *   phase change, which is enough on Android and desktop.
 */

const PICK_MS = PICK_SECONDS * 1000;
const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface Attempt {
  key: number;
  text: string;
  submitted: boolean;
}

function LetterKeyboard({
  picked,
  onPick,
}: {
  picked: Letter | null;
  onPick: (letter: Letter) => void;
}) {
  return (
    <div className="letter-grid" role="group">
      {ALPHABET.map((letter) => (
        <button
          key={letter}
          type="button"
          className={letter === picked ? 'letter-key letter-key--picked' : 'letter-key'}
          data-testid={`letter-${letter}`}
          aria-label={strings.picking.letterLabel(letter)}
          aria-pressed={letter === picked}
          onClick={() => onPick(letter)}
        >
          {letter}
        </button>
      ))}
    </div>
  );
}

function ProgressBar({ fraction }: { fraction: number }) {
  return (
    <div
      className="progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      data-testid="pick-progress"
    >
      <div className="progress__fill" style={{ transform: `scaleX(${fraction})` }} />
    </div>
  );
}

function CountdownRing({ fraction, seconds }: { fraction: number; seconds: number }) {
  return (
    <div
      className="ring"
      data-testid="answer-timer"
      aria-label={strings.answering.secondsLeft(seconds)}
    >
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle className="ring__track" cx="30" cy="30" r={RING_RADIUS} />
        <circle
          className="ring__fill"
          cx="30"
          cy="30"
          r={RING_RADIUS}
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - fraction)}
        />
      </svg>
      <span className="ring__label" aria-hidden="true">
        {seconds}
      </span>
    </div>
  );
}

export function RoundScreen({ view }: { view: RoomView }) {
  const { pickLetter, submitAnswer, skip } = useGame();
  const now = useServerNow();
  const inputRef = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);

  const { phase, answering, yourLetter } = view;
  const opponentName = getOpponent(view)?.name ?? '?';
  const yourPick = view.picking?.yourPick ?? null;

  // Per-attempt answer state; a cancelled round gets a new answerStartsAt and starts clean.
  const attemptKey = answering?.answerStartsAt ?? -1;
  const [attempt, setAttempt] = useState<Attempt>({ key: attemptKey, text: '', submitted: false });
  const current: Attempt =
    attempt.key === attemptKey ? attempt : { key: attemptKey, text: '', submitted: false };
  const submittedRef = useRef(false);

  const submitted = current.submitted || (answering?.youAnswered ?? false);
  const started = phase === 'ANSWERING' || (answering !== null && now >= answering.answerStartsAt);
  const timeUp = answering !== null && now >= answering.answerEndsAt;
  const open = started && !timeUp && !submitted;

  useEffect(() => {
    submittedRef.current = false;
  }, [attemptKey]);

  const submit = (text: string) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setAttempt({ key: attemptKey, text, submitted: true });
    if (normalizeAnswer(text).length > 0) submitAnswer(text);
  };

  // No auto-submit when time runs out: only a word the player sends on purpose
  // counts, because the first word sent ends the round for both players.

  // Best-effort focus when the countdown starts and when typing opens (Android/desktop).
  useEffect(() => {
    if (phase === 'COUNTDOWN' || phase === 'ANSWERING') {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, [phase]);

  const focusInput = () => inputRef.current?.focus({ preventScroll: true });

  const handlePick = (letter: Letter) => {
    pickLetter(letter);
    // Inside the tap gesture: opens the mobile keyboard ahead of time (see top comment).
    focusInput();
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!open || normalizeAnswer(current.text).length === 0) return;
    submit(current.text);
  };

  const showInput = phase !== 'PICKING' || yourPick !== null;
  const countdownTarget = answering?.answerStartsAt ?? view.phaseEndsAt ?? now;
  const countdownNumber = Math.min(
    COUNTDOWN_SECONDS,
    Math.max(1, Math.ceil((countdownTarget - now) / 1000)),
  );

  let feedback: string | null = null;
  let feedbackKind = '';
  if (submitted || timeUp) {
    const sentSomething =
      (answering?.youAnswered ?? false) ||
      (current.submitted && normalizeAnswer(current.text).length > 0);
    feedback = sentSomething ? strings.answering.sent : strings.answering.timeUp;
  } else if (started && current.text && yourLetter) {
    const valid = isValidAnswer(current.text, yourLetter);
    feedback = valid
      ? strings.answering.validPreview
      : strings.answering.invalidPreview(yourLetter);
    feedbackKind = valid ? 'answer-feedback--valid' : 'answer-feedback--invalid';
  }

  const isBasta = view.mode === 'basta';
  const topicBadge =
    view.topic !== null ? (
      <p className="topic-badge" data-testid="round-topic">
        <span className="topic-badge__label">{strings.countdown.topicLabel}</span>
        <span className="topic-badge__text">{view.topic}</span>
      </p>
    ) : null;

  // Basta: both players must agree to skip a letter and topic that make no sense.
  const skipVotes = view.skip;
  const skipButton =
    skipVotes && !submitted ? (
      <button
        type="button"
        className={`skip-button${skipVotes.you ? ' skip-button--voted' : ''}`}
        data-testid="skip-button"
        data-voted={skipVotes.you ? 'true' : 'false'}
        data-opponent-voted={skipVotes.opponent ? 'true' : 'false'}
        disabled={skipVotes.you}
        title={strings.skip.hint}
        // Keep the answer input focused, so the mobile keyboard stays open.
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          // Do not let the countdown's tap-to-focus handler see this tap.
          event.stopPropagation();
          skip();
        }}
      >
        {skipVotes.you
          ? strings.skip.waiting
          : skipVotes.opponent
            ? strings.skip.opponentWants
            : strings.skip.button}
      </button>
    ) : null;

  return (
    <section
      className={`round round--${phase.toLowerCase()}${isBasta ? ' round--basta' : ''}`}
      onPointerDown={phase === 'COUNTDOWN' ? focusInput : undefined}
    >
      {phase === 'PICKING' && (
        <div className="round__panel picking">
          <h1 className="title" data-testid="pick-title">
            {strings.picking.title(opponentName)}
          </h1>
          <ProgressBar
            fraction={view.phaseEndsAt ? fractionLeft(view.phaseEndsAt, PICK_MS, now) : 0}
          />
          <div className="picking__status">
            <p data-testid="your-pick">
              {yourPick ? strings.picking.youPicked(yourPick) : strings.picking.timeHint}
            </p>
            <p
              data-testid="opponent-pick-status"
              className={view.picking?.opponentPicked ? 'is-done' : ''}
            >
              {view.picking?.opponentPicked
                ? strings.picking.opponentPicked(opponentName)
                : strings.picking.opponentPicking(opponentName)}
            </p>
          </div>
          <LetterKeyboard picked={yourPick} onPick={handlePick} />
        </div>
      )}
      {phase === 'COUNTDOWN' && (
        <div className="round__panel countdown">
          {topicBadge}
          {skipButton}
          {/* The letter stays a mystery until the countdown ends (by the synced clock). */}
          {started ? (
            <>
              <p className="countdown__label">
                {isBasta ? strings.countdown.bastaLetter : strings.countdown.yourLetter}
              </p>
              <div className="big-letter big-letter--pop" data-testid="your-letter">
                {yourLetter}
              </div>
            </>
          ) : (
            <>
              <p className="countdown__label">{strings.countdown.mysteryLabel}</p>
              <div
                className="big-letter big-letter--dim big-letter--mystery"
                data-testid="letter-mystery"
                role="img"
                aria-label={strings.countdown.mysteryAria}
              >
                {strings.countdown.mysteryLetter}
              </div>
            </>
          )}
          <div key={countdownNumber} className="countdown__number" data-testid="countdown-number">
            {countdownNumber}
          </div>
          {!focused && <p className="countdown__hint">{strings.countdown.tapToFocus}</p>}
        </div>
      )}
      {phase === 'ANSWERING' && (
        <div className="round__panel answering">
          {topicBadge}
          {skipButton}
          <CountdownRing
            fraction={answering ? fractionLeft(answering.answerEndsAt, view.writeMs, now) : 0}
            seconds={answering ? secondsLeft(answering.answerEndsAt, now) : 0}
          />
          <div className="big-letter big-letter--pop" data-testid="your-letter">
            {yourLetter}
          </div>
        </div>
      )}
      <form
        className={showInput ? 'answer-form' : 'answer-form answer-form--hidden'}
        onSubmit={handleSubmit}
        aria-hidden={!showInput}
      >
        <div className="answer-form__row">
          <input
            ref={inputRef}
            className="text-input answer-input"
            data-testid="answer-input"
            type="text"
            inputMode="text"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="send"
            maxLength={MAX_WORD}
            tabIndex={showInput ? 0 : -1}
            aria-label={
              yourLetter && started
                ? strings.answering.inputLabel(yourLetter)
                : strings.answering.placeholder
            }
            placeholder={
              started ? strings.answering.placeholder : strings.answering.waitingPlaceholder
            }
            value={current.text}
            readOnly={submitted}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(event) => {
              if (!open) return;
              const text = event.target.value.slice(0, MAX_WORD);
              setAttempt({ key: attemptKey, text, submitted: false });
            }}
          />
          <button
            type="submit"
            className="button button--primary answer-send"
            data-testid="answer-submit"
            disabled={!open || current.text.trim().length === 0}
            tabIndex={showInput ? 0 : -1}
            aria-label={strings.answering.sendLabel}
          >
            <span aria-hidden="true">➜</span>
          </button>
        </div>
        <p
          className={`answer-feedback ${feedbackKind}`}
          data-testid="answer-feedback"
          aria-live="polite"
        >
          {feedback}
        </p>
      </form>
    </section>
  );
}
