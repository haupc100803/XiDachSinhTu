import { useEffect, useState } from 'react';

interface ReconnectBannerProps {
  readonly visible: boolean;
  readonly deadlineAt: number | null;
  readonly onRetry: () => void;
}

export function ReconnectBanner({ visible, deadlineAt, onRetry }: ReconnectBannerProps) {
  const [secondsLeft, setSecondsLeft] = useState(60);

  useEffect(() => {
    if (!visible) return;
    const target = deadlineAt ?? Date.now() + 60_000;
    const tick = () => {
      setSecondsLeft(Math.max(0, Math.ceil((target - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [visible, deadlineAt]);

  if (!visible) return null;

  return (
    <div className="reconnect-banner" role="alert" aria-live="polite">
      <span>
        📡 Mất kết nối — giữ chỗ trong <strong>{secondsLeft}s</strong>
      </span>
      <button type="button" className="btn btn-primary" onClick={onRetry}>
        Kết nối lại
      </button>
    </div>
  );
}
