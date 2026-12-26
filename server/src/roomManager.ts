import crypto from 'node:crypto';
import {
  applyAction,
  CHAT_COOLDOWN_MS,
  CHIBI_CHARACTERS,
  createInitialGameState,
  eliminatePlayer,
  EMOTES,
  GameRuleError,
  handleTurnTimeout,
  MAX_CHAT_LENGTH,
  MAX_NICKNAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PENALTY_ANIMATION_DELAY_MS,
  PENALTY_REVEAL_DELAY_MS,
  PENALTY_TIMEOUT_MS,
  QUICK_CHAT_PRESETS,
  RECONNECT_TIMEOUT_MS,
  ROOM_CODE_LENGTH,
  ROUND_END_DELAY_MS,
  sanitizeStateForPlayer,
  startMatch,
  startNextRound,
  TABLE_REVEAL_DELAY_MS,
  TURN_TIMEOUT_MS,
  type Card,
  type ChatBroadcast,
  type EmoteBroadcast,
  type GameAction,
  type GameEventNotification,
  type GameState,
  type JoinRoomResult,
  type Rng,
  type RoomMemberView,
  type RoomStatePayload
} from '@xidach/shared';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type RoomErrorCode =
  | 'INVALID_NAME'
  | 'INVALID_ROOM_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_ALREADY_STARTED'
  | 'NOT_IN_ROOM'
  | 'ALREADY_IN_ROOM'
  | 'NOT_HOST'
  | 'INVALID_CHARACTER'
  | 'INVALID_EMOTE'
  | 'INVALID_CHAT'
  | 'CHAT_COOLDOWN'
  | 'INVALID_SESSION'
  | 'INVALID_PHASE'
  | 'NOT_ENOUGH_PLAYERS';

export class RoomError extends Error {
  readonly code: RoomErrorCode;

  constructor(code: RoomErrorCode, message: string) {
    super(message);
    this.name = 'RoomError';
    this.code = code;
  }
}

interface InternalMember {
  id: string;
  name: string;
  characterId: string;
  seatIndex: number;
  sessionToken: string;
  socketId: string | null;
  connected: boolean;
  disconnectDeadlineAt: number | null;
  disconnectTimer: NodeJS.Timeout | null;
  lastSocialSentAt: number;
}

interface InternalRoom {
  roomCode: string;
  hostId: string;
  members: InternalMember[];
  gameState: GameState | null;
  tableRevealUntil: number | null;
  penaltyRevealUntil: number | null;
  turnDeadlineAt: number | null;
  nextRoundAt: number | null;
  turnTimer: NodeJS.Timeout | null;
  nextRoundTimer: NodeJS.Timeout | null;
  timerKey: string | null;
}

export interface RoomManagerOptions {
  readonly turnTimeoutMs?: number;
  readonly tableRevealDelayMs?: number;
  readonly penaltyRevealDelayMs?: number;
  readonly penaltyAnimationDelayMs?: number;
  readonly penaltyTimeoutMs?: number;
  readonly reconnectTimeoutMs?: number;
  readonly roundEndDelayMs?: number;
  readonly chatCooldownMs?: number;
  readonly rng?: Rng;
  readonly now?: () => number;
  readonly onRoomStateChanged?: (roomCode: string) => void;
  readonly onGameEvent?: (roomCode: string, event: GameEventNotification) => void;
}

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly socketToMember = new Map<string, { roomCode: string; playerId: string }>();

  private readonly turnTimeoutMs: number;
  private readonly tableRevealDelayMs: number;
  private readonly penaltyRevealDelayMs: number;
  private readonly penaltyAnimationDelayMs: number;
  private readonly penaltyTimeoutMs: number;
  private readonly reconnectTimeoutMs: number;
  private readonly roundEndDelayMs: number;
  private readonly chatCooldownMs: number;
  private readonly rng: Rng;
  private readonly now: () => number;
  private readonly onRoomStateChanged?: (roomCode: string) => void;
  private readonly onGameEvent?: (roomCode: string, event: GameEventNotification) => void;

  constructor(options: RoomManagerOptions = {}) {
    this.turnTimeoutMs = options.turnTimeoutMs ?? TURN_TIMEOUT_MS;
    this.tableRevealDelayMs = options.tableRevealDelayMs ?? TABLE_REVEAL_DELAY_MS;
    this.penaltyRevealDelayMs = options.penaltyRevealDelayMs ?? PENALTY_REVEAL_DELAY_MS;
    this.penaltyAnimationDelayMs = options.penaltyAnimationDelayMs ?? PENALTY_ANIMATION_DELAY_MS;
    this.penaltyTimeoutMs = options.penaltyTimeoutMs ?? PENALTY_TIMEOUT_MS;
    this.reconnectTimeoutMs = options.reconnectTimeoutMs ?? RECONNECT_TIMEOUT_MS;
    this.roundEndDelayMs = options.roundEndDelayMs ?? ROUND_END_DELAY_MS;
    this.chatCooldownMs = options.chatCooldownMs ?? CHAT_COOLDOWN_MS;
    this.rng = options.rng ?? Math.random;
    this.now = options.now ?? (() => Date.now());
    this.onRoomStateChanged = options.onRoomStateChanged;
    this.onGameEvent = options.onGameEvent;
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  getMemberBySocket(socketId: string): { roomCode: string; playerId: string } | null {
    return this.socketToMember.get(socketId) ?? null;
  }

  getConnectedSocketsInRoom(roomCode: string): Array<{ socketId: string; playerId: string }> {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      return [];
    }
    const list: Array<{ socketId: string; playerId: string }> = [];
    for (const member of room.members) {
      if (member.connected && member.socketId) {
        list.push({ socketId: member.socketId, playerId: member.id });
      }
    }
    return list;
  }

  getRoomStateForPlayer(roomCode: string, playerId: string): RoomStatePayload {
    const room = this.requireRoom(roomCode);
    const members: RoomMemberView[] = room.members
      .slice()
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .map((m) => ({
        id: m.id,
        name: m.name,
        characterId: m.characterId,
        seatIndex: m.seatIndex,
        isHost: m.id === room.hostId,
        connected: m.connected,
        disconnectDeadlineAt: m.disconnectDeadlineAt
      }));

    const status =
      room.gameState !== null && room.gameState.phase !== 'LOBBY' ? 'IN_GAME' : 'LOBBY';

    return {
      roomCode: room.roomCode,
      status,
      hostId: room.hostId,
      selfId: playerId,
      members,
      game: room.gameState ? sanitizeStateForPlayer(room.gameState, playerId) : null,
      tableRevealUntil: room.tableRevealUntil,
      penaltyRevealUntil: room.penaltyRevealUntil,
      turnDeadlineAt: room.turnDeadlineAt,
      nextRoundAt: room.nextRoundAt,
      serverNow: this.now()
    };
  }

  createRoom(socketId: string, rawName: string, requestedCharacterId?: string): JoinRoomResult {
    if (this.socketToMember.has(socketId)) {
      throw new RoomError('ALREADY_IN_ROOM', 'Bạn đang ở trong một phòng khác.');
    }

    const name = this.validateNickname(rawName);
    const characterId = this.pickCharacterId(requestedCharacterId, []);
    const roomCode = this.generateRoomCode();
    const playerId = crypto.randomUUID();
    const sessionToken = crypto.randomBytes(24).toString('hex');

    const member: InternalMember = {
      id: playerId,
      name,
      characterId,
      seatIndex: 0,
      sessionToken,
      socketId,
      connected: true,
      disconnectDeadlineAt: null,
      disconnectTimer: null,
      lastSocialSentAt: 0
    };

    const room: InternalRoom = {
      roomCode,
      hostId: playerId,
      members: [member],
      gameState: null,
      tableRevealUntil: null,
      penaltyRevealUntil: null,
      turnDeadlineAt: null,
      nextRoundAt: null,
      turnTimer: null,
      nextRoundTimer: null,
      timerKey: null
    };

    this.rooms.set(roomCode, room);
    this.socketToMember.set(socketId, { roomCode, playerId });
    this.onRoomStateChanged?.(roomCode);

    return {
      roomCode,
      playerId,
      sessionToken,
      state: this.getRoomStateForPlayer(roomCode, playerId)
    };
  }

  joinRoom(
    socketId: string,
    rawRoomCode: string,
    rawName: string,
    requestedCharacterId?: string
  ): JoinRoomResult {
    if (this.socketToMember.has(socketId)) {
      throw new RoomError('ALREADY_IN_ROOM', 'Bạn đang ở trong một phòng khác.');
    }

    const roomCode = this.normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      throw new RoomError('ROOM_NOT_FOUND', `Không tìm thấy phòng ${roomCode}.`);
    }
    if (room.gameState !== null && room.gameState.phase !== 'LOBBY') {
      throw new RoomError('GAME_ALREADY_STARTED', 'Phòng đã bắt đầu trận đấu.');
    }
    if (room.members.length >= MAX_PLAYERS) {
      throw new RoomError('ROOM_FULL', `Phòng đã đủ tối đa ${MAX_PLAYERS} người.`);
    }

    const name = this.validateNickname(rawName);
    const usedChars = room.members.map((m) => m.characterId);
    const characterId = this.pickCharacterId(requestedCharacterId, usedChars);
    const playerId = crypto.randomUUID();
    const sessionToken = crypto.randomBytes(24).toString('hex');

    const member: InternalMember = {
      id: playerId,
      name,
      characterId,
      seatIndex: room.members.length,
      sessionToken,
      socketId,
      connected: true,
      disconnectDeadlineAt: null,
      disconnectTimer: null,
      lastSocialSentAt: 0
    };

    room.members.push(member);
    this.socketToMember.set(socketId, { roomCode, playerId });
    this.onRoomStateChanged?.(roomCode);

    return {
      roomCode,
      playerId,
      sessionToken,
      state: this.getRoomStateForPlayer(roomCode, playerId)
    };
  }

  reconnect(
    socketId: string,
    rawRoomCode: string,
    playerId: string,
    sessionToken: string
  ): JoinRoomResult {
    const existing = this.socketToMember.get(socketId);
    if (existing && (existing.playerId !== playerId || existing.roomCode !== rawRoomCode.toUpperCase())) {
      throw new RoomError('ALREADY_IN_ROOM', 'Kết nối này đang gắn với một phòng khác.');
    }

    const roomCode = this.normalizeRoomCode(rawRoomCode);
    const room = this.rooms.get(roomCode);
    if (!room) {
      throw new RoomError('ROOM_NOT_FOUND', 'Phòng không còn tồn tại hoặc đã đóng.');
    }

    const member = room.members.find((m) => m.id === playerId);
    if (!member || member.sessionToken !== sessionToken) {
      throw new RoomError('INVALID_SESSION', 'Phiên kết nối lại không hợp lệ hoặc đã hết hạn.');
    }

    if (member.socketId && member.socketId !== socketId) {
      this.socketToMember.delete(member.socketId);
    }
    if (member.disconnectTimer) {
      clearTimeout(member.disconnectTimer);
      member.disconnectTimer = null;
    }

    member.socketId = socketId;
    member.connected = true;
    member.disconnectDeadlineAt = null;
    this.socketToMember.set(socketId, { roomCode, playerId });

    this.onGameEvent?.(roomCode, {
      type: 'PLAYER_RECONNECTED',
      playerId
    });
    this.onRoomStateChanged?.(roomCode);

    return {
      roomCode,
      playerId,
      sessionToken: member.sessionToken,
      state: this.getRoomStateForPlayer(roomCode, playerId)
    };
  }

  selectCharacter(socketId: string, characterId: string): void {
    const { room, member } = this.requireSocketRoom(socketId);
    if (room.gameState !== null && room.gameState.phase !== 'LOBBY') {
      throw new RoomError('INVALID_PHASE', 'Chỉ có thể đổi nhân vật khi ở sảnh chờ.');
    }
    const valid = CHIBI_CHARACTERS.some((c) => c.id === characterId);
    if (!valid) {
      throw new RoomError('INVALID_CHARACTER', 'Nhân vật không hợp lệ.');
    }
    member.characterId = characterId;
    this.onRoomStateChanged?.(room.roomCode);
  }

  startMatch(
    socketId: string,
    options?: { deck?: readonly Card[]; initialDealerSeatIndex?: number }
  ): void {
    const { room, member } = this.requireSocketRoom(socketId);
    if (member.id !== room.hostId) {
      throw new RoomError('NOT_HOST', 'Chỉ chủ phòng mới được bắt đầu trận.');
    }
    if (room.gameState !== null && room.gameState.phase !== 'LOBBY') {
      throw new RoomError('INVALID_PHASE', 'Trận đấu đã bắt đầu.');
    }
    if (room.members.length < MIN_PLAYERS) {
      throw new RoomError(
        'NOT_ENOUGH_PLAYERS',
        `Cần ít nhất ${MIN_PLAYERS} người để bắt đầu.`
      );
    }

    const orderedMembers = room.members.slice().sort((a, b) => a.seatIndex - b.seatIndex);
    const initial = createInitialGameState(
      orderedMembers.map((m) => ({
        id: m.id,
        name: m.name,
        characterId: m.characterId
      })),
      this.rng
    );

    room.gameState = startMatch(initial, this.rng, options);
    this.syncPhaseTimer(room);

    if (room.gameState.dealerId) {
      this.onGameEvent?.(room.roomCode, {
        type: 'ROUND_STARTED',
        roundNumber: room.gameState.roundNumber,
        dealerId: room.gameState.dealerId
      });
    }
    this.emitPostDealPairEvents(room, 0);
    this.onRoomStateChanged?.(room.roomCode);
  }

  applyPlayerAction(socketId: string, action: GameAction): void {
    const { room, member } = this.requireSocketRoom(socketId);
    if (!room.gameState) {
      throw new RoomError('INVALID_PHASE', 'Trận đấu chưa bắt đầu.');
    }

    const prev = room.gameState;
    const next = applyAction(prev, member.id, action);
    room.gameState = next;

    this.onGameEvent?.(room.roomCode, {
      type: 'PLAYER_ACTION',
      playerId: member.id,
      actionType: action.type,
      targetPlayerId:
        action.type === 'CHECK_PLAYER' ||
        action.type === 'RAISE_STAKES' ||
        action.type === 'FOLD_PLAYER'
          ? action.targetPlayerId
          : undefined
    });

    if (action.type === 'FOLD_PLAYER') {
      const targetPlayer = prev.players.find((p) => p.id === action.targetPlayerId);
      if (targetPlayer) {
        this.onGameEvent?.(room.roomCode, {
          type: 'DEALER_FOLDED',
          dealerId: member.id,
          targetPlayerId: action.targetPlayerId,
          avoidedStakes: targetPlayer.stakes
        });
      }
    }

    if (action.type === 'RAISE_STAKES') {
      const targetId =
        next.phase === 'DEALER_TURN' && action.targetPlayerId
          ? action.targetPlayerId
          : member.id;
      const targetPlayer = next.players.find((p) => p.id === targetId);
      if (targetPlayer) {
        this.onGameEvent?.(room.roomCode, {
          type: 'STAKES_RAISED',
          byPlayerId: member.id,
          targetPlayerId: targetId,
          stakes: targetPlayer.stakes
        });
      }
    }

    this.emitDiffEvents(room.roomCode, prev, next);
    this.syncPhaseTimer(room);
    this.onRoomStateChanged?.(room.roomCode);
  }

  advanceNextRound(socketId: string, options?: { deck?: readonly Card[] }): void {
    const { room, member } = this.requireSocketRoom(socketId);
    if (member.id !== room.hostId) {
      throw new RoomError('NOT_HOST', 'Chỉ chủ phòng mới được sang ván tiếp theo.');
    }
    if (!room.gameState || room.gameState.phase !== 'ROUND_END') {
      throw new RoomError('INVALID_PHASE', 'Ván hiện tại chưa kết thúc.');
    }

    this.startRoomNextRound(room, options);
  }

  rematch(
    socketId: string,
    options?: { deck?: readonly Card[]; initialDealerSeatIndex?: number }
  ): void {
    const { room, member } = this.requireSocketRoom(socketId);
    if (member.id !== room.hostId) {
      throw new RoomError('NOT_HOST', 'Chỉ chủ phòng mới được bắt đầu trận mới.');
    }
    if (!room.gameState || room.gameState.phase !== 'MATCH_END') {
      throw new RoomError('INVALID_PHASE', 'Trận hiện tại chưa kết thúc.');
    }

    // Remove disconnected members before starting a fresh match.
    this.pruneDisconnectedMembers(room);
    if (room.members.length < MIN_PLAYERS) {
      throw new RoomError(
        'NOT_ENOUGH_PLAYERS',
        `Cần ít nhất ${MIN_PLAYERS} người còn trong phòng để chơi trận mới.`
      );
    }

    room.members
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .forEach((m, idx) => {
        m.seatIndex = idx;
      });

    const initial = createInitialGameState(
      room.members.map((m) => ({
        id: m.id,
        name: m.name,
        characterId: m.characterId
      })),
      this.rng
    );

    room.gameState = startMatch(initial, this.rng, options);
    this.syncPhaseTimer(room);

    if (room.gameState.dealerId) {
      this.onGameEvent?.(room.roomCode, {
        type: 'ROUND_STARTED',
        roundNumber: room.gameState.roundNumber,
        dealerId: room.gameState.dealerId
      });
    }
    this.emitPostDealPairEvents(room, 0);
    this.onRoomStateChanged?.(room.roomCode);
  }

  returnToLobby(socketId: string): void {
    const { room, member } = this.requireSocketRoom(socketId);
    if (member.id !== room.hostId) {
      throw new RoomError('NOT_HOST', 'Chỉ chủ phòng mới được quay về sảnh.');
    }
    if (!room.gameState || room.gameState.phase !== 'MATCH_END') {
      throw new RoomError('INVALID_PHASE', 'Chỉ quay về sảnh sau khi trận kết thúc.');
    }

    this.clearRoomTimers(room);
    this.pruneDisconnectedMembers(room);
    room.members
      .sort((a, b) => a.seatIndex - b.seatIndex)
      .forEach((m, idx) => {
        m.seatIndex = idx;
      });
    room.gameState = null;
    this.ensureValidHost(room);
    this.onRoomStateChanged?.(room.roomCode);
  }

  leaveRoom(socketId: string): void {
    const mapping = this.socketToMember.get(socketId);
    if (!mapping) {
      return;
    }
    this.socketToMember.delete(socketId);

    const room = this.rooms.get(mapping.roomCode);
    if (!room) {
      return;
    }
    const member = room.members.find((m) => m.id === mapping.playerId);
    if (!member) {
      return;
    }
    if (member.disconnectTimer) {
      clearTimeout(member.disconnectTimer);
      member.disconnectTimer = null;
    }
    member.connected = false;
    member.socketId = null;

    this.finalizePlayerRemoval(room, member.id, false);
  }

  handleDisconnect(socketId: string): void {
    const mapping = this.socketToMember.get(socketId);
    if (!mapping) {
      return;
    }
    this.socketToMember.delete(socketId);

    const room = this.rooms.get(mapping.roomCode);
    if (!room) {
      return;
    }
    const member = room.members.find((m) => m.id === mapping.playerId);
    if (!member || member.socketId !== socketId) {
      return;
    }

    const deadlineAt = this.now() + this.reconnectTimeoutMs;
    member.connected = false;
    member.socketId = null;
    member.disconnectDeadlineAt = deadlineAt;

    if (member.disconnectTimer) {
      clearTimeout(member.disconnectTimer);
    }
    member.disconnectTimer = setTimeout(() => {
      member.disconnectTimer = null;
      this.finalizePlayerRemoval(room, member.id, true);
    }, this.reconnectTimeoutMs);

    this.onGameEvent?.(room.roomCode, {
      type: 'PLAYER_DISCONNECTED',
      playerId: member.id,
      reconnectDeadlineAt: deadlineAt
    });
    this.onRoomStateChanged?.(room.roomCode);
  }

  sendEmote(socketId: string, emoteId: string): EmoteBroadcast {
    const { room, member } = this.requireSocketRoom(socketId);
    const valid = EMOTES.some((e) => e.id === emoteId);
    if (!valid) {
      throw new RoomError('INVALID_EMOTE', 'Biểu cảm không hợp lệ.');
    }
    const now = this.now();
    if (member.lastSocialSentAt > 0 && now - member.lastSocialSentAt < this.chatCooldownMs) {
      throw new RoomError('CHAT_COOLDOWN', 'Bạn thao tác hơi nhanh, chờ chút nhé.');
    }
    member.lastSocialSentAt = now;

    return {
      roomCode: room.roomCode,
      playerId: member.id,
      emoteId,
      sentAt: now
    };
  }

  sendChat(
    socketId: string,
    payload: { presetId?: string; message?: string }
  ): ChatBroadcast {
    const { room, member } = this.requireSocketRoom(socketId);
    const now = this.now();
    if (member.lastSocialSentAt > 0 && now - member.lastSocialSentAt < this.chatCooldownMs) {
      throw new RoomError('CHAT_COOLDOWN', 'Bạn gửi tin hơi nhanh, chờ chút nhé.');
    }

    let message = '';
    let presetId: string | null = null;

    if (payload.presetId) {
      const preset = QUICK_CHAT_PRESETS.find((p) => p.id === payload.presetId);
      if (!preset) {
        throw new RoomError('INVALID_CHAT', 'Câu chat nhanh không hợp lệ.');
      }
      message = preset.text;
      presetId = preset.id;
    } else if (typeof payload.message === 'string') {
      const trimmed = payload.message.trim();
      if (trimmed.length === 0 || trimmed.length > MAX_CHAT_LENGTH) {
        throw new RoomError(
          'INVALID_CHAT',
          `Tin nhắn phải từ 1 đến ${MAX_CHAT_LENGTH} ký tự.`
        );
      }
      message = trimmed;
    } else {
      throw new RoomError('INVALID_CHAT', 'Nội dung chat trống.');
    }

    member.lastSocialSentAt = now;
    return {
      roomCode: room.roomCode,
      playerId: member.id,
      playerName: member.name,
      message,
      presetId,
      sentAt: now
    };
  }

  dispose(): void {
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
      for (const member of room.members) {
        if (member.disconnectTimer) {
          clearTimeout(member.disconnectTimer);
          member.disconnectTimer = null;
        }
      }
    }
    this.rooms.clear();
    this.socketToMember.clear();
  }

  private finalizePlayerRemoval(
    room: InternalRoom,
    playerId: string,
    byDisconnectTimeout: boolean
  ): void {
    if (!this.rooms.has(room.roomCode)) {
      return;
    }

    const memberIndex = room.members.findIndex((m) => m.id === playerId);
    if (memberIndex === -1) {
      return;
    }

    const game = room.gameState;
    if (!game || game.phase === 'LOBBY' || game.phase === 'MATCH_END') {
      const [removed] = room.members.splice(memberIndex, 1);
      if (removed?.disconnectTimer) {
        clearTimeout(removed.disconnectTimer);
        removed.disconnectTimer = null;
      }
      if (room.members.length === 0) {
        this.destroyRoom(room);
        return;
      }
      if (!game || game.phase === 'LOBBY') {
        room.members
          .sort((a, b) => a.seatIndex - b.seatIndex)
          .forEach((m, idx) => {
            m.seatIndex = idx;
          });
      }
      this.ensureValidHost(room);
      this.onRoomStateChanged?.(room.roomCode);
      return;
    }

    // Active game: keep member slot in history, mark eliminated.
    const member = room.members[memberIndex]!;
    member.disconnectDeadlineAt = null;
    if (member.disconnectTimer) {
      clearTimeout(member.disconnectTimer);
      member.disconnectTimer = null;
    }

    const prev = room.gameState!;
    try {
      const next = eliminatePlayer(prev, playerId);
      room.gameState = next;
      if (byDisconnectTimeout) {
        this.onGameEvent?.(room.roomCode, {
          type: 'PLAYER_ELIMINATED_DISCONNECT',
          playerId
        });
      }
      this.emitDiffEvents(room.roomCode, prev, next);
      this.syncPhaseTimer(room);
    } catch (error) {
      if (!(error instanceof GameRuleError)) {
        throw error;
      }
    }

    const anyConnected = room.members.some((m) => m.connected);
    const anyPendingReconnect = room.members.some((m) => m.disconnectTimer !== null);
    if (!anyConnected && !anyPendingReconnect) {
      this.destroyRoom(room);
      return;
    }

    this.ensureValidHost(room);
    this.onRoomStateChanged?.(room.roomCode);
  }

  private startRoomNextRound(room: InternalRoom, options?: { deck?: readonly Card[] }): void {
    const game = room.gameState;
    if (!game || game.phase !== 'ROUND_END') {
      return;
    }

    room.gameState = startNextRound(game, this.rng, options);
    this.syncPhaseTimer(room);

    if (room.gameState.phase === 'MATCH_END') {
      this.onGameEvent?.(room.roomCode, {
        type: 'MATCH_ENDED',
        winnerId: room.gameState.winnerId
      });
    } else if (room.gameState.dealerId) {
      this.onGameEvent?.(room.roomCode, {
        type: 'ROUND_STARTED',
        roundNumber: room.gameState.roundNumber,
        dealerId: room.gameState.dealerId
      });
      this.emitPostDealPairEvents(room, 0);
    }
    this.onRoomStateChanged?.(room.roomCode);
  }

  private syncPhaseTimer(room: InternalRoom): void {
    const game = room.gameState;
    if (!game || game.phase === 'LOBBY' || game.phase === 'MATCH_END') {
      this.clearRoomTimers(room);
      return;
    }

    const nextKey = `${game.phase}:${game.roundNumber}:${game.currentTurnPlayerId ?? ''}:${game.turnActionCount}`;
    if (room.timerKey === nextKey) {
      return;
    }

    this.clearRoomTimers(room);
    room.timerKey = nextKey;

    if (game.phase === 'PLAYER_TURN' || game.phase === 'DEALER_TURN') {
      room.turnDeadlineAt = this.now() + this.turnTimeoutMs;
      room.turnTimer = setTimeout(() => {
        this.handleRoomTurnTimeout(room.roomCode, nextKey);
      }, this.turnTimeoutMs);
      return;
    }

    if (game.phase === 'PENALTY') {
      const isFirstPenaltyOfRound =
        game.currentPenaltyIndex === 0 && game.roundPenalties.length === 0;
      const now = this.now();
      if (isFirstPenaltyOfRound) {
        const tableDelay = Math.max(0, this.tableRevealDelayMs);
        const boardDelay = Math.max(0, this.penaltyRevealDelayMs);
        room.tableRevealUntil = tableDelay > 0 ? now + tableDelay : null;
        room.penaltyRevealUntil = boardDelay > 0 ? now + tableDelay + boardDelay : null;
        const totalDelay = tableDelay + boardDelay + this.penaltyTimeoutMs;
        room.turnDeadlineAt = now + totalDelay;
        room.turnTimer = setTimeout(() => {
          this.handleRoomTurnTimeout(room.roomCode, nextKey);
        }, totalDelay);
      } else {
        room.tableRevealUntil = null;
        room.penaltyRevealUntil = null;
        const totalDelay = Math.max(0, this.penaltyAnimationDelayMs) + this.penaltyTimeoutMs;
        room.turnDeadlineAt = now + totalDelay;
        room.turnTimer = setTimeout(() => {
          this.handleRoomTurnTimeout(room.roomCode, nextKey);
        }, totalDelay);
      }
      return;
    }

    if (game.phase === 'ROUND_END') {
      const roundNumber = game.roundNumber;
      const now = this.now();
      const noPenaltiesThisRound = game.roundPenalties.length === 0;
      const tableDelay = noPenaltiesThisRound ? Math.max(0, this.tableRevealDelayMs) : 0;
      room.tableRevealUntil = tableDelay > 0 ? now + tableDelay : null;
      const totalDelay = tableDelay + this.roundEndDelayMs;
      room.nextRoundAt = now + totalDelay;
      room.nextRoundTimer = setTimeout(() => {
        const currentRoom = this.rooms.get(room.roomCode);
        if (
          !currentRoom ||
          !currentRoom.gameState ||
          currentRoom.gameState.phase !== 'ROUND_END' ||
          currentRoom.gameState.roundNumber !== roundNumber
        ) {
          return;
        }
        this.startRoomNextRound(currentRoom);
      }, totalDelay);
    }
  }

  private handleRoomTurnTimeout(roomCode: string, expectedKey: string): void {
    const room = this.rooms.get(roomCode);
    if (!room || !room.gameState || room.timerKey !== expectedKey) {
      return;
    }

    const prev = room.gameState;
    const timedOutPlayerId = prev.currentTurnPlayerId;
    const timedOutPhase = prev.phase;
    const next = handleTurnTimeout(prev);
    room.gameState = next;

    if (timedOutPlayerId) {
      this.onGameEvent?.(roomCode, {
        type: 'TURN_TIMEOUT',
        playerId: timedOutPlayerId,
        phase: timedOutPhase
      });
    }
    this.emitDiffEvents(roomCode, prev, next);
    this.syncPhaseTimer(room);
    this.onRoomStateChanged?.(roomCode);
  }

  private emitPostDealPairEvents(room: InternalRoom, fromIndex: number): void {
    if (!room.gameState) {
      return;
    }
    for (let i = fromIndex; i < room.gameState.pairResults.length; i += 1) {
      const result = room.gameState.pairResults[i];
      if (result) {
        this.onGameEvent?.(room.roomCode, {
          type: 'PAIR_SETTLED',
          result
        });
      }
    }
  }

  private emitDiffEvents(roomCode: string, prev: GameState, next: GameState): void {
    for (let i = prev.pairResults.length; i < next.pairResults.length; i += 1) {
      const result = next.pairResults[i];
      if (result) {
        this.onGameEvent?.(roomCode, {
          type: 'PAIR_SETTLED',
          result
        });
      }
    }
    for (let i = prev.roundPenalties.length; i < next.roundPenalties.length; i += 1) {
      const record = next.roundPenalties[i];
      if (record) {
        this.onGameEvent?.(roomCode, {
          type: 'TRIGGER_PULLED',
          record
        });
      }
    }
    if (prev.phase !== 'MATCH_END' && next.phase === 'MATCH_END') {
      this.onGameEvent?.(roomCode, {
        type: 'MATCH_ENDED',
        winnerId: next.winnerId
      });
    }
  }

  private pruneDisconnectedMembers(room: InternalRoom): void {
    room.members = room.members.filter((m) => {
      if (!m.connected) {
        if (m.disconnectTimer) {
          clearTimeout(m.disconnectTimer);
          m.disconnectTimer = null;
        }
        return false;
      }
      return true;
    });
  }

  private ensureValidHost(room: InternalRoom): void {
    const currentHost = room.members.find((m) => m.id === room.hostId);
    if (currentHost && currentHost.connected) {
      return;
    }
    const connected = room.members.find((m) => m.connected);
    if (connected) {
      room.hostId = connected.id;
      return;
    }
    const alive = room.gameState
      ? room.members.find((m) =>
          room.gameState!.players.some((p) => p.id === m.id && p.alive)
        )
      : undefined;
    if (alive) {
      room.hostId = alive.id;
      return;
    }
    if (room.members[0]) {
      room.hostId = room.members[0].id;
    }
  }

  private clearRoomTimers(room: InternalRoom): void {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.nextRoundTimer) {
      clearTimeout(room.nextRoundTimer);
      room.nextRoundTimer = null;
    }
    room.tableRevealUntil = null;
    room.penaltyRevealUntil = null;
    room.turnDeadlineAt = null;
    room.nextRoundAt = null;
    room.timerKey = null;
  }

  private destroyRoom(room: InternalRoom): void {
    this.clearRoomTimers(room);
    for (const member of room.members) {
      if (member.disconnectTimer) {
        clearTimeout(member.disconnectTimer);
        member.disconnectTimer = null;
      }
      if (member.socketId) {
        this.socketToMember.delete(member.socketId);
      }
    }
    this.rooms.delete(room.roomCode);
  }

  private requireRoom(roomCode: string): InternalRoom {
    const room = this.rooms.get(roomCode.toUpperCase());
    if (!room) {
      throw new RoomError('ROOM_NOT_FOUND', `Không tìm thấy phòng ${roomCode}.`);
    }
    return room;
  }

  private requireSocketRoom(socketId: string): { room: InternalRoom; member: InternalMember } {
    const mapping = this.socketToMember.get(socketId);
    if (!mapping) {
      throw new RoomError('NOT_IN_ROOM', 'Bạn chưa tham gia phòng nào.');
    }
    const room = this.rooms.get(mapping.roomCode);
    if (!room) {
      this.socketToMember.delete(socketId);
      throw new RoomError('ROOM_NOT_FOUND', 'Phòng không còn tồn tại.');
    }
    const member = room.members.find((m) => m.id === mapping.playerId);
    if (!member) {
      this.socketToMember.delete(socketId);
      throw new RoomError('NOT_IN_ROOM', 'Không tìm thấy thông tin người chơi trong phòng.');
    }
    return { room, member };
  }

  private validateNickname(raw: string): string {
    if (typeof raw !== 'string') {
      throw new RoomError('INVALID_NAME', 'Vui lòng nhập biệt danh.');
    }
    const trimmed = raw.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_NICKNAME_LENGTH) {
      throw new RoomError(
        'INVALID_NAME',
        `Biệt danh phải từ 1 đến ${MAX_NICKNAME_LENGTH} ký tự.`
      );
    }
    return trimmed;
  }

  private normalizeRoomCode(raw: string): string {
    if (typeof raw !== 'string') {
      throw new RoomError('INVALID_ROOM_CODE', 'Mã phòng không hợp lệ.');
    }
    const code = raw.trim().toUpperCase();
    if (code.length !== ROOM_CODE_LENGTH) {
      throw new RoomError('INVALID_ROOM_CODE', `Mã phòng phải gồm ${ROOM_CODE_LENGTH} ký tự.`);
    }
    return code;
  }

  private pickCharacterId(requestedId: string | undefined, usedIds: readonly string[]): string {
    if (requestedId && CHIBI_CHARACTERS.some((c) => c.id === requestedId)) {
      return requestedId;
    }
    const unused = CHIBI_CHARACTERS.find((c) => !usedIds.includes(c.id));
    return (unused ?? CHIBI_CHARACTERS[0]!).id;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        const idx = Math.floor(this.rng() * ROOM_CODE_ALPHABET.length);
        const char = ROOM_CODE_ALPHABET[Math.max(0, Math.min(ROOM_CODE_ALPHABET.length - 1, idx))]!;
        code += char;
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new RoomError('ROOM_NOT_FOUND', 'Không thể tạo mã phòng mới.');
  }
}
