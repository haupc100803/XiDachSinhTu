import { useEffect, useState } from 'react';

interface TurnTimerProps {
  readonly deadlineAt: number;
  readonly totalMs: number;
  readonly serverOffsetMs: number;
  readonly label?: string;
}

export function TurnTimer({
  deadlineAt,
  totalMs,
  serverOffsetMs,
  label = 'Thời gian'
}: TurnTimerProps) {
  const [now, setNow] = useState(() => Date.now() + serverOffsetMs);

  useEffect(() => {
    const tick = () => setNow(Date.now() + serverOffsetMs);
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [deadlineAt, serverOffsetMs]);

  const remainingMs = Math.max(0, deadlineAt - now);
  const seconds = Math.ceil(remainingMs / 1000);
  const pct = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));
  const urgent = seconds <= 5;

  return (
    <div className={`turn-timer ${urgent ? 'urgent' : ''}`} role="timer" aria-live="off">
      <div className="turn-timer-row">
        <span>{urgent ? '⚠ ' : ''}{label}</span>
        <span>{seconds}s</span>
      </div>
      <div className="turn-timer-track">
        <div className="turn-timer-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
