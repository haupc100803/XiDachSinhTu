import * as THREE from 'three';
import type { Card } from '@xidach/shared';
import { getSuitSymbol, isRedSuit } from '../utils/format';

let currentAnisotropy = 8;
let backTextureCache: THREE.CanvasTexture | null = null;
const faceTextureCache = new Map<string, THREE.CanvasTexture>();

const CARD_W = 384;
const CARD_H = 540;

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function setCardTextureAnisotropy(anisotropy: number): void {
  const safe = Math.max(1, Math.floor(anisotropy));
  currentAnisotropy = safe;
  if (backTextureCache) {
    backTextureCache.anisotropy = safe;
    backTextureCache.needsUpdate = true;
  }
  for (const tex of faceTextureCache.values()) {
    tex.anisotropy = safe;
    tex.needsUpdate = true;
  }
}

export function getCardBackTexture(): THREE.CanvasTexture {
  if (backTextureCache) return backTextureCache;

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d')!;

  // Rich crimson border & cream paper outer rim
  ctx.fillStyle = '#faf6ee';
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  drawRoundedRectPath(ctx, 14, 14, CARD_W - 28, CARD_H - 28, 22);
  const grad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  grad.addColorStop(0, '#c8233c');
  grad.addColorStop(0.5, '#8f1426');
  grad.addColorStop(1, '#550915');
  ctx.fillStyle = grad;
  ctx.fill();

  // Clip lattice pattern inside rounded inner frame
  ctx.save();
  drawRoundedRectPath(ctx, 26, 26, CARD_W - 52, CARD_H - 52, 16);
  ctx.clip();

  ctx.strokeStyle = 'rgba(253, 224, 71, 0.22)';
  ctx.lineWidth = 3;
  for (let i = -CARD_H; i < CARD_W + CARD_H; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + CARD_H, CARD_H);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, CARD_H);
    ctx.lineTo(i + CARD_H, 0);
    ctx.stroke();
  }

  // Subtle silk diagonal sheen
  const sheen = ctx.createRadialGradient(
    CARD_W * 0.3,
    CARD_H * 0.25,
    10,
    CARD_W * 0.5,
    CARD_H * 0.5,
    CARD_W * 0.9
  );
  sheen.addColorStop(0, 'rgba(255, 240, 190, 0.16)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.restore();

  // Ornamental double gold frame
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 9;
  drawRoundedRectPath(ctx, 22, 22, CARD_W - 44, CARD_H - 44, 18);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(254, 240, 138, 0.78)';
  ctx.lineWidth = 3.5;
  drawRoundedRectPath(ctx, 38, 38, CARD_W - 76, CARD_H - 76, 12);
  ctx.stroke();

  // Center medallion & Hội An star crest
  ctx.fillStyle = 'rgba(92, 34, 12, 0.72)';
  ctx.beginPath();
  ctx.arc(CARD_W / 2, CARD_H / 2, 82, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(CARD_W / 2, CARD_H / 2, 68, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.font = '800 108px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', CARD_W / 2, CARD_H / 2 + 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = currentAnisotropy;
  backTextureCache = tex;
  return tex;
}

export function getCardFaceTexture(card: Card): THREE.CanvasTexture {
  const key = `${card.rank}-${card.suit}`;
  const cached = faceTextureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d')!;

  // Warm ivory linen paper base
  const grad = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  grad.addColorStop(0, '#fffdf9');
  grad.addColorStop(0.55, '#fff9ee');
  grad.addColorStop(1, '#f7ecd6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Subtle inner card stock border
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 6;
  drawRoundedRectPath(ctx, 10, 10, CARD_W - 20, CARD_H - 20, 22);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.1)';
  ctx.lineWidth = 3;
  drawRoundedRectPath(ctx, 28, 28, CARD_W - 56, CARD_H - 56, 14);
  ctx.stroke();

  const red = isRedSuit(card.suit);
  const color = red ? '#c81e1e' : '#0f172a';
  const symbol = getSuitSymbol(card.suit);

  // Soft watermark ring in center
  ctx.strokeStyle = red ? 'rgba(200, 30, 30, 0.08)' : 'rgba(15, 23, 42, 0.07)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(CARD_W / 2, CARD_H / 2, 114, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = color;

  // Top-left crisp index
  ctx.font = '800 84px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(card.rank, 38, 34);
  ctx.font = '800 66px system-ui, sans-serif';
  ctx.fillText(symbol, 44, 118);

  // Bottom-right rotated index
  ctx.save();
  ctx.translate(CARD_W, CARD_H);
  ctx.rotate(Math.PI);
  ctx.font = '800 84px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(card.rank, 38, 34);
  ctx.font = '800 66px system-ui, sans-serif';
  ctx.fillText(symbol, 44, 118);
  ctx.restore();

  // Crisp bold center suit emblem
  ctx.font = '800 198px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, CARD_W / 2, CARD_H / 2 + 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = currentAnisotropy;
  faceTextureCache.set(key, tex);
  return tex;
}

export function disposeCardTextures(): void {
  backTextureCache?.dispose();
  backTextureCache = null;
  for (const tex of faceTextureCache.values()) {
    tex.dispose();
  }
  faceTextureCache.clear();
}
