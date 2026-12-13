import { z } from 'zod';
import type { Server, Socket } from 'socket.io';
import {
  ALPHABET,
  BOT_NAME,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROUND_OPTIONS,
  WRITE_SECONDS_MAX,
  WRITE_SECONDS_MIN,
  isValidName,
  normalizeName,
} from '@qwg/shared';
import type {
  ClientToServerEvents,
  ErrorCode,
  ErrorPayload,
  RoomView,
  ServerToClientEvents,
} from '@qwg/shared';
import { GameRoom } from '../game/engine';
import { TopicHistory } from '../game/topicHistory';
import type { Clock, EngineResult, GameRoomOptions, RoomSettings } from '../game/engine';
import type { RoomStore } from '../rooms/RoomStore';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SocketData {
  playerId: string;
  name: string;
  ip: string;
  /** Room this socket is attached to, if any. */
  roomCode: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface InterServerEvents {}

export type GameServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
export type GameSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export interface Logger {
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export const silentLogger: Logger = { info: () => {}, warn: () => {}, error: () => {} };

export interface HandlerOptions {
  store: RoomStore;
  clock: Clock;
  logger: Logger;
  /** Options passed to every new GameRoom (timings, scheduler, random...). */
  roomOptions?: Omit<GameRoomOptions, 'listener' | 'clock'>;
  /** Max events per socket per window. */
  rateLimit?: { maxEvents: number; windowMs: number };
  /** Max active rooms created from one IP address. */
  maxRoomsPerIp?: number;
  /** Max simultaneous sockets from one IP address. */
  maxConnectionsPerIp?: number;
  /** Global cap on active rooms. */
  maxRooms?: number;
  /** See Config.trustedProxyHops. */
  trustedProxyHops?: number;
  /**
   * Failed room:join attempts (unknown code) allowed per IP per window. Room
   * codes are short, so this keeps them from being guessed by brute force.
   */
  failedJoinLimit?: { maxFailures: number; windowMs: number };
}

type AckResponse<T> = { ok: true; data: T } | { ok: false; error: ErrorPayload };
type AnyAck = (response: AckResponse<unknown>) => void;

// ---------------------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------------------

export const HandshakeAuthSchema = z.object({
  playerId: z.uuid(),
  name: z.string().max(200),
});

const NameSchema = z.string().max(200);
const RoomCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`));

const CreateSchema = z
  .object({
    name: NameSchema,
    vsBot: z.boolean().optional(),
    mode: z.enum(['normal', 'basta']).optional(),
    rounds: z.union(ROUND_OPTIONS.map((n) => z.literal(n))).optional(),
    writeSeconds: z.int().min(WRITE_SECONDS_MIN).max(WRITE_SECONDS_MAX).optional(),
  })
  // The computer player cannot play Basta.
  .refine((p) => !(p.vsBot && p.mode === 'basta'), { message: 'Basta needs two players' });
const JoinSchema = z.object({ code: RoomCodeSchema, name: NameSchema });
const RenameSchema = z.object({ name: NameSchema });
const PickSchema = z.object({ letter: z.enum(ALPHABET) });
const AnswerSchema = z.object({ text: z.string().max(200) });
const EmptySchema = z.object({}).nullish();
const PingSchema = z.object({ clientSentAt: z.number().finite() }).nullish();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Client IP as seen by the trusted reverse proxies. Proxies such as Render's
 * append the address they received the connection from, so only the entry
 * `trustedProxyHops` from the right is trustworthy; entries further left can
 * be forged by the client and must never be used.
 */
export function clientIp(socket: Pick<GameSocket, 'handshake'>, trustedProxyHops = 1): string {
  const fallback = socket.handshake.address || 'unknown';
  if (trustedProxyHops <= 0) return fallback;
  const header = socket.handshake.headers['x-forwarded-for'];
  const raw = Array.isArray(header) ? header.join(',') : header;
  const hops = (raw ?? '')
    .split(',')
    .map((hop) => hop.trim())
    .filter((hop) => hop.length > 0);
  return hops[hops.length - trustedProxyHops] ?? fallback;
}

function errorPayload(code: ErrorCode, message?: string): ErrorPayload {
  return message ? { code, message } : { code };
}

function channel(code: string, playerId: string): string {
  return `${code}:${playerId}`;
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * Wires Socket.IO events to the game engine. Each socket belongs to one
 * player (handshake playerId) and is attached to at most one room. A player
 * counts as connected in a room while at least one of their sockets is attached.
 */
export function registerHandlers(io: GameServer, options: HandlerOptions) {
  const { store, clock, logger } = options;
  // Recent Basta topics per player, shared by every room of this server.
  const topicHistory = options.roomOptions?.topicHistory ?? new TopicHistory();
  const rateLimit = options.rateLimit ?? { maxEvents: 20, windowMs: 1000 };
  const maxRoomsPerIp = options.maxRoomsPerIp ?? 10;
  const maxConnectionsPerIp = options.maxConnectionsPerIp ?? 20;
  const maxRooms = options.maxRooms ?? 5000;
  const trustedProxyHops = options.trustedProxyHops ?? 1;
  const failedJoinLimit = options.failedJoinLimit ?? { maxFailures: 10, windowMs: 60_000 };
  /** ip → failed join attempts in the current fixed window. */
  const failedJoins = new Map<string, { windowStart: number; count: number }>();
  /** ip → number of open sockets. */
  const connectionsByIp = new Map<string, number>();

  /** channel(code, playerId) → socket ids attached to that seat. */
  const seatSockets = new Map<string, Set<string>>();
  /** playerId → code of the room where the player has a seat. */
  const playerRoom = new Map<string, string>();
  /** ip → codes of rooms created from that ip. */
  const roomsByIp = new Map<string, Set<string>>();

  // ----- Room lifecycle ----------------------------------------------------

  function broadcast(room: GameRoom): void {
    for (const playerId of room.playerIds) {
      io.to(channel(room.code, playerId)).emit('room:state', room.viewFor(playerId));
    }
  }

  function createRoom(settings: Partial<RoomSettings>): GameRoom {
    return store.create(
      (code) =>
        new GameRoom(code, {
          ...options.roomOptions,
          topicHistory,
          settings: { ...options.roomOptions?.settings, ...settings },
          clock,
          listener: {
            onChange: broadcast,
            onCancelled: (room, reason) => {
              for (const playerId of room.playerIds) {
                io.to(channel(room.code, playerId)).emit('round:cancelled', { reason });
              }
            },
            onSeatReleased: (room, playerId) => {
              forgetSeat(room.code, playerId);
              logger.info('seat released', { room: room.code });
            },
          },
        }),
    );
  }

  /** Drops bookkeeping for a seat and detaches any sockets still on it. */
  function forgetSeat(code: string, playerId: string): void {
    const key = channel(code, playerId);
    for (const socketId of seatSockets.get(key) ?? []) {
      const socket = io.sockets.sockets.get(socketId);
      if (socket) {
        void socket.leave(key);
        if (socket.data.roomCode === code) socket.data.roomCode = null;
      }
    }
    seatSockets.delete(key);
    if (playerRoom.get(playerId) === code) playerRoom.delete(playerId);
  }

  /** Called by the periodic cleanup after rooms are deleted from the store. */
  function onRoomsDeleted(codes: string[]): void {
    const deleted = new Set(codes);
    for (const [playerId, code] of playerRoom) {
      if (deleted.has(code)) forgetSeat(code, playerId);
    }
    for (const [ip, rooms] of roomsByIp) {
      for (const code of rooms) if (deleted.has(code)) rooms.delete(code);
      if (rooms.size === 0) roomsByIp.delete(ip);
    }
  }

  function activeRoomsForIp(ip: string): number {
    const rooms = roomsByIp.get(ip);
    if (!rooms) return 0;
    for (const code of rooms) if (!store.has(code)) rooms.delete(code);
    return rooms.size;
  }

  // ----- Socket ↔ seat bookkeeping ----------------------------------------

  function attach(socket: GameSocket, room: GameRoom): void {
    const { playerId } = socket.data;
    if (socket.data.roomCode && socket.data.roomCode !== room.code) detach(socket);
    const key = channel(room.code, playerId);
    let set = seatSockets.get(key);
    if (!set) {
      set = new Set();
      seatSockets.set(key, set);
    }
    set.add(socket.id);
    void socket.join(key);
    socket.data.roomCode = room.code;
    playerRoom.set(playerId, room.code);
  }

  /** Detaches a socket from its room; the last socket of a seat marks it disconnected. */
  function detach(socket: GameSocket): void {
    const code = socket.data.roomCode;
    if (!code) return;
    const { playerId } = socket.data;
    const key = channel(code, playerId);
    const set = seatSockets.get(key);
    set?.delete(socket.id);
    void socket.leave(key);
    socket.data.roomCode = null;
    if (set && set.size === 0) {
      seatSockets.delete(key);
      store.get(code)?.disconnect(playerId);
    }
  }

  /**
   * Removes the player from a room entirely (explicit leave or switching rooms).
   * A room no person holds a seat in is deleted at once (the computer player does
   * not count): nobody can come back to it, so it should neither wait for the TTL
   * nor count against its creator's room limit. Rooms emptied by disconnects are
   * kept, so a dropped player can still return.
   */
  function leaveRoom(playerId: string, code: string): void {
    const room = store.get(code);
    forgetSeat(code, playerId);
    room?.leave(playerId);
    if (room && room.humanCount === 0 && store.delete(code)) onRoomsDeleted([code]);
  }

  // ----- Failed join attempts ----------------------------------------------

  function failedJoinEntry(ip: string): { windowStart: number; count: number } | undefined {
    const entry = failedJoins.get(ip);
    if (entry && clock.now() - entry.windowStart >= failedJoinLimit.windowMs) {
      failedJoins.delete(ip);
      return undefined;
    }
    return entry;
  }

  function tooManyFailedJoins(ip: string): boolean {
    return (failedJoinEntry(ip)?.count ?? 0) >= failedJoinLimit.maxFailures;
  }

  function recordFailedJoin(ip: string): void {
    const entry = failedJoinEntry(ip);
    if (entry) {
      entry.count += 1;
      if (entry.count === failedJoinLimit.maxFailures) logger.warn('join attempts limited', { ip });
      return;
    }
    // Keep the map bounded: drop expired windows before adding a new one.
    if (failedJoins.size >= 10_000) {
      const now = clock.now();
      for (const [key, value] of failedJoins) {
        if (now - value.windowStart >= failedJoinLimit.windowMs) failedJoins.delete(key);
      }
    }
    failedJoins.set(ip, { windowStart: clock.now(), count: 1 });
  }

  function currentRoom(socket: GameSocket): GameRoom | undefined {
    const code = socket.data.roomCode;
    return code ? store.get(code) : undefined;
  }

  // ----- Middleware --------------------------------------------------------

  io.use((socket, next) => {
    const parsed = HandshakeAuthSchema.safeParse(socket.handshake.auth);
    if (!parsed.success) {
      next(new Error('INVALID_AUTH'));
      return;
    }
    socket.data.playerId = parsed.data.playerId.toLowerCase();
    socket.data.name = normalizeName(parsed.data.name);
    socket.data.ip = clientIp(socket, trustedProxyHops);
    socket.data.roomCode = null;
    const open = connectionsByIp.get(socket.data.ip) ?? 0;
    if (open >= maxConnectionsPerIp) {
      logger.warn('connection limit reached', { ip: socket.data.ip });
      next(new Error('TOO_MANY_CONNECTIONS'));
      return;
    }
    connectionsByIp.set(socket.data.ip, open + 1);
    next();
  });

  io.on('connection', (socket) => {
    const { playerId } = socket.data;

    // Per-socket fixed-window rate limit.
    let windowStart = clock.now();
    let count = 0;
    socket.use((packet, next) => {
      const now = clock.now();
      if (now - windowStart >= rateLimit.windowMs) {
        windowStart = now;
        count = 0;
      }
      count += 1;
      if (count <= rateLimit.maxEvents) {
        next();
        return;
      }
      const error = errorPayload('RATE_LIMITED', 'Too many events, slow down');
      const ack = packet[packet.length - 1] as unknown;
      if (typeof ack === 'function') {
        if (packet[0] === 'time:ping') return; // its ack has a different shape
        (ack as AnyAck)({ ok: false, error });
      } else {
        socket.emit('room:error', error);
      }
      if (count === rateLimit.maxEvents + 1) {
        logger.warn('rate limited', { ip: socket.data.ip });
      }
    });

    /** Registers a validated handler that always answers through ack or room:error. */
    function on<T, R>(
      event: keyof ClientToServerEvents,
      schema: z.ZodType<T>,
      handler: (payload: T) => AckResponse<R>,
    ): void {
      const listener = (raw: unknown, maybeAck?: unknown) => {
        const ack = typeof maybeAck === 'function' ? (maybeAck as AnyAck) : null;
        let response: AckResponse<R>;
        const parsed = schema.safeParse(raw);
        if (!parsed.success) {
          response = {
            ok: false,
            error: errorPayload('INVALID_PAYLOAD', z.prettifyError(parsed.error)),
          };
        } else {
          try {
            response = handler(parsed.data);
          } catch (err) {
            logger.error('handler failed', { event, error: String(err) });
            response = { ok: false, error: errorPayload('INVALID_PAYLOAD', 'Unexpected error') };
          }
        }
        if (ack) ack(response);
        else if (!response.ok) socket.emit('room:error', response.error);
      };
      (socket as unknown as { on(e: string, l: typeof listener): void }).on(event, listener);
    }

    function fromEngine(result: EngineResult): AckResponse<null> {
      return result.ok
        ? { ok: true, data: null }
        : { ok: false, error: errorPayload(result.code, result.message) };
    }

    function joined(room: GameRoom): AckResponse<RoomView> {
      const view = room.viewFor(playerId);
      socket.emit('room:state', view);
      return { ok: true, data: view };
    }

    // Reconnection: re-attach to the seat this player still holds.
    const previousCode = playerRoom.get(playerId);
    const previousRoom = previousCode ? store.get(previousCode) : undefined;
    if (previousRoom?.hasPlayer(playerId)) {
      attach(socket, previousRoom);
      previousRoom.reconnect(playerId);
      socket.emit('room:state', previousRoom.viewFor(playerId));
    }

    on('room:create', CreateSchema, ({ name, vsBot, mode, rounds, writeSeconds }) => {
      if (!isValidName(name)) {
        return { ok: false, error: errorPayload('INVALID_NAME', 'Name must be 2-20 characters') };
      }
      const ip = socket.data.ip;
      if (store.size() >= maxRooms) {
        logger.warn('global room cap reached', { rooms: store.size() });
        return { ok: false, error: errorPayload('TOO_MANY_ROOMS', 'Server is full, try later') };
      }
      if (activeRoomsForIp(ip) >= maxRoomsPerIp) {
        return { ok: false, error: errorPayload('TOO_MANY_ROOMS', 'Too many active rooms') };
      }
      const oldCode = playerRoom.get(playerId);
      if (oldCode) leaveRoom(playerId, oldCode);

      const room = createRoom({
        mode: mode ?? 'normal',
        rounds: rounds ?? null,
        ...(writeSeconds !== undefined ? { answerMs: writeSeconds * 1000 } : {}),
      });
      let rooms = roomsByIp.get(ip);
      if (!rooms) {
        rooms = new Set();
        roomsByIp.set(ip, rooms);
      }
      rooms.add(room.code);
      attach(socket, room);
      const result = room.join(playerId, name);
      if (!result.ok) return fromEngine(result) as AckResponse<RoomView>;
      if (vsBot) room.addBot(BOT_NAME);
      socket.data.name = normalizeName(name);
      logger.info('room created', {
        room: room.code,
        vsBot: vsBot === true,
        mode: room.gameMode,
        rounds: rounds ?? null,
      });
      return joined(room);
    });

    on('room:join', JoinSchema, ({ code, name }) => {
      const ip = socket.data.ip;
      if (tooManyFailedJoins(ip)) {
        return { ok: false, error: errorPayload('RATE_LIMITED', 'Too many wrong codes, wait') };
      }
      const room = store.get(code);
      if (!room) {
        recordFailedJoin(ip);
        return { ok: false, error: errorPayload('ROOM_NOT_FOUND', 'Room not found') };
      }
      const result = room.join(playerId, name);
      if (!result.ok) return fromEngine(result) as AckResponse<RoomView>;
      const oldCode = playerRoom.get(playerId);
      if (oldCode && oldCode !== code) leaveRoom(playerId, oldCode);
      attach(socket, room);
      socket.data.name = normalizeName(name);
      return joined(room);
    });

    on('room:leave', EmptySchema, () => {
      const code = socket.data.roomCode ?? playerRoom.get(playerId);
      if (!code) return { ok: false, error: errorPayload('NOT_IN_ROOM') };
      leaveRoom(playerId, code);
      return { ok: true, data: null };
    });

    on('player:rename', RenameSchema, ({ name }) => {
      if (!isValidName(name)) {
        return { ok: false, error: errorPayload('INVALID_NAME', 'Name must be 2-20 characters') };
      }
      socket.data.name = normalizeName(name);
      const room = currentRoom(socket);
      if (!room) return { ok: true, data: null };
      return fromEngine(room.rename(playerId, name));
    });

    on('round:pickLetter', PickSchema, ({ letter }) => {
      const room = currentRoom(socket);
      if (!room) return { ok: false, error: errorPayload('NOT_IN_ROOM') };
      return fromEngine(room.pickLetter(playerId, letter));
    });

    on('round:answer', AnswerSchema, ({ text }) => {
      const room = currentRoom(socket);
      if (!room) return { ok: false, error: errorPayload('NOT_IN_ROOM') };
      return fromEngine(room.submitAnswer(playerId, text));
    });

    on('round:ready', EmptySchema, () => {
      const room = currentRoom(socket);
      if (!room) return { ok: false, error: errorPayload('NOT_IN_ROOM') };
      return fromEngine(room.ready(playerId));
    });

    on('round:skip', EmptySchema, () => {
      const room = currentRoom(socket);
      if (!room) return { ok: false, error: errorPayload('NOT_IN_ROOM') };
      return fromEngine(room.skip(playerId));
    });

    socket.on('time:ping', (payload, ack) => {
      if (typeof ack !== 'function') return;
      if (!PingSchema.safeParse(payload).success) return;
      ack(clock.now());
    });

    socket.on('disconnect', () => {
      detach(socket);
      const open = (connectionsByIp.get(socket.data.ip) ?? 1) - 1;
      if (open > 0) connectionsByIp.set(socket.data.ip, open);
      else connectionsByIp.delete(socket.data.ip);
    });
  });

  return { onRoomsDeleted };
}
