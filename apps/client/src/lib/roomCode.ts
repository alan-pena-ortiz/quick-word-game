import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@qwg/shared';

const ROOM_CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

/** Lowercases a typed code and drops spaces and dashes people add when dictating it. */
export function normalizeRoomCode(input: string): string {
  return input.toLowerCase().replace(/[\s-]+/g, '');
}

/** True when the (normalized) text is a well-formed room code. */
export function isRoomCode(code: string): boolean {
  return ROOM_CODE_PATTERN.test(code);
}

/** How a code is shown to people: uppercase is easier to read aloud. */
export function displayRoomCode(code: string): string {
  return code.toUpperCase();
}
