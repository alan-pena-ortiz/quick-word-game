/** Spanish alphabet, 27 letters. */
export const ALPHABET = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'Ñ',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
] as const;

export type Letter = (typeof ALPHABET)[number];

export function isLetter(value: unknown): value is Letter {
  return typeof value === 'string' && (ALPHABET as readonly string[]).includes(value);
}

export function randomLetter(random: () => number = Math.random): Letter {
  const index = Math.floor(random() * ALPHABET.length);
  return ALPHABET[Math.min(index, ALPHABET.length - 1)] as Letter;
}

/** Letters that are too rare for Basta topics. */
const BASTA_EXCLUDED: readonly Letter[] = ['K', 'Q', 'W', 'X', 'Y', 'Ñ'];

/** Letters used in Basta mode: the alphabet without rare letters (21 letters). */
export const BASTA_ALPHABET: readonly Letter[] = ALPHABET.filter(
  (letter) => !BASTA_EXCLUDED.includes(letter),
);

/** Picks a random letter from `letters` (defaults to the full alphabet). */
export function randomLetterFrom(
  letters: readonly Letter[],
  random: () => number = Math.random,
): Letter {
  const index = Math.floor(random() * letters.length);
  return letters[Math.min(index, letters.length - 1)] as Letter;
}
