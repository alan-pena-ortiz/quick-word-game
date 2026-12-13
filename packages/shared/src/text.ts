import { MAX_NAME, MAX_WORD, MIN_NAME } from './constants';
import type { Letter } from './alphabet';

// Matches C0/C1 control characters and zero-width/bidi formatting characters.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;

/** Removes control characters and trims surrounding whitespace. */
export function sanitizeText(text: string): string {
  return text.replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim();
}

export function normalizeAnswer(text: string): string {
  return Array.from(sanitizeText(text)).slice(0, MAX_WORD).join('');
}

export function normalizeName(text: string): string {
  return Array.from(sanitizeText(text)).slice(0, MAX_NAME).join('');
}

export function isValidName(text: string): boolean {
  const length = Array.from(sanitizeText(text)).length;
  return length >= MIN_NAME && length <= MAX_NAME;
}

/**
 * Returns the alphabet letter a text starts with, ignoring case and accents.
 * Ñ is handled before stripping diacritics because NFD splits it into N + tilde.
 */
export function firstLetter(text: string): string | null {
  const first = Array.from(sanitizeText(text))[0];
  if (!first) return null;
  const lower = first.toLocaleLowerCase('es');
  if (lower === 'ñ') return 'Ñ';
  const stripped = lower.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return stripped.toLocaleUpperCase('es');
}

export function isValidAnswer(text: string, letter: Letter): boolean {
  const normalized = normalizeAnswer(text);
  return normalized.length > 0 && firstLetter(normalized) === letter;
}
