import { useEffect, useState } from 'react';
import { MAX_PAIR_STAKES, type EmoteBroadcast, type PairResult, type RoomMemberView, type RoundPhase, type SanitizedPlayerState } from '@xidach/shared';
import { ChibiAvatar, type AvatarMood } from './ChibiAvatar';
import { PlayingCard } from './PlayingCard';
import { RevolverCylinder } from './RevolverCylinder';
import { formatEvaluation, formatOutcome, getEmoteSymbol } from '../utils/format';

interface PlayerSeatProps {
  readonly player: SanitizedPlayerState;
  readonly member: RoomMemberView | undefined;
  readonly isDealer: boolean;
  readonly isCurrentTurn: boolean;
  readonly phase: RoundPhase;
  readonly pairResult: PairResult | undefined;
  readonly activeEmote: EmoteBroadcast | undefined;
  readonly canDealerCheckThis: boolean;
  readonly canDealerFoldThis?: boolean;
  readonly serverOffsetMs: number;
  readonly dense?: boolean;
  readonly onCheckPlayer: (targetPlayerId: string) => void;
  readonly onRaisePlayer?: (targetPlayerId: string) => void;
  readonly onFoldPlayer?: (targetPlayerId: string) => void;
}

export function PlayerSeat({
  player,
  member,
  isDealer,
  isCurrentTurn,
  phase,
  pairResult,
  activeEmote,
  canDealerCheckThis,
  canDealerFoldThis = false,
  serverOffsetMs,
  dense = false,
  onCheckPlayer,
  onRaisePlayer,
  onFoldPlayer
}: PlayerSeatProps) {
  const isPenaltyTurn = isCurrentTurn && phase === 'PENALTY';
  const connected = member?.connected ?? true;
  const disconnectDeadlineAt = member?.disconnectDeadlineAt ?? null;
  const [disconnectSeconds, setDisconnectSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (connected || disconnectDeadlineAt === null) {
      setDisconnectSeconds(null);
      return;
    }
    const tick = () => {
      setDisconnectSeconds(
        Math.max(0, Math.ceil((disconnectDeadlineAt - (Date.now() + serverOffsetMs)) / 1000))
      );
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [connected, disconnectDeadlineAt, serverOffsetMs]);

  let mood: AvatarMood = 'idle';
  if (!player.alive) {
    mood = 'ko';
  } else if (isPenaltyTurn) {
    mood = 'tense';
  } else if (pairResult?.outcome === 'PLAYER_WIN') {
    mood = 'happy';
  } else if (pairResult?.outcome === 'DEALER_WIN') {
    mood = 'tense';
  }

  const classes = ['player-seat'];
  if (dense) classes.push('dense');
  if (!player.alive) classes.push('is-ko');
  else if (isPenaltyTurn) classes.push('is-penalty');
  else if (isCurrentTurn) classes.push('is-active', 'anim-turn-halo');

  const outcomeInfo = pairResult ? formatOutcome(pairResult.outcome) : null;

  return (
    <article className={classes.join(' ')} aria-label={`Ghế của ${player.name}`}>
      {activeEmote && (
        <div className="emote-bubble anim-emote" aria-live="polite">
          {getEmoteSymbol(activeEmote.emoteId)}
        </div>
      )}

      <div className="seat-head">
        <ChibiAvatar characterId={player.characterId} size={dense ? 40 : 48} mood={mood} />
        <div className="seat-meta">
          <div className="seat-name hud-text">{player.name}</div>
          <RevolverCylinder revolver={player.revolver} />
        </div>
      </div>

      <div className="seat-badges">
        {isDealer && <span className="badge badge-dealer">★ Nhà cái</span>}
        {player.alive && player.stakes > 1 && (
          <span className="badge badge-stakes">🔥 ×{player.stakes} phát</span>
        )}
        {!player.alive && <span className="badge badge-ko">✖ Bị loại</span>}
        {player.alive && !connected && (
          <span className="badge badge-offline">
            Mất mạng {disconnectSeconds !== null ? `(${disconnectSeconds}s)` : ''}
          </span>
        )}
        {player.alive && isPenaltyTurn && (
          <span className="badge badge-lose">⚠ Bóp cò</span>
        )}
        {player.alive && isCurrentTurn && !isPenaltyTurn && (
          <span className="badge badge-turn">Đang lượt</span>
        )}
        {player.alive &&
          phase === 'PLAYER_TURN' &&
          !isDealer &&
          player.turnDone &&
          !player.settled && <span className="badge badge-draw">Đã dằn</span>}
        {outcomeInfo && (
          <span className={`badge ${outcomeInfo.badgeClass}`}>
            {pairResult?.settledBy === 'DEALER_FOLD'
              ? '🏳️ Cái bỏ kèo'
              : `${outcomeInfo.symbol} ${outcomeInfo.label}`}
          </span>
        )}
      </div>

      {player.alive && player.cardCount > 0 && (
        <>
          <div className="seat-cards" aria-label={`${player.cardCount} lá bài`}>
            {player.hand.map((card, idx) => (
              <PlayingCard
                key={`${player.id}-${idx}-${card ? `${card.rank}${card.suit}` : 'back'}`}
                card={card}
                compact
                dealDelayMs={idx * 70}
              />
            ))}
          </div>
          <div style={{ fontSize: '14px', fontWeight: 800, color: '#fde68a' }}>
            {player.evaluation ? formatEvaluation(player.evaluation) : `${player.cardCount} lá`}
          </div>
        </>
      )}

      {(canDealerCheckThis || canDealerFoldThis) && (
        <div className="seat-3d-actions" style={{ width: '100%', flexWrap: 'wrap' }}>
          {canDealerCheckThis && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={() => onCheckPlayer(player.id)}
            >
              Xét{player.stakes > 1 ? ` ×${player.stakes}` : ' bài'}
            </button>
          )}
          {canDealerFoldThis && onFoldPlayer && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onFoldPlayer(player.id)}
              title="Không theo kèo tố: chịu thua 1 phát và không xem bài"
            >
              🏳️ Bỏ
            </button>
          )}
          {canDealerCheckThis && onRaisePlayer && player.stakes < MAX_PAIR_STAKES && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => onRaisePlayer(player.id)}
            >
              🔥 +1
            </button>
          )}
        </div>
      )}
    </article>
  );
}
