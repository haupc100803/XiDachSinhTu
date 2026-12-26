const MUTE_STORAGE_KEY = 'xidach_muted_v1';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor() {
    this.muted = this.loadMuteState();
  }

  private loadMuteState(): boolean {
    try {
      return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignore storage failures
    }
  }

  toggleMute(): boolean {
    const next = !this.muted;
    this.setMuted(next);
    if (!next) {
      this.playButtonClick();
    }
    return next;
  }

  unlock(): void {
    const ctx = this.getContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.getContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    options: {
      type?: OscillatorType;
      endFreq?: number;
      volume?: number;
      delaySec?: number;
    } = {}
  ): void {
    const ctx = this.ready();
    if (!ctx) return;

    const now = ctx.currentTime + (options.delaySec ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = options.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (options.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, options.endFreq), now + durationSec);
    }

    const vol = options.volume ?? 0.14;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private playNoise(
    durationSec: number,
    options: {
      filterFreq?: number;
      filterType?: BiquadFilterType;
      volume?: number;
      delaySec?: number;
    } = {}
  ): void {
    const ctx = this.ready();
    if (!ctx) return;

    const now = ctx.currentTime + (options.delaySec ?? 0);
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType ?? 'bandpass';
    filter.frequency.setValueAtTime(options.filterFreq ?? 1200, now);

    const gain = ctx.createGain();
    const vol = options.volume ?? 0.16;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + durationSec + 0.02);
  }

  playButtonClick(): void {
    this.playTone(520, 0.06, { type: 'triangle', endFreq: 380, volume: 0.08 });
  }

  playCardDeal(): void {
    this.playNoise(0.08, { filterFreq: 2100, filterType: 'bandpass', volume: 0.1 });
    this.playTone(260, 0.06, { type: 'triangle', endFreq: 180, volume: 0.04 });
  }

  playCardFlip(): void {
    this.playNoise(0.11, { filterFreq: 2800, filterType: 'highpass', volume: 0.12 });
    this.playTone(390, 0.08, { type: 'triangle', endFreq: 680, volume: 0.07, delaySec: 0.02 });
  }

  playYourTurn(): void {
    this.playTone(523.25, 0.16, { type: 'triangle', volume: 0.13, delaySec: 0 });
    this.playTone(659.25, 0.18, { type: 'triangle', volume: 0.13, delaySec: 0.09 });
    this.playTone(783.99, 0.28, { type: 'sine', volume: 0.15, delaySec: 0.18 });
  }

  playSpecialHand(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.28, { type: 'triangle', volume: 0.14, delaySec: idx * 0.07 });
    });
  }

  playFireworksFanfare(): void {
    // Celebratory pentatonic fanfare + 3 playful firework pop/crackle bursts
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    fanfare.forEach((freq, idx) => {
      this.playTone(freq, idx === fanfare.length - 1 ? 0.55 : 0.22, {
        type: 'triangle',
        volume: 0.15,
        delaySec: idx * 0.075
      });
    });

    const bursts = [0.05, 0.45, 0.92];
    bursts.forEach((delay, idx) => {
      // Soft upward launch + pop + shimmer
      this.playTone(130 + idx * 15, 0.24, {
        type: 'sine',
        endFreq: 48,
        volume: 0.14,
        delaySec: delay
      });
      this.playNoise(0.28, {
        filterFreq: 1900 + idx * 400,
        filterType: 'bandpass',
        volume: 0.16,
        delaySec: delay
      });
      this.playTone(1480 + idx * 180, 0.16, {
        type: 'sine',
        endFreq: 980,
        volume: 0.06,
        delaySec: delay + 0.08
      });
    });
  }

  playBust(): void {
    this.playTone(240, 0.2, { type: 'sawtooth', endFreq: 150, volume: 0.08, delaySec: 0 });
    this.playTone(170, 0.32, { type: 'sawtooth', endFreq: 95, volume: 0.09, delaySec: 0.15 });
  }

  playRevolverSpin(): void {
    for (let i = 0; i < 6; i += 1) {
      this.playTone(900 + i * 70, 0.035, {
        type: 'square',
        endFreq: 420,
        volume: 0.06,
        delaySec: i * 0.055
      });
    }
  }

  playGachaWheelSpin(durationMs = 3400): void {
    // Schedule decelerating roulette peg ticks across the spin duration.
    const totalSec = durationMs / 1000;
    const tickCount = 26;
    for (let i = 0; i < tickCount; i += 1) {
      const t = i / (tickCount - 1);
      // Inverse ease-out curve: rapid ticks at first, suspenseful slow ticks at end
      const delaySec = totalSec * Math.pow(t, 2.05);
      const pitch = 780 - t * 240 + (i % 2 === 0 ? 45 : 0);
      this.playTone(pitch, 0.038, {
        type: 'triangle',
        endFreq: pitch * 0.55,
        volume: 0.075 + t * 0.03,
        delaySec
      });
    }
  }

  playTriggerSafe(): void {
    // Crisp metallic dry-fire click + relief chime
    this.playNoise(0.045, { filterFreq: 3600, filterType: 'highpass', volume: 0.18 });
    this.playTone(1100, 0.05, { type: 'triangle', endFreq: 600, volume: 0.12 });
    this.playTone(587.33, 0.2, { type: 'sine', volume: 0.09, delaySec: 0.18 });
    this.playTone(783.99, 0.28, { type: 'sine', volume: 0.11, delaySec: 0.28 });
  }

  playTriggerBoom(): void {
    // Playful cartoon cannon/boom burst (non-harsh, punchy)
    this.playNoise(0.45, { filterFreq: 620, filterType: 'lowpass', volume: 0.3 });
    this.playTone(150, 0.38, { type: 'sawtooth', endFreq: 38, volume: 0.22 });
    this.playTone(320, 0.16, { type: 'triangle', endFreq: 75, volume: 0.12, delaySec: 0.02 });
  }

  playWinMatch(): void {
    const melody = [523.25, 659.25, 783.99, 659.25, 1046.5];
    const delays = [0, 0.1, 0.2, 0.32, 0.44];
    melody.forEach((f, idx) => {
      this.playTone(f, idx === melody.length - 1 ? 0.55 : 0.16, {
        type: 'triangle',
        volume: 0.14,
        delaySec: delays[idx]
      });
    });
  }

  playEmote(): void {
    this.playTone(620, 0.11, { type: 'sine', endFreq: 860, volume: 0.08 });
  }

  playChat(): void {
    this.playTone(460, 0.08, { type: 'sine', endFreq: 560, volume: 0.06 });
  }

  playRaiseStakes(): void {
    // Low punchy thump + rising brass-like dual chime
    this.playTone(125, 0.2, { type: 'sine', endFreq: 58, volume: 0.22 });
    this.playTone(440, 0.14, { type: 'triangle', endFreq: 587.33, volume: 0.14, delaySec: 0.04 });
    this.playTone(659.25, 0.24, { type: 'triangle', endFreq: 880, volume: 0.15, delaySec: 0.13 });
  }
}

export const sound = new SoundEngine();
