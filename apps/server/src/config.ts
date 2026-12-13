import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(3001),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  ROOM_TTL_MINUTES: z.coerce.number().positive().default(30),
  RECONNECT_GRACE_SECONDS: z.coerce.number().nonnegative().default(30),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export interface Config {
  port: number;
  /** Allowed browser origins. `['*']` allows any origin. */
  corsOrigins: string[];
  roomTtlMs: number;
  reconnectGraceMs: number;
  nodeEnv: 'development' | 'production' | 'test';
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
