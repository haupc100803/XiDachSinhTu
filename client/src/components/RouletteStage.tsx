import { useEffect, useMemo, useState } from 'react';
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
  readonly shotProgressText?: string | null;
  readonly mode?: 'modal' | 'hud-3d';
  readonly onPullTrigger: () => void;
}

type SliceKind = 'SPENT' | 'MYSTERY' | 'SAFE' | 'BULLET';

interface WheelSlice {
  readonly index: number;
  readonly kind: SliceKind;
  readonly startDeg: number;
  readonly endDeg: number;
  readonly midDeg: number;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad)
  };
}

function describeSlicePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 0 1 ${end.x.toFixed(
    2
  )} ${end.y.toFixed(2)} Z`;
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
  shotProgressText = null,
  mode = 'modal',
  onPullTrigger
}: RouletteStageProps) {
  const firedChambers = result ? result.chambersFired : targetPlayer.revolver.chambersFired;
  const totalChambers = result ? result.chambersTotal : targetPlayer.revolver.chambersTotal;
  const spentBeforeShot = result ? Math.max(0, result.chambersFired - 1) : targetPlayer.revolver.chambersFired;
  const remainingCount = Math.max(1, totalChambers - spentBeforeShot);
  const oddsPercent = Math.round((1 / remainingCount) * 100);
  const isHit = status === 'result' && result?.fired === true;
  const isSafe = status === 'result' && result?.fired === false;

  // Compute deterministic gacha wheel layout once per shot so it never shifts mid-spin.
  const wheelPlan = useMemo(() => {
    const slices: WheelSlice[] = [];
    const total = Math.max(6, totalChambers);
    const step = 360 / total;

    if (!result) {
      for (let i = 0; i < total; i += 1) {
        const startDeg = i * step;
        const endDeg = startDeg + step;
        slices.push({
          index: i,
          kind: i < spentBeforeShot ? 'SPENT' : 'MYSTERY',
          startDeg,
          endDeg,
          midDeg: startDeg + step / 2
        });
      }
      return { slices, targetIndex: spentBeforeShot, finalRotationDeg: 0 };
    }

    // Place 1 BULLET slice among remaining active indices
    const activeIndices: number[] = [];
    for (let i = spentBeforeShot; i < total; i += 1) {
      activeIndices.push(i);
    }
    const seed =
      result.playerId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) +
      result.chambersFired * 31;
    const bulletIndex = activeIndices[seed % activeIndices.length]!;
    const safeIndices = activeIndices.filter((i) => i !== bulletIndex);
    const targetIndex = result.fired
      ? bulletIndex
      : safeIndices[(seed + 7) % Math.max(1, safeIndices.length)] ?? bulletIndex;

    for (let i = 0; i < total; i += 1) {
      const startDeg = i * step;
      const endDeg = startDeg + step;
      let kind: SliceKind = 'SAFE';
      if (i < spentBeforeShot) kind = 'SPENT';
      else if (i === bulletIndex) kind = 'BULLET';
      slices.push({
        index: i,
        kind,
        startDeg,
        endDeg,
        midDeg: startDeg + step / 2
      });
    }

    // Bring target slice's midpoint cleanly under the 12 o'clock pointer after 6 full spins.
    const targetMid = targetIndex * step + step / 2;
    const baseLanding = (360 - targetMid) % 360;
    const jitter = ((seed % 19) - 9) * 1.1; // strictly inside [-9.9, +9.9] deg
    const finalRotationDeg = 6 * 360 + baseLanding + jitter;

    return { slices, targetIndex, finalRotationDeg };
  }, [result, spentBeforeShot, totalChambers]);

  const [rotationDeg, setRotationDeg] = useState(0);

  useEffect(() => {
    if (status === 'aiming') {
      setRotationDeg(0);
      return;
    }
    if (status === 'spinning') {
      setRotationDeg(0);
      const raf1 = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setRotationDeg(wheelPlan.finalRotationDeg);
        });
      });
      return () => window.cancelAnimationFrame(raf1);
    }
    if (status === 'result') {
      setRotationDeg(wheelPlan.finalRotationDeg);
    }
  }, [status, wheelPlan.finalRotationDeg]);

  let mood: AvatarMood = 'tense';
  if (isHit) mood = 'ko';
  else if (isSafe) mood = 'happy';

  const getSliceStyle = (kind: SliceKind, isLanded: boolean) => {
    switch (kind) {
      case 'SPENT':
        return { fill: '#1e293b', label: 'ĐÃ BẮN', icon: '○', textColor: '#94a3b8' };
      case 'MYSTERY':
        return { fill: '#334155', label: 'ẨN', icon: '?', textColor: '#fde68a' };
      case 'BULLET':
        return {
          fill: isLanded ? '#dc2626' : '#991b1b',
          label: 'BÙM!',
          icon: '💥',
          textColor: '#fef08a'
        };
      case 'SAFE':
        return {
          fill: isLanded ? '#16a34a' : '#14532d',
          label: 'THOÁT',
          icon: '✨',
          textColor: '#dcfce7'
        };
    }
  };

  const isHud3d = mode === 'hud-3d';

  return (
    <div
      className={isHud3d ? 'roulette-3d-dock' : 'modal-backdrop roulette-backdrop'}
      role="dialog"
      aria-modal={isHud3d ? 'false' : 'true'}
      aria-label="Vòng quay sinh tử"
    >
      <div
        className={`roulette-card ${isHud3d ? 'is-hud-3d' : ''} ${
          isHit ? 'is-hit anim-stage-shake' : isSafe ? 'is-safe' : ''
        }`}
      >
        <div className="roulette-kicker">
          {status === 'result'
            ? isHit
              ? '💥 TRÚNG ĐẠN CHÍ MẠNG!'
              : '😮‍💨 TÁCH! THOÁT NẠN!'
            : status === 'spinning'
              ? '🎰 ĐANG QUAY Ổ ĐẠN...'
              : '🎯 VÒNG QUAY SINH TỬ'}
        </div>

        <div className="roulette-actor">
          <div className={`roulette-avatar-wrap ${isHit ? 'is-hit' : ''}`}>
            <ChibiAvatar characterId={targetPlayer.characterId} size={74} mood={mood} />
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
              Ổ đạn: <strong>{firedChambers}/{totalChambers}</strong>
              {status !== 'result' && (
                <span> • Tỉ lệ BÙM: <strong>{oddsPercent}%</strong></span>
              )}
              {shotProgressText && (
                <span className="badge badge-stakes" style={{ marginLeft: '6px' }}>
                  {shotProgressText}
                </span>
              )}
            </div>
            {reasonText && <div className="roulette-reason">{reasonText}</div>}
          </div>
        </div>

        {/* Gacha-style 6-chamber roulette wheel */}
        <div className="gacha-wheel-stage" aria-hidden="true">
          <div className="gacha-pointer">▼</div>
          <svg
            viewBox="0 0 260 260"
            className={`gacha-wheel-svg ${status === 'spinning' ? 'is-spinning' : ''}`}
            style={{ transform: `rotate(${rotationDeg}deg)` }}
          >
            {/* Outer brass bezel */}
            <circle cx="130" cy="130" r="124" fill="#78350f" stroke="#fde047" strokeWidth="5" />
            <circle cx="130" cy="130" r="114" fill="#0f172a" />

            {wheelPlan.slices.map((slice) => {
              const isLanded = status === 'result' && slice.index === wheelPlan.targetIndex;
              const style = getSliceStyle(slice.kind, isLanded);
              const labelPos = polarToCartesian(130, 130, 72, slice.midDeg);
              const iconPos = polarToCartesian(130, 130, 92, slice.midDeg);
              const isMysteryAlt = slice.kind === 'MYSTERY' && slice.index % 2 === 1;
              return (
                <g key={slice.index}>
                  <path
                    d={describeSlicePath(130, 130, 112, slice.startDeg, slice.endDeg)}
                    fill={isMysteryAlt ? '#475569' : style.fill}
                    stroke={isLanded ? '#fde047' : '#fbbf24'}
                    strokeWidth={isLanded ? '4.5' : '2.2'}
                  />
                  <text
                    x={iconPos.x}
                    y={iconPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="20"
                    fontWeight="800"
                    fill={style.textColor}
                    transform={`rotate(${slice.midDeg} ${iconPos.x} ${iconPos.y})`}
                  >
                    {style.icon}
                  </text>
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="14"
                    fontWeight="800"
                    fill={style.textColor}
                    transform={`rotate(${slice.midDeg} ${labelPos.x} ${labelPos.y})`}
                  >
                    {style.label}
                  </text>
                </g>
              );
            })}

            {/* Center hub */}
            <circle cx="130" cy="130" r="28" fill="#1e293b" stroke="#fbbf24" strokeWidth="4" />
            <text
              x="130"
              y="130"
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="20"
              fill="#fde047"
            >
              🔫
            </text>
          </svg>
        </div>

        {/* Status headline / CTA */}
        {status === 'result' && result ? (
          <div className={`roulette-result-box ${isHit ? 'hit' : 'safe'}`}>
            {isHit
              ? `${targetPlayer.name} đã trúng đạn và bị loại (chuyển sang chế độ xem)!`
              : `${targetPlayer.name} thoát nạn ngoạn mục! (${result.chambersFired}/${result.chambersTotal})`}
          </div>
        ) : status === 'spinning' ? (
          <div className="roulette-result-box spinning">
            Vòng quay đang chậm dần... nín thở xem kim dừng ở đâu!
          </div>
        ) : (
          <>
            {turnDeadlineAt !== null && (
              <TurnTimer
                deadlineAt={turnDeadlineAt}
                totalMs={totalMs}
                serverOffsetMs={serverOffsetMs}
                label={isSelfTarget ? 'Tự quay sau' : 'Đang đếm ngược'}
              />
            )}

            {isSelfTarget ? (
              <button
                type="button"
                className="btn btn-danger btn-lg roulette-fire-btn"
                disabled={busy}
                onClick={onPullTrigger}
              >
                {busy ? 'Đang khởi động...' : '🎰 QUAY CÒ NGAY!'}
              </button>
            ) : (
              <div className="roulette-waiting">
                Đang chờ <strong>{targetPlayer.name}</strong> bấm quay cò sinh tử...
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
