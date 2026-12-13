import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { io as connect } from 'socket.io-client';
import type { Socket as ClientSocket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ErrorPayload,
  RoomView,
  ServerToClientEvents,
} from '@qwg/shared';
import type { Config } from './config';
import { silentLogger } from './net/handlers';
import { createGameServer } from './server';
import type { RunningGameServer } from './server';

type Client = ClientSocket<ServerToClientEvents, ClientToServerEvents>;
type AckResult<T> = { ok: true; data: T } | { ok: false; error: ErrorPayload };

const config: Config = {
  port: 0,
  corsOrigins: ['http://localhost:5173'],
  roomTtlMs: 30 * 60_000,
  reconnectGraceMs: 2000,
  nodeEnv: 'test',
  trustedProxyHops: 1,
  maxConnectionsPerIp: 20,
  maxRooms: 5000,
  // High here so wrong-code tests do not add up; one test below uses its own server.
  maxFailedJoinsPerMinute: 1000,
};

let server: RunningGameServer;
let url: string;
const clients: Client[] = [];

beforeAll(async () => {
  server = createGameServer({
    config,
    logger: silentLogger,
    // Short timers so the full round runs in well under a second.
    roomOptions: { timings: { pickMs: 2000, countdownMs: 150, answerMs: 300, answerGraceMs: 100 } },
    maxRoomsPerIp: 3,
  });
  const port = await server.listen(0);
  url = `http://127.0.0.1:${port}`;
});

afterEach(() => {
  for (const client of clients.splice(0)) client.disconnect();
});

afterAll(async () => {
  await server.close();
});

/** Connects a client and records every room:state it receives. */
function client(
  playerId: string = randomUUID(),
  name = 'Player',
  extra: { headers?: Record<string, string> } = {},
) {
  const socket: Client = connect(url, {
    auth: { playerId, name },
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
    extraHeaders: extra.headers,
  });
  clients.push(socket);
  const states: RoomView[] = [];
  const cancels: string[] = [];
  const errors: ErrorPayload[] = [];
  socket.on('room:state', (view) => states.push(view));
  socket.on('room:error', (error) => errors.push(error));
  socket.on('round:cancelled', ({ reason }) => cancels.push(reason));

  function waitFor(predicate: (view: RoomView) => boolean, timeoutMs = 3000): Promise<RoomView> {
    const found = states.find(predicate);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.off('room:state', listener);
        reject(new Error(`Timed out; last phase: ${states.at(-1)?.phase}`));
      }, timeoutMs);
      const listener = (view: RoomView) => {
        if (!predicate(view)) return;
        clearTimeout(timer);
        socket.off('room:state', listener);
        resolve(view);
      };
      socket.on('room:state', listener);
    });
  }

  function emit<T>(event: keyof ClientToServerEvents, payload: unknown): Promise<AckResult<T>> {
    return new Promise((resolve) => {
      (socket.emit as (e: string, p: unknown, ack: (r: AckResult<T>) => void) => void)(
        event,
        payload,
        resolve,
      );
    });
  }

  return { socket, playerId, states, cancels, errors, waitFor, emit };
}

function connected(socket: Client): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.connected) return resolve();
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
}

describe('HTTP', () => {
  it('GET /health returns ok with CORS for the allowed origin', async () => {
    const res = await fetch(`${url}/health`, { headers: { Origin: 'http://localhost:5173' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
  });

  it('does not send CORS headers to other origins', async () => {
    const res = await fetch(`${url}/health`, { headers: { Origin: 'https://evil.example' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('unknown paths return 404', async () => {
    const res = await fetch(`${url}/nope`);
    expect(res.status).toBe(404);
  });
});

describe('Socket.IO', () => {
  it('rejects a handshake without a valid UUID', async () => {
    const bad = client('not-a-uuid');
    await expect(connected(bad.socket)).rejects.toThrow('INVALID_AUTH');
  });

  it('rejects connections from a disallowed Origin', async () => {
    const bad = client(randomUUID(), 'Eve', { headers: { Origin: 'https://evil.example' } });
    await expect(connected(bad.socket)).rejects.toBeTruthy();
  });

  it('answers time:ping with the server clock', async () => {
    const a = client();
    await connected(a.socket);
    const before = Date.now();
    const serverNow = await a.socket.emitWithAck('time:ping', { clientSentAt: before });
    expect(serverNow).toBeGreaterThanOrEqual(before);
    expect(serverNow).toBeLessThanOrEqual(Date.now());
  });

  it('plays a full round between two clients', async () => {
    const a = client(randomUUID(), 'Alan');
    const b = client(randomUUID(), 'Andrea');
    await Promise.all([connected(a.socket), connected(b.socket)]);

    const created = await a.emit<RoomView>('room:create', { name: 'Alan' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.phase).toBe('WAITING_PLAYERS');
    const code = created.data.code;

    const joined = await b.emit<RoomView>('room:join', { code: code.toUpperCase(), name: 'Alan' });
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    expect(joined.data.phase).toBe('PICKING');
    expect(joined.data.players.map((p) => p.name)).toEqual(['Alan', 'Alan (2)']);
    await a.waitFor((v) => v.phase === 'PICKING');

    // Third player is turned away.
    const c = client(randomUUID(), 'Carla');
    const full = await c.emit<RoomView>('room:join', { code, name: 'Carla' });
    expect(full).toMatchObject({ ok: false, error: { code: 'ROOM_FULL' } });

    // Wrong phase and invalid payloads are rejected.
    expect(await a.emit('round:answer', { text: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PHASE' },
    });
    expect(await a.emit('round:pickLetter', { letter: 'ZZ' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PAYLOAD' },
    });

    expect(await a.emit('round:pickLetter', { letter: 'K' })).toEqual({ ok: true, data: null });
    const bWhilePicking = await b.waitFor((v) => v.picking?.opponentPicked === true);
    expect(bWhilePicking.yourLetter).toBeNull();
    expect(await b.emit('round:pickLetter', { letter: 'Ñ' })).toEqual({ ok: true, data: null });

    const countdown = await a.waitFor((v) => v.phase === 'COUNTDOWN');
    expect(countdown.yourLetter).toBe('Ñ');
    expect(countdown.answering?.answerEndsAt).toBe(
      (countdown.answering?.answerStartsAt ?? 0) + 300,
    );

    await Promise.all([
      a.waitFor((v) => v.phase === 'ANSWERING'),
      b.waitFor((v) => v.phase === 'ANSWERING'),
    ]);
    // A's right word ends the round for both at once; B's word arrives too late.
    expect(await a.emit('round:answer', { text: 'ñandú' })).toEqual({ ok: true, data: null });
    await b.waitFor((v) => v.phase === 'REVEAL');
    expect(await b.emit('round:answer', { text: 'Mesa' })).toEqual({ ok: true, data: null });

    const reveal = await a.waitFor((v) => v.phase === 'REVEAL');
    // Views only carry public ids; the secret handshake ids never leave the server.
    const aPub = reveal.you;
    const bPub = reveal.players.find((p) => p.playerId !== aPub)?.playerId;
    expect(aPub).not.toBe(a.playerId);
    expect(JSON.stringify(reveal)).not.toContain(a.playerId);
    expect(JSON.stringify(reveal)).not.toContain(b.playerId);
    expect(reveal.outcome).toEqual({ reason: 'VALID_WORD', endedBy: aPub, winner: aPub });
    expect(reveal.reveal).toEqual([
      {
        playerId: aPub,
        answered: true,
        text: 'ñandú',
        valid: true,
        letter: 'Ñ',
        chosenBy: bPub,
        randomLetter: false,
      },
      {
        playerId: bPub,
        answered: false,
        text: '',
        valid: false,
        letter: 'K',
        chosenBy: aPub,
        randomLetter: false,
      },
    ]);
    // B's late word was ignored silently: same result, no error shown.
    const bReveal = b.states.filter((v) => v.phase === 'REVEAL').at(-1);
    expect(bReveal?.outcome).toEqual(reveal.outcome);
    expect(JSON.stringify(b.states)).not.toContain('Mesa');
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);

    // Play again.
    await a.emit('round:ready', {});
    await b.waitFor((v) => v.phase === 'READY_CHECK' && v.ready.includes(aPub));
    await b.emit('round:ready', {});
    const next = await a.waitFor((v) => v.phase === 'PICKING' && v.round === 2);
    expect(next.reveal).toBeNull();

    // Reload: B's socket drops mid-round; a new socket with the same id reclaims the seat.
    b.socket.disconnect();
    await a.waitFor((v) => v.phase === 'WAITING_PLAYERS' && v.players[1]?.connected === false);
    expect(a.cancels).toContain('PLAYER_DISCONNECTED');
    const b2 = client(b.playerId, 'Alan');
    await connected(b2.socket);
    const resumed = await b2.waitFor((v) => v.phase === 'PICKING');
    expect(resumed.you).toBe(bPub);
    expect(resumed.round).toBe(2);
    await a.waitFor((v) => v.phase === 'PICKING' && v.players.every((p) => p.connected));

    // Leaving frees the seat.
    expect(await b2.emit('room:leave', {})).toEqual({ ok: true, data: null });
    const alone = await a.waitFor((v) => v.players.length === 1);
    expect(alone.phase).toBe('WAITING_PLAYERS');
    expect(a.cancels).toContain('PLAYER_LEFT');
  });

  /** Two connected players in a room, both in ANSWERING. A answers with K, B with M. */
  let pairCount = 0;
  async function answeringPair() {
    // Each pair gets its own IP so the per-IP room limit (3 here) is not in the way.
    pairCount += 1;
    const headers = { 'X-Forwarded-For': `198.18.${pairCount}.1` };
    const a = client(randomUUID(), 'Alan', { headers });
    const b = client(randomUUID(), 'Bea', { headers });
    await Promise.all([connected(a.socket), connected(b.socket)]);
    const created = await a.emit<RoomView>('room:create', { name: 'Alan' });
    if (!created.ok) throw new Error('room:create failed');
    expect((await b.emit('room:join', { code: created.data.code, name: 'Bea' })).ok).toBe(true);
    await a.waitFor((v) => v.phase === 'PICKING');
    await a.emit('round:pickLetter', { letter: 'M' });
    await b.emit('round:pickLetter', { letter: 'K' });
    await Promise.all([
      a.waitFor((v) => v.phase === 'ANSWERING'),
      b.waitFor((v) => v.phase === 'ANSWERING'),
    ]);
    return { a, b };
  }

  it('a wrong first word gives the win to the opponent, who wrote nothing', async () => {
    const { a, b } = await answeringPair();
    expect(await a.emit('round:answer', { text: 'Mesa' })).toEqual({ ok: true, data: null });
    const [ra, rb] = await Promise.all([
      a.waitFor((v) => v.phase === 'REVEAL'),
      b.waitFor((v) => v.phase === 'REVEAL'),
    ]);
    const outcome = { reason: 'INVALID_WORD', endedBy: ra.you, winner: rb.you };
    expect(ra.outcome).toEqual(outcome);
    expect(rb.outcome).toEqual(outcome);
    expect(rb.reveal?.find((r) => r.playerId === rb.you)).toMatchObject({ answered: false });
  });

  it('two words sent at the same moment: exactly one decides, both agree, no errors', async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { a, b } = await answeringPair();
      // Both right words, fired together.
      const [ackA, ackB] = await Promise.all([
        a.emit('round:answer', { text: 'Koala' }),
        b.emit('round:answer', { text: 'Mango' }),
      ]);
      expect(ackA).toEqual({ ok: true, data: null });
      expect(ackB).toEqual({ ok: true, data: null });
      const [ra, rb] = await Promise.all([
        a.waitFor((v) => v.phase === 'REVEAL'),
        b.waitFor((v) => v.phase === 'REVEAL'),
      ]);
      expect(ra.outcome).toEqual(rb.outcome);
      expect(ra.outcome?.reason).toBe('VALID_WORD');
      expect(ra.outcome?.winner).toBe(ra.outcome?.endedBy);
      expect([ra.you, rb.you]).toContain(ra.outcome?.winner);
      // Only the winning word is shown.
      expect(ra.reveal?.filter((r) => r.answered)).toHaveLength(1);
      expect(a.errors).toEqual([]);
      expect(b.errors).toEqual([]);
      a.socket.disconnect();
      b.socket.disconnect();
    }
  });

  it('nobody sends a word: the round ends when time is up and nobody wins', async () => {
    const { a, b } = await answeringPair();
    const [ra, rb] = await Promise.all([
      a.waitFor((v) => v.phase === 'REVEAL'),
      b.waitFor((v) => v.phase === 'REVEAL'),
    ]);
    for (const view of [ra, rb]) {
      expect(view.outcome).toEqual({ reason: 'TIME_UP', endedBy: null, winner: null });
      expect(view.reveal?.every((r) => !r.answered)).toBe(true);
    }
  });

  it('rejects a blank word without ending the round', async () => {
    const { a, b } = await answeringPair();
    expect(await a.emit('round:answer', { text: '   ' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PAYLOAD' },
    });
    expect(await b.emit('round:answer', { text: 'Mango' })).toEqual({ ok: true, data: null });
    const rb = await b.waitFor((v) => v.phase === 'REVEAL');
    expect(rb.outcome).toEqual({ reason: 'VALID_WORD', endedBy: rb.you, winner: rb.you });
  });

  it('reports ROOM_NOT_FOUND, INVALID_NAME and NOT_IN_ROOM', async () => {
    const a = client();
    await connected(a.socket);
    expect(await a.emit('room:join', { code: 'abcdef', name: 'Alan' })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_NOT_FOUND' },
    });
    expect(await a.emit('room:join', { code: 'abc', name: 'Alan' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PAYLOAD' },
    });
    expect(await a.emit('room:create', { name: 'x' })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_NAME' },
    });
    expect(await a.emit('round:ready', {})).toMatchObject({
      ok: false,
      error: { code: 'NOT_IN_ROOM' },
    });
  });

  it('limits active rooms per IP using the hop added by the trusted proxy', async () => {
    // The proxy appends the real address (10.0.0.1); the left part is forgeable.
    const forged = (i: number) => ({ 'X-Forwarded-For': `203.0.113.${i}, 10.0.0.1` });
    const results: AckResult<RoomView>[] = [];
    for (let i = 0; i < 4; i += 1) {
      // Different players so creating a room does not just replace the previous one.
      // A different forged left-hand entry each time must not reset the count.
      const c = client(randomUUID(), 'Alan', { headers: forged(i) });
      await connected(c.socket);
      results.push(await c.emit<RoomView>('room:create', { name: 'Alan' }));
    }
    expect(results.slice(0, 3).every((r) => r.ok)).toBe(true);
    expect(results[3]).toMatchObject({ ok: false, error: { code: 'TOO_MANY_ROOMS' } });

    const other = client(randomUUID(), 'Bea', {
      headers: { 'X-Forwarded-For': '10.0.0.1, 198.51.100.1' },
    });
    await connected(other.socket);
    expect((await other.emit('room:create', { name: 'Bea' })).ok).toBe(true);
  });

  it('deletes a room as soon as its last player leaves it', async () => {
    // maxRoomsPerIp is 3: re-creating rooms must not pile up abandoned ones.
    const headers = { 'X-Forwarded-For': '192.0.2.60' };
    const a = client(randomUUID(), 'Alan', { headers });
    await connected(a.socket);
    const codes: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const created = await a.emit<RoomView>('room:create', { name: 'Alan' });
      expect(created.ok).toBe(true);
      if (created.ok) codes.push(created.data.code);
    }

    // Every room but the last one was left by switching, so it is gone.
    const b = client(randomUUID(), 'Bea');
    await connected(b.socket);
    for (const code of codes.slice(0, -1)) {
      expect(await b.emit('room:join', { code, name: 'Bea' })).toMatchObject({
        ok: false,
        error: { code: 'ROOM_NOT_FOUND' },
      });
    }

    // An explicit leave deletes it too.
    const last = codes.at(-1) ?? '';
    expect(await a.emit('room:leave', {})).toEqual({ ok: true, data: null });
    expect(await b.emit('room:join', { code: last, name: 'Bea' })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_NOT_FOUND' },
    });
  });

  it('keeps a room while a disconnected player may still return', async () => {
    const a = client(randomUUID(), 'Alan');
    const b = client(randomUUID(), 'Bea');
    await Promise.all([connected(a.socket), connected(b.socket)]);
    const created = await a.emit<RoomView>('room:create', { name: 'Alan' });
    if (!created.ok) throw new Error('room:create failed');
    const { code } = created.data;
    expect((await b.emit('room:join', { code, name: 'Bea' })).ok).toBe(true);

    // B drops (reload, lost signal); A leaves. B still holds a seat, so the room stays.
    b.socket.disconnect();
    await a.waitFor((v) => v.players.some((p) => !p.connected));
    expect(await a.emit('room:leave', {})).toEqual({ ok: true, data: null });

    const b2 = client(b.playerId, 'Bea');
    await connected(b2.socket);
    expect((await b2.emit('room:join', { code, name: 'Bea' })).ok).toBe(true);
  });

  it('plays a round against the computer and deletes the room on leave', async () => {
    const a = client(randomUUID(), 'Alan');
    const b = client(randomUUID(), 'Bea');
    await Promise.all([connected(a.socket), connected(b.socket)]);
    const created = await a.emit<RoomView>('room:create', { name: 'Alan', vsBot: true });
    if (!created.ok) throw new Error('room:create failed');
    const { code } = created.data;
    expect(created.data.phase).toBe('PICKING');
    const bot = created.data.players.find((p) => p.bot);
    expect(bot?.name).toBe('Compu 🤖');

    // The room is full: nobody else can take the computer's seat.
    expect(await b.emit('room:join', { code, name: 'Bea' })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_FULL' },
    });

    expect(await a.emit('round:pickLetter', { letter: 'Q' })).toEqual({ ok: true, data: null });
    await a.waitFor((v) => v.phase === 'ANSWERING');
    // The person does not answer: the computer sends a right word and wins.
    const reveal = await a.waitFor((v) => v.phase === 'REVEAL' || v.phase === 'READY_CHECK');
    const botAnswer = reveal.reveal?.find((r) => r.playerId === bot?.playerId);
    expect(botAnswer).toMatchObject({ answered: true, letter: 'Q', valid: true });
    expect(reveal.outcome).toEqual({
      reason: 'VALID_WORD',
      endedBy: bot?.playerId,
      winner: bot?.playerId,
    });

    expect(await a.emit('room:leave', {})).toEqual({ ok: true, data: null });
    expect(await b.emit('room:join', { code, name: 'Bea' })).toMatchObject({
      ok: false,
      error: { code: 'ROOM_NOT_FOUND' },
    });
  });

  it('limits simultaneous connections per IP', async () => {
    const headers = { 'X-Forwarded-For': '192.0.2.50' };
    const sockets = Array.from({ length: 20 }, () => client(randomUUID(), 'Alan', { headers }));
    await Promise.all(sockets.map((c) => connected(c.socket)));
    const extra = client(randomUUID(), 'Alan', { headers });
    const error = await new Promise<Error>((resolve) =>
      extra.socket.once('connect_error', resolve),
    );
    expect(error.message).toBe('TOO_MANY_CONNECTIONS');

    // Closing one frees a slot.
    sockets[0]?.socket.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const again = client(randomUUID(), 'Alan', { headers });
    await connected(again.socket);
    expect(again.socket.connected).toBe(true);
  });

  it('joins with a typed code: case, spaces and the 6-character length', async () => {
    const a = client(randomUUID(), 'Alan');
    const b = client(randomUUID(), 'Bea');
    await Promise.all([connected(a.socket), connected(b.socket)]);
    const created = await a.emit<RoomView>('room:create', { name: 'Alan' });
    if (!created.ok) throw new Error('room:create failed');
    const { code } = created.data;
    expect(code).toMatch(/^[a-z2-9]{6}$/);

    const joined = await b.emit<RoomView>('room:join', {
      code: `  ${code.toUpperCase()} `,
      name: 'Bea',
    });
    expect(joined.ok).toBe(true);
    if (joined.ok) expect(joined.data.code).toBe(code);
  });

  it('limits wrong room codes per IP so codes cannot be guessed', async () => {
    const limited = createGameServer({
      config: { ...config, maxFailedJoinsPerMinute: 3 },
      logger: silentLogger,
    });
    const port = await limited.listen(0);
    const open = (ip: string, name: string) => {
      const socket: Client = connect(`http://127.0.0.1:${port}`, {
        auth: { playerId: randomUUID(), name },
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        extraHeaders: { 'X-Forwarded-For': ip },
      });
      clients.push(socket);
      return socket;
    };
    const join = (socket: Client, code: string) =>
      new Promise<AckResult<RoomView>>((resolve) => {
        (socket.emit as (e: string, p: unknown, ack: (r: AckResult<RoomView>) => void) => void)(
          'room:join',
          { code, name: 'Eve' },
          resolve,
        );
      });
    try {
      const host = open('192.0.2.70', 'Alan');
      const guesser = open('192.0.2.71', 'Eve');
      await Promise.all([connected(host), connected(guesser)]);
      const created = await new Promise<AckResult<RoomView>>((resolve) => {
        (host.emit as (e: string, p: unknown, ack: (r: AckResult<RoomView>) => void) => void)(
          'room:create',
          { name: 'Alan' },
          resolve,
        );
      });
      if (!created.ok) throw new Error('room:create failed');
      const realCode = created.data.code;
      const wrong = realCode === 'aaaaaa' ? 'bbbbbb' : 'aaaaaa';

      for (let i = 0; i < 3; i += 1) {
        expect(await join(guesser, wrong)).toMatchObject({
          ok: false,
          error: { code: 'ROOM_NOT_FOUND' },
        });
      }
      // Over the limit, even the right code is refused from that IP.
      expect(await join(guesser, realCode)).toMatchObject({
        ok: false,
        error: { code: 'RATE_LIMITED' },
      });

      // Another IP is not affected.
      const friend = open('192.0.2.72', 'Bea');
      await connected(friend);
      expect((await join(friend, realCode)).ok).toBe(true);
    } finally {
      await limited.close();
    }
  });

  it('rate limits a socket that floods events', async () => {
    const a = client();
    await connected(a.socket);
    const responses = await Promise.all(
      Array.from({ length: 30 }, () => a.emit('round:ready', {})),
    );
    const limited = responses.filter((r) => !r.ok && r.error.code === 'RATE_LIMITED');
    // 20 events per second are allowed; the rest of the burst is rejected.
    expect(limited.length).toBeGreaterThanOrEqual(1);
    expect(responses.length - limited.length).toBeLessThanOrEqual(20 * 2);
  });
});

describe('room settings', () => {
  function ipClient(ip: string, name = 'Alan') {
    return client(randomUUID(), name, { headers: { 'X-Forwarded-For': ip } });
  }

  it('creates a room with mode, rounds and write time', async () => {
    const a = ipClient('198.19.1.1');
    await connected(a.socket);
    const created = await a.emit<RoomView>('room:create', {
      name: 'Alan',
      mode: 'normal',
      rounds: 7,
      writeSeconds: 5,
    });
    if (!created.ok) throw new Error('room:create failed');
    expect(created.data).toMatchObject({ mode: 'normal', writeMs: 5000, matchCancelled: false });
    expect(created.data.match).toMatchObject({ roundsLimit: 7, roundsPlayed: 0 });
  });

  it('keeps v1 behaviour for old clients that send only a name', async () => {
    const a = ipClient('198.19.2.1');
    await connected(a.socket);
    const created = await a.emit<RoomView>('room:create', { name: 'Alan' });
    if (!created.ok) throw new Error('room:create failed');
    // The test server shortens the default write time to 300 ms.
    expect(created.data).toMatchObject({ mode: 'normal', writeMs: 300, match: null });
  });

  it.each([
    ['an unknown round limit', { rounds: 4 }],
    ['zero rounds', { rounds: 0 }],
    ['a write time above 6 s', { writeSeconds: 7 }],
    ['a write time below 3 s', { writeSeconds: 2 }],
    ['a fractional write time', { writeSeconds: 3.5 }],
    ['a write time as text', { writeSeconds: '4' }],
    ['an unknown mode', { mode: 'chaos' }],
    ['Basta against the computer', { mode: 'basta', vsBot: true }],
  ])('rejects %s', async (_label, settings) => {
    const a = ipClient('198.19.3.1');
    await connected(a.socket);
    expect(await a.emit('room:create', { name: 'Alan', ...settings })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PAYLOAD' },
    });
  });

  it('plays a Basta round: same letter and topic, first right word scores', async () => {
    const a = ipClient('198.19.4.1', 'Alan');
    const b = ipClient('198.19.4.2', 'Bea');
    await Promise.all([connected(a.socket), connected(b.socket)]);
    const created = await a.emit<RoomView>('room:create', {
      name: 'Alan',
      mode: 'basta',
      rounds: 3,
      writeSeconds: 4,
    });
    if (!created.ok) throw new Error('room:create failed');
    expect((await b.emit('room:join', { code: created.data.code, name: 'Bea' })).ok).toBe(true);

    const ca = await a.waitFor((v) => v.phase === 'COUNTDOWN');
    const cb = await b.waitFor((v) => v.phase === 'COUNTDOWN');
    expect(ca.yourLetter).toBeTruthy();
    expect(ca.yourLetter).toBe(cb.yourLetter);
    expect(ca.topic).toBeTruthy();
    expect(ca.topic).toBe(cb.topic);
    expect(ca.answering && ca.answering.answerEndsAt - ca.answering.answerStartsAt).toBe(4000);
    // No PICKING phase was ever sent.
    expect(a.states.some((v) => v.phase === 'PICKING')).toBe(false);

    await b.waitFor((v) => v.phase === 'ANSWERING', 5000);
    expect(await b.emit('round:answer', { text: `${cb.yourLetter}uchis` })).toEqual({
      ok: true,
      data: null,
    });
    const rb = await b.waitFor((v) => v.phase === 'REVEAL');
    expect(rb.outcome).toMatchObject({ reason: 'VALID_WORD', winner: rb.you });
    expect(rb.match?.scores[rb.you]).toBe(1);
    expect(rb.match?.roundsPlayed).toBe(1);
  });
});

describe('Basta skip over sockets', () => {
  it('deals a new letter and topic once both players skip', async () => {
    const a = client(randomUUID(), 'Alan', { headers: { 'X-Forwarded-For': '198.19.5.1' } });
    const b = client(randomUUID(), 'Bea', { headers: { 'X-Forwarded-For': '198.19.5.2' } });
    await Promise.all([connected(a.socket), connected(b.socket)]);
    const created = await a.emit<RoomView>('room:create', {
      name: 'Alan',
      mode: 'basta',
      rounds: 3,
    });
    if (!created.ok) throw new Error('room:create failed');
    expect((await b.emit('room:join', { code: created.data.code, name: 'Bea' })).ok).toBe(true);
    const first = await a.waitFor((v) => v.phase === 'COUNTDOWN');

    expect(await a.emit('round:skip', {})).toEqual({ ok: true, data: null });
    const voted = await b.waitFor((v) => v.skip?.opponent === true);
    expect(voted.skip).toEqual({ you: false, opponent: true });
    expect(await b.emit('round:skip', {})).toEqual({ ok: true, data: null });

    const next = await a.waitFor(
      (v) => v.phase === 'COUNTDOWN' && v.topic !== first.topic && v.skip?.you === false,
    );
    expect(next.round).toBe(first.round);
    expect(next.yourLetter).not.toBe(first.yourLetter);
  });

  it('rejects skip in Normal mode', async () => {
    const a = client(randomUUID(), 'Alan', { headers: { 'X-Forwarded-For': '198.19.6.1' } });
    await connected(a.socket);
    expect((await a.emit<RoomView>('room:create', { name: 'Alan', rounds: 3 })).ok).toBe(true);
    expect(await a.emit('round:skip', {})).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PHASE' },
    });
  });
});
