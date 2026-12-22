import type { SurfaceKind } from './types';

/**
 * Audio prosedural Web Audio API untuk Pulau Labirin Bajak Laut:
 * - Ambient ombak & angin lembut + kicau burung camar berkala
 * - Langkah kaki adaptif (pasir, kayu dermaga, batu, cipratan air)
 * - Jingle ambil kunci, derit engsel buka peti, ledakan bom, koin emas, kemenangan
 * - Haptic vibration ringan pada perangkat yang mendukung
 */
export class PulauLabirinAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private ambientSrc: AudioBufferSourceNode | null = null;
  private seagullTimer: number | null = null;
  private volume: number;
  private disposed = false;

  constructor(initialVolume = 0.72) {
    this.volume = Math.min(1, Math.max(0, initialVolume));
  }

  async unlock(): Promise<void> {
    if (this.disposed || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.noiseBuf = this.buildNoise(this.ctx, 2.0);
      this.startAmbient();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  setVolume(val: number): void {
    this.volume = Math.min(1, Math.max(0, val));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  vibrate(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Abaikan jika browser memblokir haptic
    }
  }

  playStep(surface: SurfaceKind): void {
    if (this.volume <= 0) return;
    if (surface === 'wood') {
      this.tone(135 + Math.random() * 25, 0.045, 'triangle', 0.14);
    } else if (surface === 'stone') {
      this.tone(240 + Math.random() * 40, 0.035, 'sine', 0.1);
    } else if (surface === 'water-edge') {
      this.noise(0.07, 1900, 0.1);
    } else {
      // Pasir lembut
      this.noise(0.055, 1100, 0.08);
    }
  }

  playKeyPickup(): void {
    this.vibrate(35);
    this.tone(783.99, 0.09, 'sine', 0.24, 0);
    this.tone(1046.5, 0.11, 'sine', 0.26, 0.07);
    this.tone(1318.5, 0.18, 'triangle', 0.26, 0.14);
  }

  playNeedKey(): void {
    this.vibrate(25);
    this.tone(220, 0.09, 'sawtooth', 0.14, 0);
    this.tone(180, 0.11, 'sawtooth', 0.14, 0.09);
  }

  playChestOpen(): void {
    // Derit engsel kayu singkat
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.volume <= 0) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.linearRampToValueAtTime(340, now + 0.18);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playExplosion(): void {
    this.vibrate([70, 30, 100]);
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.volume <= 0) return;

    this.noise(0.42, 650, 0.45);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.38);
    gain.gain.setValueAtTime(0.48, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  playWin(): void {
    this.vibrate([40, 40, 80]);
    // Koin emas berhamburan + fanfare kemenangan
    const coins = [1318.5, 1567.9, 1760, 2093];
    coins.forEach((f, i) => this.tone(f, 0.08, 'sine', 0.18, i * 0.055));
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((f, i) => this.tone(f, i === 3 ? 0.42 : 0.14, 'triangle', 0.26, 0.18 + i * 0.11));
  }

  playUiClick(): void {
    this.tone(620, 0.055, 'sine', 0.16);
  }

  dispose(): void {
    this.disposed = true;
    if (this.seagullTimer !== null) {
      window.clearInterval(this.seagullTimer);
      this.seagullTimer = null;
    }
    try {
      this.ambientSrc?.stop();
    } catch {
      // Abaikan
    }
    this.ambientSrc = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.master = null;
      this.noiseBuf = null;
    }
  }

  private startAmbient(): void {
    const ctx = this.ctx;
    const master = this.master;
    const buf = this.noiseBuf;
    if (!ctx || !master || !buf) return;

    // Suara ombak & angin lembut (filtered pink-ish noise dengan LFO lambat)
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;

    const gain = ctx.createGain();
    gain.gain.value = 0.055;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.16;
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start();
    this.ambientSrc = src;

    // Suara burung camar berkala
    this.seagullTimer = window.setInterval(() => {
      if (this.disposed || this.volume <= 0 || !this.ctx || this.ctx.state !== 'running') return;
      if (Math.random() < 0.45) this.playSeagull();
    }, 6500);
  }

  private playSeagull(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(1920, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.32);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  private buildNoise(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private noise(duration: number, cutoffHz: number, volume: number): void {
    const ctx = this.ctx;
    const master = this.master;
    const buf = this.noiseBuf;
    if (!ctx || !master || !buf || this.volume <= 0) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoffHz;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.volume <= 0) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}
