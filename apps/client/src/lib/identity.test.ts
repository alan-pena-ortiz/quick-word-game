import { describe, expect, it } from 'vitest';
import { IDENTITY_STORAGE_KEY, loadIdentity, saveIdentity, setIdentityName } from './identity';

describe('identity storage', () => {
  it('returns null on first visit', () => {
    expect(loadIdentity()).toBeNull();
  });

  it('creates an identity with a generated playerId under qwg.player', () => {
    const identity = setIdentityName('  Andrea  ', localStorage, () => 'id-1');
    expect(identity).toEqual({ playerId: 'id-1', name: 'Andrea' });
    expect(JSON.parse(localStorage.getItem(IDENTITY_STORAGE_KEY) ?? '')).toEqual(identity);
    expect(loadIdentity()).toEqual(identity);
  });

  it('keeps the playerId when renaming', () => {
    setIdentityName('Alan', localStorage, () => 'id-1');
    const renamed = setIdentityName('Alan Peña', localStorage, () => 'id-2');
    expect(renamed).toEqual({ playerId: 'id-1', name: 'Alan Peña' });
  });

  it('uses crypto.randomUUID by default', () => {
    const identity = setIdentityName('Alan');
    expect(identity.playerId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rejects invalid names', () => {
    expect(() => setIdentityName('A')).toThrow();
    expect(() => setIdentityName('x'.repeat(21))).toThrow();
    expect(loadIdentity()).toBeNull();
  });

  it('ignores corrupt or invalid stored data', () => {
    localStorage.setItem(IDENTITY_STORAGE_KEY, '{not json');
    expect(loadIdentity()).toBeNull();
    saveIdentity({ playerId: '', name: 'Alan' });
    expect(loadIdentity()).toBeNull();
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify({ playerId: 'x', name: 'A' }));
    expect(loadIdentity()).toBeNull();
  });
});
