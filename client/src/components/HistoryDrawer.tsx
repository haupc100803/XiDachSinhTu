import type { SanitizedGameState } from '@xidach/shared';
import { formatEvaluation, formatOutcome } from '../utils/format';

interface HistoryDrawerProps {
  readonly open: boolean;
  readonly game: SanitizedGameState;
  readonly onClose: () => void;
}

export function HistoryDrawer({ open, game, onClose }: HistoryDrawerProps) {
  if (!open) return null;

  const findName = (id: string) => game.players.find((p) => p.id === id)?.name ?? 'Người chơi';
  const rounds = game.roundHistory.slice().reverse();

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer-panel"
        aria-label="Lịch sử ván đấu"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dock-row">
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '24px' }}>
            📜 Lịch sử ván
          </h2>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Đóng
          </button>
        </div>

        {rounds.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            Chưa có ván nào kết thúc. Chơi xong ván 1 lịch sử sẽ hiện tại đây!
          </p>
        ) : (
          rounds.map((round) => (
            <div key={round.roundNumber} className="history-round">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: '#fde047' }}>Ván {round.roundNumber}</strong>
                <span className="badge badge-dealer">Cái: {findName(round.dealerId)}</span>
              </div>

              {round.pairResults.map((pair, idx) => {
                const outcome = formatOutcome(pair.outcome);
                return (
                  <div key={`${pair.playerId}-${idx}`} className="history-pair">
                    <span>
                      <strong>{findName(pair.playerId)}</strong>:{' '}
                      {pair.settledBy === 'DEALER_FOLD' || pair.playerEval === null
                        ? '🏳️ Cái bỏ kèo (bài kín)'
                        : formatEvaluation(pair.playerEval)}
                    </span>
                    <span className={`badge ${outcome.badgeClass}`}>
                      {outcome.symbol} {outcome.label}
                    </span>
                  </div>
                );
              })}

              {round.penalties.length > 0 && (
                <div
                  style={{
                    borderTop: '1px solid var(--border-soft)',
                    paddingTop: '6px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                    fontSize: '14px'
                  }}
                >
                  {round.penalties.map((pen, idx) => (
                    <div key={`${pen.playerId}-${idx}`}>
                      🔫 <strong>{findName(pen.playerId)}</strong> ({pen.chambersFired}/
                      {pen.chambersTotal}):{' '}
                      {pen.fired ? (
                        <strong style={{ color: '#fca5a5' }}>TRÚNG ĐẠN — BỊ LOẠI!</strong>
                      ) : (
                        <span style={{ color: '#86efac' }}>Thoát nạn!</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </aside>
    </div>
  );
}
