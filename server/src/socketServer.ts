import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import {
  GameRuleError,
  type AckResponse,
  type ClientToServerEvents,
  type GameEventNotification,
  type ServerToClientEvents
} from '@xidach/shared';
import { RoomError, RoomManager, type RoomManagerOptions } from './roomManager.js';

export interface GameServerOptions extends Omit<RoomManagerOptions, 'onRoomStateChanged' | 'onGameEvent'> {
  readonly clientOrigin?: string | string[];
  readonly staticDir?: string | false;
}

const DEFAULT_CLIENT_DIST = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../client/dist'
);

function toErrorResponse(err: unknown): AckResponse<never> {
  if (err instanceof RoomError || err instanceof GameRuleError) {
    return {
      ok: false,
      code: err.code,
      message: err.message
    };
  }
  console.error('[server] Unexpected error:', err);
  return {
    ok: false,
    code: 'INTERNAL_ERROR',
    message: 'Có lỗi hệ thống xảy ra.'
  };
}

export function createGameServer(options: GameServerOptions = {}) {
  const clientOrigin = options.clientOrigin ?? '*';
  const app = express();
  app.use(cors({ origin: clientOrigin }));
  app.use(express.json());

  const httpServer = http.createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: clientOrigin,
      methods: ['GET', 'POST']
    }
  });

  const broadcastRoomState = (roomCode: string) => {
    const sockets = roomManager.getConnectedSocketsInRoom(roomCode);
    for (const entry of sockets) {
      const state = roomManager.getRoomStateForPlayer(roomCode, entry.playerId);
      io.to(entry.socketId).emit('room:state', state);
    }
  };

  const broadcastGameEvent = (roomCode: string, event: GameEventNotification) => {
    io.to(roomCode).emit('game:event', event);
  };

  const roomManager = new RoomManager({
    ...options,
    onRoomStateChanged: broadcastRoomState,
    onGameEvent: broadcastGameEvent
  });

  const candidateStaticDir =
    options.staticDir === false ? null : (options.staticDir ?? DEFAULT_CLIENT_DIST);
  const indexHtmlPath = candidateStaticDir
    ? path.join(candidateStaticDir, 'index.html')
    : null;
  const staticServed =
    candidateStaticDir !== null && indexHtmlPath !== null && fs.existsSync(indexHtmlPath);

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: roomManager.getRoomCount(),
      uptimeSeconds: Math.floor(process.uptime()),
      staticServed
    });
  });

  if (staticServed && candidateStaticDir && indexHtmlPath) {
    app.use(express.static(candidateStaticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/socket.io') || req.path === '/health') {
        next();
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  io.on('connection', (socket) => {
    socket.on('room:create', (payload, ack) => {
      try {
        const result = roomManager.createRoom(socket.id, payload.name, payload.characterId);
        void socket.join(result.roomCode);
        ack?.({ ok: true, data: result });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:join', (payload, ack) => {
      try {
        const result = roomManager.joinRoom(
          socket.id,
          payload.roomCode,
          payload.name,
          payload.characterId
        );
        void socket.join(result.roomCode);
        ack?.({ ok: true, data: result });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:reconnect', (payload, ack) => {
      try {
        const result = roomManager.reconnect(
          socket.id,
          payload.roomCode,
          payload.playerId,
          payload.sessionToken
        );
        void socket.join(result.roomCode);
        ack?.({ ok: true, data: result });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:leave', (ack) => {
      try {
        const current = roomManager.getMemberBySocket(socket.id);
        roomManager.leaveRoom(socket.id);
        if (current) {
          void socket.leave(current.roomCode);
        }
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:selectCharacter', (payload, ack) => {
      try {
        roomManager.selectCharacter(socket.id, payload.characterId);
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:start', (ack) => {
      try {
        roomManager.startMatch(socket.id);
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:nextRound', (ack) => {
      try {
        roomManager.advanceNextRound(socket.id);
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:rematch', (ack) => {
      try {
        roomManager.rematch(socket.id);
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:returnToLobby', (ack) => {
      try {
        roomManager.returnToLobby(socket.id);
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('game:action', (payload, ack) => {
      try {
        roomManager.applyPlayerAction(socket.id, payload);
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:emote', (payload, ack) => {
      try {
        const broadcast = roomManager.sendEmote(socket.id, payload.emoteId);
        io.to(broadcast.roomCode).emit('room:emote', broadcast);
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('room:chat', (payload, ack) => {
      try {
        const broadcast = roomManager.sendChat(socket.id, payload);
        io.to(broadcast.roomCode).emit('room:chat', broadcast);
        ack?.({ ok: true, data: undefined });
      } catch (err) {
        ack?.(toErrorResponse(err));
      }
    });

    socket.on('disconnect', () => {
      roomManager.handleDisconnect(socket.id);
    });
  });

  const listen = (port = 3001, host = '0.0.0.0'): Promise<number> => {
    return new Promise((resolve, reject) => {
      httpServer.once('error', reject);
      httpServer.listen(port, host, () => {
        httpServer.off('error', reject);
        const addr = httpServer.address();
        if (addr && typeof addr === 'object') {
          resolve(addr.port);
        } else {
          resolve(port);
        }
      });
    });
  };

  const close = async (): Promise<void> => {
    roomManager.dispose();
    await new Promise<void>((resolve) => {
      void io.close(() => {
        resolve();
      });
    });
    if (httpServer.listening) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
  };

  return {
    app,
    httpServer,
    io,
    roomManager,
    staticServed,
    staticDir: staticServed ? candidateStaticDir : null,
    listen,
    close
  };
}
