import { customAlphabet } from 'nanoid';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@qwg/shared';
import type { GameRoom } from '../game/engine';
import type { RoomStore } from './RoomStore';

const defaultCodeGenerator = customAlphabet(ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH);

export class MemoryRoomStore implements RoomStore {
  private readonly rooms = new Map<string, GameRoom>();

  constructor(private readonly generateCode: () => string = defaultCodeGenerator) {}

  create(factory: (code: string) => GameRoom): GameRoom {
    let code = this.generateCode();
    for (let attempt = 0; this.rooms.has(code); attempt += 1) {
      if (attempt > 100) throw new Error('Could not generate a unique room code');
      code = this.generateCode();
    }
    const room = factory(code);
    this.rooms.set(code, room);
    return room;
  }

  get(code: string): GameRoom | undefined {
    return this.rooms.get(code);
  }

  has(code: string): boolean {
    return this.rooms.has(code);
  }

  delete(code: string): boolean {
    const room = this.rooms.get(code);
    if (!room) return false;
    room.dispose();
    return this.rooms.delete(code);
  }

  listExpired(now: number, ttlMs: number): GameRoom[] {
    return [...this.rooms.values()].filter((room) => room.isExpired(now, ttlMs));
  }

  size(): number {
    return this.rooms.size;
  }

  all(): GameRoom[] {
    return [...this.rooms.values()];
  }
}
