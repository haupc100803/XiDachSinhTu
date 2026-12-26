import type { PenaltyRecord, SanitizedPlayerState } from '@xidach/shared';
import { ChibiAvatar, type AvatarMood } from './ChibiAvatar';
import { TurnTimer } from './TurnTimer';

export type ShotStageStatus = 'aiming' | 'spinning' | 'result';

interface RouletteStageProps {
  readonly targetPlayer: SanitizedPlayerState;
  readonly isSelfTarget: boolean;
  readonly status: ShotStageStatus;
  readonly result: PenaltyRecord | null;
  readonly turnDeadlineAt: number | null;
  readonly totalMs: number;
  readonly serverOffsetMs: number;
  readonly busy: boolean;
  readonly reasonText?: string | null;
  readonly onPullTrigger: () => void;
}

export function RouletteStage({
  targetPlayer,
  isSelfTarget,
  status,
  result,
  turnDeadlineAt,
  totalMs,
  serverOffsetMs,
  busy,
  reasonText = null,
  onPullTrigger
}: RouletteStageProps) {
  const firedChambers = result ? result.chambersFired : targetPlayer.revolver.chambersFired;
  const totalChambers = result ? result.chambersTotal : targetPlayer.revolver.chambersTotal;
  const remaining = Math.max(1, totalChambers - targetPlayer.revolver.chambersFired);
  const oddsPercent = Math.round((1 / remaining) * 100);
  const isHit = status === 'result' && result?.fired === true;
  const isSafe = status === 'result' && result?.fired === false;

  let mood: AvatarMood = 'tense';
  if (isHit) mood = 'ko';
  else if (isSafe) mood = 'happy';

  const angles = [0, 60, 120, 180, 240, 300];

  return (
    <div
      className="modal-backdrop roulette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Sân khấu cò quay sinh tử"
    >
      <div
        className={`roulette-card ${isHit ? 'is-hit anim-stage-shake' : isSafe ? 'is-safe' : ''}`}
      >
        <div className="roulette-kicker">
          {status === 'result'
            ? isHit
              ? '💥 PHÁT ĐẠN CHÍ MẠNG!'
              : '😮‍💨 PHÁT ĐẠN RỖNG!'
            : '🎯 CÒ QUAY SINH TỬ'}
        </div>

        <div className="roulette-actor">
          <div className={`roulette-avatar-wrap ${isHit ? 'is-hit' : ''}`}>
            <ChibiAvatar characterId={targetPlayer.characterId} size={86} mood={mood} />
            {isHit && (
              <div className="comic-burst anim-boom-burst" aria-hidden="true">
                BÙM!
              </div>
            )}
            {isSafe && (
              <div className="comic-safe anim-boom-burst" aria-hidden="true">
                TÁCH!
              </div>
            )}
          </div>
          <div>
            <div className="roulette-player-name">
              {targetPlayer.name} {isSelfTarget ? '(Bạn)' : ''}
            </div>
            <div className="roulette-odds">
              Ổ đạn đã bóp: <strong>{firedChambers}/{totalChambers}</strong>
              {status !== 'result' && (
                <span> • Tỉ lệ nổ: <strong>{oddsPercent}%</strong></span>
              )}
            </div>
            {reasonText && <div className="roulette-reason">{reasonText}</div>}
          </div>
        </div>

        {/* Stylized cartoon revolver + spinning cylinder */}
        <div className="roulette-gun-stage" aria-hidden="true">
          <svg
            viewBox="0 0 280 150"
            className="roulette-gun-svg"
            role="presentation"
          >
            {/* Cartoon wooden handle */}
            <path
              d="M 48 88 L 32 136 Q 30 144 42 144 L 66 142 Q 74 140 76 130 L 82 92 Z"
              fill="#7c3f1d"
              stroke="#2a1205"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path d="M 52 98 L 46 130" stroke="#a65a2e" strokeWidth="4" strokeLinecap="round" />

            {/* Trigger guard & trigger */}
            <path
              d="M 80 92 Q 96 116 122 92"
              fill="none"
              stroke="#475569"
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M 96 90 Q 100 100 94 104"
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="4"
              strokeLinecap="round"
            />

            {/* Barrel */}
            <rect
              x="148"
              y="46"
              width="98"
              height="28"
              rx="8"
              fill="#64748b"
              stroke="#1e293b"
              strokeWidth="4"
            />
            <rect x="158" y="52" width="76" height="6" rx="3" fill="#cbd5e1" opacity="0.65" />
            <rect x="234" y="38" width="8" height="10" rx="2" fill="#f59e0b" stroke="#1e293b" strokeWidth="2.5" />

            {/* Frame body */}
            <path
              d="M 62 56 L 156 44 L 156 94 L 74 94 Q 56 94 56 76 Q 56 60 62 56 Z"
              fill="#475569"
              stroke="#1e293b"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            {/* Brass hammer */}
            <path
              d="M 60 58 L 44 38 Q 48 32 58 38 L 72 52 Z"
              fill="#f59e0b"
              stroke="#1e293b"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />

            {/* Rotating 6-chamber cylinder */}
            <g className={status === 'spinning' ? 'anim-cylinder-spin' : ''}>
              <circle
                cx="124"
                cy="70"
                r="29"
                fill="#334155"
                stroke="#fbbf24"
                strokeWidth="3.5"
              />
              {angles.map((angle, idx) => {
                const rad = ((angle - 90) * Math.PI) / 180;
                const cx = 124 + Math.cos(rad) * 16.5;
                const cy = 70 + Math.sin(rad) * 16.5;
                const spent = idx < firedChambers;
                const blast = isHit && idx === firedChambers - 1;
                return (
                  <circle
                    key={angle}
                    cx={cx}
                    cy={cy}
                    r="6.2"
                    fill={blast ? '#fde047' : spent ? '#090d16' : '#e2e8f0'}
                    stroke="#0f172a"
                    strokeWidth="2"
                  />
                );
              })}
              <circle cx="124" cy="70" r="4.5" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.5" />
            </g>

            {/* Cartoon muzzle effect */}
            {isHit && (
              <g className="anim-boom-burst">
                <polygon
                  points="246,60 264,34 260,54 278,52 262,64 276,82 256,70 250,90 248,70 238,60"
                  fill="#fde047"
                  stroke="#ef4444"
                  strokeWidth="3"
                />
              </g>
            )}
            {isSafe && (
              <g className="anim-boom-burst" opacity="0.9">
                <circle cx="256" cy="58" r="10" fill="#e2e8f0" />
                <circle cx="266" cy="52" r="7" fill="#cbd5e1" />
              </g>
            )}
          </svg>
        </div>

        {/* Status headline / CTA */}
        {status === 'result' && result ? (
          <div className={`roulette-result-box ${isHit ? 'hit' : 'safe'}`}>
            {isHit
              ? `${targetPlayer.name} đã trúng đạn và bị loại (chuyển sang xem).`
              : `${targetPlayer.name} thoát nạn ngoạn mục! (${result.chambersFired}/${result.chambersTotal})`}
          </div>
        ) : status === 'spinning' ? (
          <div className="roulette-result-box spinning">
            Đang bóp cò... nín thở nhé!
          </div>
        ) : (
          <>
            {turnDeadlineAt !== null && (
              <TurnTimer
                deadlineAt={turnDeadlineAt}
                totalMs={totalMs}
                serverOffsetMs={serverOffsetMs}
                label={isSelfTarget ? 'Tự bóp sau' : 'Đang đếm ngược'}
              />
            )}

            {isSelfTarget ? (
              <button
                type="button"
                className="btn btn-danger btn-lg roulette-fire-btn"
                disabled={busy}
                onClick={onPullTrigger}
              >
                {busy ? 'Đang bóp cò...' : '🔫 BÓP CÒ NGAY!'}
              </button>
            ) : (
              <div className="roulette-waiting">
                Đang chờ <strong>{targetPlayer.name}</strong> lấy hết can đảm bóp cò...
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
