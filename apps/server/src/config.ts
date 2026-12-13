import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(3001),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  ROOM_TTL_MINUTES: z.coerce.number().positive().default(30),
  RECONNECT_GRACE_SECONDS: z.coerce.number().nonnegative().default(30),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  MAX_CONNECTIONS_PER_IP: z.coerce.number().int().positive().default(20),
  MAX_ROOMS: z.coerce.number().int().positive().default(5000),
  MAX_FAILED_JOINS_PER_MINUTE: z.coerce.number().int().positive().default(10),
});

export interface Config {
  port: number;
  /** Allowed browser origins. `['*']` allows any origin. */
  corsOrigins: string[];
  roomTtlMs: number;
  reconnectGraceMs: number;
  nodeEnv: 'development' | 'production' | 'test';
  /**
   * Reverse proxies in front of the server that append to X-Forwarded-For.
   * The client IP is the entry they added (counted from the right); anything
   * to its left is client-controlled and ignored. 0 = use the socket address.
   */
  trustedProxyHops: number;
  maxConnectionsPerIp: number;
  /** Global cap on active rooms, to bound memory use. */
  maxRooms: number;
  /** Failed room:join attempts (unknown code) allowed per IP per minute. */
  maxFailedJoinsPerMinute: number;
}

/** Reads and validates configuration from environment variables. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Treat empty strings as "not set" so defaults apply.
  const cleaned = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value !== ''),
  );
  const parsed = EnvSchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${z.prettifyError(parsed.error)}`);
  }
  const e = parsed.data;
  return {
    port: e.PORT,
    corsOrigins: parseOrigins(e.CORS_ORIGIN),
    roomTtlMs: e.ROOM_TTL_MINUTES * 60_000,
    reconnectGraceMs: e.RECONNECT_GRACE_SECONDS * 1000,
    nodeEnv: e.NODE_ENV,
    trustedProxyHops: e.TRUSTED_PROXY_HOPS,
    maxConnectionsPerIp: e.MAX_CONNECTIONS_PER_IP,
    maxRooms: e.MAX_ROOMS,
    maxFailedJoinsPerMinute: e.MAX_FAILED_JOINS_PER_MINUTE,
  };
}

export function parseOrigins(value: string): string[] {
  return value
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => origin.length > 0);
}

export function isOriginAllowed(origin: string | undefined, allowed: string[]): boolean {
  // Non-browser clients do not send an Origin header; browsers always do for
  // cross-origin requests and WebSocket upgrades.
  if (!origin) return true;
  if (allowed.includes('*')) return true;
  return allowed.includes(origin.replace(/\/+$/, ''));
}
