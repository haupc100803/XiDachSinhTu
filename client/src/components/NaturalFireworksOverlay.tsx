import { useEffect, useRef } from 'react';
import type { Card, SanitizedPlayerState } from '@xidach/shared';
import { ChibiAvatar } from './ChibiAvatar';
import { PlayingCard } from './PlayingCard';

export interface NaturalWinnerItem {
  readonly player: SanitizedPlayerState;
  readonly isDealer: boolean;
  readonly category: 'XI_BANG' | 'XI_DACH';
  readonly cards: readonly Card[];
}

interface NaturalFireworksOverlayProps {
  readonly winners: readonly NaturalWinnerItem[];
  readonly reduceMotion: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  decay: number;
  color: string;
  radius: number;
}

const FIREWORK_COLORS = [
  '#fde047',
  '#f59e0b',
  '#ef4444',
  '#fb7185',
  '#4ade80',
  '#38bdf8',
  '#e879f9',
  '#fff7ed'
];

export function NaturalFireworksOverlay({
  winners,
  reduceMotion
}: NaturalFireworksOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      reduceMotion ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    const canvas = canvasRef.current;
    if (!canvas || prefersReduced) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const particles: Particle[] = [];
    const timers: number[] = [];

    const spawnBurst = (cx: number, cy: number, count: number) => {
      const mainColor =
        FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)]!;
      const accentColor =
        FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)]!;
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const speed = 2.4 + Math.random() * 5.2;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.8,
          alpha: 1,
          decay: 0.011 + Math.random() * 0.012,
          color: i % 3 === 0 ? accentColor : mainColor,
          radius: 2.2 + Math.random() * 2.6
        });
      }
    };

    const w = () => canvas.width;
    const h = () => canvas.height;
    const burstSchedule: Array<{ delay: number; rx: number; ry: number; count: number }> = [
      { delay: 0, rx: 0.24, ry: 0.28, count: 44 },
      { delay: 180, rx: 0.76, ry: 0.26, count: 44 },
      { delay: 420, rx: 0.5, ry: 0.2, count: 56 },
      { delay: 780, rx: 0.2, ry: 0.56, count: 40 },
      { delay: 1050, rx: 0.8, ry: 0.54, count: 40 },
      { delay: 1450, rx: 0.42, ry: 0.34, count: 48 },
      { delay: 1800, rx: 0.62, ry: 0.28, count: 48 }
    ];

    burstSchedule.forEach((b) => {
      const id = window.setTimeout(() => {
        spawnBurst(w() * b.rx, h() * b.ry, b.count);
      }, b.delay);
      timers.push(id);
    });

    let rafId = 0;
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i]!;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.085;
        p.alpha -= p.decay;

        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [reduceMotion]);

  if (winners.length === 0) return null;

  const hasXiBang = winners.some((w) => w.category === 'XI_BANG');
  const headline = hasXiBang ? 'BÙM! XÌ BÀNG!' : 'BÙM! XÌ DÁCH!';

  return (
    <div
      className="natural-celebration-backdrop"
      role="status"
      aria-live="assertive"
      aria-label={`Thông báo thắng trắng: ${headline}`}
    >
      <canvas ref={canvasRef} className="fireworks-canvas" aria-hidden="true" />

      <div className="natural-plaque anim-natural-boom">
        <div className="natural-kicker">🎆 THẮNG TRẮNG ĐẦU VÁN! 🎆</div>
        <div className="natural-title">{headline}</div>

        <div className="natural-winners-list">
          {winners.map((item) => (
            <div key={item.player.id} className="natural-winner-row">
              <div className="natural-winner-info">
                <ChibiAvatar characterId={item.player.characterId} size={58} mood="happy" />
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '18px' }}>{item.player.name}</strong>
                    {item.isDealer && <span className="badge badge-dealer">★ Nhà cái</span>}
                  </div>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: '#fef08a' }}>
                    {item.category === 'XI_BANG'
                      ? '🔥 Xì Bàng (Đôi Át hủy diệt!)'
                      : '✨ Xì Dách (21 điểm thắng trắng!)'}
                  </div>
                </div>
              </div>

              {item.cards.length > 0 && (
                <div className="natural-winner-cards">
                  {item.cards.map((card, idx) => (
                    <PlayingCard key={`${item.player.id}-nat-${idx}`} card={card} compact />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
