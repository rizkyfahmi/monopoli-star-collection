/**
 * Zero-asset procedural Web Audio API synthesizer for Hungry Hippos.
 * Unlocks on first user gesture and cleans up cleanly on unmount.
 */
import { CENTRAL_BGM, bgm } from '../../src/audio/bgm';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export class HungryHipposAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume: number;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private frenzyMode = false;
  private disposed = false;

  constructor(initialVolume = 0.72) {
    this.volume = clamp(initialVolume, 0, 1);
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private readyCtx(): AudioContext | null {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
  }

  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore browser autoplay rejection before gesture
      }
    }
  }

  setVolume(next: number): void {
    bgm.setVolume(next);
    this.volume = clamp(next, 0, 1);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
    if (this.volume <= 0) {
      this.stopMusic();
    }
  }

  setFrenzy(active: boolean): void {
    if (this.frenzyMode === active) return;
    this.frenzyMode = active;
    if (this.musicTimer !== null) {
      this.stopMusic();
      this.startMusic();
    }
  }

  startMusic(): void {
    if (CENTRAL_BGM) return;
    if (this.disposed || this.volume <= 0 || this.musicTimer !== null) return;
    const ctx = this.readyCtx();
    if (!ctx) return;

    const melody = [
      261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 392.0,
      261.63, 329.63, 440.0, 523.25, 587.33, 523.25, 392.0, 329.63,
    ];
    const stepMs = this.frenzyMode ? 145 : 195;

    this.musicTimer = window.setInterval(() => {
      const c = this.readyCtx();
      if (!c || this.volume <= 0) return;
      const now = c.currentTime;
      const freq = melody[this.musicStep % melody.length] * (this.frenzyMode ? 1.122 : 1);
      this.scheduleTone(freq, 'triangle', now, 0.11, 0.065);
      if (this.musicStep % 4 === 0) {
        this.scheduleTone(freq * 0.5, 'sine', now, 0.14, 0.08);
      }
      this.musicStep += 1;
    }, stepMs);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playCountdown(num: number): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const freq = num === 1 ? 587.33 : 440;
    this.scheduleTone(freq, 'triangle', ctx.currentTime, 0.14, 0.22);
  }

  playGo(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleTone(523.25, 'triangle', now, 0.1, 0.24);
    this.scheduleTone(783.99, 'triangle', now + 0.07, 0.18, 0.26);
  }

  playLunge(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // Snappy plastic toy lever clack + upward chomp pop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(430, now + 0.075);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playEatNormal(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleTone(659.25, 'sine', now, 0.07, 0.22);
    this.scheduleTone(880.0, 'triangle', now + 0.045, 0.09, 0.24);
  }

  playEatGolden(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((f, idx) => {
      this.scheduleTone(f, 'sine', now + idx * 0.048, 0.15, 0.25);
    });
  }

  playEatBomb(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // Heavy bomb thud + icy freeze shimmer
    this.scheduleNoiseBurst(now, 0.24, 0.25, 720);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.32);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.35);

    // High icy crystal chime
    this.scheduleTone(1480, 'sine', now + 0.08, 0.16, 0.15);
    this.scheduleTone(1760, 'sine', now + 0.15, 0.18, 0.14);
  }

  playExhausted(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleTone(370, 'sawtooth', now, 0.11, 0.16);
    this.scheduleTone(277, 'sawtooth', now + 0.1, 0.18, 0.17);
  }

  playFrenzy(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.scheduleTone(f, 'sawtooth', now + i * 0.055, 0.14, 0.18);
    });
  }

  playSuddenDeath(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Dramatic arcade overtime horn + urgent rising chord
    this.scheduleTone(220.0, 'sawtooth', now, 0.18, 0.22);
    this.scheduleTone(440.0, 'sawtooth', now + 0.12, 0.16, 0.22);
    this.scheduleTone(659.25, 'triangle', now + 0.22, 0.18, 0.24);
    this.scheduleTone(880.0, 'triangle', now + 0.3, 0.3, 0.26);
  }

  playUrgentTick(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    this.scheduleTone(987.77, 'sine', ctx.currentTime, 0.06, 0.18);
  }

  playUiClick(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    this.scheduleTone(660, 'sine', ctx.currentTime, 0.05, 0.14);
  }

  playVictory(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    this.stopMusic();
    const now = ctx.currentTime;
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    fanfare.forEach((f, i) => {
      this.scheduleTone(f, 'triangle', now + i * 0.085, 0.26, 0.26);
    });
  }

  private scheduleTone(
    freq: number,
    type: OscillatorType,
    startTime: number,
    duration: number,
    peakGain: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private scheduleNoiseBurst(
    startTime: number,
    duration: number,
    peakGain: number,
    cutoffHz: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(startTime);
    noise.stop(startTime + duration + 0.02);
  }

  dispose(): void {
    this.disposed = true;
    this.stopMusic();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}


