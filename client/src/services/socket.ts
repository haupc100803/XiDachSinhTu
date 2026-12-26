import { io, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  ClientToServerEvents,
  GameAction,
  JoinRoomResult,
  ServerToClientEvents
} from '@xidach/shared';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface StoredSession {
  readonly roomCode: string;
  readonly playerId: string;
  readonly sessionToken: string;
}

const SESSION_KEY = 'xidach_session_v1';
const NICKNAME_KEY = 'xidach_nickname_v1';
const CHARACTER_KEY = 'xidach_character_v1';

export function saveSession(session: StoredSession): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors (private mode, etc.)
  }
}

export function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.sessionToken === 'string'
    ) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        sessionToken: parsed.sessionToken
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function saveProfile(name: string, characterId: string): void {
  try {
    localStorage.setItem(NICKNAME_KEY, name);
    localStorage.setItem(CHARACTER_KEY, characterId);
  } catch {
    // Ignore
  }
}

export function loadProfile(): { name: string; characterId: string } {
  try {
    return {
      name: localStorage.getItem(NICKNAME_KEY) ?? '',
      characterId: localStorage.getItem(CHARACTER_KEY) ?? 'meo-muop'
    };
  } catch {
    return { name: '', characterId: 'meo-muop' };
  }
}

const SERVER_URL = import.meta.env.VITE_SERVER_URL?.trim() || window.location.origin;

export function createGameSocket(): GameSocket {
  return io(SERVER_URL, {
    transports: ['websocket', 'polling'],
    autoConnect: true
  });
}

function invokeAck<T = void>(
  socket: GameSocket,
  event: string,
  payload?: unknown
): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    const cb = (res: AckResponse<T>) => resolve(res);
    if (payload === undefined) {
      (socket as unknown as { emit: (e: string, f: typeof cb) => void }).emit(event, cb);
    } else {
      (socket as unknown as { emit: (e: string, p: unknown, f: typeof cb) => void }).emit(
        event,
        payload,
        cb
      );
    }
  });
}

export const socketApi = {
  createRoom: (socket: GameSocket, name: string, characterId: string) =>
    invokeAck<JoinRoomResult>(socket, 'room:create', { name, characterId }),

  joinRoom: (socket: GameSocket, roomCode: string, name: string, characterId: string) =>
    invokeAck<JoinRoomResult>(socket, 'room:join', { roomCode, name, characterId }),

  reconnectRoom: (socket: GameSocket, session: StoredSession) =>
    invokeAck<JoinRoomResult>(socket, 'room:reconnect', session),

  leaveRoom: (socket: GameSocket) => invokeAck<void>(socket, 'room:leave'),

  selectCharacter: (socket: GameSocket, characterId: string) =>
    invokeAck<void>(socket, 'room:selectCharacter', { characterId }),

  startMatch: (socket: GameSocket) => invokeAck<void>(socket, 'room:start'),

  nextRound: (socket: GameSocket) => invokeAck<void>(socket, 'room:nextRound'),

  rematch: (socket: GameSocket) => invokeAck<void>(socket, 'room:rematch'),

  returnToLobby: (socket: GameSocket) => invokeAck<void>(socket, 'room:returnToLobby'),

  sendAction: (socket: GameSocket, action: GameAction) =>
    invokeAck<void>(socket, 'game:action', action),

  sendEmote: (socket: GameSocket, emoteId: string) =>
    invokeAck<void>(socket, 'room:emote', { emoteId }),

  sendChat: (socket: GameSocket, payload: { presetId?: string; message?: string }) =>
    invokeAck<void>(socket, 'room:chat', payload)
};
