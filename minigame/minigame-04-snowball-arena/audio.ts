/**
 * Zero-asset sound design for Snowball Arena.
 * All cues are synthesized with Web Audio API (no external files).
 */
import { CENTRAL_BGM, bgm } from '../../src/audio/bgm';

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

interface ToneOptions {
  frequency: number;
  endFrequency?: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  delay?: number;
  attack?: number;
}

interface NoiseOptions {
  duration: number;
  volume: number;
  filterStart: number;
  filterEnd: number;
  delay?: number;
  type?: BiquadFilterType;
  q?: number;
}

const clampVolume = (value: number): number => Math.min(1, Math.max(0, value));

export class SnowballAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume: number;
  private musicEnabled = true;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private rollCooldown = 0;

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
  }

  setMusicEnabled(enabled: boolean): void {
    bgm.setMusicEnabled(enabled);
    this.musicEnabled = enabled;
    if (!enabled) this.stopMusic();
    else this.startMusic();
  }

  async unlock(): Promise<void> {
    if (this.volume <= 0) return;
    const context = this.ensureContext();
    if (!context) return;
    if (context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // Browser may reject outside a user gesture; next gesture retries.
      }
    }
  }

  startMusic(): void {
    if (CENTRAL_BGM) return;
    if (!this.musicEnabled || this.musicTimer !== null) return;
    const tick = () => {
      if (!this.musicEnabled || this.volume <= 0) return;
      const context = this.ensureContext();
      if (!context || !this.master) return;
      // Cheerful pentatonic loop (C major-ish, bouncy).
      const melody = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 392.0];
      const bass = [130.81, 130.81, 164.81, 164.81, 174.61, 174.61, 196.0, 196.0];
      const step = this.musicStep % melody.length;
      const note = melody[step];
      const b = bass[step];
      this.playTone({ frequency: note, duration: 0.14, type: 'triangle', volume: 0.028, attack: 0.01 });
      if (step % 2 === 0) {
        this.playTone({ frequency: b, duration: 0.18, type: 'sine', volume: 0.03, attack: 0.01 });
      }
      // Light hat on offbeats.
      if (step % 2 === 1) {
        this.playNoise({ duration: 0.04, volume: 0.015, filterStart: 7000, filterEnd: 5000, type: 'highpass' });
      }
      this.musicStep += 1;
    };
    tick();
    this.musicTimer = window.setInterval(tick, 220);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playCountdown(value: number): void {
    const base = 420 + (3 - value) * 70;
    this.playTone({ frequency: base, endFrequency: base * 0.92, duration: 0.1, type: 'triangle', volume: 0.07 });
    this.playTone({ frequency: base * 2, duration: 0.045, type: 'square', volume: 0.02 });
  }

  playGo(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      this.playTone({
        frequency,
        endFrequency: frequency * 1.02,
        duration: 0.16,
        type: 'sawtooth',
        volume: 0.05,
        delay: index * 0.045,
        attack: 0.006,
      });
    });
    this.playNoise({ duration: 0.28, volume: 0.04, filterStart: 5000, filterEnd: 900, type: 'bandpass' });
  }

  /** Soft snowy crunch while rolling/gathering. Throttled externally too. */
  playRollTick(intensity: number): void {
    const now = performance.now();
    if (now - this.rollCooldown < 120) return;
    this.rollCooldown = now;
    this.playNoise({
      duration: 0.09,
      volume: 0.03 + intensity * 0.03,
      filterStart: 1800,
      filterEnd: 500,
      type: 'lowpass',
    });
  }

  playThrow(): void {
    this.playNoise({ duration: 0.18, volume: 0.09, filterStart: 2200, filterEnd: 5000, type: 'bandpass' });
    this.playTone({ frequency: 520, endFrequency: 980, duration: 0.12, type: 'sawtooth', volume: 0.04, attack: 0.005 });
  }

  playSnowballBreak(): void {
    this.playNoise({ duration: 0.22, volume: 0.16, filterStart: 2600, filterEnd: 700, type: 'highpass' });
    this.playNoise({ duration: 0.18, volume: 0.08, filterStart: 900, filterEnd: 200, type: 'lowpass' });
    this.playTone({ frequency: 220, endFrequency: 90, duration: 0.12, type: 'triangle', volume: 0.05 });
  }

  playStun(): void {
    // Dizzy wobble.
    const notes = [880, 740, 660, 740, 620];
    notes.forEach((f, i) => {
      this.playTone({
        frequency: f,
        endFrequency: f * 0.96,
        duration: 0.09,
        type: 'square',
        volume: 0.025,
        delay: i * 0.07,
        attack: 0.004,
      });
    });
  }

  playKnockback(sizeRatio: number): void {
    const power = 0.6 + sizeRatio * 0.6;
    this.playNoise({ duration: 0.16, volume: 0.1 * power, filterStart: 900, filterEnd: 180, type: 'lowpass' });
    this.playTone({ frequency: 180 - sizeRatio * 60, endFrequency: 70, duration: 0.18, type: 'sine', volume: 0.08 * power });
  }

  playFall(): void {
    this.playTone({ frequency: 760, endFrequency: 120, duration: 0.7, type: 'triangle', volume: 0.09 });
    this.playNoise({ duration: 0.35, volume: 0.12, filterStart: 900, filterEnd: 180, type: 'lowpass', delay: 0.15 });
  }

  playVictory(): void {
    const melody = [
      { frequency: 523.25, delay: 0 },
      { frequency: 659.25, delay: 0.11 },
      { frequency: 783.99, delay: 0.22 },
      { frequency: 1046.5, delay: 0.36 },
      { frequency: 1318.51, delay: 0.5 },
      { frequency: 1046.5, delay: 0.68 },
      { frequency: 1318.51, delay: 0.82 },
    ];
    melody.forEach((note, index) => {
      this.playTone({
        frequency: note.frequency,
        endFrequency: note.frequency * 1.005,
        duration: index > 3 ? 0.55 : 0.24,
        type: 'triangle',
        volume: index > 3 ? 0.07 : 0.06,
        delay: note.delay,
        attack: 0.01,
      });
    });
    this.playTone({ frequency: 523.25, duration: 1.35, type: 'sine', volume: 0.05, delay: 0.36, attack: 0.05 });
    this.playTone({ frequency: 783.99, duration: 1.3, type: 'sine', volume: 0.04, delay: 0.36, attack: 0.05 });
  }

  dispose(): void {
    this.stopMusic();
    if (!this.context) return;
    const context = this.context;
    this.context = null;
    this.master = null;
    this.noiseBuffer = null;
    if (context.state !== 'closed') {
      void context.close().catch(() => undefined);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    const AudioContextConstructor =
      window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioContextConstructor) return null;
    try {
      const context = new AudioContextConstructor();
      const master = context.createGain();
      master.gain.value = this.volume;
      master.connect(context.destination);
      this.context = context;
      this.master = master;
      this.noiseBuffer = this.createNoiseBuffer(context);
      return context;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(context: AudioContext): AudioBuffer {
    const length = Math.floor(context.sampleRate * 1.5);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      channel[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playTone(options: ToneOptions): void {
    if (this.volume <= 0) return;
    const context = this.ensureContext();
    if (!context || !this.master) return;
    if (context.state === 'suspended') void context.resume().catch(() => undefined);

    const { frequency, endFrequency, duration, type = 'sine', volume = 0.06, delay = 0, attack = 0.008 } = options;
    const start = context.currentTime + delay;
    const end = start + Math.max(0.03, duration);
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(20, frequency), start);
    if (endFrequency !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), end);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(start);
    oscillator.stop(end + 0.03);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  private playNoise(options: NoiseOptions): void {
    if (this.volume <= 0) return;
    const context = this.ensureContext();
    if (!context || !this.master || !this.noiseBuffer) return;
    if (context.state === 'suspended') void context.resume().catch(() => undefined);

    const { duration, volume, filterStart, filterEnd, delay = 0, type = 'lowpass', q = type === 'bandpass' ? 0.9 : 0.3 } = options;
    const start = context.currentTime + delay;
    const end = start + Math.max(0.04, duration);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();

    source.buffer = this.noiseBuffer;
    filter.type = type;
    filter.frequency.setValueAtTime(Math.max(40, filterStart), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEnd), end);
    filter.Q.value = q;

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start, Math.random() * 0.3);
    source.stop(end + 0.05);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }
}

