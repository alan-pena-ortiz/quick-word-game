import { describe, expect, it } from 'vitest';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@qwg/shared';
import { GameRoom } from '../game/engine';
import { FakeTime } from '../test-utils/fakeTime';
import { MemoryRoomStore } from './MemoryRoomStore';
import { sweepExpiredRooms } from './RoomStore';

const A = '11111111-1111-4111-8111-111111111111';
const TTL = 30 * 60_000;

describe('MemoryRoomStore', () => {
  it('generates codes from the room code alphabet', () => {
    const store = new MemoryRoomStore();
    const room = store.create((code) => new GameRoom(code));
    expect(room.code).toHaveLength(ROOM_CODE_LENGTH);
    expect([...room.code].every((c) => ROOM_CODE_ALPHABET.includes(c))).toBe(true);
    expect(store.get(room.code)).toBe(room);
    expect(store.has(room.code)).toBe(true);
    expect(store.size()).toBe(1);
  });

  it('retries on code collisions', () => {
    const codes = ['aaaaaaaa', 'aaaaaaaa', 'bbbbbbbb'];
    const store = new MemoryRoomStore(() => codes.shift() ?? 'zzzzzzzz');
    store.create((code) => new GameRoom(code));
    const second = store.create((code) => new GameRoom(code));
    expect(second.code).toBe('bbbbbbbb');
  });

  it('deletes rooms and disposes their timers', () => {
    const time = new FakeTime();
    const store = new MemoryRoomStore();
    const room = store.create((code) => new GameRoom(code, { clock: time, scheduler: time }));
    room.join(A, 'Alan');
    room.disconnect(A);
    expect(time.pendingTimers).toBe(1);
    expect(store.delete(room.code)).toBe(true);
    expect(time.pendingTimers).toBe(0);
    expect(store.get(room.code)).toBeUndefined();
    expect(store.delete(room.code)).toBe(false);
  });

  it('sweeps only rooms that have been empty for the TTL', () => {
    const time = new FakeTime();
    const store = new MemoryRoomStore();
    const make = () => store.create((code) => new GameRoom(code, { clock: time, scheduler: time }));
    const abandoned = make();
    const active = make();
    active.join(A, 'Alan');
    const left = make();
    left.join(A, 'Alan');

    time.advance(10 * 60_000);
    left.leave(A);
    time.advance(TTL - 10 * 60_000);

    expect(store.listExpired(time.now(), TTL).map((r) => r.code)).toEqual([abandoned.code]);
    expect(sweepExpiredRooms(store, time.now(), TTL)).toEqual([abandoned.code]);
    expect(store.has(active.code)).toBe(true);
    expect(store.has(left.code)).toBe(true);

    time.advance(10 * 60_000);
    expect(sweepExpiredRooms(store, time.now(), TTL)).toEqual([left.code]);
    expect(store.all().map((r) => r.code)).toEqual([active.code]);
  });
});
