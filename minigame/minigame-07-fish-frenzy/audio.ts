/**
 * Efek suara tanpa file audio: semuanya disintesis dengan Web Audio API.
 * AudioContext dibuat saat pertama kali ada sentuhan dan dibuang saat halaman ditutup.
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
}

const clampVolume = (value: number): number => Math.min(1, Math.max(0, value));

export class FishAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private volume: number;

  constructor(initialVolume = 0.7) {
    this.volume = clampVolume(initialVolume);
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
    if (context && context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // Peramban menolak di luar sentuhan; sentuhan berikutnya mencoba lagi.
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    const Ctor = window.AudioContext ?? (window as WindowWithWebkitAudio).webkitAudioContext;
    if (!Ctor) return null;
    this.context = new Ctor();
    this.master = this.context.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.context.destination);
    return this.context;
  }

  private tone({ frequency, endFrequency, duration, type = 'sine', volume = 0.2, delay = 0 }: ToneOptions): void {
    if (this.volume <= 0) return;
    const context = this.ensureContext();
    if (!context || !this.master || context.state !== 'running') return;
    const start = context.currentTime + delay;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  playUiClick(): void {
    this.tone({ frequency: 520, endFrequency: 640, duration: 0.07, type: 'triangle', volume: 0.08 });
  }

  playCountdown(value: number): void {
    this.tone({ frequency: 380 + (3 - value) * 72, duration: 0.16, type: 'triangle', volume: 0.2 });
  }

  playGo(): void {
    this.tone({ frequency: 660, endFrequency: 990, duration: 0.3, type: 'triangle', volume: 0.24 });
    this.tone({ frequency: 990, duration: 0.3, type: 'sine', volume: 0.14, delay: 0.1 });
  }

  /** Ikan tertangkap: plop air pendek. */
  playCatch(): void {
    this.tone({ frequency: 300, endFrequency: 720, duration: 0.11, type: 'sine', volume: 0.22 });
    this.tone({ frequency: 900, endFrequency: 1200, duration: 0.06, type: 'triangle', volume: 0.08, delay: 0.05 });
  }

  /** Ikan masuk kandang: dua nada naik. */
  playDeposit(): void {
    this.tone({ frequency: 523.25, duration: 0.12, type: 'triangle', volume: 0.2 });
    this.tone({ frequency: 783.99, duration: 0.2, type: 'triangle', volume: 0.2, delay: 0.09 });
  }

  /** Ikan dicuri dari kandang: nada turun cepat. */
  playSteal(): void {
    this.tone({ frequency: 880, endFrequency: 330, duration: 0.18, type: 'sawtooth', volume: 0.14 });
    this.tone({ frequency: 440, duration: 0.1, type: 'square', volume: 0.07, delay: 0.12 });
  }

  /** Langkah di air. */
  playSplash(): void {
    const f = 260 + Math.random() * 160;
    this.tone({ frequency: f, endFrequency: f * 0.55, duration: 0.09, type: 'sine', volume: 0.035 });
  }

  playTick(value: number): void {
    this.tone({ frequency: value <= 2 ? 880 : 700, duration: 0.07, type: 'square', volume: 0.07 });
  }

  playVictory(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, i) => {
      this.tone({ frequency, duration: 0.3, type: 'triangle', volume: 0.18, delay: i * 0.1 });
    });
  }

  dispose(): void {
    if (this.context) void this.context.close().catch(() => undefined);
    this.context = null;
    this.master = null;
  }
}

