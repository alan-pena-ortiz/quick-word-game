import type { AnswerView, RoomView, RoundOutcome } from '@qwg/shared';
import { getOpponent, playerName } from '../game/selectors';
import { strings } from '../strings';
import { Confetti } from './Confetti';

function RevealCard({
  view,
  answer,
  index,
}: {
  view: RoomView;
  answer: AnswerView;
  index: number;
}) {
  const isYou = answer.playerId === view.you;
  const isWinner = view.outcome?.winner === answer.playerId;
  const name = playerName(view, answer.playerId);
  const chooser = playerName(view, answer.chosenBy);
  const hasText = answer.answered && answer.text.trim().length > 0;
  const state = !answer.answered ? 'none' : answer.valid ? 'valid' : 'invalid';
  const classes = ['card', 'reveal-card', `reveal-card--${state}`];
  if (isWinner) classes.push('reveal-card--winner');
  return (
    <article
      className={classes.join(' ')}
      style={{ animationDelay: `${index * 0.15}s` }}
      data-testid={`reveal-card-${answer.playerId}`}
      data-state={state}
      data-winner={isWinner ? 'true' : 'false'}
    >
      <header className="reveal-card__header">
        <span className="reveal-card__name">
          {name}
          {isYou && <span className="tag">{strings.reveal.you}</span>}
          {isWinner && (
            <span
              className="reveal-card__trophy"
              role="img"
              aria-label={strings.reveal.winnerLabel}
            >
              {strings.reveal.winnerMark}
            </span>
          )}
        </span>
        <span
          className="reveal-card__mark"
          role="img"
          aria-label={
            state === 'none'
              ? strings.reveal.noAnswer
              : state === 'valid'
                ? strings.reveal.validLabel
                : strings.reveal.invalidLabel
          }
        >
          {state === 'none'
            ? strings.reveal.noAnswerMark
            : state === 'valid'
              ? strings.reveal.valid
              : strings.reveal.invalid}
        </span>
      </header>
      <p className={hasText ? 'reveal-card__word' : 'reveal-card__word reveal-card__word--empty'}>
        {hasText ? `“${answer.text}”` : strings.reveal.noAnswer}
      </p>
      <p className="reveal-card__meta">
        <span className="letter-chip">{answer.letter}</span>
        {strings.reveal.chose(chooser, answer.letter, name)}
      </p>
      {answer.randomLetter && (
        <p className="reveal-card__note">{strings.reveal.randomLetter(chooser)}</p>
      )}
    </article>
  );
}

/** Headline and explanation of who won the round. */
function OutcomeBanner({ view, outcome }: { view: RoomView; outcome: RoundOutcome }) {
  const youWon = outcome.winner === view.you;
  const title =
    outcome.winner === null
      ? strings.reveal.nobodyWon
      : youWon
        ? strings.reveal.youWon
        : strings.reveal.opponentWon(playerName(view, outcome.winner));

  const endedByYou = outcome.endedBy === view.you;
  const enderName = outcome.endedBy ? playerName(view, outcome.endedBy) : '';
  const enderLetter = view.reveal?.find((a) => a.playerId === outcome.endedBy)?.letter;
  let reason: string = strings.reveal.reasonTimeUp;
  if (outcome.reason === 'VALID_WORD') {
    reason = endedByYou
      ? strings.reveal.reasonValidYou
      : strings.reveal.reasonValidOther(enderName);
  } else if (outcome.reason === 'INVALID_WORD' && enderLetter) {
    reason = endedByYou
      ? strings.reveal.reasonInvalidYou(enderLetter)
      : strings.reveal.reasonInvalidOther(enderName, enderLetter);
  }

  const result = outcome.winner === null ? 'none' : youWon ? 'you' : 'opponent';
  return (
    <div
      className={`outcome outcome--${result}`}
      data-testid="round-outcome"
      data-reason={outcome.reason}
      data-result={result}
      role="status"
    >
      <p className="outcome__title">{title}</p>
      <p className="outcome__reason">{reason}</p>
    </div>
  );
}

export function RevealScreen({
  view,
  onReady,
  onLeave,
}: {
  view: RoomView;
  onReady: () => void;
  onLeave: () => void;
}) {
  const answers = [...(view.reveal ?? [])].sort((a, b) =>
    a.playerId === view.you ? -1 : b.playerId === view.you ? 1 : 0,
  );
  const opponent = getOpponent(view);
  const youReady = view.ready.includes(view.you);
  const opponentReady = opponent ? view.ready.includes(opponent.playerId) : false;
  const youWon = view.outcome !== null && view.outcome.winner === view.you;

  return (
    <section className="stack reveal">
      {youWon && <Confetti key={view.round} />}
      <h1 className="title">{strings.reveal.round(view.round)}</h1>
      {view.outcome && <OutcomeBanner view={view} outcome={view.outcome} />}
      {answers.map((answer, index) => (
        <RevealCard key={answer.playerId} view={view} answer={answer} index={index} />
      ))}
      <div className="reveal__actions">
        <button
          type="button"
          className="button button--primary button--big"
          data-testid="play-again"
          disabled={youReady}
          onClick={onReady}
        >
          {strings.reveal.playAgain}
        </button>
        <p className="reveal__status" role="status" data-testid="ready-status">
          {youReady && opponent && !opponentReady && strings.reveal.waitingFor(opponent.name)}
          {!youReady && opponentReady && opponent && strings.reveal.opponentReady(opponent.name)}
        </p>
        <button
          type="button"
          className="button button--ghost"
          data-testid="reveal-leave"
          onClick={onLeave}
        >
          {strings.reveal.leave}
        </button>
      </div>
    </section>
  );
}
