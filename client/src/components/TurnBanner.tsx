import type { RoundPhase } from '@xidach/shared';

interface TurnBannerProps {
  readonly phase: RoundPhase;
  readonly visibleKey: number;
}

export function TurnBanner({ phase, visibleKey }: TurnBannerProps) {
  let title = 'ĐẾN LƯỢT BẠN!';
  let subtitle = 'Hãy rút thêm hoặc dằn bài';
  let variant = 'player';

  if (phase === 'DEALER_TURN') {
    title = 'LƯỢT NHÀ CÁI!';
    subtitle = 'Rút bài hoặc bấm Xét bài từng người';
    variant = 'dealer';
  } else if (phase === 'PENALTY') {
    title = 'BÓP CÒ SINH TỬ!';
    subtitle = 'Đến lượt bạn thử vận may với ổ đạn';
    variant = 'penalty';
  }

  return (
    <div
      key={visibleKey}
      className={`turn-banner turn-banner-${variant} anim-turn-banner`}
      role="status"
      aria-live="assertive"
    >
      <div className="turn-banner-title">{title}</div>
      <div className="turn-banner-sub">{subtitle}</div>
    </div>
  );
}
