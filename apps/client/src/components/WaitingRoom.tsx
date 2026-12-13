import type { RoomView } from '@qwg/shared';
import { useEffect, useState } from 'react';
import { getMe } from '../game/selectors';
import { roomUrl } from '../lib/config';
import { displayRoomCode } from '../lib/roomCode';
import { canNativeShare, copyText, nativeShare } from '../lib/share';
import { strings } from '../strings';

type CopyState = 'idle' | 'copied' | 'codeCopied' | 'failed';

export function WaitingRoom({ view, onLeave }: { view: RoomView; onLeave: () => void }) {
  const url = roomUrl(view.code);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [shareAvailable] = useState(canNativeShare);
  const myName = getMe(view)?.name ?? '';

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = window.setTimeout(() => setCopyState('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const code = displayRoomCode(view.code);
  const handleCopy = async () => setCopyState(await copyText(url));
  const handleCopyCode = async () => {
    const result = await copyText(code);
    setCopyState(result === 'copied' ? 'codeCopied' : result);
  };
  const handleShare = async () => {
    const result = await nativeShare({
      title: strings.waiting.shareTitle,
      text: strings.waiting.shareText(myName),
      url,
    });
    if (result === 'copied' || result === 'failed') setCopyState(result);
  };

  return (
    <section className="stack waiting">
      <div className="card stack">
        <h1 className="title">{strings.waiting.title}</h1>
        <p className="subtitle">{strings.waiting.subtitle}</p>
        <p className="field-label">{strings.waiting.codeLabel}</p>
        <div className="room-code-row">
          <p className="room-code" data-testid="room-code" aria-label={code.split('').join(' ')}>
            {code}
          </p>
          <button
            type="button"
            className="button button--secondary"
            data-testid="copy-code"
            onClick={() => void handleCopyCode()}
          >
            {strings.waiting.copyCode}
          </button>
        </div>
        <p className="field-label">{strings.waiting.linkLabel}</p>
        <p className="room-link" data-testid="room-link">
          {url}
        </p>
        <div className="button-row">
          {shareAvailable && (
            <button
              type="button"
              className="button button--primary"
              data-testid="share-button"
              onClick={() => void handleShare()}
            >
              {strings.waiting.share}
            </button>
          )}
          <button
            type="button"
            className={shareAvailable ? 'button button--secondary' : 'button button--primary'}
            data-testid="copy-link-button"
            onClick={() => void handleCopy()}
          >
            {strings.waiting.copy}
          </button>
        </div>
        <p className="copy-feedback" role="status" aria-live="polite" data-testid="copy-feedback">
          {copyState === 'copied' && strings.waiting.copied}
          {copyState === 'codeCopied' && strings.waiting.codeCopied}
          {copyState === 'failed' && strings.waiting.copyFailed}
        </p>
      </div>
      <p className="waiting__dots" data-testid="waiting-friend">
        <span className="pulse-dot" aria-hidden="true" />
        {strings.waiting.waitingFriend}
      </p>
      <button type="button" className="button button--ghost" onClick={onLeave}>
        {strings.waiting.leave}
      </button>
    </section>
  );
}
