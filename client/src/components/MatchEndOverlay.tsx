import type { SanitizedGameState } from '@xidach/shared';
import { ChibiAvatar } from './ChibiAvatar';
import { RevolverCylinder } from './RevolverCylinder';

interface MatchEndOverlayProps {
  readonly game: SanitizedGameState;
  readonly isHost: boolean;
  readonly busy: boolean;
  readonly onRematch: () => void;
  readonly onReturnToLobby: () => void;
  readonly onLeave: () => void;
}

export function MatchEndOverlay({
  game,
  isHost,
  busy,
  onRematch,
  onReturnToLobby,
  onLeave
}: MatchEndOverlayProps) {
  const winner = game.players.find((p) => p.id === game.winnerId);
  const standings = game.players.slice().sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    return (b.eliminatedAtRound ?? 0) - (a.eliminatedAtRound ?? 0);
  });

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Kết quả trận đấu">
      <div className="panel-card modal-panel" style={{ textAlign: 'center' }}>
        <h2
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: '34px',
            margin: '0 0 8px',
            color: '#fde047'
          }}
        >
          🎉 Người sống sót cuối cùng!
        </h2>

        {winner && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
            <ChibiAvatar characterId={winner.characterId} size={96} mood="happy" />
            <div style={{ fontSize: '24px', fontWeight: 800 }}>{winner.name}</div>
            <RevolverCylinder revolver={winner.revolver} />
          </div>
        )}

        <div
          style={{
            marginTop: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            textAlign: 'left'
          }}
        >
          {standings.map((p, idx) => (
            <div
              key={p.id}
              className="history-pair"
              style={{
                padding: '8px 12px',
                borderRadius: '12px',
                background: p.alive ? 'rgba(20, 83, 45, 0.5)' : 'rgba(255, 255, 255, 0.05)',
                border: '1px solid var(--border-soft)'
              }}
            >
              <span>
                <strong>#{idx + 1}</strong> {p.name}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <RevolverCylinder revolver={p.revolver} />
                {p.alive ? (
                  <span className="badge badge-win">★ Thắng</span>
                ) : (
                  <span className="badge badge-ko">
                    Loại ván {p.eliminatedAtRound ?? '?'}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div
          style={{
            marginTop: '20px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: '10px'
          }}
        >
          {isHost ? (
            <>
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={busy}
                onClick={onRematch}
              >
                Chơi trận mới
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={onReturnToLobby}
              >
                Về sảnh chờ
              </button>
            </>
          ) : (
            <span className="badge badge-turn">Đang chờ chủ phòng quyết định...</span>
          )}
          <button type="button" className="btn btn-ghost" onClick={onLeave}>
            Rời phòng
          </button>
        </div>
      </div>
    </div>
  );
}
