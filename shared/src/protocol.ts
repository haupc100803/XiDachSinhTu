import type {
  GameAction,
  PairResult,
  PenaltyRecord,
  RoundPhase,
  SanitizedGameState
} from './types.js';

export type RoomStatus = 'LOBBY' | 'IN_GAME';

export interface RoomMemberView {
  readonly id: string;
  readonly name: string;
  readonly characterId: string;
  readonly seatIndex: number;
  readonly isHost: boolean;
  readonly connected: boolean;
  readonly disconnectDeadlineAt: number | null;
}

export interface RoomStatePayload {
  readonly roomCode: string;
  readonly status: RoomStatus;
  readonly hostId: string;
  readonly selfId: string;
  readonly members: readonly RoomMemberView[];
  readonly game: SanitizedGameState | null;
  readonly tableRevealUntil: number | null;
  readonly penaltyRevealUntil: number | null;
  readonly turnDeadlineAt: number | null;
  readonly nextRoundAt: number | null;
  readonly serverNow: number;
}

export type GameEventNotification =
  | {
      readonly type: 'ROUND_STARTED';
      readonly roundNumber: number;
      readonly dealerId: string;
    }
  | {
      readonly type: 'PLAYER_ACTION';
      readonly playerId: string;
      readonly actionType: GameAction['type'];
      readonly targetPlayerId?: string;
    }
  | {
      readonly type: 'STAKES_RAISED';
      readonly byPlayerId: string;
      readonly targetPlayerId: string;
      readonly stakes: number;
    }
  | {
      readonly type: 'DEALER_FOLDED';
      readonly dealerId: string;
      readonly targetPlayerId: string;
      readonly avoidedStakes: number;
    }
  | {
      readonly type: 'PAIR_SETTLED';
      readonly result: PairResult;
    }
  | {
      readonly type: 'TRIGGER_PULLED';
      readonly record: PenaltyRecord;
    }
  | {
      readonly type: 'TURN_TIMEOUT';
      readonly playerId: string;
      readonly phase: RoundPhase;
    }
  | {
      readonly type: 'PLAYER_DISCONNECTED';
      readonly playerId: string;
      readonly reconnectDeadlineAt: number;
    }
  | {
      readonly type: 'PLAYER_RECONNECTED';
      readonly playerId: string;
    }
  | {
      readonly type: 'PLAYER_ELIMINATED_DISCONNECT';
      readonly playerId: string;
    }
  | {
      readonly type: 'MATCH_ENDED';
      readonly winnerId: string | null;
    };

export interface EmoteBroadcast {
  readonly roomCode: string;
  readonly playerId: string;
  readonly emoteId: string;
  readonly sentAt: number;
}

export interface ChatBroadcast {
  readonly roomCode: string;
  readonly playerId: string;
  readonly playerName: string;
  readonly message: string;
  readonly presetId: string | null;
  readonly sentAt: number;
}

export type AckResponse<T = void> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly code: string; readonly message: string };

export interface JoinRoomResult {
  readonly roomCode: string;
  readonly playerId: string;
  readonly sessionToken: string;
  readonly state: RoomStatePayload;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: { name: string; characterId?: string },
    ack: (res: AckResponse<JoinRoomResult>) => void
  ) => void;
  'room:join': (
    payload: { roomCode: string; name: string; characterId?: string },
    ack: (res: AckResponse<JoinRoomResult>) => void
  ) => void;
  'room:reconnect': (
    payload: { roomCode: string; playerId: string; sessionToken: string },
    ack: (res: AckResponse<JoinRoomResult>) => void
  ) => void;
  'room:leave': (ack?: (res: AckResponse<void>) => void) => void;
  'room:selectCharacter': (
    payload: { characterId: string },
    ack: (res: AckResponse<void>) => void
  ) => void;
  'room:start': (ack: (res: AckResponse<void>) => void) => void;
  'room:nextRound': (ack: (res: AckResponse<void>) => void) => void;
  'room:rematch': (ack: (res: AckResponse<void>) => void) => void;
  'room:returnToLobby': (ack: (res: AckResponse<void>) => void) => void;
  'game:action': (payload: GameAction, ack: (res: AckResponse<void>) => void) => void;
  'room:emote': (
    payload: { emoteId: string },
    ack?: (res: AckResponse<void>) => void
  ) => void;
  'room:chat': (
    payload: { presetId?: string; message?: string },
    ack?: (res: AckResponse<void>) => void
  ) => void;
}

export interface ServerToClientEvents {
  'room:state': (payload: RoomStatePayload) => void;
  'game:event': (event: GameEventNotification) => void;
  'room:emote': (payload: EmoteBroadcast) => void;
  'room:chat': (payload: ChatBroadcast) => void;
}
