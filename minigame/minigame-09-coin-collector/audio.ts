/**
 * Audio Coin Collector tanpa berkas media.
 *
 * Semua efek suara (SFX) dan musik latar dibuat langsung dengan Web Audio API.
 * AudioContext baru dibuat setelah gestur pengguna pertama (aturan browser) dan
 * ditutup penuh saat game dilepas. Suara bisa dibisukan lewat `setMuted`.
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
  /** Penundaan (detik) dari sekarang. */
  delay?: number;
  /** Waktu mutlak AudioContext; dipakai penjadwal musik. */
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

/* ------------------------------------------------------------ Musik */

const BASE_BPM = 124;
/** Di sepuluh detik terakhir tempo dipercepat agar terasa menegangkan. */
const TENSION_BPM = 146;
const LOOP_STEPS = 64;

/** Progresi ceria ala arcade: C - G - Am - F, satu birama (16 langkah) tiap akor. */
const CHORDS: ReadonlyArray<ReadonlyArray<number>> = [
  [261.63, 329.63, 392.0],
  [196.0, 246.94, 293.66],
  [220.0, 261.63, 329.63],
  [174.61, 220.0, 261.63],
];
const BASS_ROOTS: readonly number[] = [65.41, 49.0, 55.0, 43.65];

/** [langkah, frekuensi] — melodi pendek yang renyah. */
const MELODY: ReadonlyArray<readonly [number, number]> = [
  [0, 783.99], [2, 880.0], [3, 987.77], [6, 783.99], [8, 659.25], [10, 783.99], [12, 880.0],
  [16, 587.33], [18, 659.25], [19, 783.99], [22, 987.77], [24, 783.99], [28, 659.25],
  [32, 659.25], [34, 783.99], [35, 880.0], [38, 659.25], [40, 523.25], [42, 659.25], [44, 783.99],
  [48, 698.46], [50, 783.99], [51, 880.0], [54, 1046.5], [56, 880.0], [58, 783.99], [60, 698.46],
];

export class CoinCollectorAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private volume: number;
  private muted: boolean;
  private tension = false;

  private musicTimer: number | null = null;
  private musicStep = 0;
  private nextNoteTime = 0;
  private musicPlaying = false;

  constructor(volume = 0.72, muted = false) {
    this.volume = clampVolume(volume);
    this.muted = muted;
  }

  /* ------------------------------------------------------------ Kontrol */

  async unlock(): Promise<void> {
    const context = this.ensureContext();
    if (!context) return;
    if (context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // Browser butuh gestur langsung; pointerdown berikutnya mencoba lagi.
      }
    }
  }

  setVolume(volume: number): void {
    bgm.setVolume(volume);
    this.volume = clampVolume(volume);
    this.applyGains();
  }

  setMuted(muted: boolean): void {
    bgm.setMusicEnabled(!muted);
    bgm.setMusicEnabled(!muted);
    this.muted = muted;
    this.applyGains();
  }

  /** True di detik-detik terakhir: musik lebih cepat. */
  setTension(on: boolean): void {
    this.tension = on;
  }

  get isSilent(): boolean {
    return this.muted || this.volume <= 0;
  }

  startMusic(): void {
    if (CENTRAL_BGM) return;
    if (this.isSilent || this.musicPlaying) return;
    const context = this.ensureContext();
    if (!context) return;
    this.musicPlaying = true;
    this.musicStep = 0;
    this.nextNoteTime = context.currentTime + 0.08;
    this.musicTimer = window.setInterval(this.scheduleMusic, 60);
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

  /* ------------------------------------------------------------ SFX */

  playUiClick(): void {
    this.playTone({ frequency: 440, endFrequency: 520, duration: 0.06, type: 'triangle', volume: 0.05 });
  }

  playCountdown(value: number): void {
    const base = 360 + (3 - Math.min(3, value)) * 76;
    this.playTone({ frequency: base, endFrequency: base * 0.94, duration: 0.11, type: 'triangle', volume: 0.07 });
    this.playTone({ frequency: base * 2, duration: 0.05, type: 'square', volume: 0.02 });
  }

  playGo(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
      this.playTone({
        frequency,
        endFrequency: frequency * 1.02,
        duration: 0.18,
        type: 'sawtooth',
        volume: 0.045,
        delay: index * 0.045,
        attack: 0.006,
      });
    });
    this.playNoise({ duration: 0.32, volume: 0.035, filterStart: 5200, filterEnd: 700, type: 'bandpass' });
  }

  /** Koin biasa: "ting-ting" dua nada naik. */
  playCoin(): void {
    this.playTone({ frequency: 987.77, duration: 0.07, type: 'square', volume: 0.04, attack: 0.002 });
    this.playTone({ frequency: 1318.51, duration: 0.2, type: 'square', volume: 0.04, delay: 0.065, attack: 0.002 });
    this.playTone({ frequency: 2637, duration: 0.14, type: 'sine', volume: 0.016, delay: 0.065 });
  }

  /** Koin khusus: arpeggio berkilau, jelas berbeda dari koin biasa. */
  playGold(): void {
    [783.99, 987.77, 1174.66, 1567.98, 1975.53].forEach((frequency, index) => {
      this.playTone({
        frequency,
        duration: 0.22,
        type: 'triangle',
        volume: 0.055,
        delay: index * 0.05,
        attack: 0.003,
      });
      this.playTone({
        frequency: frequency * 2,
        duration: 0.12,
        type: 'sine',
        volume: 0.018,
        delay: index * 0.05,
      });
    });
    this.playNoise({ duration: 0.5, volume: 0.028, filterStart: 7500, filterEnd: 3000, type: 'highpass', delay: 0.05 });
  }

  /** Kena bom: ledakan berat. */
  playBomb(): void {
    this.playNoise({ duration: 0.55, volume: 0.16, filterStart: 3200, filterEnd: 90, type: 'lowpass' });
    this.playTone({ frequency: 170, endFrequency: 38, duration: 0.5, type: 'sine', volume: 0.14, attack: 0.004 });
    this.playTone({ frequency: 260, endFrequency: 60, duration: 0.32, type: 'sawtooth', volume: 0.05, attack: 0.004 });
    this.playNoise({ duration: 0.18, volume: 0.05, filterStart: 6500, filterEnd: 1800, type: 'highpass' });
  }

  /** Objek baru muncul: pop pelan agar tidak mengganggu. */
  playSpawn(): void {
    this.playTone({ frequency: 380, endFrequency: 640, duration: 0.08, type: 'sine', volume: 0.026, attack: 0.004 });
  }

  /** Objek menghilang sendiri: nada turun lembut. */
  playDespawn(): void {
    this.playTone({ frequency: 540, endFrequency: 250, duration: 0.14, type: 'triangle', volume: 0.026, attack: 0.004 });
  }

  /** Detik-detik terakhir; lebih tinggi dan keras saat 3 detik terakhir. */
  playTick(secondsLeft: number): void {
    const urgent = secondsLeft <= 3;
    this.playTone({
      frequency: urgent ? 920 : 720,
      endFrequency: urgent ? 840 : 660,
      duration: urgent ? 0.09 : 0.06,
      type: 'square',
      volume: urgent ? 0.045 : 0.028,
    });
  }

  playOvertime(): void {
    [0, 0.16].forEach((delay) => {
      this.playTone({ frequency: 880, endFrequency: 660, duration: 0.14, type: 'sawtooth', volume: 0.05, delay });
    });
    this.playTone({ frequency: 330, duration: 0.35, type: 'triangle', volume: 0.05, delay: 0.32 });
  }

  playTimeUp(): void {
    this.playTone({ frequency: 392, endFrequency: 196, duration: 0.55, type: 'sawtooth', volume: 0.06, attack: 0.01 });
    this.playTone({ frequency: 523.25, endFrequency: 261.63, duration: 0.45, type: 'square', volume: 0.025, attack: 0.01 });
    this.playNoise({ duration: 0.3, volume: 0.03, filterStart: 2400, filterEnd: 300, type: 'lowpass' });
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
      });
    });
    this.playTone({ frequency: 523.25, duration: 1.35, type: 'sine', volume: 0.045, delay: 0.36, attack: 0.05 });
    this.playTone({ frequency: 783.99, duration: 1.3, type: 'sine', volume: 0.035, delay: 0.36, attack: 0.05 });
    this.playNoise({ duration: 1.1, volume: 0.022, filterStart: 7000, filterEnd: 2800, type: 'highpass', delay: 0.34 });
  }

  /* ------------------------------------------------------------ Internal */

  private applyGains(): void {
    const context = this.context;
    if (!context) return;
    const now = context.currentTime;
    const level = this.muted ? 0 : this.volume;
    if (this.master) {
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(level, now, 0.04);
    }
    if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(1, now, 0.03);
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(0.8, now, 0.05);
    if (level <= 0) this.stopMusic();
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
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(context.destination);

      const sfxBus = context.createGain();
      sfxBus.gain.value = 1;
      sfxBus.connect(master);

      const musicBus = context.createGain();
      musicBus.gain.value = 0.8;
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
    for (let i = 0; i < length; i += 1) channel[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private scheduleMusic = (): void => {
    if (!this.musicPlaying || this.isSilent) return;
    const context = this.context;
    if (!context || context.state === 'suspended') return;

    if (this.nextNoteTime < context.currentTime - 0.4) {
      this.nextNoteTime = context.currentTime + 0.05;
    }
    const stepSeconds = 60 / (this.tension ? TENSION_BPM : BASE_BPM) / 4;
    while (this.nextNoteTime < context.currentTime + 0.26) {
      this.scheduleMusicStep(this.musicStep, this.nextNoteTime);
      this.musicStep = (this.musicStep + 1) % LOOP_STEPS;
      this.nextNoteTime += stepSeconds;
    }
  };

  private scheduleMusicStep(step: number, when: number): void {
    const bar = Math.floor(step / 16) % 4;
    const beat = step % 16;
    const chord = CHORDS[bar] ?? CHORDS[0];
    const root = BASS_ROOTS[bar] ?? 65.41;

    // Kick di tiap ketukan.
    if (step % 4 === 0) {
      this.playTone({ frequency: 150, endFrequency: 46, duration: 0.14, type: 'sine', volume: 0.08, when, attack: 0.003, bus: 'music' });
    }
    // Snare noise di ketukan 2 dan 4.
    if (beat === 4 || beat === 12) {
      this.playNoise({ duration: 0.1, volume: 0.03, filterStart: 5200, filterEnd: 1500, type: 'bandpass', when, bus: 'music' });
    }
    // Hi-hat.
    if (step % 2 === 0) {
      this.playNoise({ duration: 0.03, volume: 0.009, filterStart: 9000, filterEnd: 7000, type: 'highpass', when, bus: 'music' });
    }

    // Bass melompat oktaf tiap delapan-an.
    if (step % 2 === 0) {
      const octave = (step / 2) % 2 === 0 ? 1 : 2;
      this.playTone({ frequency: root * octave, duration: 0.12, type: 'triangle', volume: 0.06, when, attack: 0.004, bus: 'music' });
    }

    // Stab akor di off-beat.
    if (beat === 2 || beat === 6 || beat === 10 || beat === 14) {
      chord.forEach((frequency, index) => {
        this.playTone({
          frequency: frequency * 2,
          duration: 0.07,
          type: 'square',
          volume: 0.0095 - index * 0.001,
          when,
          attack: 0.002,
          bus: 'music',
        });
      });
    }

    // Arpeggio cepat sebagai "denyut" arcade.
    if (step % 2 === 1) {
      const note = chord[(Math.floor(step / 2) + bar) % chord.length] ?? chord[0] ?? 261.63;
      this.playTone({ frequency: note * 4, duration: 0.06, type: 'triangle', volume: 0.013, when, attack: 0.002, bus: 'music' });
    }

    const melodyNote = MELODY.find(([melodyStep]) => melodyStep === step);
    if (melodyNote) {
      const [, frequency] = melodyNote;
      this.playTone({ frequency, endFrequency: frequency * 1.004, duration: 0.2, type: 'square', volume: 0.016, when, attack: 0.008, bus: 'music' });
      this.playTone({ frequency: frequency * 2, duration: 0.1, type: 'sine', volume: 0.008, when, attack: 0.004, bus: 'music' });
    }
  }

  private playTone(options: ToneOptions): void {
    if (this.isSilent) return;
    const bus: AudioBus = options.bus ?? 'sfx';
    const context = this.ensureContext();
    const destination = bus === 'music' ? this.musicBus : this.sfxBus;
    if (!context || !destination) return;
    if (context.state === 'suspended') void context.resume().catch(() => undefined);

    const { frequency, endFrequency, duration, type = 'sine', volume = 0.06, delay = 0, when, attack = 0.008 } = options;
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
    if (this.isSilent) return;
    const bus: AudioBus = options.bus ?? 'sfx';
    const context = this.ensureContext();
    const destination = bus === 'music' ? this.musicBus : this.sfxBus;
    if (!context || !destination || !this.noiseBuffer) return;
    if (context.state === 'suspended') void context.resume().catch(() => undefined);

    const { duration, volume, filterStart, filterEnd, delay = 0, when, type = 'lowpass' } = options;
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


