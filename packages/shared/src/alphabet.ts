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
