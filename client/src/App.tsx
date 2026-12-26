import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canDealerCheck,
  PENALTY_TIMEOUT_MS,
  TABLE_REVEAL_DELAY_MS,
  TURN_TIMEOUT_MS,
  type Card,
  type ChatBroadcast,
  type EmoteBroadcast,
  type GameEventNotification,
  type PenaltyRecord,
  type RoomStatePayload,
  type RoundPhase,
  type SanitizedPlayerState
} from '@xidach/shared';
import {
  clearSession,
  createGameSocket,
  loadProfile,
  loadSession,
  saveProfile,
  saveSession,
  socketApi,
  type GameSocket
} from './services/socket';
import { sound } from './services/sound';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { PlayerSeat } from './components/PlayerSeat';
import { Table3DView } from './components/Table3DView';
import {
  getNextGraphicsPreset,
  getQualitySettings,
  loadSavedGraphicsPreset,
  saveGraphicsPreset,
  type GraphicsPreset
} from './scene3d/renderQuality';
import { ActionDock } from './components/ActionDock';
import { HistoryDrawer } from './components/HistoryDrawer';
import { MatchEndOverlay } from './components/MatchEndOverlay';
import { TurnTimer } from './components/TurnTimer';
import { TurnBanner } from './components/TurnBanner';
import { RouletteStage, type ShotStageStatus } from './components/RouletteStage';
import { RoundResultOverlay } from './components/RoundResultOverlay';
import {
  NaturalFireworksOverlay,
  type NaturalWinnerItem
} from './components/NaturalFireworksOverlay';
import { ReconnectBanner } from './components/ReconnectBanner';
import { formatEvaluation, formatOutcome, formatPhase, groupOpponentsForTable } from './utils/format';

interface ToastItem {
  readonly id: number;
  readonly text: string;
}

interface ShotOverlayState {
  readonly record: PenaltyRecord;
  readonly targetPlayer: SanitizedPlayerState;
  readonly status: ShotStageStatus;
}

const REDUCE_MOTION_KEY = 'xidach_reduce_motion_v1';
const VIEW_MODE_KEY = 'xidach_view_mode_v1';

function getInitialRoomCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('room') ?? '').trim().toUpperCase();
}

export function App() {
  const profile = useMemo(() => loadProfile(), []);
  const initialRoomCode = useMemo(() => getInitialRoomCodeFromUrl(), []);

  const socketRef = useRef<GameSocket | null>(null);
  const toastIdRef = useRef(0);
  const roomRef = useRef<RoomStatePayload | null>(null);
  const prevTurnKeyRef = useRef<string | null>(null);
  const prevCardCountRef = useRef<number>(0);
  const prevRoundRef = useRef<number>(0);
  const celebratedRoundRef = useRef<number>(0);
  const naturalTimerRef = useRef<number | null>(null);
  const shotTimersRef = useRef<number[]>([]);

  const [connected, setConnected] = useState(false);
  const [restoringSession, setRestoringSession] = useState(() => loadSession() !== null);
  const [disconnectDeadlineAt, setDisconnectDeadlineAt] = useState<number | null>(null);
  const [room, setRoom] = useState<RoomStatePayload | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [activeEmotes, setActiveEmotes] = useState<Record<string, EmoteBroadcast>>({});
  const [chatMessages, setChatMessages] = useState<ChatBroadcast[]>([]);
  const [muted, setMuted] = useState(() => sound.isMuted());
  const [reduceMotion, setReduceMotion] = useState(() => {
    try {
      return localStorage.getItem(REDUCE_MOTION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [viewMode, setViewMode] = useState<'3d' | '2d'>(() => {
    try {
      return localStorage.getItem(VIEW_MODE_KEY) === '2d' ? '2d' : '3d';
    } catch {
      return '3d';
    }
  });
  const [graphicsPreset, setGraphicsPreset] = useState<GraphicsPreset>(() =>
    loadSavedGraphicsPreset()
  );

  // Manual card peek/flip state (resets every round)
  const [revealedIndices, setRevealedIndices] = useState<Set<number>>(() => new Set());

  // "ĐẾN LƯỢT BẠN!" banner state
  const [turnBanner, setTurnBanner] = useState<{ phase: RoundPhase; key: number } | null>(null);

  // Cinematic Russian roulette shot sequence overlay
  const [shotOverlay, setShotOverlay] = useState<ShotOverlayState | null>(null);

  // Round result showdown review before entering gun stage
  const [dismissedShowdownRound, setDismissedShowdownRound] = useState<number | null>(null);
  const [revealTick, setRevealTick] = useState(() => Date.now());

  // Full-table fireworks celebration for instant-win Xi Bang / Xi Dach
  const [naturalWinners, setNaturalWinners] = useState<readonly NaturalWinnerItem[]>([]);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    document.documentElement.setAttribute(
      'data-reduce-motion',
      reduceMotion ? 'true' : 'false'
    );
    try {
      localStorage.setItem(REDUCE_MOTION_KEY, reduceMotion ? '1' : '0');
    } catch {
      // Ignore
    }
  }, [reduceMotion]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_MODE_KEY, viewMode);
    } catch {
      // Ignore
    }
  }, [viewMode]);

  useEffect(() => {
    saveGraphicsPreset(graphicsPreset);
  }, [graphicsPreset]);

  // Unlock Web Audio on first user interaction
  useEffect(() => {
    const unlock = () => sound.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Auto-advance from table reveal (5s) -> RoundResultOverlay -> RouletteStage
  useEffect(() => {
    const hasPendingReveal =
      (room?.tableRevealUntil ?? null) !== null ||
      (room?.penaltyRevealUntil ?? null) !== null;
    if (!hasPendingReveal) {
      return;
    }
    const tick = () => setRevealTick(Date.now() + serverOffsetMs);
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [room?.tableRevealUntil, room?.penaltyRevealUntil, room?.game?.phase, serverOffsetMs]);

  // Clear shot & fireworks overlay timers on unmount
  useEffect(() => {
    return () => {
      shotTimersRef.current.forEach((id) => window.clearTimeout(id));
      shotTimersRef.current = [];
      if (naturalTimerRef.current !== null) {
        window.clearTimeout(naturalTimerRef.current);
        naturalTimerRef.current = null;
      }
    };
  }, []);

  const pushToast = useCallback((text: string) => {
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const syncRoomUrl = useCallback((code: string | null) => {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  }, []);

  const triggerTurnBanner = useCallback((phase: RoundPhase) => {
    const key = Date.now();
    setTurnBanner({ phase, key });
    sound.playYourTurn();
    window.setTimeout(() => {
      setTurnBanner((curr) => (curr && curr.key === key ? null : curr));
    }, 1950);
  }, []);

  const triggerShotSequence = useCallback((record: PenaltyRecord) => {
    const currentRoom = roomRef.current;
    const fallbackPlayer: SanitizedPlayerState = {
      id: record.playerId,
      name:
        currentRoom?.members.find((m) => m.id === record.playerId)?.name ?? 'Người chơi',
      characterId:
        currentRoom?.members.find((m) => m.id === record.playerId)?.characterId ?? 'meo-muop',
      seatIndex: 0,
      alive: !record.fired,
      hand: [],
      cardCount: 0,
      evaluation: null,
      cardsRevealed: true,
      turnDone: true,
      settled: true,
      stakes: 1,
      revolver: {
        chambersFired: record.chambersFired,
        chambersTotal: record.chambersTotal,
        exploded: record.fired
      },
      eliminatedAtRound: null
    };
    const found =
      currentRoom?.game?.players.find((p) => p.id === record.playerId) ?? fallbackPlayer;

    // Clear previous pending shot timers
    shotTimersRef.current.forEach((id) => window.clearTimeout(id));
    shotTimersRef.current = [];

    sound.playGachaWheelSpin(3400);
    setShotOverlay({ record, targetPlayer: found, status: 'spinning' });

    const revealTimer = window.setTimeout(() => {
      if (record.fired) {
        sound.playTriggerBoom();
      } else {
        sound.playTriggerSafe();
      }
      setShotOverlay({ record, targetPlayer: found, status: 'result' });
    }, 3500);

    const dismissTimer = window.setTimeout(() => {
      setShotOverlay(null);
    }, 6100);

    shotTimersRef.current = [revealTimer, dismissTimer];
  }, []);

  // Track round transitions, card deals, and "ĐẾN LƯỢT BẠN!" notifications
  useEffect(() => {
    const game = room?.game;
    if (!room || !game) {
      prevRoundRef.current = 0;
      celebratedRoundRef.current = 0;
      prevTurnKeyRef.current = null;
      prevCardCountRef.current = 0;
      setNaturalWinners([]);
      return;
    }

    const selfPlayer = game.players.find((p) => p.id === room.selfId);
    const selfCount = selfPlayer?.hand.length ?? 0;

    if (game.roundNumber !== prevRoundRef.current) {
      prevRoundRef.current = game.roundNumber;
      celebratedRoundRef.current = 0;
      prevCardCountRef.current = selfCount;
      setRevealedIndices(new Set());
      setDismissedShowdownRound(null);
      if (selfCount > 0) {
        sound.playCardDeal();
      }
    } else if (selfCount > prevCardCountRef.current) {
      prevCardCountRef.current = selfCount;
      sound.playCardDeal();
    } else {
      prevCardCountRef.current = selfCount;
    }

    // Celebrate instant-win Xi Bang / Xi Dach with full-table fireworks once per round!
    if (celebratedRoundRef.current !== game.roundNumber) {
      const winnerMap = new Map<string, NaturalWinnerItem>();
      const dealer = game.players.find((p) => p.id === game.dealerId);
      if (
        dealer &&
        dealer.cardsRevealed &&
        (dealer.evaluation?.category === 'XI_BANG' ||
          dealer.evaluation?.category === 'XI_DACH')
      ) {
        winnerMap.set(dealer.id, {
          player: dealer,
          isDealer: true,
          category: dealer.evaluation.category,
          cards: dealer.hand.filter((c): c is Card => c !== null)
        });
      }
      for (const pair of game.pairResults) {
        if (pair.settledBy !== 'NATURAL' || !pair.playerEval || !pair.playerHand) continue;
        if (
          pair.playerEval.category === 'XI_BANG' ||
          pair.playerEval.category === 'XI_DACH'
        ) {
          const p = game.players.find((pl) => pl.id === pair.playerId);
          if (p) {
            winnerMap.set(p.id, {
              player: p,
              isDealer: p.id === game.dealerId,
              category: pair.playerEval.category,
              cards: pair.playerHand
            });
          }
        }
      }
      if (winnerMap.size > 0) {
        celebratedRoundRef.current = game.roundNumber;
        setNaturalWinners(Array.from(winnerMap.values()));
        sound.playFireworksFanfare();
        if (naturalTimerRef.current !== null) {
          window.clearTimeout(naturalTimerRef.current);
        }
        naturalTimerRef.current = window.setTimeout(() => {
          setNaturalWinners([]);
          naturalTimerRef.current = null;
        }, 3550);
      }
    }

    // Trigger "ĐẾN LƯỢT BẠN!" banner on turn entry
    const isMyTurnNow =
      game.currentTurnPlayerId === room.selfId &&
      (game.phase === 'PLAYER_TURN' ||
        game.phase === 'DEALER_TURN' ||
        game.phase === 'PENALTY');
    const turnKey = isMyTurnNow ? `${game.roundNumber}:${game.phase}:${room.selfId}` : null;

    if (turnKey !== null && turnKey !== prevTurnKeyRef.current) {
      triggerTurnBanner(game.phase);
    }
    prevTurnKeyRef.current = turnKey;
  }, [room, triggerTurnBanner]);

  const describeEvent = useCallback(
    (event: GameEventNotification): string | null => {
      const members = roomRef.current?.members ?? [];
      const nameOf = (id: string | null) =>
        members.find((m) => m.id === id)?.name ?? 'Người chơi';

      switch (event.type) {
        case 'ROUND_STARTED':
          return `Ván ${event.roundNumber} bắt đầu! Nhà cái: ${nameOf(event.dealerId)}`;
        case 'PAIR_SETTLED': {
          if (event.result.settledBy === 'DEALER_FOLD') {
            return null;
          }
          const outcome = formatOutcome(event.result.outcome);
          sound.playCardFlip();
          return `🔍 Xét bài ${nameOf(event.result.playerId)}: ${outcome.symbol} ${outcome.label}`;
        }
        case 'STAKES_RAISED':
          sound.playRaiseStakes();
          return event.byPlayerId === event.targetPlayerId
            ? `🔥 ${nameOf(event.byPlayerId)} TỐ THÊM ĐẠN lên ×${event.stakes} phát!`
            : `🔥 Nhà cái tố ${nameOf(event.targetPlayerId)} lên ×${event.stakes} phát!`;
        case 'DEALER_FOLDED':
          return `🏳️ Nhà cái bỏ kèo ×${event.avoidedStakes} của ${nameOf(event.targetPlayerId)} (không xem bài, thua 1 phát)!`;
        case 'TRIGGER_PULLED':
          triggerShotSequence(event.record);
          return event.record.fired
            ? `💥 BÙM! ${nameOf(event.record.playerId)} trúng đạn và bị loại!`
            : `😮‍💨 Tách! ${nameOf(event.record.playerId)} thoát nạn (${event.record.chambersFired}/${event.record.chambersTotal})`;
        case 'TURN_TIMEOUT':
          return `⏰ ${nameOf(event.playerId)} hết giờ, hệ thống tự xử lý!`;
        case 'PLAYER_DISCONNECTED':
          return `📡 ${nameOf(event.playerId)} mất kết nối (giữ chỗ 60s)`;
        case 'PLAYER_RECONNECTED':
          return `✅ ${nameOf(event.playerId)} đã quay lại bàn!`;
        case 'PLAYER_ELIMINATED_DISCONNECT':
          return `🚪 ${nameOf(event.playerId)} quá giờ kết nối lại và bị loại`;
        case 'MATCH_ENDED':
          sound.playWinMatch();
          return event.winnerId
            ? `🏆 ${nameOf(event.winnerId)} là người sống sót cuối cùng!`
            : 'Trận đấu đã kết thúc!';
        default:
          return null;
      }
    },
    [triggerShotSequence]
  );

  const attemptReconnect = useCallback(() => {
    const socket = socketRef.current;
    const saved = loadSession();
    if (!socket || !saved) {
      setRestoringSession(false);
      return;
    }
    if (!socket.connected) {
      socket.connect();
      return;
    }
    void socketApi.reconnectRoom(socket, saved).then((res) => {
      setRestoringSession(false);
      if (res.ok) {
        setRoom(res.data.state);
        setServerOffsetMs(res.data.state.serverNow - Date.now());
        setDisconnectDeadlineAt(null);
        syncRoomUrl(res.data.roomCode);
        setError(null);
      } else {
        clearSession();
        setRoom(null);
        setDisconnectDeadlineAt(null);
      }
    });
  }, [syncRoomUrl]);

  useEffect(() => {
    const socket = createGameSocket();
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      setDisconnectDeadlineAt(null);
      const saved = loadSession();
      if (saved) {
        attemptReconnect();
      } else {
        setRestoringSession(false);
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
      if (roomRef.current) {
        setDisconnectDeadlineAt(Date.now() + 60_000);
      }
    });

    socket.on('room:state', (payload) => {
      setRestoringSession(false);
      setRoom(payload);
      setServerOffsetMs(payload.serverNow - Date.now());
      syncRoomUrl(payload.roomCode);
    });

    socket.on('game:event', (event) => {
      const msg = describeEvent(event);
      if (msg) pushToast(msg);
    });

    socket.on('room:emote', (emote) => {
      sound.playEmote();
      setActiveEmotes((prev) => ({ ...prev, [emote.playerId]: emote }));
      window.setTimeout(() => {
        setActiveEmotes((prev) => {
          const current = prev[emote.playerId];
          if (current && current.sentAt === emote.sentAt) {
            const copy = { ...prev };
            delete copy[emote.playerId];
            return copy;
          }
          return prev;
        });
      }, 2800);
    });

    socket.on('room:chat', (chat) => {
      sound.playChat();
      setChatMessages((prev) => [...prev.slice(-49), chat]);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [attemptReconnect, describeEvent, pushToast, syncRoomUrl]);

  const withBusy = async <T,>(
    fn: (socket: GameSocket) => Promise<{ ok: boolean; message?: string; data?: T }>
  ) => {
    const socket = socketRef.current;
    if (!socket) return;
    sound.playButtonClick();
    setBusy(true);
    setError(null);
    try {
      const res = await fn(socket);
      if (!res.ok) {
        const message = res.message ?? 'Không thể thực hiện thao tác.';
        setError(message);
        pushToast(`⚠ ${message}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const announceRevealedHandSound = useCallback((player: SanitizedPlayerState | undefined) => {
    const evalResult = player?.evaluation;
    if (!evalResult) return;
    if (
      evalResult.category === 'XI_BANG' ||
      evalResult.category === 'XI_DACH' ||
      evalResult.category === 'NGU_LINH'
    ) {
      sound.playSpecialHand();
    } else if (evalResult.category === 'BUST') {
      sound.playBust();
    }
  }, []);

  const handleFlipCard = (index: number) => {
    const selfPlayer = room?.game?.players.find((p) => p.id === room.selfId);
    if (!selfPlayer) return;
    sound.playCardFlip();
    setRevealedIndices((prev) => {
      if (prev.has(index)) return prev;
      const next = new Set(prev);
      next.add(index);
      if (next.size >= selfPlayer.hand.length) {
        window.setTimeout(() => announceRevealedHandSound(selfPlayer), 160);
      }
      return next;
    });
  };

  const handleFlipAll = () => {
    const selfPlayer = room?.game?.players.find((p) => p.id === room.selfId);
    if (!selfPlayer) return;
    sound.playCardFlip();
    const all = new Set<number>();
    selfPlayer.hand.forEach((_, idx) => all.add(idx));
    setRevealedIndices(all);
    window.setTimeout(() => announceRevealedHandSound(selfPlayer), 160);
  };

  const handleCreateRoom = (name: string, characterId: string) => {
    saveProfile(name, characterId);
    void withBusy(async (socket) => {
      const res = await socketApi.createRoom(socket, name, characterId);
      if (res.ok) {
        saveSession({
          roomCode: res.data.roomCode,
          playerId: res.data.playerId,
          sessionToken: res.data.sessionToken
        });
        setRoom(res.data.state);
        setServerOffsetMs(res.data.state.serverNow - Date.now());
        setChatMessages([]);
        syncRoomUrl(res.data.roomCode);
      }
      return res;
    });
  };

  const handleJoinRoom = (roomCode: string, name: string, characterId: string) => {
    saveProfile(name, characterId);
    void withBusy(async (socket) => {
      const res = await socketApi.joinRoom(socket, roomCode, name, characterId);
      if (res.ok) {
        saveSession({
          roomCode: res.data.roomCode,
          playerId: res.data.playerId,
          sessionToken: res.data.sessionToken
        });
        setRoom(res.data.state);
        setServerOffsetMs(res.data.state.serverNow - Date.now());
        setChatMessages([]);
        syncRoomUrl(res.data.roomCode);
      }
      return res;
    });
  };

  const handleWebGLUnavailable = useCallback(() => {
    setViewMode('2d');
    pushToast('Thiết bị không hỗ trợ 3D WebGL — đã chuyển sang chế độ 2D mượt mà.');
  }, [pushToast]);

  const handlePresetAutoChanged = useCallback(
    (nextPreset: GraphicsPreset) => {
      setGraphicsPreset(nextPreset);
      const info = getQualitySettings(nextPreset);
      pushToast(`⚡ Tự hạ đồ họa xuống ${info.label} để giữ FPS mượt.`);
    },
    [pushToast]
  );

  const handleCycleGraphicsPreset = useCallback(() => {
    setGraphicsPreset((prev) => {
      const next = getNextGraphicsPreset(prev);
      const info = getQualitySettings(next);
      pushToast(`Đồ họa 3D: ${info.shortBadge}`);
      return next;
    });
  }, [pushToast]);

  const handleLeave = () => {
    const socket = socketRef.current;
    clearSession();
    syncRoomUrl(null);
    setRoom(null);
    setChatMessages([]);
    setHistoryOpen(false);
    setShotOverlay(null);
    setNaturalWinners([]);
    setDismissedShowdownRound(null);
    setRevealedIndices(new Set());
    setDisconnectDeadlineAt(null);
    setError(null);
    if (socket) {
      void socketApi.leaveRoom(socket);
    }
  };

  const handleSendEmote = (emoteId: string) => {
    const socket = socketRef.current;
    if (!socket) return;
    void socketApi.sendEmote(socket, emoteId).then((res) => {
      if (!res.ok) pushToast(res.message);
    });
  };

  const handleSendChat = (payload: { presetId?: string; message?: string }) => {
    const socket = socketRef.current;
    if (!socket) return;
    void socketApi.sendChat(socket, payload).then((res) => {
      if (!res.ok) pushToast(res.message);
    });
  };

  const lanterns = (
    <div className="lantern-strip" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="lantern-bulb" />
      ))}
    </div>
  );

  const toastLayer = (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast-item">
          {t.text}
        </div>
      ))}
    </div>
  );

  if (restoringSession && !room) {
    return (
      <>
        {lanterns}
        <main className="screen-shell">
          <div className="panel-card" style={{ padding: '28px', textAlign: 'center' }}>
            <h1 className="brand-title" style={{ fontSize: '30px' }}>
              Đang quay lại bàn nhậu...
            </h1>
            <p className="brand-subtitle">Khôi phục phiên chơi trong giây lát</p>
          </div>
        </main>
      </>
    );
  }

  if (!room) {
    return (
      <>
        {lanterns}
        {toastLayer}
        <HomeScreen
          initialName={profile.name}
          initialCharacterId={profile.characterId}
          initialRoomCode={initialRoomCode}
          busy={busy}
          connected={connected}
          error={error}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
        />
      </>
    );
  }

  if (room.status === 'LOBBY' || !room.game) {
    return (
      <>
        {lanterns}
        {toastLayer}
        <ReconnectBanner
          visible={!connected}
          deadlineAt={disconnectDeadlineAt}
          onRetry={attemptReconnect}
        />
        <LobbyScreen
          room={room}
          activeEmotes={activeEmotes}
          chatMessages={chatMessages}
          busy={busy}
          error={error}
          onSelectCharacter={(characterId) =>
            void withBusy((s) => socketApi.selectCharacter(s, characterId))
          }
          onStartMatch={() => void withBusy((s) => socketApi.startMatch(s))}
          onLeave={handleLeave}
          onSendEmote={handleSendEmote}
          onSendChat={handleSendChat}
        />
      </>
    );
  }

  const game = room.game;
  const selfPlayer = game.players.find((p) => p.id === room.selfId) ?? game.players[0]!;
  const isHost = room.hostId === room.selfId;
  const isSelfDealer = game.dealerId === selfPlayer.id;
  const selfCards = selfPlayer.hand.filter((c): c is Card => c !== null);
  const allOwnFlipped =
    selfPlayer.cardsRevealed ||
    game.phase === 'ROUND_END' ||
    game.phase === 'MATCH_END' ||
    game.phase === 'PENALTY' ||
    selfPlayer.hand.every((_, idx) => revealedIndices.has(idx));
  const dealerCanCheck =
    isSelfDealer &&
    game.phase === 'DEALER_TURN' &&
    game.currentTurnPlayerId === selfPlayer.id &&
    allOwnFlipped &&
    canDealerCheck(selfCards) &&
    !busy;
  const dealerCanFold =
    isSelfDealer &&
    game.phase === 'DEALER_TURN' &&
    game.currentTurnPlayerId === selfPlayer.id &&
    selfPlayer.hand.length === 2 &&
    allOwnFlipped &&
    !busy;

  const opponents = groupOpponentsForTable(game.players, selfPlayer.id);
  const isDenseTable = opponents.clockwise.length >= 4;
  const activeTurnName =
    game.players.find((p) => p.id === game.currentTurnPlayerId)?.name ?? null;
  const timerTotalMs = game.phase === 'PENALTY' ? PENALTY_TIMEOUT_MS : TURN_TIMEOUT_MS;

  const renderOpponentSeat = (player: SanitizedPlayerState) => {
    const member = room.members.find((m) => m.id === player.id);
    const pair = game.pairResults.find((r) => r.playerId === player.id);
    const canCheck = dealerCanCheck && player.alive && !player.settled;
    const canFold = dealerCanFold && player.alive && !player.settled && player.stakes > 1;
    return (
      <PlayerSeat
        key={player.id}
        player={player}
        member={member}
        isDealer={game.dealerId === player.id}
        isCurrentTurn={game.currentTurnPlayerId === player.id}
        phase={game.phase}
        pairResult={pair}
        activeEmote={activeEmotes[player.id]}
        canDealerCheckThis={canCheck}
        canDealerFoldThis={canFold}
        serverOffsetMs={serverOffsetMs}
        dense={isDenseTable}
        onCheckPlayer={(targetPlayerId) =>
          void withBusy((s) =>
            socketApi.sendAction(s, { type: 'CHECK_PLAYER', targetPlayerId })
          )
        }
        onRaisePlayer={(targetPlayerId) =>
          void withBusy((s) =>
            socketApi.sendAction(s, { type: 'RAISE_STAKES', targetPlayerId })
          )
        }
        onFoldPlayer={(targetPlayerId) =>
          void withBusy((s) =>
            socketApi.sendAction(s, { type: 'FOLD_PLAYER', targetPlayerId })
          )
        }
      />
    );
  };

  // Stage 1 after dealer finishes checking all: 5s open table view so everyone sees all cards.
  const inTableRevealWait =
    !shotOverlay &&
    room.tableRevealUntil !== null &&
    revealTick < room.tableRevealUntil &&
    (game.phase === 'PENALTY' || (game.phase === 'ROUND_END' && game.roundPenalties.length === 0));

  // Stage 2: Round results summary board before opening gacha wheel (or after all-safe round)
  const showRoundResult =
    !inTableRevealWait &&
    !shotOverlay &&
    game.roundPenalties.length === 0 &&
    dismissedShowdownRound !== game.roundNumber &&
    ((game.phase === 'PENALTY' &&
      room.penaltyRevealUntil !== null &&
      revealTick < room.penaltyRevealUntil) ||
      game.phase === 'ROUND_END');

  // Stage 3: Decide which player to spotlight in RouletteStage
  const penaltyTarget =
    game.phase === 'PENALTY' && !inTableRevealWait && !showRoundResult && game.currentTurnPlayerId
      ? game.players.find((p) => p.id === game.currentTurnPlayerId) ?? null
      : null;

  const getPenaltyReason = (target: SanitizedPlayerState | null): string | null => {
    if (!target) return null;
    if (target.id === game.dealerId) {
      let wins = 0;
      let losses = 0;
      for (const r of game.pairResults) {
        if (r.settledBy === 'DISCONNECT_FORFEIT') continue;
        const w = Math.max(1, r.stakes);
        if (r.outcome === 'DEALER_WIN') wins += w;
        else if (r.outcome === 'PLAYER_WIN') losses += w;
      }
      return `Nhà cái thua kèo đạn (Thắng ${wins} • Thua ${losses})`;
    }
    const pair = game.pairResults.find((r) => r.playerId === target.id);
    if (!pair) return null;
    if (pair.settledBy === 'DEALER_FOLD' || pair.playerEval === null) {
      return '🏳️ Cái bỏ kèo';
    }
    const dealerEvalText = pair.dealerEval ? formatEvaluation(pair.dealerEval) : 'Nhà cái';
    return `Thua Nhà cái: ${formatEvaluation(pair.playerEval)} vs ${dealerEvalText}`;
  };

  const getShotProgress = (target: SanitizedPlayerState | null): string | null => {
    if (!target) return null;
    const totalForPlayer = game.penaltyQueue.filter((id) => id === target.id).length;
    if (totalForPlayer <= 1) return null;
    const alreadyDone = game.roundPenalties.filter((r) => r.playerId === target.id).length;
    const currentNum = Math.min(totalForPlayer, alreadyDone + (shotOverlay ? 0 : 1));
    return `Phát ${Math.max(1, currentNum)}/${totalForPlayer}`;
  };

  const activePenaltyTarget = shotOverlay?.targetPlayer ?? penaltyTarget;
  const activePenaltyReason = getPenaltyReason(activePenaltyTarget);
  const activeShotProgress = getShotProgress(activePenaltyTarget);

  const sceneShotState = shotOverlay
    ? {
        targetId: shotOverlay.targetPlayer.id,
        status: shotOverlay.status,
        fired: shotOverlay.status === 'result' ? shotOverlay.record.fired : null
      }
    : penaltyTarget
      ? {
          targetId: penaltyTarget.id,
          status: 'aiming' as const,
          fired: null
        }
      : null;

  const isModalOpen =
    showRoundResult || historyOpen || (game.phase === 'MATCH_END' && !shotOverlay);
  const currentQualityInfo = getQualitySettings(graphicsPreset);

  return (
    <>
      {lanterns}
      {toastLayer}
      <ReconnectBanner
        visible={!connected}
        deadlineAt={disconnectDeadlineAt}
        onRetry={attemptReconnect}
      />

      {turnBanner && !shotOverlay && !showRoundResult && !inTableRevealWait && naturalWinners.length === 0 && (
        <TurnBanner phase={turnBanner.phase} visibleKey={turnBanner.key} />
      )}

      {naturalWinners.length > 0 && (
        <NaturalFireworksOverlay
          winners={naturalWinners}
          reduceMotion={reduceMotion}
        />
      )}

      <main className="game-layout">
        <header className="top-hud">
          <div className="hud-group">
            <span className="round-pill hud-text">Ván {game.roundNumber}</span>
            <span className="badge badge-dealer">Phòng {room.roomCode}</span>
          </div>
          <div className="hud-group">
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              aria-label={viewMode === '3d' ? 'Chuyển sang giao diện 2D' : 'Chuyển sang giao diện 3D'}
              title={viewMode === '3d' ? 'Chuyển sang bàn 2D' : 'Chuyển sang bàn 3D (Liar\'s Bar)'}
              onClick={() => setViewMode((v) => (v === '3d' ? '2d' : '3d'))}
            >
              {viewMode === '3d' ? '🎮 3D' : '🃏 2D'}
            </button>
            {viewMode === '3d' && (
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                aria-label={`Đồ họa 3D: ${currentQualityInfo.label}. Nhấn để đổi mức chất lượng.`}
                title={`Chất lượng 3D: ${currentQualityInfo.label} (nhấn để đổi)`}
                onClick={handleCycleGraphicsPreset}
              >
                {currentQualityInfo.shortBadge}
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
              title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
              onClick={() => setMuted(sound.toggleMute())}
            >
              {muted ? '🔇' : '🔊'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              aria-label={reduceMotion ? 'Bật hiệu ứng đầy đủ' : 'Giảm chuyển động'}
              title={reduceMotion ? 'Bật hiệu ứng đầy đủ' : 'Giảm chuyển động'}
              onClick={() => setReduceMotion((v) => !v)}
            >
              {reduceMotion ? '🐢' : '✨'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setHistoryOpen(true)}
            >
              📜 ({game.roundHistory.length})
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleLeave}>
              Rời bàn
            </button>
          </div>
        </header>

        {viewMode === '3d' ? (
          <Table3DView
            game={game}
            members={room.members}
            selfId={selfPlayer.id}
            dealerCanCheck={dealerCanCheck}
            dealerCanFold={dealerCanFold}
            activeEmotes={activeEmotes}
            turnDeadlineAt={room.turnDeadlineAt}
            tableRevealUntil={room.tableRevealUntil}
            inTableRevealWait={inTableRevealWait}
            timerTotalMs={timerTotalMs}
            serverOffsetMs={serverOffsetMs}
            reduceMotion={reduceMotion}
            graphicsPreset={graphicsPreset}
            isModalOpen={isModalOpen}
            shotState={sceneShotState}
            onCheckPlayer={(targetPlayerId) =>
              void withBusy((s) =>
                socketApi.sendAction(s, { type: 'CHECK_PLAYER', targetPlayerId })
              )
            }
            onRaisePlayer={(targetPlayerId) =>
              void withBusy((s) =>
                socketApi.sendAction(s, { type: 'RAISE_STAKES', targetPlayerId })
              )
            }
            onFoldPlayer={(targetPlayerId) =>
              void withBusy((s) =>
                socketApi.sendAction(s, { type: 'FOLD_PLAYER', targetPlayerId })
              )
            }
            onPresetAutoChanged={handlePresetAutoChanged}
            onWebGLUnavailable={handleWebGLUnavailable}
          />
        ) : (
        <section
          className={`table-arena ${isDenseTable ? 'is-large-table' : ''}`}
          aria-label="Bàn chơi Xì Dách"
        >
          <div className="table-felt" aria-hidden="true" />
          <div className="table-prop table-prop-left" aria-hidden="true">
            🍵
          </div>
          <div className="table-prop table-prop-right" aria-hidden="true">
            🥜
          </div>

          {opponents.top.length > 0 && (
            <div className="seat-slot-top seat-group-top">
              {opponents.top.map(renderOpponentSeat)}
            </div>
          )}

          {opponents.left.length > 0 && (
            <div className="seat-slot-left seat-group-side">
              {opponents.left.map(renderOpponentSeat)}
            </div>
          )}

          {opponents.right.length > 0 && (
            <div className="seat-slot-right seat-group-side">
              {opponents.right.map(renderOpponentSeat)}
            </div>
          )}

          <div className="table-center">
            <div className="deck-stack-wrap">
              <div className="deck-stack" aria-hidden="true">
                <div className="deck-stack-card" />
                <div className="deck-stack-card" />
                <div className="deck-stack-card" />
              </div>
              <div className="deck-badge">Còn {game.deckCount} lá</div>
            </div>
            <div className="phase-label hud-text">{formatPhase(game.phase)}</div>
            {activeTurnName && (
              <div style={{ fontSize: '14px', color: 'var(--text-muted)', fontWeight: 700 }}>
                Lượt: <strong style={{ color: '#fef08a' }}>{activeTurnName}</strong>
              </div>
            )}
            {inTableRevealWait && room.tableRevealUntil !== null ? (
              <TurnTimer
                deadlineAt={room.tableRevealUntil}
                totalMs={TABLE_REVEAL_DELAY_MS}
                serverOffsetMs={serverOffsetMs}
                label="Mở bảng kết quả sau"
              />
            ) : (
              <>
                {game.phase === 'ROUND_END' && (
                  <div style={{ fontSize: '14px', color: '#86efac', fontWeight: 700 }}>
                    {game.roundPenalties.length === 0
                      ? 'Không ai phải quay cò ván này!'
                      : `Đã xong ${game.roundPenalties.length} lượt quay cò`}
                  </div>
                )}
                {room.turnDeadlineAt !== null &&
                  (game.phase === 'PLAYER_TURN' ||
                    game.phase === 'DEALER_TURN' ||
                    game.phase === 'PENALTY') && (
                    <TurnTimer
                      deadlineAt={room.turnDeadlineAt}
                      totalMs={timerTotalMs}
                      serverOffsetMs={serverOffsetMs}
                      label={game.phase === 'PENALTY' ? 'Quay cò' : 'Đồng hồ'}
                    />
                  )}
              </>
            )}
          </div>
        </section>
        )}

        <ActionDock
          game={game}
          selfPlayer={selfPlayer}
          isHost={isHost}
          nextRoundAt={room.nextRoundAt}
          serverOffsetMs={serverOffsetMs}
          busy={busy}
          revealedIndices={revealedIndices}
          chatMessages={chatMessages}
          onFlipCard={handleFlipCard}
          onFlipAll={handleFlipAll}
          onHit={() => void withBusy((s) => socketApi.sendAction(s, { type: 'HIT' }))}
          onStand={() => void withBusy((s) => socketApi.sendAction(s, { type: 'STAND' }))}
          onRaiseStakes={() =>
            void withBusy((s) => socketApi.sendAction(s, { type: 'RAISE_STAKES' }))
          }
          onCheckAll={() =>
            void withBusy((s) => socketApi.sendAction(s, { type: 'CHECK_ALL' }))
          }
          onPullTrigger={() =>
            void withBusy((s) => socketApi.sendAction(s, { type: 'PULL_TRIGGER' }))
          }
          onNextRound={() => void withBusy((s) => socketApi.nextRound(s))}
          onSendEmote={handleSendEmote}
          onSendChat={handleSendChat}
        />
      </main>

      <HistoryDrawer
        open={historyOpen}
        game={game}
        onClose={() => setHistoryOpen(false)}
      />

      {/* Round results showdown shown 5s after dealer finishes checking all players */}
      {showRoundResult && (
        <RoundResultOverlay
          game={game}
          selfId={selfPlayer.id}
          revealUntil={
            game.phase === 'PENALTY' ? room.penaltyRevealUntil : room.nextRoundAt
          }
          serverOffsetMs={serverOffsetMs}
          isHost={isHost}
          onContinue={() => setDismissedShowdownRound(game.roundNumber)}
          onNextRound={() => void withBusy((s) => socketApi.nextRound(s))}
        />
      )}

      {/* Cinematic Gun / Gacha Roulette stage (docked side HUD in 3D mode to keep character visible!) */}
      {shotOverlay ? (
        <RouletteStage
          targetPlayer={shotOverlay.targetPlayer}
          isSelfTarget={shotOverlay.targetPlayer.id === selfPlayer.id}
          status={shotOverlay.status}
          result={shotOverlay.record}
          turnDeadlineAt={null}
          totalMs={PENALTY_TIMEOUT_MS}
          serverOffsetMs={serverOffsetMs}
          busy={busy}
          reasonText={activePenaltyReason}
          shotProgressText={activeShotProgress}
          mode={viewMode === '3d' ? 'hud-3d' : 'modal'}
          onPullTrigger={() => {}}
        />
      ) : (
        penaltyTarget && (
          <RouletteStage
            targetPlayer={penaltyTarget}
            isSelfTarget={penaltyTarget.id === selfPlayer.id}
            status="aiming"
            result={null}
            turnDeadlineAt={room.turnDeadlineAt}
            totalMs={PENALTY_TIMEOUT_MS}
            serverOffsetMs={serverOffsetMs}
            busy={busy}
            reasonText={activePenaltyReason}
            shotProgressText={activeShotProgress}
            mode={viewMode === '3d' ? 'hud-3d' : 'modal'}
            onPullTrigger={() =>
              void withBusy((s) => socketApi.sendAction(s, { type: 'PULL_TRIGGER' }))
            }
          />
        )
      )}

      {game.phase === 'MATCH_END' && !shotOverlay && (
        <MatchEndOverlay
          game={game}
          isHost={isHost}
          busy={busy}
          onRematch={() => void withBusy((s) => socketApi.rematch(s))}
          onReturnToLobby={() => void withBusy((s) => socketApi.returnToLobby(s))}
          onLeave={handleLeave}
        />
      )}
    </>
  );
}
