import { createServer } from 'node:http';
import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { isOriginAllowed } from './config';
import type { Config } from './config';
import { systemClock } from './game/engine';
import type { Clock, GameRoomOptions } from './game/engine';
import { registerHandlers } from './net/handlers';
import type { GameServer, Logger } from './net/handlers';
import { MemoryRoomStore } from './rooms/MemoryRoomStore';
import { startRoomCleanup } from './rooms/RoomStore';
import type { RoomStore } from './rooms/RoomStore';

export interface GameServerOptions {
  config: Config;
  logger: Logger;
  clock?: Clock;
  store?: RoomStore;
  roomOptions?: Omit<GameRoomOptions, 'listener' | 'clock'>;
  rateLimit?: { maxEvents: number; windowMs: number };
  maxRoomsPerIp?: number;
  maxConnectionsPerIp?: number;
  cleanupIntervalMs?: number;
}

export interface RunningGameServer {
  http: HttpServer;
  io: GameServer;
  store: RoomStore;
  /** Starts listening; resolves with the actual port (useful with port 0). */
  listen(port?: number): Promise<number>;
  close(): Promise<void>;
}

function applyCors(req: IncomingMessage, res: ServerResponse, allowed: string[]): void {
  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin, allowed)) {
    res.setHeader('Access-Control-Allow-Origin', allowed.includes('*') ? '*' : origin);
    res.setHeader('Vary', 'Origin');
  }
}

export function createGameServer(options: GameServerOptions): RunningGameServer {
  const { config, logger } = options;
  const clock = options.clock ?? systemClock;
  const store = options.store ?? new MemoryRoomStore();

  const http = createServer((req, res) => {
    // Socket.IO handles its own path; everything else lands here.
    const url = new URL(req.url ?? '/', 'http://localhost');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    applyCors(req, res, config.corsOrigins);
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.writeHead(204).end();
      return;
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok' }));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  const io: GameServer = new Server(http, {
    cors: {
      origin: config.corsOrigins.includes('*') ? true : config.corsOrigins,
      methods: ['GET', 'POST'],
    },
    // CORS does not apply to WebSocket upgrades, so check Origin explicitly.
    allowRequest: (req, callback) => {
      const allowed = isOriginAllowed(req.headers.origin, config.corsOrigins);
      if (!allowed) logger.warn('origin rejected', { origin: req.headers.origin });
      callback(null, allowed);
    },
    maxHttpBufferSize: 10_000,
    pingInterval: 10_000,
    pingTimeout: 10_000,
  });

  const handlers = registerHandlers(io, {
    store,
    clock,
    logger,
    roomOptions: {
      ...options.roomOptions,
      timings: {
        reconnectGraceMs: config.reconnectGraceMs,
        ...options.roomOptions?.timings,
      },
    },
    rateLimit: options.rateLimit,
    maxRoomsPerIp: options.maxRoomsPerIp,
    maxConnectionsPerIp: options.maxConnectionsPerIp ?? config.maxConnectionsPerIp,
    maxRooms: config.maxRooms,
    failedJoinLimit: { maxFailures: config.maxFailedJoinsPerMinute, windowMs: 60_000 },
    trustedProxyHops: config.trustedProxyHops,
  });

  const stopCleanup = startRoomCleanup(store, {
    ttlMs: config.roomTtlMs,
    intervalMs: options.cleanupIntervalMs ?? 60_000,
    now: () => clock.now(),
    onDeleted: (codes) => {
      handlers.onRoomsDeleted(codes);
      logger.info('expired rooms deleted', { count: codes.length });
    },
  });

  return {
    http,
    io,
    store,
    listen(port = config.port) {
      return new Promise((resolve, reject) => {
        http.once('error', reject);
        http.listen(port, () => {
          http.off('error', reject);
          resolve((http.address() as AddressInfo).port);
        });
      });
    },
    close() {
      stopCleanup();
      for (const room of store.all()) store.delete(room.code);
      return new Promise((resolve) => {
        // io.close() disconnects every socket and closes the HTTP server.
        void io.close(() => resolve());
      });
    },
  };
}
