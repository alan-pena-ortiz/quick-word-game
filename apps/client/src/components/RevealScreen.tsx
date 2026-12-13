import type { AnswerView, RoomView } from '@qwg/shared';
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
  const name = playerName(view, answer.playerId);
  const chooser = playerName(view, answer.chosenBy);
  const hasText = answer.text.trim().length > 0;
  return (
    <article
      className={`card reveal-card ${answer.valid ? 'reveal-card--valid' : 'reveal-card--invalid'}`}
      style={{ animationDelay: `${index * 0.15}s` }}
      data-testid={`reveal-card-${answer.playerId}`}
      data-valid={answer.valid ? 'true' : 'false'}
    >
      <header className="reveal-card__header">
        <span className="reveal-card__name">
          {name}
          {isYou && <span className="tag">{strings.reveal.you}</span>}
        </span>
        <span
          className="reveal-card__mark"
          role="img"
          aria-label={answer.valid ? strings.reveal.validLabel : strings.reveal.invalidLabel}
        >
          {answer.valid ? strings.reveal.valid : strings.reveal.invalid}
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
  const allValid = answers.length >= 2 && answers.every((answer) => answer.valid);

  return (
    <section className="stack reveal">
      {allValid && <Confetti key={view.round} />}
      <h1 className="title">{strings.reveal.round(view.round)}</h1>
      {allValid && <p className="reveal__cheer">{strings.reveal.bothValid}</p>}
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
