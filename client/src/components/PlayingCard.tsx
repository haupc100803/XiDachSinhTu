import type { Card } from '@xidach/shared';
import { getSuitSymbol, isRedSuit } from '../utils/format';

interface PlayingCardProps {
  readonly card: Card | null;
  readonly compact?: boolean;
  /** Forces the card to display face-down locally (for manual peek/flip). */
  readonly faceDown?: boolean;
  /** Makes an unflipped card clickable so the player can manually flip it. */
  readonly interactive?: boolean;
  /** Staggered entrance delay in milliseconds. */
  readonly dealDelayMs?: number;
  /** Optional hint label shown under unflipped cards (e.g. "Chạm lật"). */
  readonly showPeekHint?: boolean;
  readonly onFlip?: () => void;
}

export function PlayingCard({
  card,
  compact = false,
  faceDown = false,
  interactive = false,
  dealDelayMs = 0,
  showPeekHint = false,
  onFlip
}: PlayingCardProps) {
  const isFaceDown = card === null || faceDown;
  const symbol = card ? getSuitSymbol(card.suit) : '★';
  const red = card ? isRedSuit(card.suit) : false;

  const innerContent = (
    <div
      className={`card-3d ${compact ? 'compact' : ''} ${isFaceDown ? 'is-face-down' : ''} ${
        interactive && isFaceDown ? 'anim-peek-pulse' : ''
      }`}
    >
      <div className="card-3d-inner">
        {/* Front face */}
        <div
          className={`card-face card-front ${red ? 'is-red' : ''}`}
          aria-hidden={isFaceDown}
        >
          {card && (
            <>
              <div className="card-corner">
                <span>{card.rank}</span>
                <span>{symbol}</span>
              </div>
              <div className="card-center-suit" aria-hidden="true">
                {symbol}
              </div>
              <div className="card-corner card-corner-br" aria-hidden="true">
                <span>{card.rank}</span>
                <span>{symbol}</span>
              </div>
            </>
          )}
        </div>

        {/* Back face */}
        <div className="card-face card-back" aria-hidden={!isFaceDown}>
          <div className="card-back-emblem">
            <span aria-hidden="true" style={{ fontSize: compact ? '16px' : '22px' }}>
              ★
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  const slotStyle = dealDelayMs > 0 ? { animationDelay: `${dealDelayMs}ms` } : undefined;

  if (interactive && isFaceDown && onFlip) {
    return (
      <div className="card-slot self-card-item anim-deal" style={slotStyle}>
        <button
          type="button"
          className="card-flip-btn"
          aria-label="Chạm để lật lá bài này"
          onClick={onFlip}
        >
          {innerContent}
        </button>
        {showPeekHint && <span className="card-peek-hint">Chạm lật</span>}
      </div>
    );
  }

  return (
    <div
      className="card-slot anim-deal"
      style={slotStyle}
      aria-label={isFaceDown ? 'Lá bài úp' : `${card!.rank} ${card!.suit}`}
    >
      {innerContent}
    </div>
  );
}
