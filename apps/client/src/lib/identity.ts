import { isValidName, normalizeName } from '@qwg/shared';

export const IDENTITY_STORAGE_KEY = 'qwg.player';

export interface Identity {
  playerId: string;
  name: string;
}

function isIdentity(value: unknown): value is Identity {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.playerId === 'string' &&
    record.playerId.length > 0 &&
    typeof record.name === 'string' &&
    isValidName(record.name)
  );
}

/** Reads the stored identity; returns null when missing or corrupt. */
export function loadIdentity(storage: Storage = localStorage): Identity | null {
  try {
    const raw = storage.getItem(IDENTITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isIdentity(parsed)
      ? { playerId: parsed.playerId, name: normalizeName(parsed.name) }
      : null;
  } catch {
    return null;
  }
}

export function saveIdentity(identity: Identity, storage: Storage = localStorage): void {
  try {
    storage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // Private mode or full storage: the identity just lives for this session.
  }
}

/**
 * Stores `name` for the current player, keeping the existing playerId or
 * generating a new one on first visit. Throws when the name is invalid.
 */
export function setIdentityName(
  name: string,
  storage: Storage = localStorage,
  generateId: () => string = () => crypto.randomUUID(),
): Identity {
  if (!isValidName(name)) throw new Error('Invalid name');
  const existing = loadIdentity(storage);
  const identity: Identity = {
    playerId: existing?.playerId ?? generateId(),
    name: normalizeName(name),
  };
  saveIdentity(identity, storage);
  return identity;
}
