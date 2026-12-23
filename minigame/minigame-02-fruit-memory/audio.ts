/**
 * Zero-asset audio for Fruit Memory Arena.
 *
 * All SFX and the looping party tune are synthesised with the Web Audio API,
 * so the game ships without a single media file. The context is created on the
 * first user gesture and fully disposed when the page unmounts.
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
  bus?: AudioBus;
}

const clampVolume = (value: number): number => Math.min(1, Math.max(0, value));

const BPM = 112;
const STEP_SECONDS = 60 / BPM / 4;
const LOOP_STEPS = 64;

/** Chord progressions for a sunny ukulele-ish party loop (C — Am — F — G). */
const CHORDS: ReadonlyArray<ReadonlyArray<number>> = [
  [261.63, 329.63, 392.0, 523.25],
  [220.0, 261.63, 329.63, 440.0],
  [174.61, 220.0, 261.63, 349.23],
  [196.0, 246.94, 293.66, 392.0],
];

const BASS_ROOTS = [130.81, 110.0, 87.31, 98.0];

const MELODY = [
  [0, 659.25],
  [3, 783.99],
  [6, 880.0],
  [8, 783.99],
  [11, 659.25],
  [14, 523.25],
  [16, 587.33],
  [19, 659.25],
  [22, 523.25],
  [24, 493.88],
  [27, 523.25],
  [30, 659.25],
  [32, 698.46],
  [35, 659.25],
  [38, 587.33],
  [40, 523.25],
  [43, 587.33],
  [46, 659.25],
  [48, 783.99],
  [51, 698.46],
  [54, 659.25],
  [56, 587.33],
  [59, 523.25],
  [62, 392.0],
] as const;

export class MemoryArenaAudio {
  private context: AudioContext | null = null;

  private master: GainNode | null = null;

  private sfxBus: GainNode | null = null;

  private musicBus: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;

  private volume: number;

  private musicEnabled: boolean;

  private sfxEnabled: boolean;

  private musicTimer: number | null = null;

  private musicStep = 0;

  private nextNoteTime = 0;

  private musicPlaying = false;

  constructor(volume = 0.72, musicEnabled = true, sfxEnabled = true) {
    this.volume = clampVolume(volume);
    this.musicEnabled = musicEnabled;
    this.sfxEnabled = sfxEnabled;
  }

  async unlock(): Promise<void> {
    const context = this.ensureContext();
    if (!context) return;
    if (context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // Browsers require a direct gesture; the next pointerdown retries.
      }
    }
  }

  setVolume(volume: number): void {
    bgm.setVolume(volume);
    this.volume = clampVolume(volume);
    this.applyGains();
  }

  setMusicEnabled(enabled: boolean): void {
    bgm.setMusicEnabled(enabled);
    this.musicEnabled = enabled;
    this.applyGains();
    if (!enabled) this.stopMusic();
  }

  setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    this.applyGains();
  }

  startMusic(): void {
    if (CENTRAL_BGM) return;
    if (!this.musicEnabled || this.musicPlaying) return;
    const context = this.ensureContext();
    if (!context) return;
    this.musicPlaying = true;
    this.musicStep = 0;
    this.nextNoteTime = context.currentTime + 0.08;
    this.musicTimer = window.setInterval(this.scheduleMusic, 80);
    this.scheduleMusic();
  }

  stopMusic(): void {
    this.musicPlaying = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  dispose(): void {
    this.stopMusic();
    const context = this.context;
    this.context = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.noiseBuffer = null;
    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined);
    }
  }

  playUiClick(): void {
    this.playTone({
      frequency: 440,
      endFrequency: 520,
      duration: 0.06,
      type: 'triangle',
      volume: 0.05,
      bus: 'sfx',
    });
  }

  playCountdown(value: number): void {
    const base = 360 + (3 - Math.min(3, value)) * 76;
    this.playTone({
      frequency: base,
      endFrequency: base * 0.94,
      duration: 0.11,
      type: 'triangle',
      volume: 0.07,
      bus: 'sfx',
    });
    this.playTone({
      frequency: base * 2,
      duration: 0.05,
      type: 'square',
      volume: 0.02,
      bus: 'sfx',
    });
  }

  playGo(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      this.playTone({
        frequency,
        endFrequency: frequency * 1.02,
        duration: 0.18,
        type: 'sawtooth',
        volume: 0.045,
        delay: index * 0.045,
        attack: 0.006,
        bus: 'sfx',
      });
    });
    this.playNoise({
      duration: 0.32,
      volume: 0.035,
      filterStart: 5200,
      filterEnd: 700,
      type: 'bandpass',
      bus: 'sfx',
    });
  }

  playReveal(): void {
    this.playTone({
      frequency: 420,
      endFrequency: 640,
      duration: 0.09,
      type: 'triangle',
      volume: 0.055,
      attack: 0.004,
      bus: 'sfx',
    });
    this.playNoise({
      duration: 0.04,
      volume: 0.02,
      filterStart: 3000,
      filterEnd: 1600,
      type: 'highpass',
      bus: 'sfx',
    });
  }

  playMatch(): void {
    const notes = [659.25, 830.61, 1046.5];
    notes.forEach((frequency, index) => {
      this.playTone({
        frequency,
        endFrequency: frequency * 1.01,
        duration: 0.16,
        type: 'triangle',
        volume: 0.06,
        delay: index * 0.055,
        attack: 0.005,
        bus: 'sfx',
      });
    });
    this.playNoise({
      duration: 0.22,
      volume: 0.02,
      filterStart: 6000,
      filterEnd: 2200,
      type: 'highpass',
      bus: 'sfx',
    });
  }

  playWrong(): void {
    // Dentuman ledakan kapal tepat saat tentakel menghantam kapal (+0.25s)
    this.playTone({
      frequency: 145,
      endFrequency: 34,
      duration: 0.45,
      type: 'sawtooth',
      volume: 0.11,
      attack: 0.005,
      delay: 0.24,
      bus: 'sfx',
    });
    this.playTone({
      frequency: 95,
      endFrequency: 28,
      duration: 0.52,
      type: 'triangle',
      volume: 0.13,
      attack: 0.004,
      delay: 0.24,
      bus: 'sfx',
    });
    this.playTone({
      frequency: 240,
      endFrequency: 75,
      duration: 0.22,
      type: 'square',
      volume: 0.055,
      attack: 0.004,
      delay: 0.26,
      bus: 'sfx',
    });
  }

  playWaveClear(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      this.playTone({
        frequency,
        duration: 0.15,
        type: 'triangle',
        volume: 0.055,
        delay: index * 0.07,
        attack: 0.005,
        bus: 'sfx',
      });
    });
    this.playNoise({
      duration: 0.38,
      volume: 0.03,
      filterStart: 5000,
      filterEnd: 1200,
      type: 'bandpass',
      delay: 0.04,
      bus: 'sfx',
    });
    this.playTone({
      frequency: 261.63,
      duration: 0.5,
      type: 'sine',
      volume: 0.04,
      delay: 0.1,
      attack: 0.03,
      bus: 'sfx',
    });
  }

  playTick(secondsLeft: number): void {
    const urgency = secondsLeft <= 5 ? 1 : 0;
    this.playTone({
      frequency: 720 + urgency * 180,
      endFrequency: 660 + urgency * 160,
      duration: 0.055,
      type: 'square',
      volume: 0.026 + urgency * 0.012,
      bus: 'sfx',
    });
  }

  playBump(): void {
    this.playTone({
      frequency: 120,
      endFrequency: 70,
      duration: 0.09,
      type: 'sine',
      volume: 0.035,
      bus: 'sfx',
    });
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
        volume: index > 3 ? 0.065 : 0.055,
        delay: note.delay,
        attack: 0.01,
        bus: 'sfx',
      });
    });
    this.playTone({
      frequency: 523.25,
      duration: 1.35,
      type: 'sine',
      volume: 0.045,
      delay: 0.36,
      attack: 0.05,
      bus: 'sfx',
    });
    this.playTone({
      frequency: 783.99,
      duration: 1.3,
      type: 'sine',
      volume: 0.035,
      delay: 0.36,
      attack: 0.05,
      bus: 'sfx',
    });
    this.playNoise({
      duration: 1.1,
      volume: 0.022,
      filterStart: 7000,
      filterEnd: 2800,
      delay: 0.34,
      type: 'highpass',
      bus: 'sfx',
    });
  }

  private applyGains(): void {
    const context = this.context;
    if (!context) return;
    const now = context.currentTime;
    if (this.master) {
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.volume, now, 0.04);
    }
    if (this.sfxBus) {
      this.sfxBus.gain.setTargetAtTime(this.sfxEnabled ? 1 : 0, now, 0.03);
    }
    if (this.musicBus) {
      this.musicBus.gain.setTargetAtTime(this.musicEnabled ? 0.82 : 0, now, 0.05);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    if (typeof window === 'undefined') return null;
    const AudioContextConstructor =
      window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!AudioContextConstructor) return null;

    try {
      const context = new AudioContextConstructor();
      const master = context.createGain();
      master.gain.value = this.volume;
      master.connect(context.destination);

      const sfxBus = context.createGain();
      sfxBus.gain.value = this.sfxEnabled ? 1 : 0;
      sfxBus.connect(master);

      const musicBus = context.createGain();
      musicBus.gain.value = this.musicEnabled ? 0.82 : 0;
      musicBus.connect(master);

      this.context = context;
      this.master = master;
      this.sfxBus = sfxBus;
      this.musicBus = musicBus;
      this.noiseBuffer = this.createNoiseBuffer(context);
      return context;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(context: AudioContext): AudioBuffer {
    const length = Math.floor(context.sampleRate * 1.2);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      channel[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private scheduleMusic = (): void => {
    if (!this.musicPlaying || !this.musicEnabled) return;
    const context = this.context;
    if (!context) return;
    if (context.state === 'suspended') return;

    if (this.nextNoteTime < context.currentTime - 0.4) {
      this.nextNoteTime = context.currentTime + 0.05;
    }

    while (this.nextNoteTime < context.currentTime + 0.24) {
      this.scheduleMusicStep(this.musicStep, this.nextNoteTime);
      this.musicStep = (this.musicStep + 1) % LOOP_STEPS;
      this.nextNoteTime += STEP_SECONDS;
    }
  };

  private scheduleMusicStep(step: number, when: number): void {
    const bar = Math.floor(step / 16) % 4;
    const beat = step % 16;
    const chord = CHORDS[bar] ?? CHORDS[0];
    const root = BASS_ROOTS[bar] ?? 130.81;

    // Four-on-the-floor soft kick.
    if (step % 4 === 0) {
      this.playTone({
        frequency: 130,
        endFrequency: 44,
        duration: 0.16,
        type: 'sine',
        volume: 0.075,
        when,
        attack: 0.004,
        bus: 'music',
      });
    }

    // Shaker on the off-beats.
    if (step % 2 === 1) {
      this.playNoise({
        duration: 0.045,
        volume: 0.011,
        filterStart: 8200,
        filterEnd: 6200,
        type: 'highpass',
        when,
        bus: 'music',
      });
    }

    // Bass plucks on the 1 and the "and" of 3.
    if (beat === 0 || beat === 10) {
      this.playTone({
        frequency: root,
        endFrequency: root * 0.995,
        duration: beat === 0 ? 0.3 : 0.18,
        type: 'triangle',
        volume: 0.05,
        when,
        attack: 0.008,
        bus: 'music',
      });
    }

    // Ukulele-style chord skank.
    if (beat === 4 || beat === 12) {
      chord.forEach((frequency, index) => {
        this.playTone({
          frequency: frequency * 2,
          endFrequency: frequency * 2 * 1.004,
          duration: 0.11,
          type: 'triangle',
          volume: 0.017 - index * 0.0015,
          when: when + index * 0.006,
          attack: 0.003,
          bus: 'music',
        });
      });
    }

    // A tiny marimba arpeggio keeps the loop moving.
    if (beat === 2 || beat === 7 || beat === 14) {
      const note = chord[(beat + bar) % chord.length] ?? chord[0] ?? 261.63;
      this.playTone({
        frequency: note * 2,
        endFrequency: note * 2.01,
        duration: 0.13,
        type: 'triangle',
        volume: 0.022,
        when,
        attack: 0.003,
        bus: 'music',
      });
    }

    // Melody is sparse so four players can still hear each other's cues.
    const melodyNote = MELODY.find(([melodyStep]) => melodyStep === step);
    if (melodyNote) {
      const [, frequency] = melodyNote;
      this.playTone({
        frequency,
        endFrequency: frequency * 1.003,
        duration: 0.22,
        type: 'square',
        volume: 0.013,
        when,
        attack: 0.01,
        bus: 'music',
      });
      this.playTone({
        frequency: frequency * 2,
        endFrequency: frequency * 2,
        duration: 0.1,
        type: 'sine',
        volume: 0.008,
        when,
        attack: 0.005,
        bus: 'music',
      });
    }
  }

  private playTone(options: ToneOptions): void {
    const bus: AudioBus = options.bus ?? 'sfx';
    if (bus === 'sfx' && !this.sfxEnabled) return;
    if (bus === 'music' && !this.musicEnabled) return;
    if (this.volume <= 0) return;

    const context = this.ensureContext();
    const destination = bus === 'music' ? this.musicBus : this.sfxBus;
    if (!context || !destination) return;
    if (context.state === 'suspended') void context.resume().catch(() => undefined);

    const {
      frequency,
      endFrequency,
      duration,
      type = 'sine',
      volume = 0.06,
      delay = 0,
      when,
      attack = 0.008,
    } = options;

    const start = when ?? context.currentTime + delay;
    const end = start + Math.max(0.03, duration);
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(20, frequency), start);
    if (endFrequency !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), end);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, volume), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start(start);
    oscillator.stop(end + 0.03);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  private playNoise(options: NoiseOptions): void {
    const bus: AudioBus = options.bus ?? 'sfx';
    if (bus === 'sfx' && !this.sfxEnabled) return;
    if (bus === 'music' && !this.musicEnabled) return;
    if (this.volume <= 0) return;

    const context = this.ensureContext();
    const destination = bus === 'music' ? this.musicBus : this.sfxBus;
    if (!context || !destination || !this.noiseBuffer) return;
    if (context.state === 'suspended') void context.resume().catch(() => undefined);

    const {
      duration,
      volume,
      filterStart,
      filterEnd,
      delay = 0,
      when,
      type = 'lowpass',
    } = options;

    const start = when ?? context.currentTime + delay;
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
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, volume), start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    source.start(start, Math.random() * 0.3);
    source.stop(end + 0.05);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }
}
