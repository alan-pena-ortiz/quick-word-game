import { ROUND_OPTIONS, type GameMode } from '@qwg/shared';
import { WRITE_SECONDS_OPTIONS, type CreateOptions } from '../lib/createOptions';
import { strings } from '../strings';

function Segmented<T extends string | number>({
  label,
  name,
  options,
  value,
  format,
  disabled,
  onChange,
}: {
  label: string;
  name: string;
  options: readonly T[];
  value: T;
  format: (option: T) => string;
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="segmented" disabled={disabled}>
      <legend className="field-label">{label}</legend>
      <div className="segmented__options" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={option === value}
            className={
              option === value ? 'segmented__option segmented__option--on' : 'segmented__option'
            }
            data-testid={`${name}-${option}`}
            onClick={() => onChange(option)}
          >
            {format(option)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const MODES: readonly GameMode[] = ['normal', 'basta'];

/** Room settings picked before creating a room: mode, match length and write time. */
export function CreateOptionsForm({
  value,
  disabled = false,
  onChange,
}: {
  value: CreateOptions;
  disabled?: boolean;
  onChange: (value: CreateOptions) => void;
}) {
  return (
    <div className="card create-options" data-testid="create-options">
      <Segmented
        label={strings.create.modeLabel}
        name="mode"
        options={MODES}
        value={value.mode}
        format={(mode) => strings.create.modes[mode]}
        disabled={disabled}
        onChange={(mode) => onChange({ ...value, mode })}
      />
      <p className="create-options__hint" data-testid="mode-hint">
        {strings.create.modeHints[value.mode]}
      </p>
      <Segmented
        label={strings.create.roundsLabel}
        name="rounds"
        options={ROUND_OPTIONS}
        value={value.rounds}
        format={String}
        disabled={disabled}
        onChange={(rounds) => onChange({ ...value, rounds })}
      />
      <Segmented
        label={strings.create.writeLabel}
        name="write"
        options={WRITE_SECONDS_OPTIONS}
        value={value.writeSeconds}
        format={(seconds) => strings.create.seconds(seconds)}
        disabled={disabled}
        onChange={(writeSeconds) => onChange({ ...value, writeSeconds })}
      />
    </div>
  );
}
