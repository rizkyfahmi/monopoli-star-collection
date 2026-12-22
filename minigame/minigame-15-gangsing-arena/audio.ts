/**
 * Zero-asset procedural Web Audio API synthesizer for Gangsing Arena.
 * Generates metallic Beyblade blade clashes, spike warnings, explosions & cosmic arcade BGM.
 */
import { CENTRAL_BGM, bgm } from '../../src/audio/bgm';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export class GangsingArenaAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume: number;
  private musicTimer: number | null = null;
  private musicStep = 0;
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
        // Ignore autoplay rejection prior to gesture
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

  startMusic(): void {
    if (CENTRAL_BGM) return;
    if (this.disposed || this.volume <= 0 || this.musicTimer !== null) return;
    const ctx = this.readyCtx();
    if (!ctx) return;

    const lead = [
      220.0, 261.63, 329.63, 440.0, 392.0, 329.63, 293.66, 329.63,
      220.0, 261.63, 349.23, 440.0, 523.25, 493.88, 392.0, 329.63,
    ];
    const bass = [110.0, 110.0, 130.81, 130.81, 98.0, 98.0, 146.83, 130.81];

    this.musicTimer = window.setInterval(() => {
      const c = this.readyCtx();
      if (!c || this.volume <= 0) return;
      const now = c.currentTime;
      const note = lead[this.musicStep % lead.length];
      this.scheduleTone(note, 'triangle', now, 0.12, 0.055);
      if (this.musicStep % 2 === 0) {
        const bNote = bass[Math.floor(this.musicStep / 2) % bass.length];
        this.scheduleTone(bNote, 'sawtooth', now, 0.16, 0.048);
      }
      this.musicStep += 1;
    }, 165);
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
    const freq = num === 1 ? 659.25 : 440.0;
    this.scheduleTone(freq, 'triangle', ctx.currentTime, 0.13, 0.22);
  }

  playGo(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleTone(523.25, 'sawtooth', now, 0.1, 0.2);
    this.scheduleTone(783.99, 'triangle', now + 0.06, 0.14, 0.24);
    this.scheduleTone(1046.5, 'sine', now + 0.12, 0.24, 0.26);
  }

  /** Crisp high-frequency metallic Beyblade RING/CLANG on top-to-top collision! */
  playClash(intensity = 0.8): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const gainScale = clamp(intensity, 0.4, 1);

    // Metallic inharmonic partials + crisp spark sizzle
    const partials = [1420, 2190, 3280];
    partials.forEach((freq, idx) => {
      this.scheduleTone(
        freq + (Math.random() - 0.5) * 90,
        idx === 0 ? 'triangle' : 'sine',
        now,
        0.13 - idx * 0.025,
        0.16 * gainScale,
      );
    });
    this.scheduleNoiseBurst(now, 0.06, 0.14 * gainScale, 4500);
  }

  playWallBounce(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    this.scheduleTone(240, 'triangle', ctx.currentTime, 0.07, 0.14);
  }

  playSpikeWarning(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleTone(740, 'sine', now, 0.06, 0.11);
    this.scheduleTone(740, 'sine', now + 0.12, 0.06, 0.11);
  }

  playSpikeExtend(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleNoiseBurst(now, 0.08, 0.13, 2800);
    this.scheduleTone(330, 'sawtooth', now, 0.09, 0.14);
  }

  playSpikeHit(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    this.scheduleNoiseBurst(now, 0.2, 0.24, 1400);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.26);

    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  playEliminate(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // Deep shatter explosion + metallic ring down
    this.scheduleNoiseBurst(now, 0.36, 0.3, 950);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.42);

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.45);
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
    fanfare.forEach((freq, idx) => {
      this.scheduleTone(freq, 'triangle', now + idx * 0.085, 0.26, 0.25);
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
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.01);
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


