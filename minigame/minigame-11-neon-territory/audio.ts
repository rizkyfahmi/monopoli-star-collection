/**
 * Zero-asset procedural Synthwave / Neon Arcade Web Audio synthesiser
 * for Neon Territory.
 */
import { CENTRAL_BGM, bgm } from '../../src/audio/bgm';

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

type AudioBus = 'sfx' | 'music';

interface ToneOptions {
  frequency: number;
  endFrequency?: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  delay?: number;
  when?: number;
  attack?: number;
  bus?: AudioBus;
}

interface NoiseOptions {
  duration: number;
  volume: number;
  filterStart: number;
  filterEnd: number;
  delay?: number;
  when?: number;
  type?: BiquadFilterType;
  q?: number;
  bus?: AudioBus;
}

const clampVolume = (value: number): number => Math.min(1, Math.max(0, value));

const BPM = 126;
const STEP_SECONDS = 60 / BPM / 4;
const LOOP_STEPS = 32;

/** Driving synthwave octave bassline (Am - F - C - G). */
const BASS_STEPS: ReadonlyArray<number> = [
  110.0, 220.0, 110.0, 220.0, 110.0, 220.0, 110.0, 220.0,
  87.31, 174.61, 87.31, 174.61, 87.31, 174.61, 87.31, 174.61,
  130.81, 261.63, 130.81, 261.63, 130.81, 261.63, 130.81, 261.63,
  98.0, 196.0, 98.0, 196.0, 98.0, 196.0, 123.47, 196.0,
];

/** Neon arpeggio lead hits. */
const ARP_MELODY: ReadonlyArray<readonly [number, number]> = [
  [0, 440.0],
  [2, 523.25],
  [4, 659.25],
  [6, 880.0],
  [8, 349.23],
  [10, 440.0],
  [12, 523.25],
  [14, 698.46],
  [16, 523.25],
  [18, 659.25],
  [20, 783.99],
  [22, 1046.5],
  [24, 392.0],
  [26, 493.88],
  [28, 587.33],
  [30, 783.99],
];

export class NeonTerritoryAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume: number;
  private musicTimer: number | null = null;
  private musicPlaying = false;
  private nextNoteTime = 0;
  private currentStep = 0;
  private disposed = false;

  constructor(initialVolume = 0.72) {
    this.volume = clampVolume(initialVolume);
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(volume: number): void {
    bgm.setVolume(volume);
    this.volume = clampVolume(volume);
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.volume, now, 0.04);
    if (this.volume <= 0) {
      this.stopMusic();
    }
  }

  async unlock(): Promise<void> {
    if (this.disposed || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Resumed on next user gesture.
      }
    }
  }

  startMusic(): void {
    if (CENTRAL_BGM) return;
    if (this.disposed || this.musicPlaying || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.musicPlaying = true;
    this.currentStep = 0;
    this.nextNoteTime = ctx.currentTime + 0.05;
    this.scheduleMusic();
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 80);
  }

  stopMusic(): void {
    this.musicPlaying = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playUiClick(): void {
    this.tone({
      frequency: 620,
      endFrequency: 920,
      duration: 0.055,
      type: 'triangle',
      volume: 0.16,
    });
  }

  playCountdown(value: number): void {
    const base = value <= 1 ? 587.33 : 440;
    this.tone({
      frequency: base,
      endFrequency: base * 0.97,
      duration: 0.16,
      type: 'sawtooth',
      volume: 0.2,
    });
    this.tone({
      frequency: base * 2,
      duration: 0.11,
      type: 'sine',
      volume: 0.15,
    });
  }

  playGo(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, idx) => {
      this.tone({
        frequency: freq,
        duration: 0.24,
        delay: idx * 0.03,
        type: 'sawtooth',
        volume: 0.16,
      });
    });
    this.tone({
      frequency: 880,
      endFrequency: 1320,
      duration: 0.22,
      delay: 0.06,
      type: 'triangle',
      volume: 0.25,
    });
  }

  /** Rising synth chord scaled by how large the captured region is. */
  playCapture(cellsGained: number): void {
    const bonus = Math.min(1, cellsGained / 220);
    const base = 392 + bonus * 240;
    this.tone({
      frequency: base,
      endFrequency: base * 1.5,
      duration: 0.16 + bonus * 0.12,
      type: 'triangle',
      volume: 0.24 + bonus * 0.08,
    });
    this.tone({
      frequency: base * 1.25,
      endFrequency: base * 2,
      duration: 0.18 + bonus * 0.14,
      delay: 0.045,
      type: 'sine',
      volume: 0.2,
    });
    if (cellsGained >= 120) {
      this.tone({
        frequency: base * 2,
        duration: 0.26,
        delay: 0.09,
        type: 'triangle',
        volume: 0.22,
      });
    }
  }

  /** Punchy neon explosion when cutting a trail, hitting self-trail, or car crash. */
  playDeath(): void {
    this.tone({
      frequency: 960,
      endFrequency: 110,
      duration: 0.24,
      type: 'sawtooth',
      volume: 0.28,
      attack: 0.004,
    });
    this.noise({
      duration: 0.28,
      volume: 0.26,
      filterStart: 2400,
      filterEnd: 260,
      type: 'lowpass',
    });
    this.tone({
      frequency: 140,
      endFrequency: 48,
      duration: 0.26,
      type: 'sine',
      volume: 0.3,
    });
  }

  /** Urgent arcade alarm siren when a player's territory reaches 0% (permanent elimination). */
  playPermanentEliminate(): void {
    const pulses = [0, 0.14, 0.28];
    pulses.forEach((delay, idx) => {
      this.tone({
        frequency: idx === 2 ? 520 : 680,
        endFrequency: idx === 2 ? 220 : 480,
        duration: idx === 2 ? 0.34 : 0.12,
        delay,
        type: 'sawtooth',
        volume: 0.26,
      });
    });
    this.noise({
      duration: 0.36,
      delay: 0.06,
      volume: 0.2,
      filterStart: 1800,
      filterEnd: 220,
      type: 'lowpass',
    });
  }

  /** Crystalline frost chime when picking up Freeze. */
  playFreeze(): void {
    const notes = [1046.5, 1318.5, 1567.98, 2093.0];
    notes.forEach((freq, idx) => {
      this.tone({
        frequency: freq,
        duration: 0.18,
        delay: idx * 0.045,
        type: 'sine',
        volume: 0.2,
      });
    });
    this.noise({
      duration: 0.24,
      volume: 0.14,
      filterStart: 4800,
      filterEnd: 1800,
      type: 'bandpass',
      q: 2.6,
    });
  }

  /** Rising turbine whoosh + electric synth hit when picking up Nitro. */
  playBoost(): void {
    this.tone({
      frequency: 260,
      endFrequency: 980,
      duration: 0.28,
      type: 'sawtooth',
      volume: 0.22,
    });
    this.noise({
      duration: 0.26,
      volume: 0.16,
      filterStart: 600,
      filterEnd: 3400,
      type: 'bandpass',
      q: 1.8,
    });
  }

  playRespawn(): void {
    this.tone({
      frequency: 360,
      endFrequency: 720,
      duration: 0.15,
      type: 'triangle',
      volume: 0.17,
    });
  }

  playTick(secondsLeft: number): void {
    const urgent = secondsLeft <= 3;
    this.tone({
      frequency: urgent ? 1046.5 : 784,
      endFrequency: urgent ? 932 : 740,
      duration: 0.075,
      type: 'sine',
      volume: urgent ? 0.25 : 0.16,
    });
  }

  playVictory(): void {
    this.stopMusic();
    const fanfare = [440, 554.37, 659.25, 880, 1108.73, 1318.5];
    fanfare.forEach((freq, idx) => {
      const isLast = idx === fanfare.length - 1;
      this.tone({
        frequency: freq,
        duration: isLast ? 0.6 : 0.13,
        delay: idx * 0.08,
        type: 'triangle',
        volume: isLast ? 0.3 : 0.22,
      });
      if (isLast) {
        this.tone({
          frequency: freq * 0.5,
          duration: 0.6,
          delay: idx * 0.08,
          type: 'sawtooth',
          volume: 0.14,
        });
      }
    });
  }

  dispose(): void {
    this.disposed = true;
    this.stopMusic();
    const ctx = this.context;
    this.context = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.noiseBuffer = null;
    if (ctx && ctx.state !== 'closed') {
      void ctx.close().catch(() => undefined);
    }
  }

  private scheduleMusic(): void {
    if (!this.musicPlaying || !this.context || this.volume <= 0) return;
    const lookAhead = this.context.currentTime + 0.18;
    while (this.nextNoteTime < lookAhead) {
      const step = this.currentStep % LOOP_STEPS;
      const bass = BASS_STEPS[step];
      if (bass) {
        this.tone({
          frequency: bass,
          duration: STEP_SECONDS * 0.9,
          type: 'sawtooth',
          volume: 0.085,
          when: this.nextNoteTime,
          bus: 'music',
        });
      }
      for (const [arpStep, freq] of ARP_MELODY) {
        if (arpStep === step) {
          this.tone({
            frequency: freq,
            duration: STEP_SECONDS * 1.7,
            type: 'triangle',
            volume: 0.075,
            when: this.nextNoteTime,
            bus: 'music',
          });
        }
      }
      if (step % 4 === 0) {
        this.tone({
          frequency: 120,
          endFrequency: 42,
          duration: 0.09,
          type: 'sine',
          volume: 0.14,
          when: this.nextNoteTime,
          bus: 'music',
        });
      } else if (step % 4 === 2) {
        this.noise({
          duration: 0.035,
          volume: 0.032,
          filterStart: 5800,
          filterEnd: 4000,
          type: 'highpass',
          when: this.nextNoteTime,
          bus: 'music',
        });
      }
      this.nextNoteTime += STEP_SECONDS;
      this.currentStep = (this.currentStep + 1) % LOOP_STEPS;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (this.context) return this.context;

    const AudioCtx =
      window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      master.gain.value = this.volume;
      master.connect(ctx.destination);

      const musicGain = ctx.createGain();
      musicGain.gain.value = 0.56;
      musicGain.connect(master);

      const sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.95;
      sfxGain.connect(master);

      this.context = ctx;
      this.master = master;
      this.musicGain = musicGain;
      this.sfxGain = sfxGain;
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private tone(options: ToneOptions): void {
    if (this.disposed || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const destination = options.bus === 'music' ? this.musicGain : this.sfxGain;
    if (!destination) return;

    const start = (options.when ?? ctx.currentTime) + (options.delay ?? 0);
    const attack = options.attack ?? 0.008;
    const duration = Math.max(0.02, options.duration);
    const peak = Math.max(0.0001, options.volume ?? 0.2);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = options.type ?? 'triangle';
    osc.frequency.setValueAtTime(options.frequency, start);
    if (options.endFrequency && options.endFrequency > 0) {
      osc.frequency.exponentialRampToValueAtTime(options.endFrequency, start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + Math.min(attack, duration * 0.4));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private noise(options: NoiseOptions): void {
    if (this.disposed || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.noiseBuffer) return;
    const destination = options.bus === 'music' ? this.musicGain : this.sfxGain;
    if (!destination) return;

    const start = (options.when ?? ctx.currentTime) + (options.delay ?? 0);
    const duration = Math.max(0.02, options.duration);
    const peak = Math.max(0.0001, options.volume);

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = options.type ?? 'bandpass';
    filter.Q.value = options.q ?? 1.4;
    filter.frequency.setValueAtTime(Math.max(40, options.filterStart), start);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, options.filterEnd),
      start + duration,
    );

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(peak, start + Math.min(0.012, duration * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    source.start(start);
    source.stop(start + duration + 0.02);
  }
}


