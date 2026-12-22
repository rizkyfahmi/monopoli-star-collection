/**
 * Audio tanpa file untuk Tank Battle Arena.
 *
 * Semua SFX dan musik latar dibuat dengan Web Audio API, jadi game langsung jalan tanpa aset.
 * AudioContext dibuat saat gestur pengguna pertama dan ditutup saat halaman ditinggalkan.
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

const BPM = 128;
const STEP_SECONDS = 60 / BPM / 4;
const LOOP_STEPS = 64;

/** Akar bass per birama (Am - F - G - Em). */
const BASS_ROOTS = [110.0, 87.31, 98.0, 82.41];

/** Melodi lead marching minor: [langkah, frekuensi, panjang dalam langkah]. */
const LEAD: ReadonlyArray<readonly [number, number, number]> = [
  [0, 440.0, 3],
  [4, 523.25, 2],
  [6, 440.0, 2],
  [8, 392.0, 3],
  [12, 440.0, 4],
  [16, 349.23, 3],
  [20, 440.0, 2],
  [22, 523.25, 2],
  [24, 493.88, 3],
  [28, 392.0, 4],
  [32, 392.0, 3],
  [36, 493.88, 2],
  [38, 587.33, 2],
  [40, 523.25, 3],
  [44, 493.88, 4],
  [48, 329.63, 3],
  [52, 392.0, 2],
  [54, 493.88, 2],
  [56, 440.0, 4],
  [60, 392.0, 2],
  [62, 329.63, 2],
];

export class TankBattleAudio {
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
        // Browser butuh gestur langsung; pointerdown berikutnya mencoba lagi.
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

  /* ------------------------------ SFX ------------------------------ */

  playUiClick(): void {
    this.playTone({ frequency: 440, endFrequency: 620, duration: 0.07, type: 'triangle', volume: 0.07 });
  }

  playCountdown(value: number): void {
    const base = value <= 1 ? 740 : 520;
    this.playTone({ frequency: base, duration: 0.16, type: 'square', volume: 0.06 });
    this.playTone({ frequency: base / 2, duration: 0.2, type: 'sine', volume: 0.08 });
  }

  playGo(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      this.playTone({ frequency, duration: 0.2, type: 'square', volume: 0.06, delay: index * 0.07 });
    });
    this.playNoise({ duration: 0.25, volume: 0.12, filterStart: 3000, filterEnd: 800, type: 'bandpass' });
  }

  /** Dentuman meriam. */
  playShoot(): void {
    this.playNoise({ duration: 0.24, volume: 0.3, filterStart: 3200, filterEnd: 260 });
    this.playTone({ frequency: 190, endFrequency: 48, duration: 0.2, type: 'sawtooth', volume: 0.16 });
    this.playTone({ frequency: 1100, endFrequency: 260, duration: 0.05, type: 'square', volume: 0.07 });
  }

  /** Hentakan mundur + laras berbalik arah: "klak-duk" mekanis. */
  playRecoil(): void {
    this.playTone({ frequency: 260, endFrequency: 130, duration: 0.09, type: 'triangle', volume: 0.12, delay: 0.035 });
    this.playNoise({ duration: 0.07, volume: 0.1, filterStart: 1400, filterEnd: 500, type: 'bandpass', delay: 0.035 });
    this.playTone({ frequency: 520, endFrequency: 760, duration: 0.05, type: 'square', volume: 0.04, delay: 0.1 });
  }

  /** Peluru habis: dua klik kering. */
  playDry(): void {
    this.playTone({ frequency: 1700, endFrequency: 1300, duration: 0.035, type: 'square', volume: 0.08 });
    this.playTone({ frequency: 1300, endFrequency: 900, duration: 0.04, type: 'square', volume: 0.07, delay: 0.07 });
  }

  /** Peluru terisi +1: ratchet lalu ping naik. */
  playReload(): void {
    this.playNoise({ duration: 0.04, volume: 0.1, filterStart: 3400, filterEnd: 2200, type: 'bandpass' });
    this.playTone({ frequency: 760, endFrequency: 1260, duration: 0.1, type: 'triangle', volume: 0.08, delay: 0.03 });
  }

  /** Mesin dan rantai tank saat melaju. */
  playDrive(): void {
    this.playTone({ frequency: 74, endFrequency: 58, duration: 0.3, type: 'sawtooth', volume: 0.045 });
    this.playNoise({ duration: 0.26, volume: 0.05, filterStart: 360, filterEnd: 160 });
  }

  /** Terkena tembakan tetapi belum hancur. */
  playHit(): void {
    this.playNoise({ duration: 0.18, volume: 0.22, filterStart: 2600, filterEnd: 500 });
    this.playTone({ frequency: 560, endFrequency: 170, duration: 0.14, type: 'square', volume: 0.1 });
    this.playTone({ frequency: 120, endFrequency: 60, duration: 0.18, type: 'sine', volume: 0.14 });
  }

  playRicochet(): void {
    this.playTone({ frequency: 2300, endFrequency: 1500, duration: 0.11, type: 'sine', volume: 0.06 });
    this.playNoise({ duration: 0.06, volume: 0.06, filterStart: 5200, filterEnd: 2600, type: 'bandpass' });
  }

  /** Tank hancur. */
  playExplosion(): void {
    this.playNoise({ duration: 0.95, volume: 0.5, filterStart: 2000, filterEnd: 55 });
    this.playTone({ frequency: 98, endFrequency: 28, duration: 0.7, type: 'sine', volume: 0.32 });
    this.playTone({ frequency: 210, endFrequency: 60, duration: 0.3, type: 'sawtooth', volume: 0.1 });
    this.playNoise({ duration: 0.5, volume: 0.16, filterStart: 6000, filterEnd: 900, type: 'highpass', delay: 0.05 });
  }

  /** Jatuh ke jurang: peluit menurun lalu dentuman jauh. */
  playFall(): void {
    this.playTone({ frequency: 640, endFrequency: 80, duration: 0.9, type: 'sine', volume: 0.12 });
    this.playNoise({ duration: 0.8, volume: 0.1, filterStart: 3000, filterEnd: 240, type: 'bandpass' });
    this.playTone({ frequency: 70, endFrequency: 30, duration: 0.4, type: 'sine', volume: 0.18, delay: 0.85 });
  }

  playSuddenDeath(): void {
    for (let i = 0; i < 3; i += 1) {
      this.playTone({ frequency: 466, duration: 0.14, type: 'square', volume: 0.07, delay: i * 0.3 });
      this.playTone({ frequency: 349, duration: 0.14, type: 'square', volume: 0.07, delay: i * 0.3 + 0.15 });
    }
  }

  playCrumble(): void {
    this.playNoise({ duration: 0.4, volume: 0.14, filterStart: 520, filterEnd: 90 });
    this.playTone({ frequency: 82, endFrequency: 46, duration: 0.35, type: 'sine', volume: 0.1 });
  }

  playVictory(): void {
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const delays = [0, 0.13, 0.26, 0.39, 0.55, 0.78, 0.92];
    notes.forEach((frequency, index) => {
      const delay = delays[index] ?? 0;
      this.playTone({ frequency, duration: 0.3, type: 'square', volume: 0.07, delay });
      this.playTone({ frequency: frequency / 2, duration: 0.34, type: 'triangle', volume: 0.09, delay });
    });
    this.playNoise({ duration: 0.4, volume: 0.1, filterStart: 5000, filterEnd: 1500, type: 'highpass', delay: 0.55 });
  }

  /* ----------------------------- internal ----------------------------- */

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
      this.musicBus.gain.setTargetAtTime(this.musicEnabled ? 0.7 : 0, now, 0.05);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    if (typeof window === 'undefined') return null;
    const AudioContextConstructor = window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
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
      musicBus.gain.value = this.musicEnabled ? 0.7 : 0;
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

  /** Satu langkah 16th: drum marching + bass + melodi minor. */
  private scheduleMusicStep(step: number, when: number): void {
    const bar = Math.floor(step / 16) % 4;
    const inBar = step % 16;
    const root = BASS_ROOTS[bar] ?? 110;

    // Kick di ketukan 1 dan 3, plus sinkop kecil.
    if (inBar === 0 || inBar === 8 || inBar === 11) {
      this.playTone({ frequency: 130, endFrequency: 42, duration: 0.14, type: 'sine', volume: 0.2, when, bus: 'music' });
    }
    // Snare di ketukan 2 dan 4.
    if (inBar === 4 || inBar === 12) {
      this.playNoise({ duration: 0.13, volume: 0.1, filterStart: 3000, filterEnd: 1500, type: 'bandpass', when, bus: 'music' });
      this.playTone({ frequency: 190, endFrequency: 130, duration: 0.08, type: 'triangle', volume: 0.07, when, bus: 'music' });
    }
    // Hi-hat setiap 8th.
    if (inBar % 2 === 0) {
      this.playNoise({ duration: 0.04, volume: inBar % 4 === 0 ? 0.04 : 0.025, filterStart: 8000, filterEnd: 6000, type: 'highpass', when, bus: 'music' });
    }
    // Bass bergerak.
    if (inBar === 0 || inBar === 3 || inBar === 6 || inBar === 8 || inBar === 11 || inBar === 14) {
      const octave = inBar === 6 || inBar === 14 ? 2 : 1;
      this.playTone({ frequency: root * octave, duration: 0.2, type: 'sawtooth', volume: 0.065, when, attack: 0.012, bus: 'music' });
    }
    // Melodi lead.
    for (const [noteStep, frequency, length] of LEAD) {
      if (noteStep !== step) continue;
      this.playTone({ frequency, duration: STEP_SECONDS * length * 0.9, type: 'square', volume: 0.03, when, attack: 0.012, bus: 'music' });
      this.playTone({ frequency: frequency / 2, duration: STEP_SECONDS * length * 0.9, type: 'triangle', volume: 0.035, when, attack: 0.012, bus: 'music' });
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
    const bus: AudioBus = options.bus ?? 'sfx';
    if (bus === 'sfx' && !this.sfxEnabled) return;
    if (bus === 'music' && !this.musicEnabled) return;
    if (this.volume <= 0) return;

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

