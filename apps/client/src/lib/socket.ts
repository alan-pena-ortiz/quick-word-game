import type { ClientToServerEvents, HandshakeAuth, ServerToClientEvents } from '@qwg/shared';
import { io, type Socket } from 'socket.io-client';
import { SERVER_URL } from './config';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function createGameSocket(auth: HandshakeAuth, url: string = SERVER_URL): GameSocket {
  return io(url, {
    auth,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
    // Render's free tier can take up to a minute to wake up.
    timeout: 60_000,
  });
}
