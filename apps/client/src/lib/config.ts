const DEFAULT_SERVER_URL = 'http://localhost:3001';

/** Base URL of the game server, without a trailing slash. */
export const SERVER_URL = (import.meta.env.VITE_SERVER_URL || DEFAULT_SERVER_URL).replace(
  /\/+$/,
  '',
);

/** After this long without a /health answer we tell the user the server is waking up. */
export const SLOW_SERVER_MS = 2500;

export function roomUrl(code: string, origin: string = window.location.origin): string {
  return `${origin}/s/${encodeURIComponent(code)}`;
}
