import {
  PENALTY_REVEAL_DELAY_MS,
  ROUND_END_DELAY_MS,
  type SanitizedGameState
} from '@xidach/shared';
import { ChibiAvatar } from './ChibiAvatar';
import { PlayingCard } from './PlayingCard';
import { TurnTimer } from './TurnTimer';
import { formatEvaluation, formatOutcome } from '../utils/format';

interface RoundResultOverlayProps {
  readonly game: SanitizedGameState;
  readonly selfId: string;
  readonly revealUntil: number | null;
  readonly serverOffsetMs: number;
  readonly isHost?: boolean;
  readonly onContinue: () => void;
  readonly onNextRound?: () => void;
}

export function RoundResultOverlay({
  game,
  selfId,
  revealUntil,
  serverOffsetMs,
  isHost = false,
  onContinue,
  onNextRound
}: RoundResultOverlayProps) {
  const dealer = game.players.find((p) => p.id === game.dealerId);
  const findPlayer = (id: string) => game.players.find((p) => p.id === id);

  let dealerWins = 0;
  let dealerLosses = 0;
  let draws = 0;
  for (const r of game.pairResults) {
    if (r.settledBy === 'DISCONNECT_FORFEIT') continue;
    if (r.outcome === 'DEALER_WIN') dealerWins += 1;
    else if (r.outcome === 'PLAYER_WIN') dealerLosses += 1;
    else draws += 1;
  }

  const hasPenalty = game.penaltyQueue.length > 0 && game.phase === 'PENALTY';
  const dealerMustShoot = dealer ? game.penaltyQueue.includes(dealer.id) : false;

  // Group consecutive queue entries for readable display (e.g. "1. Mèo Mướp (×2 phát)")
  const groupedQueue: Array<{ playerId: string; count: number }> = [];
  for (const id of game.penaltyQueue) {
    const last = groupedQueue[groupedQueue.length - 1];
    if (last && last.playerId === id) {
      last.count += 1;
    } else {
      groupedQueue.push({ playerId: id, count: 1 });
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Kết quả ván ${game.roundNumber}`}
    >
      <div className="panel-card modal-panel showdown-card">
        <div className="showdown-header">
          <h2 className="showdown-title">📊 Kết quả ván {game.roundNumber}</h2>
          <p className="showdown-sub">
            {hasPenalty
              ? 'Xem bài thắng thua trước khi vào vòng quay sinh tử'
              : 'Không ai phải quay cò ở ván này!'}
          </p>
        </div>

        {dealer && (
          <div className="showdown-dealer">
            <div className="showdown-actor">
              <ChibiAvatar
                characterId={dealer.characterId}
                size={52}
                mood={dealerMustShoot ? 'tense' : 'happy'}
              />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '18px' }}>
                    {dealer.name} {dealer.id === selfId ? '(Bạn)' : ''}
                  </strong>
                  <span className="badge badge-dealer">★ Nhà cái</span>
                </div>
                <div style={{ fontSize: '14px', color: '#fde68a', fontWeight: 700 }}>
                  {formatEvaluation(dealer.evaluation)} • Thắng {dealerWins} • Thua {dealerLosses}
                  {draws > 0 ? ` • Hòa ${draws}` : ''}
                </div>
              </div>
            </div>
            {dealer.hand.length > 0 && (
              <div className="showdown-cards">
                {dealer.hand.map((card, idx) => (
                  <PlayingCard key={`dealer-${idx}`} card={card} compact />
                ))}
              </div>
            )}
          </div>
        )}

        <div className="showdown-list">
          {game.pairResults.map((pair) => {
            const player = findPlayer(pair.playerId);
            if (!player) return null;
            const outcome = formatOutcome(pair.outcome);
            const isSelf = player.id === selfId;
            return (
              <div
                key={pair.playerId}
                className={`showdown-row ${isSelf ? 'is-self' : ''}`}
              >
                <div className="showdown-row-left">
                  <ChibiAvatar
                    characterId={player.characterId}
                    size={42}
                    mood={
                      pair.outcome === 'PLAYER_WIN'
                        ? 'happy'
                        : pair.outcome === 'DEALER_WIN'
                          ? 'tense'
                          : 'idle'
                    }
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: '15px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span>{player.name} {isSelf ? '(Bạn)' : ''}</span>
                      {pair.stakes > 1 && (
                        <span className="badge badge-stakes">🔥 ×{pair.stakes}</span>
                      )}
                    </div>
                    <div style={{ fontSize: '14px', color: 'var(--text-muted)', fontWeight: 600 }}>
                      {pair.settledBy === 'DEALER_FOLD' || pair.playerEval === null ? (
                        <span>🏳️ Cái không theo (bài giữ kín)</span>
                      ) : (
                        <>
                          {formatEvaluation(pair.playerEval)}
                          {pair.dealerEval &&
                            pair.dealerEval.score !== dealer?.evaluation?.score && (
                              <span> (lúc xét Cái: {formatEvaluation(pair.dealerEval)})</span>
                            )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="showdown-row-right">
                  {pair.playerHand !== null && pair.playerHand.length > 0 && (
                    <div className="showdown-cards">
                      {pair.playerHand.map((card, idx) => (
                        <PlayingCard key={`${pair.playerId}-${idx}`} card={card} compact />
                      ))}
                    </div>
                  )}
                  <span className={`badge ${outcome.badgeClass}`}>
                    {pair.settledBy === 'DEALER_FOLD'
                      ? '▲ Thắng (Bỏ kèo)'
                      : `${outcome.symbol} ${outcome.label}`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {hasPenalty ? (
          <>
            <div className="showdown-penalty-box">
              <div style={{ fontWeight: 800, color: '#fecaca', marginBottom: '4px' }}>
                🎰 Thứ tự quay cò ({game.penaltyQueue.length} phát):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {groupedQueue.map((entry, idx) => {
                  const p = findPlayer(entry.playerId);
                  const isDealerShooter = entry.playerId === game.dealerId;
                  return (
                    <span key={`${entry.playerId}-${idx}`} className="badge badge-lose">
                      {idx + 1}. {p?.name ?? 'Người chơi'}
                      {isDealerShooter ? ' (Cái)' : ''}
                      {entry.count > 1 ? ` ×${entry.count} phát` : ''}
                    </span>
                  );
                })}
              </div>
            </div>

            {revealUntil !== null && (
              <TurnTimer
                deadlineAt={revealUntil}
                totalMs={PENALTY_REVEAL_DELAY_MS}
                serverOffsetMs={serverOffsetMs}
                label="Vào vòng quay sau"
              />
            )}

            <button
              type="button"
              className="btn btn-primary btn-lg"
              style={{ width: '100%' }}
              onClick={onContinue}
            >
              Vào vòng quay ngay →
            </button>
          </>
        ) : (
          <>
            <div
              className="showdown-penalty-box"
              style={{
                background: 'rgba(20, 83, 45, 0.45)',
                borderColor: 'rgba(74, 222, 128, 0.65)',
                color: '#bbf7d0',
                fontWeight: 700
              }}
            >
              🎉 Ván này cả bàn bình an, không ai phải quay cò!
            </div>

            {revealUntil !== null && (
              <TurnTimer
                deadlineAt={revealUntil}
                totalMs={ROUND_END_DELAY_MS}
                serverOffsetMs={serverOffsetMs}
                label="Ván mới tự bắt đầu sau"
              />
            )}

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {isHost && onNextRound && (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  style={{ flex: 1 }}
                  onClick={onNextRound}
                >
                  Ván tiếp theo →
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-lg"
                style={{ flex: isHost ? undefined : 1 }}
                onClick={onContinue}
              >
                Xem lại bàn
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
