import { afterEach, describe, expect, it } from 'vitest';
import { io as createClient, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  ChatBroadcast,
  ClientToServerEvents,
  EmoteBroadcast,
  JoinRoomResult,
  RoomStatePayload,
  ServerToClientEvents
} from '@xidach/shared';
import { createGameServer } from '../src/socketServer.js';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function emitAck<T = void>(
  socket: ClientSocket,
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

function waitForEvent<T>(socket: ClientSocket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for event "${event}"`));
    }, timeoutMs);
    (socket as unknown as { once: (e: string, f: (data: T) => void) => void }).once(
      event,
      (data: T) => {
        clearTimeout(timer);
        resolve(data);
      }
    );
  });
}

function waitForState(
  socket: ClientSocket,
  predicate: (state: RoomStatePayload) => boolean,
  timeoutMs = 5000
): Promise<RoomStatePayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('room:state', onState);
      reject(new Error('Timed out waiting for matching room:state'));
    }, timeoutMs);
    const onState = (state: RoomStatePayload) => {
      if (predicate(state)) {
        clearTimeout(timer);
        socket.off('room:state', onState);
        resolve(state);
      }
    };
    socket.on('room:state', onState);
  });
}

async function connectClient(port: number): Promise<ClientSocket> {
  const socket: ClientSocket = createClient(`http://127.0.0.1:${port}`, {
    transports: ['websocket'],
    reconnection: false,
    forceNew: true
  });
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  return socket;
}

describe('realtime Socket.IO integration', () => {
  let server: ReturnType<typeof createGameServer> | null = null;
  let clients: ClientSocket[] = [];

  afterEach(async () => {
    for (const client of clients) {
      client.disconnect();
    }
    clients = [];
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('syncs room state without leaking opponent cards, deck, or bulletPosition', async () => {
    // Deterministic RNG so neither player randomly hits an opening natural (Xi Bang / Xi Dach).
    let rngState = 7;
    const deterministicRng = () => {
      rngState = (rngState * 1664525 + 1013904223) >>> 0;
      return rngState / 0x100000000;
    };
    server = createGameServer({
      turnTimeoutMs: 5000,
      penaltyTimeoutMs: 5000,
      reconnectTimeoutMs: 5000,
      roundEndDelayMs: 5000,
      rng: deterministicRng
    });
    const port = await server.listen(0);

    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const createRes = await emitAck<JoinRoomResult>(c1, 'room:create', {
      name: 'Mèo Mướp',
      characterId: 'meo-muop'
    });
    expect(createRes.ok).toBe(true);
    if (!createRes.ok) return;

    const roomCode = createRes.data.roomCode;
    const p1Id = createRes.data.playerId;

    const joinRes = await emitAck<JoinRoomResult>(c2, 'room:join', {
      roomCode,
      name: 'Cún Vàng',
      characterId: 'cun-vang'
    });
    expect(joinRes.ok).toBe(true);
    if (!joinRes.ok) return;
    const p2Id = joinRes.data.playerId;

    const p1GamePromise = waitForState(c1, (s) => s.status === 'IN_GAME');
    const p2GamePromise = waitForState(c2, (s) => s.status === 'IN_GAME');

    const startRes = await emitAck(c1, 'room:start');
    expect(startRes.ok).toBe(true);

    const [s1, s2] = await Promise.all([p1GamePromise, p2GamePromise]);
    const raw1 = JSON.stringify(s1);
    const raw2 = JSON.stringify(s2);

    expect(raw1).not.toContain('bulletPosition');
    expect(raw2).not.toContain('bulletPosition');
    expect(raw1).not.toContain('"deck":');
    expect(raw2).not.toContain('"deck":');

    // Each player sees own hand, opponent hand is hidden and masked as null
    const p1Self = s1.game!.players.find((p) => p.id === p1Id)!;
    const p1Other = s1.game!.players.find((p) => p.id === p2Id)!;
    expect(p1Other.cardsRevealed).toBe(false);
    expect(p1Self.hand.every((card) => card !== null)).toBe(true);
    expect(p1Other.hand.every((card) => card === null)).toBe(true);

    const p2Self = s2.game!.players.find((p) => p.id === p2Id)!;
    const p2Other = s2.game!.players.find((p) => p.id === p1Id)!;
    expect(p2Other.cardsRevealed).toBe(false);
    expect(p2Self.hand.every((card) => card !== null)).toBe(true);
    expect(p2Other.hand.every((card) => card === null)).toBe(true);
  });

  it('auto-resolves turn timeouts and broadcasts emotes & quick chat', async () => {
    server = createGameServer({
      turnTimeoutMs: 250,
      tableRevealDelayMs: 50,
      penaltyRevealDelayMs: 60,
      penaltyAnimationDelayMs: 60,
      penaltyTimeoutMs: 250,
      reconnectTimeoutMs: 500,
      roundEndDelayMs: 250,
      chatCooldownMs: 200
    });
    const port = await server.listen(0);

    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const created = await emitAck<JoinRoomResult>(c1, 'room:create', { name: 'A' });
    if (!created.ok) throw new Error(created.message);
    const joined = await emitAck<JoinRoomResult>(c2, 'room:join', {
      roomCode: created.data.roomCode,
      name: 'B'
    });
    if (!joined.ok) throw new Error(joined.message);

    // Emote & chat broadcasts
    const emotePromise = waitForEvent<EmoteBroadcast>(c2, 'room:emote');
    await emitAck(c1, 'room:emote', { emoteId: 'cheers' });
    const emote = await emotePromise;
    expect(emote.playerId).toBe(created.data.playerId);
    expect(emote.emoteId).toBe('cheers');

    const chatPromise = waitForEvent<ChatBroadcast>(c1, 'room:chat');
    await emitAck(c2, 'room:chat', { presetId: 'dzô' });
    const chat = await chatPromise;
    expect(chat.message).toBe('Một hai ba dô!');

    // Wait for server timeouts to drive through round 1 automatically
    const roundEndOrNext = waitForState(
      c1,
      (s) => s.game !== null && (s.game.phase === 'ROUND_END' || s.game.roundNumber >= 2 || s.game.phase === 'MATCH_END'),
      6000
    );
    await emitAck(c1, 'room:start');
    const progressed = await roundEndOrNext;
    expect(progressed.game).not.toBeNull();
  });

  it('supports reconnect within grace window and eliminates after grace expiry', async () => {
    server = createGameServer({
      turnTimeoutMs: 10000,
      penaltyTimeoutMs: 10000,
      reconnectTimeoutMs: 450,
      roundEndDelayMs: 5000
    });
    const port = await server.listen(0);

    const c1 = await connectClient(port);
    const c2 = await connectClient(port);
    clients.push(c1, c2);

    const created = await emitAck<JoinRoomResult>(c1, 'room:create', { name: 'Host' });
    if (!created.ok) throw new Error(created.message);
    const joined = await emitAck<JoinRoomResult>(c2, 'room:join', {
      roomCode: created.data.roomCode,
      name: 'Guest'
    });
    if (!joined.ok) throw new Error(joined.message);

    await emitAck(c1, 'room:start');

    // Disconnect c2 and reconnect within 450ms
    const disconnectNotice = waitForState(
      c1,
      (s) => s.members.some((m) => m.id === joined.data.playerId && !m.connected)
    );
    c2.disconnect();
    await disconnectNotice;

    const c2Re = await connectClient(port);
    clients.push(c2Re);
    const reconnectRes = await emitAck<JoinRoomResult>(c2Re, 'room:reconnect', {
      roomCode: created.data.roomCode,
      playerId: joined.data.playerId,
      sessionToken: joined.data.sessionToken
    });
    expect(reconnectRes.ok).toBe(true);
    if (!reconnectRes.ok) return;
    expect(reconnectRes.data.state.status).toBe('IN_GAME');
    expect(
      reconnectRes.data.state.members.find((m) => m.id === joined.data.playerId)?.connected
    ).toBe(true);

    // Now disconnect c1 (host) and let grace period expire -> host transfers & match ends
    const matchEndPromise = waitForState(
      c2Re,
      (s) => s.game?.phase === 'MATCH_END' && s.hostId === joined.data.playerId,
      3000
    );
    c1.disconnect();
    const ended = await matchEndPromise;
    expect(ended.game?.winnerId).toBe(joined.data.playerId);
  });

  it('serves GET /health and bundled client UI for single-link deployment', async () => {
    server = createGameServer();
    const port = await server.listen(0);
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    expect(res.ok).toBe(true);
    const body = (await res.json()) as { ok: boolean; rooms: number; staticServed: boolean };
    expect(body.ok).toBe(true);
    expect(body.rooms).toBe(0);
    expect(body.staticServed).toBe(true);

    const rootRes = await fetch(`http://127.0.0.1:${port}/`);
    expect(rootRes.ok).toBe(true);
    expect(rootRes.headers.get('content-type')).toContain('text/html');
    const rootHtml = await rootRes.text();
    expect(rootHtml).toContain('Xì Dách Sinh Tử');

    const inviteRes = await fetch(`http://127.0.0.1:${port}/?room=ABC123`);
    expect(inviteRes.ok).toBe(true);
    expect(inviteRes.headers.get('content-type')).toContain('text/html');
  });
});
