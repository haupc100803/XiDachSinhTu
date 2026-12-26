import type { PublicRevolverState } from '@xidach/shared';

interface RevolverCylinderProps {
  readonly revolver: PublicRevolverState;
}

export function RevolverCylinder({ revolver }: RevolverCylinderProps) {
  const angles = [0, 60, 120, 180, 240, 300];
  return (
    <span
      className={`revolver-badge ${revolver.exploded ? 'exploded' : ''}`}
      title={`Đã bóp ${revolver.chambersFired}/${revolver.chambersTotal} ổ đạn`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r="10"
          fill={revolver.exploded ? '#991b1b' : '#334155'}
          stroke={revolver.exploded ? '#fca5a5' : '#fbbf24'}
          strokeWidth="1.6"
        />
        {angles.map((angle, idx) => {
          const rad = ((angle - 90) * Math.PI) / 180;
          const cx = 12 + Math.cos(rad) * 5.6;
          const cy = 12 + Math.sin(rad) * 5.6;
          const spent = idx < revolver.chambersFired;
          const isBlast = revolver.exploded && idx === revolver.chambersFired - 1;
          return (
            <circle
              key={angle}
              cx={cx}
              cy={cy}
              r="2.1"
              fill={isBlast ? '#fde047' : spent ? '#0f172a' : '#f8fafc'}
              stroke="#0f172a"
              strokeWidth="0.6"
            />
          );
        })}
        <circle cx="12" cy="12" r="1.6" fill="#fbbf24" />
      </svg>
      <span>
        {revolver.exploded
          ? 'BÙM!'
          : `${revolver.chambersFired}/${revolver.chambersTotal}`}
      </span>
    </span>
  );
}
