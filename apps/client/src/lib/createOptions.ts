import {
  DEFAULT_ROUNDS,
  ROUND_OPTIONS,
  WRITE_SECONDS_MAX,
  WRITE_SECONDS_MIN,
  type GameMode,
  type RoundOption,
} from '@qwg/shared';

export const CREATE_OPTIONS_STORAGE_KEY = 'qwg.createOptions';

/** Room settings the creator picks on the home screen. */
export interface CreateOptions {
  mode: GameMode;
  rounds: RoundOption;
  writeSeconds: number;
}

export const DEFAULT_CREATE_OPTIONS: CreateOptions = {
  mode: 'normal',
  rounds: DEFAULT_ROUNDS,
  writeSeconds: WRITE_SECONDS_MIN,
};

/** Write times offered in the create form (whole seconds). */
export const WRITE_SECONDS_OPTIONS: readonly number[] = Array.from(
  { length: WRITE_SECONDS_MAX - WRITE_SECONDS_MIN + 1 },
  (_, i) => WRITE_SECONDS_MIN + i,
);

function isRoundOption(value: unknown): value is RoundOption {
  return (ROUND_OPTIONS as readonly unknown[]).includes(value);
}

/** Last options used, or the defaults. Invalid stored values fall back field by field. */
export function loadCreateOptions(storage: Storage = localStorage): CreateOptions {
  try {
    const raw: unknown = JSON.parse(storage.getItem(CREATE_OPTIONS_STORAGE_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return DEFAULT_CREATE_OPTIONS;
    const stored = raw as Record<string, unknown>;
    return {
      mode: stored.mode === 'basta' || stored.mode === 'normal' ? stored.mode : 'normal',
      rounds: isRoundOption(stored.rounds) ? stored.rounds : DEFAULT_ROUNDS,
      writeSeconds:
        typeof stored.writeSeconds === 'number' &&
        WRITE_SECONDS_OPTIONS.includes(stored.writeSeconds)
          ? stored.writeSeconds
          : WRITE_SECONDS_MIN,
    };
  } catch {
    return DEFAULT_CREATE_OPTIONS;
  }
}

export function saveCreateOptions(options: CreateOptions, storage: Storage = localStorage): void {
  try {
    storage.setItem(CREATE_OPTIONS_STORAGE_KEY, JSON.stringify(options));
  } catch {
    // Storage full or blocked: the options are just not remembered.
  }
}
