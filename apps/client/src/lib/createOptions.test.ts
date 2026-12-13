import { beforeEach, describe, expect, it } from 'vitest';
import {
  CREATE_OPTIONS_STORAGE_KEY,
  DEFAULT_CREATE_OPTIONS,
  WRITE_SECONDS_OPTIONS,
  loadCreateOptions,
  saveCreateOptions,
} from './createOptions';

describe('create options', () => {
  beforeEach(() => localStorage.clear());

  it('offers write times from 3 to 6 seconds', () => {
    expect(WRITE_SECONDS_OPTIONS).toEqual([3, 4, 5, 6]);
  });

  it('returns the defaults when nothing is stored', () => {
    expect(loadCreateOptions()).toEqual(DEFAULT_CREATE_OPTIONS);
    expect(DEFAULT_CREATE_OPTIONS).toEqual({ mode: 'normal', rounds: 5, writeSeconds: 3 });
  });

  it('remembers the last options', () => {
    saveCreateOptions({ mode: 'basta', rounds: 10, writeSeconds: 6 });
    expect(loadCreateOptions()).toEqual({ mode: 'basta', rounds: 10, writeSeconds: 6 });
  });

  it('falls back field by field on invalid stored values', () => {
    localStorage.setItem(
      CREATE_OPTIONS_STORAGE_KEY,
      JSON.stringify({ mode: 'chaos', rounds: 4, writeSeconds: 6 }),
    );
    expect(loadCreateOptions()).toEqual({ mode: 'normal', rounds: 5, writeSeconds: 6 });
    localStorage.setItem(CREATE_OPTIONS_STORAGE_KEY, '{oops');
    expect(loadCreateOptions()).toEqual(DEFAULT_CREATE_OPTIONS);
  });
});
