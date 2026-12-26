export type GraphicsPreset = 'low' | 'medium' | 'high' | 'cinematic';

export const GRAPHICS_PRESET_ORDER: readonly GraphicsPreset[] = [
  'low',
  'medium',
  'high',
  'cinematic'
];

export interface QualitySettings {
  readonly preset: GraphicsPreset;
  readonly label: string;
  readonly shortBadge: string;
  readonly pixelRatioMax: number;
  readonly shadowMapSize: 1024 | 2048;
  readonly anisotropy: number;
  readonly postProcessing: boolean;
  readonly aaMode: 'none' | 'fxaa' | 'smaa';
  readonly bloomEnabled: boolean;
  readonly bloomStrength: number;
  readonly bloomRadius: number;
  readonly bloomThreshold: number;
  readonly aoMode: 'contact' | 'gtao';
  readonly gtaoSamples: number;
  readonly volumetrics: 'off' | 'low' | 'full';
  readonly dustMotes: boolean;
  readonly lanternLightCount: number;
  readonly cinematicDof: boolean;
  readonly envMapIntensity: number;
}

const QUALITY_TABLE: Readonly<Record<GraphicsPreset, QualitySettings>> = {
  low: {
    preset: 'low',
    label: 'Thấp',
    shortBadge: '⚡ Thấp',
    pixelRatioMax: 1.0,
    shadowMapSize: 1024,
    anisotropy: 1,
    postProcessing: false,
    aaMode: 'none',
    bloomEnabled: false,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1.0,
    aoMode: 'contact',
    gtaoSamples: 0,
    volumetrics: 'off',
    dustMotes: false,
    lanternLightCount: 2,
    cinematicDof: false,
    envMapIntensity: 0.65
  },
  medium: {
    preset: 'medium',
    label: 'Vừa',
    shortBadge: '🎨 Vừa',
    pixelRatioMax: 1.5,
    shadowMapSize: 1024,
    anisotropy: 4,
    postProcessing: true,
    aaMode: 'fxaa',
    bloomEnabled: true,
    bloomStrength: 0.24,
    bloomRadius: 0.4,
    bloomThreshold: 0.95,
    aoMode: 'contact',
    gtaoSamples: 0,
    volumetrics: 'low',
    dustMotes: false,
    lanternLightCount: 4,
    cinematicDof: false,
    envMapIntensity: 0.88
  },
  high: {
    preset: 'high',
    label: 'Cao',
    shortBadge: '✨ Cao',
    pixelRatioMax: 2.0,
    shadowMapSize: 2048,
    anisotropy: 8,
    postProcessing: true,
    aaMode: 'smaa',
    bloomEnabled: true,
    bloomStrength: 0.32,
    bloomRadius: 0.5,
    bloomThreshold: 0.9,
    aoMode: 'gtao',
    gtaoSamples: 8,
    volumetrics: 'full',
    dustMotes: true,
    lanternLightCount: 4,
    cinematicDof: true,
    envMapIntensity: 1.0
  },
  cinematic: {
    preset: 'cinematic',
    label: 'Điện ảnh',
    shortBadge: '🎬 Điện ảnh',
    pixelRatioMax: 2.0,
    shadowMapSize: 2048,
    anisotropy: 16,
    postProcessing: true,
    aaMode: 'smaa',
    bloomEnabled: true,
    bloomStrength: 0.4,
    bloomRadius: 0.6,
    bloomThreshold: 0.86,
    aoMode: 'gtao',
    gtaoSamples: 12,
    volumetrics: 'full',
    dustMotes: true,
    lanternLightCount: 4,
    cinematicDof: true,
    envMapIntensity: 1.12
  }
};

const STORAGE_KEY = 'xidach_graphics_preset_v1';

export function getQualitySettings(preset: GraphicsPreset): QualitySettings {
  return QUALITY_TABLE[preset];
}

export function getNextGraphicsPreset(preset: GraphicsPreset): GraphicsPreset {
  const idx = GRAPHICS_PRESET_ORDER.indexOf(preset);
  return GRAPHICS_PRESET_ORDER[(idx + 1) % GRAPHICS_PRESET_ORDER.length] ?? 'high';
}

export function getLowerGraphicsPreset(preset: GraphicsPreset): GraphicsPreset | null {
  const idx = GRAPHICS_PRESET_ORDER.indexOf(preset);
  if (idx <= 0) return null;
  return GRAPHICS_PRESET_ORDER[idx - 1] ?? null;
}

export function detectRecommendedPreset(): GraphicsPreset {
  if (typeof window === 'undefined') return 'high';
  const isCoarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const isTouchCompact =
    (navigator.maxTouchPoints > 0 && window.innerWidth < 900) || isCoarsePointer;
  const cores = navigator.hardwareConcurrency ?? 6;

  if (isTouchCompact) {
    return cores <= 4 ? 'low' : 'medium';
  }
  return 'high';
}

export function loadSavedGraphicsPreset(): GraphicsPreset {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (
      raw === 'low' ||
      raw === 'medium' ||
      raw === 'high' ||
      raw === 'cinematic'
    ) {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return detectRecommendedPreset();
}

export function saveGraphicsPreset(preset: GraphicsPreset): void {
  try {
    localStorage.setItem(STORAGE_KEY, preset);
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Monitors frame times in 2.5s windows and recommends stepping down one preset
 * after two consecutive low-FPS windows (with a cooldown so it never oscillates).
 */
export class FpsAdaptiveMonitor {
  private windowElapsedSec = 0;
  private windowFrames = 0;
  private lowWindowStreak = 0;
  private lastDowngradeMs = 0;

  private static readonly WINDOW_SEC = 2.5;
  private static readonly COOLDOWN_MS = 12_000;
  private static readonly OUTLIER_DT_SEC = 0.25;

  reset(nowMs = 0): void {
    this.windowElapsedSec = 0;
    this.windowFrames = 0;
    this.lowWindowStreak = 0;
    this.lastDowngradeMs = nowMs;
  }

  recordFrame(
    dtSec: number,
    nowMs: number,
    currentPreset: GraphicsPreset
  ): GraphicsPreset | null {
    if (currentPreset === 'low') return null;
    if (dtSec <= 0 || dtSec > FpsAdaptiveMonitor.OUTLIER_DT_SEC) {
      return null;
    }
    if (nowMs - this.lastDowngradeMs < FpsAdaptiveMonitor.COOLDOWN_MS) {
      return null;
    }

    this.windowElapsedSec += dtSec;
    this.windowFrames += 1;

    if (this.windowElapsedSec < FpsAdaptiveMonitor.WINDOW_SEC) {
      return null;
    }

    const avgFps = this.windowFrames / this.windowElapsedSec;
    this.windowElapsedSec = 0;
    this.windowFrames = 0;

    const minFps = currentPreset === 'medium' ? 24 : 28;
    if (avgFps < minFps) {
      this.lowWindowStreak += 1;
    } else {
      this.lowWindowStreak = 0;
    }

    if (this.lowWindowStreak >= 2) {
      const next = getLowerGraphicsPreset(currentPreset);
      if (next) {
        this.lowWindowStreak = 0;
        this.lastDowngradeMs = nowMs;
        return next;
      }
    }

    return null;
  }
}
