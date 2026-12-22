/**
 * Zero-asset sound design. Every cue is synthesised with the Web Audio API, so
 * the game ships without a single audio file. The context is created lazily and
 * disposed when the page unmounts.
 */
import { bgm } from '../../src/audio/bgm';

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
}

const clampVolume = (value: number): number => Math.min(1, Math.max(0, value));

export class ArenaAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume: number;

  constructor(initialVolume = 0.7) {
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

  async unlock(): Promise<void> {
    if (this.volume <= 0) return;
    const context = this.ensureContext();
    if (!context) return;
    if (context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // The browser may reject resume outside a user gesture; the next gesture retries.
      }
    }
  }

  playUiClick(): void {
    this.playTone({ frequency: 520, endFrequency: 640, duration: 0.07, type: 'triangle', volume: 0.05 });
  }

  playCountdown(value: number): void {
    const base = 380 + (3 - value) * 72;
    this.playTone({
      frequency: base,
      endFrequency: base * 0.92,
      duration: 0.1,
      type: 'triangle',
      volume: 0.07,
    });
    this.playTone({
      frequency: base * 2,
      duration: 0.045,
      type: 'square',
      volume: 0.022,
    });
  }

  playGo(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      this.playTone({
        frequency,
        endFrequency: frequency * 1.02,
        duration: 0.16,
        type: 'sawtooth',
        volume: 0.055,
        delay: index * 0.045,
        attack: 0.006,
      });
    });
    this.playNoise({
      duration: 0.36,
      volume: 0.045,
      filterStart: 5200,
      filterEnd: 700,
      type: 'bandpass',
    });
  }

  playWarning(): void {
    this.playTone({ frequency: 760, duration: 0.05, type: 'square', volume: 0.024 });
    this.playTone({ frequency: 900, duration: 0.06, type: 'square', volume: 0.02, delay: 0.08 });
  }

  /** A tile losing one durability phase. Phase 1 sounds heavier. */
  playCrack(phase: 1 | 2 | 3): void {
    const weight = phase === 1 ? 1 : 0.62;
    this.playNoise({
      duration: 0.11,
      volume: 0.055 * weight,
      filterStart: 2400,
      filterEnd: 520,
      type: 'bandpass',
    });
    this.playTone({
      frequency: phase === 1 ? 156 : 224,
      endFrequency: 72,
      duration: 0.1,
      type: 'triangle',
      volume: 0.03 * weight,
    });
  }

  playExplosion(): void {
    this.playNoise({
      duration: 0.7,
      volume: 0.3,
      filterStart: 1400,
      filterEnd: 70,
      type: 'lowpass',
    });
    this.playTone({
      frequency: 132,
      endFrequency: 34,
      duration: 0.55,
      type: 'sine',
      volume: 0.2,
      attack: 0.005,
    });
    this.playNoise({
      duration: 0.18,
      volume: 0.1,
      filterStart: 3800,
      filterEnd: 1100,
      type: 'highpass',
    });
  }

  /** Stone slab crumbling into the shaft below. */
  playCollapse(): void {
    this.playNoise({ duration: 0.45, volume: 0.14, filterStart: 700, filterEnd: 90, type: 'lowpass' });
  }

  /** A player slipping down one floor. */
  playDrop(): void {
    this.playTone({ frequency: 420, endFrequency: 180, duration: 0.22, type: 'triangle', volume: 0.06 });
    this.playNoise({ duration: 0.22, volume: 0.05, filterStart: 900, filterEnd: 220, type: 'bandpass' });
  }

  /** A player finally falls out of the arena. */
  playFall(): void {
    this.playTone({ frequency: 880, endFrequency: 110, duration: 0.8, type: 'triangle', volume: 0.09 });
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
    this.playTone({
      frequency: 523.25,
      duration: 1.35,
      type: 'sine',
      volume: 0.05,
      delay: 0.36,
      attack: 0.05,
    });
    this.playTone({
      frequency: 783.99,
      duration: 1.3,
      type: 'sine',
      volume: 0.04,
      delay: 0.36,
      attack: 0.05,
    });
    this.playNoise({
      duration: 1.1,
      volume: 0.025,
      filterStart: 7000,
      filterEnd: 2800,
      delay: 0.34,
      type: 'highpass',
    });
  }

  dispose(): void {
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

    const {
      frequency,
      endFrequency,
      duration,
      type = 'sine',
      volume = 0.06,
      delay = 0,
      attack = 0.008,
    } = options;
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

    const {
      duration,
      volume,
      filterStart,
      filterEnd,
      delay = 0,
      type = 'lowpass',
    } = options;
    const start = context.currentTime + delay;
    const end = start + Math.max(0.04, duration);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();

    source.buffer = this.noiseBuffer;
    filter.type = type;
    filter.frequency.setValueAtTime(Math.max(40, filterStart), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterEnd), end);
    filter.Q.value = type === 'bandpass' ? 0.9 : 0.3;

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

