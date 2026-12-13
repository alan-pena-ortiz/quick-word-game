import { ROOM_CODE_LENGTH } from '@qwg/shared';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { isRoomCode, normalizeRoomCode } from '../lib/roomCode';
import { strings } from '../strings';

/** "Join with a code" form. Sends the code to the same route as an invite link. */
export function JoinByCode({
  disabled,
  onJoin,
}: {
  disabled: boolean;
  onJoin: (code: string) => void;
}) {
  const [value, setValue] = useState('');
  const code = normalizeRoomCode(value);
  const valid = isRoomCode(code);
  const showHint = code.length >= ROOM_CODE_LENGTH && !valid;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (valid && !disabled) onJoin(code);
  };

  return (
    <form className="join-code" onSubmit={handleSubmit} data-testid="join-code-form">
      <label className="field-label" htmlFor="join-code-input">
        {strings.home.joinCodeLabel}
      </label>
      <div className="join-code__row">
        <input
          id="join-code-input"
          className="text-input join-code__input"
          data-testid="join-code-input"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={strings.home.joinCodePlaceholder}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode="text"
          maxLength={ROOM_CODE_LENGTH + 4}
          aria-invalid={showHint}
          aria-describedby="join-code-hint"
        />
        <button
          type="submit"
          className="button button--secondary"
          data-testid="join-code-submit"
          disabled={disabled || !valid}
        >
          {strings.home.joinCodeSubmit}
        </button>
      </div>
      <p id="join-code-hint" className="join-code__hint" role="status" aria-live="polite">
        {showHint ? strings.home.joinCodeInvalid : ''}
      </p>
    </form>
  );
}
