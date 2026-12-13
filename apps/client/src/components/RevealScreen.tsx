import type { AnswerView, MatchView, RoomView, RoundOutcome } from '@qwg/shared';
import { useEffect } from 'react';
import { getOpponent, playerName } from '../game/selectors';
import { playOutcomeSoundOnce } from '../lib/sounds';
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
      {/* In Basta the server deals one letter to both players: nobody chose it. */}
      {view.mode !== 'basta' && (
        <>
          <p className="reveal-card__meta">
            <span className="letter-chip">{answer.letter}</span>
            {strings.reveal.chose(chooser, answer.letter, name)}
          </p>
          {answer.randomLetter && (
            <p className="reveal-card__note">{strings.reveal.randomLetter(chooser)}</p>
          )}
        </>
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

/** Points per player, you first. */
function Scoreboard({ view, match }: { view: RoomView; match: MatchView }) {
  const players = [...view.players].sort((a, b) =>
    a.playerId === view.you ? -1 : b.playerId === view.you ? 1 : 0,
  );
  return (
    <div className="card scoreboard" data-testid="scoreboard">
      <p className="scoreboard__title">
        {strings.match.scoreboard} ·{' '}
        <span data-testid="match-progress">
          {strings.match.roundOf(
            Math.min(match.roundsPlayed, match.roundsLimit),
            match.roundsLimit,
          )}
        </span>
      </p>
      <ul className="scoreboard__list">
        {players.map((player) => {
          const points = match.scores[player.playerId] ?? 0;
          return (
            <li
              key={player.playerId}
              className={
                match.winner === player.playerId
                  ? 'scoreboard__row scoreboard__row--winner'
                  : 'scoreboard__row'
              }
            >
              <span className="scoreboard__name">
                {player.name}
                {player.playerId === view.you && <span className="tag">{strings.reveal.you}</span>}
              </span>
              <span
                className="scoreboard__points"
                data-testid={`score-${player.playerId}`}
                aria-label={strings.match.points(points)}
              >
                {points}
              </span>
            </li>
          );
        })}
      </ul>
      {match.suddenDeath && (
        <p className="scoreboard__sudden" data-testid="sudden-death">
          {strings.match.suddenDeath}
        </p>
      )}
    </div>
  );
}

/** Big announcement of the match winner. */
function MatchWinnerBanner({ view, match }: { view: RoomView; match: MatchView }) {
  const youWon = match.winner === view.you;
  const opponent = getOpponent(view);
  const yours = match.scores[view.you] ?? 0;
  const theirs = opponent ? (match.scores[opponent.playerId] ?? 0) : 0;
  return (
    <div
      className={`match-winner match-winner--${youWon ? 'you' : 'opponent'}`}
      data-testid="match-winner"
      data-result={youWon ? 'you' : 'opponent'}
      role="status"
    >
      <p className="match-winner__title">
        {youWon
          ? strings.match.youWonMatch
          : strings.match.opponentWonMatch(playerName(view, match.winner ?? ''))}
      </p>
      <p className="match-winner__score">{strings.match.finalScore(yours, theirs)}</p>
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
  // A win or loss sound once per round end (nothing when time ran out).
  useEffect(() => {
    playOutcomeSoundOnce(view);
  }, [view]);
  const answers = [...(view.reveal ?? [])].sort((a, b) =>
    a.playerId === view.you ? -1 : b.playerId === view.you ? 1 : 0,
  );
  const opponent = getOpponent(view);
  const youReady = view.ready.includes(view.you);
  const opponentReady = opponent ? view.ready.includes(opponent.playerId) : false;
  const youWon = view.outcome !== null && view.outcome.winner === view.you;
  const match = view.match;
  const finished = match?.finished === true;
  const bastaLetter = answers[0]?.letter;

  return (
    <section className="stack reveal">
      {(youWon || (finished && match.winner === view.you)) && <Confetti key={view.round} />}
      {finished && <MatchWinnerBanner view={view} match={match} />}
      <h1 className="title">{strings.reveal.round(view.round)}</h1>
      {view.mode === 'basta' && view.topic !== null && bastaLetter && (
        <p className="topic-badge" data-testid="reveal-topic">
          <span className="topic-badge__label">{strings.reveal.bastaLetter(bastaLetter)}</span>
          <span className="topic-badge__text">{view.topic}</span>
        </p>
      )}
      {view.outcome && <OutcomeBanner view={view} outcome={view.outcome} />}
      {match && <Scoreboard view={view} match={match} />}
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
          {finished ? strings.match.newMatch : strings.reveal.playAgain}
        </button>
        <p className="reveal__status" role="status" data-testid="ready-status">
          {youReady && opponent && !opponentReady && strings.reveal.waitingFor(opponent.name)}
          {!youReady &&
            opponentReady &&
            opponent &&
            (finished
              ? strings.match.opponentReadyMatch(opponent.name)
              : strings.reveal.opponentReady(opponent.name))}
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
