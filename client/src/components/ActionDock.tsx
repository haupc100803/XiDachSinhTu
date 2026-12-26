import {
  canDealerCheck,
  canDealerHit,
  canPlayerHit,
  canPlayerStand,
  MAX_PAIR_STAKES,
  type Card,
  type ChatBroadcast,
  type PairResult,
  type SanitizedGameState,
  type SanitizedPlayerState
} from '@xidach/shared';
import { ChibiAvatar } from './ChibiAvatar';
import { PlayingCard } from './PlayingCard';
import { RevolverCylinder } from './RevolverCylinder';
import { SocialBar } from './SocialBar';
import { formatEvaluation, formatOutcome } from '../utils/format';

interface ActionDockProps {
  readonly game: SanitizedGameState;
  readonly selfPlayer: SanitizedPlayerState;
  readonly isHost: boolean;
  readonly nextRoundAt: number | null;
  readonly serverOffsetMs: number;
  readonly busy: boolean;
  readonly revealedIndices: ReadonlySet<number>;
  readonly chatMessages: readonly ChatBroadcast[];
  readonly onFlipCard: (index: number) => void;
  readonly onFlipAll: () => void;
  readonly onHit: () => void;
  readonly onStand: () => void;
  readonly onRaiseStakes: () => void;
  readonly onCheckAll: () => void;
  readonly onPullTrigger: () => void;
  readonly onNextRound: () => void;
  readonly onSendEmote: (emoteId: string) => void;
  readonly onSendChat: (payload: { presetId?: string; message?: string }) => void;
}

export function ActionDock({
  game,
  selfPlayer,
  isHost,
  nextRoundAt,
  serverOffsetMs,
  busy,
  revealedIndices,
  chatMessages,
  onFlipCard,
  onFlipAll,
  onHit,
  onStand,
  onRaiseStakes,
  onCheckAll,
  onPullTrigger,
  onNextRound,
  onSendEmote,
  onSendChat
}: ActionDockProps) {
  const isDealer = game.dealerId === selfPlayer.id;
  const isMyTurn = game.currentTurnPlayerId === selfPlayer.id;
  const isMyPenalty = isMyTurn && game.phase === 'PENALTY';
  const myCards = selfPlayer.hand.filter((c): c is Card => c !== null);
  const myEval = selfPlayer.evaluation;
  const myPair: PairResult | undefined = game.pairResults.find(
    (r) => r.playerId === selfPlayer.id
  );
  const outcomeInfo = myPair ? formatOutcome(myPair.outcome) : null;

  // Force all own cards face-up once revealed on table, in penalty, or after round ends
  const forceAllRevealed =
    selfPlayer.cardsRevealed ||
    game.phase === 'PENALTY' ||
    game.phase === 'ROUND_END' ||
    game.phase === 'MATCH_END';

  const flippedCount = forceAllRevealed
    ? selfPlayer.hand.length
    : selfPlayer.hand.filter((_, idx) => revealedIndices.has(idx)).length;
  const unflippedCount = Math.max(0, selfPlayer.hand.length - flippedCount);
  const allFlipped = unflippedCount === 0;

  const isBusted = allFlipped && myEval?.category === 'BUST';
  const unsettledOpponentsCount = game.players.filter(
    (p) => p.id !== game.dealerId && p.alive && !p.settled
  ).length;
  const isMaxOr21Player =
    allFlipped &&
    (myEval?.category === 'NGU_LINH' ||
      myEval?.score === 21 ||
      selfPlayer.hand.length >= 5);
  const isDealerFull = allFlipped && selfPlayer.hand.length >= 5;

  // Wait for player to flip their card before enabling further HIT/STAND/CHECK (no accidental double-hit on bust & zero spoiler)
  const canHitPlayer =
    isMyTurn &&
    game.phase === 'PLAYER_TURN' &&
    allFlipped &&
    canPlayerHit(myCards) &&
    !busy;
  const canStandNow =
    isMyTurn && game.phase === 'PLAYER_TURN' && allFlipped && canPlayerStand(myCards) && !busy;

  const canDealerHitNow =
    isMyTurn &&
    game.phase === 'DEALER_TURN' &&
    allFlipped &&
    canDealerHit(myCards) &&
    !busy;
  const canDealerCheckNow =
    isMyTurn && game.phase === 'DEALER_TURN' && allFlipped && canDealerCheck(myCards) && !busy;

  const scoreClass = !allFlipped
    ? 'score-pill hidden'
    : myEval?.category === 'BUST'
      ? 'score-pill bust'
      : myEval?.category === 'XI_BANG' ||
          myEval?.category === 'XI_DACH' ||
          myEval?.category === 'NGU_LINH'
        ? 'score-pill special'
        : 'score-pill';

  const dockClass = [
    'action-dock',
    isMyPenalty ? 'is-my-penalty' : isMyTurn ? 'is-my-turn' : ''
  ]
    .filter(Boolean)
    .join(' ');

  const nextRoundSeconds =
    nextRoundAt !== null
      ? Math.max(0, Math.ceil((nextRoundAt - (Date.now() + serverOffsetMs)) / 1000))
      : null;

  return (
    <section className={dockClass} aria-label="Bài của bạn và nút hành động">
      <div className="dock-row">
        <div className="self-hand-area">
          <ChibiAvatar
            characterId={selfPlayer.characterId}
            size={54}
            mood={
              !selfPlayer.alive
                ? 'ko'
                : isMyPenalty || isBusted
                  ? 'tense'
                  : allFlipped && outcomeInfo?.label === 'Thắng'
                    ? 'happy'
                    : 'idle'
            }
          />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: '18px' }}>{selfPlayer.name} (Bạn)</strong>
              {isDealer && <span className="badge badge-dealer">★ Nhà cái</span>}
              {selfPlayer.alive && selfPlayer.stakes > 1 && (
                <span className="badge badge-stakes">🔥 Kèo ×{selfPlayer.stakes} phát</span>
              )}
              {isMyTurn && !isMyPenalty && (
                <span className="badge badge-my-turn">▶ Lượt của bạn</span>
              )}
              {!selfPlayer.alive && <span className="badge badge-ko">✖ Chế độ xem</span>}
              {outcomeInfo && (
                <span className={`badge ${outcomeInfo.badgeClass}`}>
                  {outcomeInfo.symbol} {outcomeInfo.label}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
              <RevolverCylinder revolver={selfPlayer.revolver} />
              {selfPlayer.alive && selfPlayer.hand.length > 0 && (
                <span className={scoreClass} aria-live="polite">
                  {allFlipped
                    ? formatEvaluation(myEval)
                    : flippedCount === 0
                      ? '?? điểm'
                      : `Chạm lật (${flippedCount}/${selfPlayer.hand.length})`}
                </span>
              )}
            </div>
          </div>

          {selfPlayer.alive && selfPlayer.hand.length > 0 && (
            <div className="self-cards-wrap">
              <div className="self-cards">
                {selfPlayer.hand.map((card, idx) => {
                  const isFaceDown = !forceAllRevealed && !revealedIndices.has(idx);
                  return (
                    <PlayingCard
                      key={`r${game.roundNumber}-c${idx}`}
                      card={card}
                      faceDown={isFaceDown}
                      interactive={isFaceDown}
                      showPeekHint={isFaceDown}
                      dealDelayMs={idx < 2 ? idx * 120 : 0}
                      onFlip={() => onFlipCard(idx)}
                    />
                  );
                })}
              </div>
              {unflippedCount > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: '48px', padding: '6px 14px', fontSize: '14px' }}
                  onClick={onFlipAll}
                >
                  👀 Lật hết ({unflippedCount})
                </button>
              )}
            </div>
          )}
        </div>

        <div className="dock-actions">
          {!selfPlayer.alive && (
            <span className="badge badge-ko">
              Bạn đã bị loại — đang theo dõi ván đấu
            </span>
          )}

          {selfPlayer.alive && game.phase === 'PLAYER_TURN' && isMyTurn && (
            <>
              {!allFlipped ? (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={onFlipAll}
                >
                  👀 Lật bài để tiếp tục
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    disabled={!canHitPlayer}
                    onClick={onHit}
                  >
                    {isBusted ? 'Đã quắc' : isMaxOr21Player ? 'Đã đủ bài' : 'Rút bài'}
                  </button>
                  <button
                    type="button"
                    className={`btn ${isBusted ? 'btn-danger' : 'btn-safe'} btn-lg`}
                    disabled={!canStandNow}
                    onClick={onStand}
                  >
                    {isBusted
                      ? 'Qua lượt tiếp theo →'
                      : isMaxOr21Player
                        ? 'Dằn & Qua lượt →'
                        : canStandNow
                          ? 'Dằn bài'
                          : 'Cần ≥ 16'}
                  </button>
                  {!isBusted && (
                    <button
                      type="button"
                      className="btn btn-danger btn-lg"
                      disabled={busy || selfPlayer.stakes >= MAX_PAIR_STAKES}
                      onClick={onRaiseStakes}
                      title="Tố thêm +1 phát cò quay với nhà cái nếu bên thua bị phạt"
                    >
                      {selfPlayer.stakes >= MAX_PAIR_STAKES
                        ? `🔥 Tối đa ×${MAX_PAIR_STAKES}`
                        : `🔥 Tố +1 (×${selfPlayer.stakes + 1})`}
                    </button>
                  )}
                </>
              )}
            </>
          )}

          {selfPlayer.alive && game.phase === 'DEALER_TURN' && isMyTurn && (
            <>
              {!allFlipped ? (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={onFlipAll}
                >
                  👀 Lật bài để tiếp tục
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    disabled={!canDealerHitNow}
                    onClick={onHit}
                  >
                    {isBusted ? 'Đã quắc' : isDealerFull ? 'Đủ 5 lá' : 'Rút bài'}
                  </button>
                  <button
                    type="button"
                    className={`btn ${isBusted ? 'btn-danger' : 'btn-safe'} btn-lg`}
                    disabled={!canDealerCheckNow}
                    onClick={onCheckAll}
                  >
                    {isBusted
                      ? 'Xét bài & kết thúc ván →'
                      : canDealerCheckNow
                        ? 'Xét tất cả →'
                        : 'Cần ≥ 15'}
                  </button>
                </>
              )}
            </>
          )}

          {selfPlayer.alive && isMyPenalty && (
            <button
              type="button"
              className="btn btn-danger btn-lg"
              disabled={busy}
              onClick={onPullTrigger}
            >
              🎰 QUAY CÒ!
            </button>
          )}

          {game.phase === 'ROUND_END' && (
            <>
              {isHost ? (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  disabled={busy}
                  onClick={onNextRound}
                >
                  Ván tiếp theo {nextRoundSeconds !== null ? `(${nextRoundSeconds}s)` : ''}
                </button>
              ) : (
                <span className="badge badge-turn">
                  Sang ván mới sau {nextRoundSeconds ?? 0}s...
                </span>
              )}
            </>
          )}

          {selfPlayer.alive &&
            !isMyTurn &&
            game.phase !== 'ROUND_END' &&
            game.phase !== 'MATCH_END' && (
              <span className="badge badge-draw">
                {game.phase === 'PENALTY'
                  ? 'Đang chờ người thua quay cò...'
                  : 'Đang chờ đến lượt...'}
              </span>
            )}

          <SocialBar
            mode="compact"
            chatMessages={chatMessages}
            onSendEmote={onSendEmote}
            onSendChat={onSendChat}
          />
        </div>
      </div>

      {selfPlayer.alive && game.phase === 'PLAYER_TURN' && isMyTurn && isBusted && (
        <div style={{ fontSize: '14px', color: '#fecaca', fontWeight: 700 }}>
          Ôi quắc rồi! Không thể rút thêm — bấm <strong>Qua lượt tiếp theo →</strong> để nhường bàn nhé!
        </div>
      )}

      {selfPlayer.alive && game.phase === 'DEALER_TURN' && isMyTurn && isBusted && (
        <div style={{ fontSize: '14px', color: '#fecaca', fontWeight: 700 }}>
          Nhà cái đã quắc! Còn <strong>{unsettledOpponentsCount}</strong> nhà con chưa xét —
          bấm <strong>Xét bài</strong> từng người hoặc bấm <strong>Xét bài &amp; kết thúc ván →</strong>.
        </div>
      )}

      {selfPlayer.alive && game.phase === 'DEALER_TURN' && isMyTurn && canDealerCheckNow && !isBusted && (
        <div style={{ fontSize: '14px', color: '#fde68a', fontWeight: 700 }}>
          Còn <strong>{unsettledOpponentsCount}</strong> nhà con chưa xét — bấm <strong>Xét bài</strong>{' '}
          trên ghế từng người hoặc bấm <strong>Xét tất cả →</strong>.
        </div>
      )}
    </section>
  );
}
