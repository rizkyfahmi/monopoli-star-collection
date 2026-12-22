/**
 * Efek suara dan musik tanpa file audio: semuanya disintesis lewat Web Audio API,
 * jadi game langsung bunyi. AudioContext dibuat saat pertama kali pemain menyentuh layar.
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
}

const clampVolume = (value: number): number => Math.min(1, Math.max(0, value));

export class RunAudio {
  private musicGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicNext = 0;
  private musicOn = true;
  private intensity = 0;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume: number;
  private lastStep = 0;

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
        // Browser menolak resume di luar sentuhan pemain; sentuhan berikutnya mencoba lagi.
      }
    }
    this.startMusic();
  }

  setMusic(on: boolean): void {
    bgm.setMusicEnabled(on);
    this.musicOn = on;
    if (on) this.startMusic();
    else this.stopMusic();
  }

  /** 0 (pelan) sampai 1 (kencang): tempo musik naik mengikuti kecepatan pengejar. */
  setIntensity(value: number): void {
    this.intensity = Math.min(1, Math.max(0, value));
  }

  // ───────────────────────── efek ─────────────────────────

  playUiClick(): void {
    this.playTone({ frequency: 520, endFrequency: 640, duration: 0.07, type: 'triangle', volume: 0.05 });
  }

  playCountdown(value: number): void {
    const base = 420 + (3 - Math.min(3, value)) * 60;
    this.playTone({ frequency: base, duration: 0.16, type: 'square', volume: 0.05 });
  }

  /** Aba-aba mulai + raungan pengejar. */
  playGo(): void {
    this.playTone({ frequency: 660, endFrequency: 990, duration: 0.28, type: 'square', volume: 0.06 });
    this.playRoar();
  }

  /** Langkah kaki pemain: ketukan pendek di tanah; nada sedikit berbeda untuk tiap pemain. */
  playStep(index: number): void {
    const context = this.ensureContext();
    if (!context) return;
    const now = context.currentTime;
    if (now - this.lastStep < 0.06) return;
    this.lastStep = now;
    this.playNoise({
      duration: 0.06,
      volume: 0.035,
      filterStart: 700 + index * 130,
      filterEnd: 260,
      type: 'bandpass',
    });
  }

  /** Menabrak kotak atau batu. */
  playBump(): void {
    this.playTone({ frequency: 150, endFrequency: 70, duration: 0.12, type: 'triangle', volume: 0.12 });
    this.playNoise({ duration: 0.09, volume: 0.07, filterStart: 1400, filterEnd: 300, type: 'lowpass' });
  }

  /** Langkah pengejar: dentuman berat, makin keras saat dekat dengan pemain. */
  playMonsterStep(proximity: number): void {
    const p = Math.min(1, Math.max(0.1, proximity));
    this.playTone({ frequency: 78, endFrequency: 38, duration: 0.34, type: 'sine', volume: 0.1 + 0.22 * p, attack: 0.004 });
    this.playNoise({ duration: 0.22, volume: 0.05 + 0.1 * p, filterStart: 420, filterEnd: 60, type: 'lowpass' });
  }

  /** Pengejar meremukkan rintangan. */
  playSmash(): void {
    this.playNoise({ duration: 0.34, volume: 0.17, filterStart: 2600, filterEnd: 180, type: 'lowpass' });
    this.playNoise({ duration: 0.12, volume: 0.09, filterStart: 5200, filterEnd: 1500, type: 'highpass' });
    this.playTone({ frequency: 110, endFrequency: 44, duration: 0.3, type: 'sawtooth', volume: 0.07 });
  }

  playRoar(): void {
    this.playTone({ frequency: 120, endFrequency: 58, duration: 0.9, type: 'sawtooth', volume: 0.09, attack: 0.05 });
    this.playTone({ frequency: 92, endFrequency: 46, duration: 0.9, type: 'square', volume: 0.05, attack: 0.05 });
    this.playNoise({ duration: 0.9, volume: 0.08, filterStart: 900, filterEnd: 120, type: 'lowpass' });
  }

  /** Pemain gugur. `cause`: diterkam / duri / tertinggal. */
  playEliminate(cause: 'caught' | 'hazard' | 'left-behind'): void {
    if (cause === 'caught') {
      this.playNoise({ duration: 0.4, volume: 0.2, filterStart: 1800, filterEnd: 90, type: 'lowpass' });
      this.playTone({ frequency: 180, endFrequency: 40, duration: 0.5, type: 'sawtooth', volume: 0.12 });
    } else if (cause === 'hazard') {
      this.playTone({ frequency: 900, endFrequency: 140, duration: 0.45, type: 'square', volume: 0.07 });
      this.playNoise({ duration: 0.18, volume: 0.1, filterStart: 5000, filterEnd: 900, type: 'highpass' });
    } else {
      this.playTone({ frequency: 520, endFrequency: 120, duration: 0.7, type: 'triangle', volume: 0.09 });
    }
  }

  playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      this.playTone({ frequency, duration: 0.24, type: 'triangle', volume: 0.08, delay: index * 0.12 });
      this.playTone({ frequency: frequency / 2, duration: 0.24, type: 'sine', volume: 0.05, delay: index * 0.12 });
    });
    this.playTone({ frequency: 1318.5, duration: 0.7, type: 'triangle', volume: 0.08, delay: notes.length * 0.12 });
  }

  // ───────────────────────── musik ─────────────────────────

  /** Musik latar kejar-kejaran: denyut bas minor, tendangan, hi-hat, dan melodi pendek. */
  private startMusic(): void {
    if (CENTRAL_BGM) return;
    const context = this.context;
    if (!this.musicOn || !context || !this.master || this.musicTimer !== null) return;
    const gain = context.createGain();
    gain.gain.value = 0.5;
    gain.connect(this.master);
    this.musicGain = gain;
    this.musicStep = 0;
    this.musicNext = context.currentTime + 0.05;

    const bass = [55, 55, 0, 55, 65.41, 0, 73.42, 65.41, 55, 55, 0, 55, 82.41, 0, 73.42, 65.41];
    const lead = [0, 0, 220, 0, 0, 261.63, 0, 246.94, 0, 0, 220, 0, 329.63, 0, 293.66, 261.63];

    this.musicTimer = window.setInterval(() => {
      if (context.state !== 'running') return;
      if (this.musicNext < context.currentTime) this.musicNext = context.currentTime + 0.05;
      while (this.musicNext < context.currentTime + 0.4) {
        // Tempo naik mengikuti intensitas (sekitar 150 sampai 200 BPM).
        const beat = 0.2 - 0.045 * this.intensity;
        const i = this.musicStep % bass.length;
        const t = this.musicNext;
        if (bass[i]) this.musicNote(bass[i], t, beat * 0.9, 'sawtooth', 0.07);
        if (lead[i]) this.musicNote(lead[i], t, beat * 0.7, 'square', 0.025);
        if (i % 4 === 0) this.musicKick(t);
        if (i % 2 === 1) this.musicHat(t, i % 4 === 3 ? 0.03 : 0.018);
        this.musicNext += beat;
        this.musicStep += 1;
      }
    }, 120);
  }

  private musicNote(frequency: number, start: number, duration: number, type: OscillatorType, volume: number): void {
    if (!this.context || !this.musicGain) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = type === 'sawtooth' ? 520 : 1800;
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  private musicKick(start: number): void {
    if (!this.context || !this.musicGain) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(130, start);
    oscillator.frequency.exponentialRampToValueAtTime(42, start + 0.14);
    gain.gain.setValueAtTime(0.16, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
    oscillator.connect(gain);
    gain.connect(this.musicGain);
    oscillator.start(start);
    oscillator.stop(start + 0.2);
  }

  private musicHat(start: number, volume: number): void {
    if (!this.context || !this.musicGain || !this.noiseBuffer) return;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noiseBuffer;
    filter.type = 'highpass';
    filter.frequency.value = 7000;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.05);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    source.start(start, Math.random() * 0.5);
    source.stop(start + 0.06);
  }

  private stopMusic(): void {
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.musicGain?.disconnect();
    this.musicGain = null;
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

  // ───────────────────────── dasar ─────────────────────────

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

    const { duration, volume, filterStart, filterEnd, delay = 0, type = 'lowpass' } = options;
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


