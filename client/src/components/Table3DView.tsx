import { useEffect, useRef, useState } from 'react';
import {
  MAX_PAIR_STAKES,
  TABLE_REVEAL_DELAY_MS,
  type EmoteBroadcast,
  type RoomMemberView,
  type SanitizedGameState,
  type SanitizedPlayerState
} from '@xidach/shared';
import { TableSceneController, type SceneShotState } from '../scene3d/TableSceneController';
import type { GraphicsPreset } from '../scene3d/renderQuality';
import { RevolverCylinder } from './RevolverCylinder';
import { TurnTimer } from './TurnTimer';
import {
  formatEvaluation,
  formatOutcome,
  formatPhase,
  getEmoteSymbol
} from '../utils/format';

interface Table3DViewProps {
  readonly game: SanitizedGameState;
  readonly members: readonly RoomMemberView[];
  readonly selfId: string;
  readonly dealerCanCheck: boolean;
  readonly dealerCanFold: boolean;
  readonly activeEmotes: Readonly<Record<string, EmoteBroadcast>>;
  readonly turnDeadlineAt: number | null;
  readonly tableRevealUntil: number | null;
  readonly inTableRevealWait: boolean;
  readonly timerTotalMs: number;
  readonly serverOffsetMs: number;
  readonly reduceMotion: boolean;
  readonly graphicsPreset: GraphicsPreset;
  readonly isModalOpen: boolean;
  readonly shotState: SceneShotState | null;
  readonly onCheckPlayer: (targetPlayerId: string) => void;
  readonly onRaisePlayer: (targetPlayerId: string) => void;
  readonly onFoldPlayer: (targetPlayerId: string) => void;
  readonly onPresetAutoChanged: (preset: GraphicsPreset) => void;
  readonly onWebGLUnavailable: () => void;
}

export function Table3DView({
  game,
  members,
  selfId,
  dealerCanCheck,
  dealerCanFold,
  activeEmotes,
  turnDeadlineAt,
  tableRevealUntil,
  inTableRevealWait,
  timerTotalMs,
  serverOffsetMs,
  reduceMotion,
  graphicsPreset,
  isModalOpen,
  shotState,
  onCheckPlayer,
  onRaisePlayer,
  onFoldPlayer,
  onPresetAutoChanged,
  onWebGLUnavailable
}: Table3DViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<TableSceneController | null>(null);
  const initialPresetRef = useRef<GraphicsPreset>(graphicsPreset);
  const presetAutoCallbackRef = useRef(onPresetAutoChanged);
  const [tick, setTick] = useState(() => Date.now());
  const prevEmoteKeysRef = useRef<Record<string, number>>({});

  useEffect(() => {
    presetAutoCallbackRef.current = onPresetAutoChanged;
  }, [onPresetAutoChanged]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    try {
      const controller = new TableSceneController(el, {
        initialPreset: initialPresetRef.current,
        onPresetAutoChanged: (next) => presetAutoCallbackRef.current(next)
      });
      controllerRef.current = controller;
      return () => {
        controller.dispose();
        controllerRef.current = null;
      };
    } catch (err) {
      console.warn('[Table3DView] WebGL unavailable, falling back to 2D:', err);
      onWebGLUnavailable();
      return undefined;
    }
  }, [onWebGLUnavailable]);

  useEffect(() => {
    controllerRef.current?.setGraphicsPreset(graphicsPreset);
  }, [graphicsPreset]);

  useEffect(() => {
    controllerRef.current?.update({
      game,
      selfId,
      inTableRevealWait,
      isModalOpen,
      reduceMotion,
      shot: shotState
    });
  }, [game, selfId, inTableRevealWait, isModalOpen, reduceMotion, shotState]);

  // Bounce 3D animal when an emote arrives
  useEffect(() => {
    for (const [playerId, emote] of Object.entries(activeEmotes)) {
      if (prevEmoteKeysRef.current[playerId] !== emote.sentAt) {
        prevEmoteKeysRef.current[playerId] = emote.sentAt;
        controllerRef.current?.triggerEmoteBounce(playerId);
      }
    }
  }, [activeEmotes]);

  // Tick disconnect countdowns when anyone is offline
  const anyOffline = members.some((m) => !m.connected);
  useEffect(() => {
    if (!anyOffline) return;
    const id = window.setInterval(() => setTick(Date.now() + serverOffsetMs), 500);
    return () => window.clearInterval(id);
  }, [anyOffline, serverOffsetMs]);

  const opponents: SanitizedPlayerState[] = game.players.filter((p) => p.id !== selfId);
  const activeTurnName =
    game.players.find((p) => p.id === game.currentTurnPlayerId)?.name ?? null;
  const dense = opponents.length >= 4;

  return (
    <section
      className="table-3d-stage"
      aria-label="Bàn chơi Xì Dách 3D góc nhìn người thứ nhất"
    >
      <div ref={containerRef} className="table-3d-canvas-host" />

      {/* Compact center floating status chip */}
      {!shotState && (
        <div className="table-3d-center-hud">
          <div className="table-3d-center-row">
            <span className="deck-badge">🂠 {game.deckCount} lá</span>
            <span className="phase-chip">{formatPhase(game.phase)}</span>
            {activeTurnName && (
              <span className="turn-chip">
                Lượt: <strong>{activeTurnName}</strong>
              </span>
            )}
          </div>

          {inTableRevealWait && tableRevealUntil !== null ? (
            <TurnTimer
              deadlineAt={tableRevealUntil}
              totalMs={TABLE_REVEAL_DELAY_MS}
              serverOffsetMs={serverOffsetMs}
              label="Mở bảng kết quả sau"
            />
          ) : (
            turnDeadlineAt !== null &&
            (game.phase === 'PLAYER_TURN' || game.phase === 'DEALER_TURN') && (
              <TurnTimer
                deadlineAt={turnDeadlineAt}
                totalMs={timerTotalMs}
                serverOffsetMs={serverOffsetMs}
                label="Đồng hồ"
              />
            )
          )}
        </div>
      )}

      {/* Subtle look-around tip */}
      {!shotState && (
        <div className="table-3d-hint" aria-hidden="true">
          Kéo màn hình để liếc nhìn quanh bàn
        </div>
      )}

      {/* Projected 3D-to-2D opponent nameplates */}
      <div className="table-3d-anchors">
        {opponents.map((player) => {
          const member = members.find((m) => m.id === player.id);
          const pair = game.pairResults.find((r) => r.playerId === player.id);
          const outcomeInfo = pair ? formatOutcome(pair.outcome) : null;
          const isDealer = game.dealerId === player.id;
          const isTurn = game.currentTurnPlayerId === player.id;
          const canCheck = dealerCanCheck && player.alive && !player.settled;
          const canRaise = canCheck && player.stakes < MAX_PAIR_STAKES;
          const canFold = dealerCanFold && player.alive && !player.settled && player.stakes > 1;
          const isFolded = pair?.settledBy === 'DEALER_FOLD';
          const emote = activeEmotes[player.id];
          const offlineSeconds =
            member && !member.connected && member.disconnectDeadlineAt !== null
              ? Math.max(0, Math.ceil((member.disconnectDeadlineAt - tick) / 1000))
              : null;

          return (
            <div
              key={player.id}
              ref={(el) => controllerRef.current?.registerAnchorElement(player.id, el)}
              className={`seat-3d-anchor ${dense ? 'is-dense' : ''} ${
                isTurn ? 'is-active' : ''
              } ${!player.alive ? 'is-ko' : ''}`}
            >
              {emote && (
                <div className="emote-bubble anim-emote" style={{ top: '-36px' }}>
                  {getEmoteSymbol(emote.emoteId)}
                </div>
              )}

              <div className="seat-3d-pill">
                <div className="seat-3d-name hud-text">
                  {isDealer ? '★ ' : ''}
                  {player.name}
                </div>
                <div className="seat-3d-sub">
                  <RevolverCylinder revolver={player.revolver} />
                  {player.alive && player.cardCount > 0 && (
                    <span className="seat-3d-score">
                      {player.evaluation
                        ? formatEvaluation(player.evaluation)
                        : `${player.cardCount} lá`}
                    </span>
                  )}
                </div>
                <div className="seat-badges">
                  {!player.alive && <span className="badge badge-ko">✖ Bị loại</span>}
                  {player.alive && player.stakes > 1 && (
                    <span className="badge badge-stakes">🔥 ×{player.stakes} phát</span>
                  )}
                  {player.alive && offlineSeconds !== null && (
                    <span className="badge badge-offline">Mất mạng ({offlineSeconds}s)</span>
                  )}
                  {player.alive && isTurn && game.phase !== 'PENALTY' && (
                    <span className="badge badge-turn">Đang lượt</span>
                  )}
                  {player.alive &&
                    game.phase === 'PLAYER_TURN' &&
                    !isDealer &&
                    player.turnDone &&
                    !player.settled && <span className="badge badge-draw">Đã dằn</span>}
                  {outcomeInfo && (
                    <span className={`badge ${outcomeInfo.badgeClass}`}>
                      {isFolded ? '🏳️ Cái bỏ kèo' : `${outcomeInfo.symbol} ${outcomeInfo.label}`}
                    </span>
                  )}
                </div>
              </div>

              {(canCheck || canFold) && (
                <div className="seat-3d-actions">
                  {canCheck && (
                    <button
                      type="button"
                      className="btn btn-primary seat-3d-check-btn"
                      onClick={() => onCheckPlayer(player.id)}
                    >
                      Xét{player.stakes > 1 ? ` ×${player.stakes}` : ''}
                    </button>
                  )}
                  {canFold && (
                    <button
                      type="button"
                      className="btn btn-secondary seat-3d-check-btn"
                      onClick={() => onFoldPlayer(player.id)}
                      title="Không theo kèo tố: chịu thua 1 phát và không xem bài"
                    >
                      🏳️ Bỏ kèo
                    </button>
                  )}
                  {canRaise && (
                    <button
                      type="button"
                      className="btn btn-danger seat-3d-check-btn"
                      onClick={() => onRaisePlayer(player.id)}
                    >
                      🔥 +1
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
