import type { GameRoom } from '../game/engine';

/**
 * Storage for active rooms. v1 keeps everything in memory; the interface is
 * the seam for a future Redis-backed implementation.
 */
export interface RoomStore {
  /** Generates a unique room code and stores the room built by `factory`. */
  create(factory: (code: string) => GameRoom): GameRoom;
  get(code: string): GameRoom | undefined;
  has(code: string): boolean;
  /** Removes the room and disposes its timers. Returns false if it did not exist. */
  delete(code: string): boolean;
  /** Rooms with nobody connected for at least `ttlMs`. */
  listExpired(now: number, ttlMs: number): GameRoom[];
  size(): number;
  all(): GameRoom[];
}

/** Deletes expired rooms and returns their codes. */
export function sweepExpiredRooms(store: RoomStore, now: number, ttlMs: number): string[] {
  const expired = store.listExpired(now, ttlMs).map((room) => room.code);
  for (const code of expired) store.delete(code);
  return expired;
}

export interface CleanupOptions {
  ttlMs: number;
  intervalMs: number;
  now?: () => number;
  onDeleted?: (codes: string[]) => void;
}

/** Starts a periodic sweep of expired rooms. Returns a function that stops it. */
export function startRoomCleanup(store: RoomStore, options: CleanupOptions): () => void {
  const now = options.now ?? Date.now;
  const handle = setInterval(() => {
    const deleted = sweepExpiredRooms(store, now(), options.ttlMs);
    if (deleted.length > 0) options.onDeleted?.(deleted);
  }, options.intervalMs);
  handle.unref();
  return () => clearInterval(handle);
}
