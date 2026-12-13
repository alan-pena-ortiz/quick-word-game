/** Seconds a player has to pick the opponent's letter. */
export const PICK_SECONDS = 5;
/** Length of the 3-2-1 countdown before typing starts. */
export const COUNTDOWN_SECONDS = 3;
/** Default time a player has to type an answer. */
export const ANSWER_MS = 3000;
/** Write time the room creator can choose, in whole seconds (inclusive bounds). */
export const WRITE_SECONDS_MIN = 3;
export const WRITE_SECONDS_MAX = 6;
/** Match lengths the room creator can choose. */
export const ROUND_OPTIONS = [3, 5, 7, 10] as const;
export type RoundOption = (typeof ROUND_OPTIONS)[number];
/** Match length preselected in the create form. */
export const DEFAULT_ROUNDS: RoundOption = 5;
/** Extra time the server waits for answers to absorb network latency. */
export const ANSWER_GRACE_MS = 700;
export const MIN_NAME = 2;
export const MAX_NAME = 20;
export const MAX_WORD = 30;
export const MAX_PLAYERS = 2;
/** Display name of the computer player. */
export const BOT_NAME = 'Compu 🤖';
export const ROOM_CODE_LENGTH = 6;
/** Unambiguous alphabet for room codes (no 0/O, 1/l/I). */
export const ROOM_CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
