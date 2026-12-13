import type { CreateRoomPayload, ErrorPayload, Letter, RoomView } from '@qwg/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { syncClock } from '../lib/clock';
import { setIdentityName, type Identity } from '../lib/identity';
import { createGameSocket, type GameSocket } from '../lib/socket';
import { strings } from '../strings';
import {
  GameContext,
  type ConnectionStatus,
  type CreateRoomOptions,
  type GameApi,
  type RoomProblem,
  type Toast,
} from './GameContext';

const CLOCK_SYNC_PINGS = 5;
const PING_TIMEOUT_MS = 3000;

function errorMessage(error: ErrorPayload): string {
  return strings.toasts.errors[error.code] ?? strings.toasts.unknownError;
}

interface GameProviderProps {
  identity: Identity;
  onIdentityChange: (identity: Identity) => void;
  children: ReactNode;
}

/**
 * Owns the Socket.IO connection. State flows one way: the server pushes a full
 * `RoomView` in `room:state` after every change and we just store it; user
 * actions are plain emits. On every (re)connect we resync the clock and re-emit
 * `room:join` for the current room so the server re-attaches our seat.
 */
export function GameProvider({ identity, onIdentityChange, children }: GameProviderProps) {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [clockOffset, setClockOffset] = useState(0);
  const [view, setView] = useState<RoomView | null>(null);
  const [roomProblem, setRoomProblem] = useState<RoomProblem | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const socketRef = useRef<GameSocket | null>(null);
  /** Room the user wants to be in (from the URL); re-joined on every reconnect. */
  const desiredRoomRef = useRef<string | null>(null);
  const viewRef = useRef<RoomView | null>(null);
  const nameRef = useRef(identity.name);
  const toastIdRef = useRef(0);

  const pushToast = useCallback((message: string) => {
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToasts((current) => [...current.slice(-2), { id, message }]);
  }, []);

  const applyView = useCallback((next: RoomView | null) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const emitJoin = useCallback(
    (socket: GameSocket, code: string) => {
      socket.emit('room:join', { code, name: nameRef.current }, (response) => {
        if (desiredRoomRef.current !== code) return;
        if (response.ok) {
          setRoomProblem(null);
          applyView(response.data);
          return;
        }
        const { code: errorCode } = response.error;
        if (errorCode === 'ROOM_FULL' || errorCode === 'ROOM_NOT_FOUND') {
          setRoomProblem(errorCode);
          applyView(null);
        } else if (errorCode === 'INVALID_PAYLOAD') {
          // A malformed code can never match a room.
          setRoomProblem('ROOM_NOT_FOUND');
          applyView(null);
        } else if (errorCode === 'RATE_LIMITED') {
          // Too many wrong codes: say so, and do not leave the page loading forever.
          pushToast(errorMessage(response.error));
          setRoomProblem('ROOM_NOT_FOUND');
          applyView(null);
        } else {
          pushToast(errorMessage(response.error));
        }
      });
    },
    [applyView, pushToast],
  );

  const playerId = identity.playerId;
  useEffect(() => {
    const socket = createGameSocket({ playerId, name: nameRef.current });
    socketRef.current = socket;

    const ping = (clientSentAt: number) =>
      new Promise<number>((resolve, reject) => {
        socket.timeout(PING_TIMEOUT_MS).emit('time:ping', { clientSentAt }, (error, serverNow) => {
          if (error) reject(error);
          else resolve(serverNow);
        });
      });

    socket.on('connect', () => {
      setStatus('connected');
      const code = desiredRoomRef.current;
      if (code) emitJoin(socket, code);
      void syncClock(ping, CLOCK_SYNC_PINGS).then((estimate) => {
        if (estimate) setClockOffset(estimate.offset);
      });
    });
    socket.on('connect_error', (error) => {
      // Handshake rejections: INVALID_AUTH (e.g. a bad stored name) or
      // TOO_MANY_CONNECTIONS (per-IP connection limit).
      if (error.message === 'INVALID_AUTH' || error.message === 'TOO_MANY_CONNECTIONS') {
        pushToast(strings.toasts.errors[error.message]);
      }
    });
    socket.on('disconnect', (reason) => {
      if (reason !== 'io client disconnect') setStatus('reconnecting');
    });
    socket.on('room:state', (next) => {
      if (next.code === desiredRoomRef.current) {
        setRoomProblem(null);
        applyView(next);
      }
    });
    socket.on('room:error', (error) => {
      const inRoom = viewRef.current !== null;
      if (!inRoom && (error.code === 'ROOM_FULL' || error.code === 'ROOM_NOT_FOUND')) {
        setRoomProblem(error.code);
      } else {
        pushToast(errorMessage(error));
      }
    });
    socket.on('round:cancelled', ({ reason }) => {
      pushToast(strings.toasts.cancelled[reason] ?? strings.toasts.unknownError);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [playerId, emitJoin, applyView, pushToast]);

  const joinRoom = useCallback(
    (code: string) => {
      if (desiredRoomRef.current === code && viewRef.current?.code === code) return;
      desiredRoomRef.current = code;
      setRoomProblem(null);
      if (viewRef.current?.code !== code) applyView(null);
      const socket = socketRef.current;
      if (socket?.connected) emitJoin(socket, code);
    },
    [applyView, emitJoin],
  );

  const leaveRoom = useCallback(() => {
    const wasInRoom = desiredRoomRef.current !== null;
    desiredRoomRef.current = null;
    setRoomProblem(null);
    applyView(null);
    if (wasInRoom) socketRef.current?.emit('room:leave', {});
  }, [applyView]);

  const createRoom = useCallback(
    (options: CreateRoomOptions = {}) =>
      new Promise<string | null>((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          resolve(null);
          return;
        }
        if (desiredRoomRef.current) socket.emit('room:leave', {});
        const payload: CreateRoomPayload = { name: nameRef.current, ...options };
        if (!payload.vsBot) delete payload.vsBot;
        socket.emit('room:create', payload, (response) => {
          if (response.ok) {
            desiredRoomRef.current = response.data.code;
            setRoomProblem(null);
            applyView(response.data);
            resolve(response.data.code);
          } else {
            pushToast(errorMessage(response.error));
            resolve(null);
          }
        });
      }),
    [applyView, pushToast],
  );

  const pickLetter = useCallback((letter: Letter) => {
    socketRef.current?.emit('round:pickLetter', { letter });
  }, []);

  const submitAnswer = useCallback((text: string) => {
    socketRef.current?.emit('round:answer', { text });
  }, []);

  const ready = useCallback(() => {
    socketRef.current?.emit('round:ready', {});
  }, []);

  const skip = useCallback(() => {
    socketRef.current?.emit('round:skip', {});
  }, []);

  const rename = useCallback(
    (name: string) => {
      const next = setIdentityName(name);
      nameRef.current = next.name;
      const socket = socketRef.current;
      if (socket) {
        // Future reconnects must use the new name too.
        socket.auth = { playerId: next.playerId, name: next.name };
        if (viewRef.current) socket.emit('player:rename', { name: next.name });
      }
      onIdentityChange(next);
    },
    [onIdentityChange],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const api = useMemo<GameApi>(
    () => ({
      identity,
      status,
      clockOffset,
      view,
      roomProblem,
      toasts,
      createRoom,
      joinRoom,
      leaveRoom,
      pickLetter,
      submitAnswer,
      ready,
      skip,
      rename,
      dismissToast,
    }),
    [
      identity,
      status,
      clockOffset,
      view,
      roomProblem,
      toasts,
      createRoom,
      joinRoom,
      leaveRoom,
      pickLetter,
      submitAnswer,
      ready,
      skip,
      rename,
      dismissToast,
    ],
  );

  return <GameContext.Provider value={api}>{children}</GameContext.Provider>;
}
