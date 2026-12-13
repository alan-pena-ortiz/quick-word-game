import { MAX_NAME, MIN_NAME, isValidName } from '@qwg/shared';
import { useId, useState, type FormEvent } from 'react';
import { strings } from '../strings';

interface NameFormProps {
  title: string;
  subtitle?: string;
  initialName?: string;
  submitLabel: string;
  onSubmit: (name: string) => void;
  onCancel?: () => void;
}

export function NameForm({
  title,
  subtitle,
  initialName = '',
  submitLabel,
  onSubmit,
  onCancel,
}: NameFormProps) {
  const [name, setName] = useState(initialName);
  const [touched, setTouched] = useState(false);
  const inputId = useId();
  const hintId = useId();
  const valid = isValidName(name);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (valid) onSubmit(name);
  };

  return (
    <form className="card name-form" onSubmit={handleSubmit} noValidate>
      <h1 className="title">{title}</h1>
      {subtitle && <p className="subtitle">{subtitle}</p>}
      <label className="field-label" htmlFor={inputId}>
        {strings.name.label}
      </label>
      <input
        id={inputId}
        className="text-input"
        data-testid="name-input"
        type="text"
        autoComplete="nickname"
        autoCapitalize="words"
        enterKeyHint="done"
        maxLength={MAX_NAME + 10}
        placeholder={strings.name.placeholder}
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-invalid={touched && !valid}
        aria-describedby={hintId}
        autoFocus
      />
      <p id={hintId} className={touched && !valid ? 'field-hint field-hint--error' : 'field-hint'}>
        {touched && !valid
          ? strings.name.invalid(MIN_NAME, MAX_NAME)
          : strings.name.hint(MIN_NAME, MAX_NAME)}
      </p>
      <div className="button-row">
        {onCancel && (
          <button type="button" className="button button--ghost" onClick={onCancel}>
            {strings.name.cancel}
          </button>
        )}
        <button type="submit" className="button button--primary" data-testid="name-submit">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
