import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { IDENTITY_STORAGE_KEY } from '../lib/identity';
import { makeView } from '../test/fixtures';

type Handler = (...args: never[]) => void;

/** Minimal stand-in for a socket.io-client Socket. */
class FakeSocket {
  connected = false;
  auth: unknown;
  handlers = new Map<string, Handler>();
  emitted: { event: string; payload: unknown; ack?: (...args: unknown[]) => void }[] = [];
  /** Answers acked client events; return undefined to leave the ack pending. */
  respond: (event: string, payload: unknown) => unknown = () => undefined;

  constructor(auth: unknown) {
    this.auth = auth;
  }
  on(event: string, handler: Handler) {
    this.handlers.set(event, handler);
    return this;
  }
  emit(event: string, payload: unknown, ack?: (...args: unknown[]) => void) {
    this.emitted.push({ event, payload, ack });
    const response = this.respond(event, payload);
    if (ack && response !== undefined) ack(response);
    return this;
  }
  timeout() {
    return {
      emit: (event: string, payload: unknown, ack: (...args: unknown[]) => void) => {
        this.emitted.push({ event, payload });
        ack(null, Date.now() + 10_000);
      },
    };
  }
  removeAllListeners() {
    this.handlers.clear();
  }
  disconnect() {
    this.connected = false;
  }
  fire(event: string, ...args: unknown[]) {
    (this.handlers.get(event) as ((...a: unknown[]) => void) | undefined)?.(...args);
  }
  serverConnect() {
    this.connected = true;
    this.fire('connect');
  }
  eventsNamed(name: string) {
    return this.emitted.filter((entry) => entry.event === name);
  }
}

const sockets: FakeSocket[] = [];
vi.mock('../lib/socket', () => ({
  createGameSocket: (auth: unknown) => {
    const socket = new FakeSocket(auth);
    sockets.push(socket);
    return socket;
  },
}));

function lastSocket(): FakeSocket {
  const socket = sockets.at(-1);
  if (!socket) throw new Error('no socket created');
  return socket;
}

function renderApp(route: string) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <App />
    </MemoryRouter>,
  );
}

describe('App + GameProvider', () => {
  beforeEach(() => {
    sockets.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('ok')),
    );
  });

  it('asks an invited visitor for a name, then joins the room from the link', async () => {
    renderApp('/s/abcd23');
    expect(screen.getByText('¡Te invitaron a jugar!')).toBeTruthy();
    expect(sockets).toHaveLength(0);

    fireEvent.change(screen.getByTestId('name-input'), { target: { value: 'Andrea' } });
    fireEvent.click(screen.getByTestId('name-submit'));

    const stored = JSON.parse(localStorage.getItem(IDENTITY_STORAGE_KEY) ?? '{}');
    expect(stored.name).toBe('Andrea');
    const socket = lastSocket();
    expect(socket.auth).toEqual({ playerId: stored.playerId, name: 'Andrea' });

    const view = makeView({ you: 'player-me' });
    socket.respond = (event) => (event === 'room:join' ? { ok: true, data: view } : undefined);
    await act(async () => {
      socket.serverConnect();
    });

    expect(socket.eventsNamed('room:join')[0]?.payload).toEqual({
      code: 'abcd23',
      name: 'Andrea',
    });
    expect(socket.eventsNamed('time:ping')).toHaveLength(5);
    expect(screen.getByTestId('phase').dataset.phase).toBe('WAITING_PLAYERS');

    // Server pushes a new state.
    await act(async () => {
      socket.fire('room:state', {
        ...view,
        phase: 'PICKING',
        picking: { yourPick: null, opponentPicked: false },
      });
    });
    expect(screen.getByTestId('phase').dataset.phase).toBe('PICKING');

    // Reconnect: the seat is re-attached by re-emitting room:join.
    await act(async () => {
      socket.fire('disconnect', 'transport close');
    });
    expect(screen.getByTestId('self-reconnecting')).toBeTruthy();
    await act(async () => {
      socket.serverConnect();
    });
    expect(socket.eventsNamed('room:join')).toHaveLength(2);
    expect(screen.queryByTestId('self-reconnecting')).toBeNull();
  });

  it('shows the room-full screen', async () => {
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify({ playerId: 'p1', name: 'Alan' }));
    renderApp('/s/fu22rm');
    const socket = lastSocket();
    socket.respond = (event) =>
      event === 'room:join' ? { ok: false, error: { code: 'ROOM_FULL' } } : undefined;
    await act(async () => {
      socket.serverConnect();
    });
    expect(screen.getByTestId('room-full')).toBeTruthy();
    expect(screen.getByTestId('create-my-room').textContent).toBe('Crear mi sala');
  });

  it('joins with a typed code from home', async () => {
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify({ playerId: 'p1', name: 'Alan' }));
    renderApp('/');
    const socket = lastSocket();
    const view = makeView({ code: 'k7m2qx' });
    socket.respond = (event) => (event === 'room:join' ? { ok: true, data: view } : undefined);
    await act(async () => {
      socket.serverConnect();
    });
    fireEvent.change(screen.getByTestId('join-code-input'), { target: { value: 'k7m-2qx ' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('join-code-submit'));
    });
    expect(socket.eventsNamed('room:join')[0]?.payload).toEqual({ code: 'k7m2qx', name: 'Alan' });
    expect(screen.getByTestId('phase').dataset.phase).toBe('WAITING_PLAYERS');
    expect(screen.getByTestId('room-code').textContent).toBe('K7M2QX');
  });

  it('stops loading and explains when wrong codes are rate limited', async () => {
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify({ playerId: 'p1', name: 'Alan' }));
    renderApp('/s/k7m2qx');
    const socket = lastSocket();
    socket.respond = (event) =>
      event === 'room:join' ? { ok: false, error: { code: 'RATE_LIMITED' } } : undefined;
    await act(async () => {
      socket.serverConnect();
    });
    expect(screen.getByTestId('room-not-found')).toBeTruthy();
    expect(screen.getByTestId('toast').textContent).toContain('Más despacio');
  });

  it('shows "room not found" at once for an old 8-character link, without joining', async () => {
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify({ playerId: 'p1', name: 'Alan' }));
    renderApp('/s/abcdefgh');
    const socket = lastSocket();
    await act(async () => {
      socket.serverConnect();
    });
    expect(screen.getByTestId('room-not-found')).toBeTruthy();
    expect(socket.eventsNamed('room:join')).toHaveLength(0);
  });

  it('stops loading when the server rejects the code as malformed', async () => {
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify({ playerId: 'p1', name: 'Alan' }));
    renderApp('/s/k7m2qx');
    const socket = lastSocket();
    socket.respond = (event) =>
      event === 'room:join' ? { ok: false, error: { code: 'INVALID_PAYLOAD' } } : undefined;
    await act(async () => {
      socket.serverConnect();
    });
    expect(screen.getByTestId('room-not-found')).toBeTruthy();
  });

  it('shows toasts for cancelled rounds and errors', async () => {
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify({ playerId: 'p1', name: 'Alan' }));
    renderApp('/');
    const socket = lastSocket();
    await act(async () => {
      socket.serverConnect();
      socket.fire('round:cancelled', { reason: 'PLAYER_DISCONNECTED' });
      socket.fire('room:error', { code: 'RATE_LIMITED' });
    });
    const toasts = screen.getAllByTestId('toast').map((toast) => toast.textContent);
    expect(toasts[0]).toContain('Se canceló la ronda');
    expect(toasts[1]).toContain('Más despacio');
  });

  it('creates a room from home and renames inside it', async () => {
    localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify({ playerId: 'p1', name: 'Alan' }));
    renderApp('/');
    const socket = lastSocket();
    const view = makeView({
      code: 'n3wrm2',
      you: 'p1',
      players: [
        { playerId: 'p1', name: 'Alan', bot: false, connected: true, reconnectDeadline: null },
      ],
    });
    socket.respond = (event) =>
      event === 'room:create' || event === 'room:join' ? { ok: true, data: view } : undefined;
    await act(async () => {
      socket.serverConnect();
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('create-room'));
    });
    expect(socket.eventsNamed('room:create')).toHaveLength(1);
    // The room settings from the create form go to the server; vsBot only when asked.
    expect(socket.eventsNamed('room:create')[0]?.payload).toEqual({
      name: 'Alan',
      mode: 'normal',
      rounds: 5,
      writeSeconds: 3,
    });
    expect(socket.eventsNamed('room:leave')).toHaveLength(0);
    expect(screen.getByTestId('room-link').textContent).toContain('/s/n3wrm2');

    fireEvent.click(screen.getByTestId('rename-button'));
    fireEvent.change(screen.getAllByTestId('name-input')[0]!, { target: { value: 'Alancito' } });
    fireEvent.click(screen.getByTestId('name-submit'));
    expect(socket.eventsNamed('player:rename')[0]?.payload).toEqual({ name: 'Alancito' });
    expect(socket.auth).toEqual({ playerId: 'p1', name: 'Alancito' });
    expect(screen.getByTestId('player-name').textContent).toBe('Alancito');
  });
});
