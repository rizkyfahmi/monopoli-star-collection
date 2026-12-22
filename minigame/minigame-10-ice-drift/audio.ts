/**
 * Zero-asset procedural Web Audio synthesiser for Ice Drift Race.
 *
 * Generates all race SFX (countdown, GO whistle, ice drift scrape, player bump,
 * water splash, lap chime, final-seconds tick, and victory fanfare) plus a light
 * upbeat arctic synth race loop without loading external audio files.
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

const BPM = 128;
const STEP_SECONDS = 60 / BPM / 4;
const LOOP_STEPS = 32;

const BASS_PATTERN: ReadonlyArray<number | null> = [
  130.81, null, 130.81, null, 196.0, null, 174.61, null,
  146.83, null, 146.83, null, 220.0, null, 196.0, null,
  164.81, null, 164.81, null, 246.94, null, 220.0, null,
  196.0, null, 196.0, 220.0, 246.94, null, 196.0, null,
];

const BELL_MELODY: ReadonlyArray<readonly [number, number]> = [
  [0, 523.25],
  [3, 659.25],
  [6, 783.99],
  [8, 587.33],
  [11, 698.46],
  [14, 880.0],
  [16, 659.25],
  [19, 783.99],
  [22, 987.77],
  [24, 783.99],
  [27, 659.25],
  [30, 587.33],
];

export class IceDriftAudio {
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
        // Browser will allow resuming on the next user gesture.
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
      frequency: 660,
      endFrequency: 880,
      duration: 0.055,
      type: 'triangle',
      volume: 0.16,
    });
  }

  playCountdown(value: number): void {
    const base = value <= 1 ? 620 : 490;
    this.tone({
      frequency: base,
      endFrequency: base * 0.96,
      duration: 0.16,
      type: 'triangle',
      volume: 0.28,
    });
    this.tone({
      frequency: base * 2,
      duration: 0.09,
      type: 'sine',
      volume: 0.12,
    });
  }

  playGo(): void {
    // Crisp referee whistle + bright chord burst
    this.tone({
      frequency: 880,
      endFrequency: 1320,
      duration: 0.12,
      type: 'sine',
      volume: 0.26,
    });
    this.tone({
      frequency: 1318.5,
      endFrequency: 1568,
      duration: 0.26,
      delay: 0.09,
      type: 'triangle',
      volume: 0.3,
    });
    this.tone({
      frequency: 659.25,
      duration: 0.28,
      delay: 0.09,
      type: 'sawtooth',
      volume: 0.12,
    });
  }

  playDrift(intensity: number): void {
    const clamped = Math.min(1, Math.max(0.15, intensity));
    this.noise({
      duration: 0.09,
      volume: 0.055 * clamped,
      filterStart: 2200 + clamped * 1400,
      filterEnd: 1500 + clamped * 800,
      type: 'bandpass',
      q: 3.2,
    });
  }

  playBump(intensity = 0.7): void {
    const power = Math.min(1, Math.max(0.25, intensity));
    this.tone({
      frequency: 195 + power * 60,
      endFrequency: 72,
      duration: 0.14,
      type: 'sine',
      volume: 0.32 * power,
      attack: 0.004,
    });
    this.noise({
      duration: 0.075,
      volume: 0.14 * power,
      filterStart: 1600,
      filterEnd: 420,
      type: 'lowpass',
    });
  }

  playSplash(): void {
    this.noise({
      duration: 0.34,
      volume: 0.28,
      filterStart: 1900,
      filterEnd: 340,
      type: 'bandpass',
      q: 1.1,
    });
    this.tone({
      frequency: 420,
      endFrequency: 135,
      duration: 0.25,
      type: 'sine',
      volume: 0.22,
    });
    this.tone({
      frequency: 280,
      endFrequency: 540,
      duration: 0.14,
      delay: 0.14,
      type: 'sine',
      volume: 0.14,
    });
  }

  playRespawn(): void {
    this.tone({
      frequency: 440,
      endFrequency: 740,
      duration: 0.14,
      type: 'triangle',
      volume: 0.16,
    });
  }

  playLap(laps: number): void {
    const transpose = Math.min(4, Math.max(0, laps - 1)) * 22;
    const notes = [523.25 + transpose, 659.25 + transpose, 783.99 + transpose, 1046.5 + transpose];
    notes.forEach((freq, idx) => {
      this.tone({
        frequency: freq,
        duration: idx === notes.length - 1 ? 0.24 : 0.11,
        delay: idx * 0.065,
        type: 'triangle',
        volume: 0.23,
      });
    });
  }

  playTick(secondsLeft: number): void {
    const urgent = secondsLeft <= 3;
    this.tone({
      frequency: urgent ? 980 : 780,
      endFrequency: urgent ? 880 : 720,
      duration: 0.075,
      type: 'sine',
      volume: urgent ? 0.24 : 0.16,
    });
  }

  playVictory(): void {
    this.stopMusic();
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const isLast = idx === notes.length - 1;
      this.tone({
        frequency: freq,
        duration: isLast ? 0.55 : 0.14,
        delay: idx * 0.09,
        type: 'triangle',
        volume: isLast ? 0.3 : 0.22,
      });
      if (isLast) {
        this.tone({
          frequency: freq * 0.5,
          duration: 0.55,
          delay: idx * 0.09,
          type: 'sine',
          volume: 0.18,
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
      const bass = BASS_PATTERN[step];
      if (bass) {
        this.tone({
          frequency: bass,
          duration: STEP_SECONDS * 1.6,
          type: 'triangle',
          volume: 0.12,
          when: this.nextNoteTime,
          bus: 'music',
        });
      }
      for (const [melodyStep, freq] of BELL_MELODY) {
        if (melodyStep === step) {
          this.tone({
            frequency: freq,
            duration: STEP_SECONDS * 2.1,
            type: 'sine',
            volume: 0.085,
            when: this.nextNoteTime,
            bus: 'music',
          });
        }
      }
      if (step % 4 === 2) {
        this.noise({
          duration: 0.035,
          volume: 0.03,
          filterStart: 5200,
          filterEnd: 3600,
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
      musicGain.gain.value = 0.58;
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


