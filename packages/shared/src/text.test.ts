import { describe, expect, it } from 'vitest';
import { ALPHABET, isLetter, randomLetter } from './alphabet';
import { firstLetter, isValidAnswer, isValidName, normalizeAnswer, normalizeName } from './text';

describe('alphabet', () => {
  it('has 27 letters including Ñ', () => {
    expect(ALPHABET).toHaveLength(27);
    expect(isLetter('Ñ')).toBe(true);
    expect(isLetter('a')).toBe(false);
  });

  it('randomLetter stays inside the alphabet', () => {
    expect(randomLetter(() => 0)).toBe('A');
    expect(randomLetter(() => 0.9999999)).toBe('Z');
    expect(randomLetter(() => 1)).toBe('Z');
  });
});

describe('firstLetter', () => {
  it.each([
    ['árbol', 'A'],
    ['Énfasis', 'E'],
    ['  koala', 'K'],
    ['ñandú', 'Ñ'],
    ['Ñoño', 'Ñ'],
    ['nube', 'N'],
    ['ü', 'U'],
    ['', null],
    ['   ', null],
  ])('%s → %s', (text, letter) => {
    expect(firstLetter(text)).toBe(letter);
  });
});

describe('isValidAnswer', () => {
  it('accepts case and accent variants', () => {
    expect(isValidAnswer('Ola', 'O')).toBe(true);
    expect(isValidAnswer('óvalo', 'O')).toBe(true);
    expect(isValidAnswer('k', 'K')).toBe(true);
  });

  it('distinguishes Ñ from N', () => {
    expect(isValidAnswer('ñu', 'N')).toBe(false);
    expect(isValidAnswer('nu', 'Ñ')).toBe(false);
    expect(isValidAnswer('ñu', 'Ñ')).toBe(true);
  });

  it('rejects empty and wrong letters', () => {
    expect(isValidAnswer('', 'A')).toBe(false);
    expect(isValidAnswer('mesa', 'K')).toBe(false);
  });
});

describe('normalization', () => {
  it('strips control characters and limits length', () => {
    expect(normalizeAnswer('\u0000hola\u200B ')).toBe('hola');
    expect(normalizeAnswer('a'.repeat(50))).toHaveLength(30);
    expect(normalizeName('  Alan   Peña  ')).toBe('Alan Peña');
  });

  it('validates name length', () => {
    expect(isValidName('A')).toBe(false);
    expect(isValidName('Al')).toBe(true);
    expect(isValidName('x'.repeat(21))).toBe(false);
  });
});
