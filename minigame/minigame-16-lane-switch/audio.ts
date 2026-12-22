/**
 * Efek suara Lane Switch (disintesis Web Audio, tanpa berkas audio).
 * Musik latar dipegang bgm pusat (src/audio/bgm.ts, lagu 'lane-switch' di tracks.ts); kelas ini hanya SFX.
 */
import { bgm } from '../../src/audio/bgm';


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

export class LaneSwitchAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume: number;
  private musicEnabled = true;
  private sfxEnabled = true;
  private unlocked = false;

  constructor(initialVolume = 0.7, musicEnabled = true, sfxEnabled = true) {
    this.volume = clampVolume(initialVolume);
    this.musicEnabled = musicEnabled;
    this.sfxEnabled = sfxEnabled;
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      this.context = new AC();
      this.master = this.context.createGain();
      this.master.connect(this.context.destination);
      this.master.gain.value = this.volume;

      // Generate noise buffer for crash/explosion sounds
      const length = this.context.sampleRate * 2;
      this.noiseBuffer = this.context.createBuffer(1, length, this.context.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return this.context;
  }

  async unlock(): Promise<void> {
    if (this.unlocked) return;
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') await ctx.resume();
    this.unlocked = true;
  }

  isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(volume: number): void {
    this.volume = clampVolume(volume);
    bgm.setVolume(this.volume);
    if (this.master) this.master.gain.value = this.volume;
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    bgm.setMusicEnabled(enabled);
  }

  setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
  }

  private tone(opt: ToneOptions): void {
    if (!this.sfxEnabled || !this.unlocked) return;
    const ctx = this.ensureContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opt.type ?? 'square';
    osc.frequency.value = opt.frequency;
    if (opt.endFrequency !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(opt.endFrequency, ctx.currentTime + opt.duration);
    }
    gain.gain.value = (opt.volume ?? 0.2) * this.volume;
    if (opt.attack) {
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime((opt.volume ?? 0.2) * this.volume, ctx.currentTime + opt.attack);
    }
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + opt.duration);
    osc.connect(gain).connect(this.master!);
    const start = ctx.currentTime + (opt.delay ?? 0);
    osc.start(start);
    osc.stop(start + opt.duration);
  }

  private noise(opt: NoiseOptions): void {
    if (!this.sfxEnabled || !this.unlocked || !this.noiseBuffer) return;
    const ctx = this.ensureContext();
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = opt.type ?? 'lowpass';
    filter.frequency.value = opt.filterStart;
    filter.frequency.exponentialRampToValueAtTime(opt.filterEnd, ctx.currentTime + opt.duration);
    const gain = ctx.createGain();
    gain.gain.value = opt.volume * this.volume;
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + opt.duration);
    src.connect(filter).connect(gain).connect(this.master!);
    src.start(ctx.currentTime + (opt.delay ?? 0));
    src.stop(ctx.currentTime + opt.duration + (opt.delay ?? 0));
  }

  /** Lane switch - quick whoosh */
  playLaneSwitch(): void {
    this.tone({
      frequency: 400,
      endFrequency: 200,
      duration: 0.15,
      type: 'sine',
      volume: 0.3,
      attack: 0.01,
    });
  }

  /** Crash - loud noise burst */
  playCrash(): void {
    this.noise({
      duration: 0.4,
      volume: 0.6,
      filterStart: 800,
      filterEnd: 100,
      type: 'lowpass',
    });
    this.tone({
      frequency: 150,
      endFrequency: 50,
      duration: 0.3,
      type: 'square',
      volume: 0.4,
    });
  }

  /** Overtake / near miss - positive chime */
  playOvertake(): void {
    this.tone({
      frequency: 600,
      endFrequency: 1200,
      duration: 0.1,
      type: 'sine',
      volume: 0.3,
      attack: 0.01,
    });
    this.tone({
      frequency: 800,
      endFrequency: 1600,
      duration: 0.1,
      type: 'sine',
      volume: 0.2,
      delay: 0.05,
      attack: 0.01,
    });
  }

  /** Countdown beep */
  playCountdown(value: number): void {
    this.tone({
      frequency: value === 1 ? 800 : 500,
      duration: 0.2,
      type: 'square',
      volume: 0.4,
      attack: 0.005,
    });
  }

  /** GO sound */
  playGo(): void {
    this.tone({
      frequency: 400,
      endFrequency: 800,
      duration: 0.3,
      type: 'square',
      volume: 0.5,
      attack: 0.01,
    });
    this.tone({
      frequency: 600,
      endFrequency: 1200,
      duration: 0.4,
      type: 'sine',
      volume: 0.3,
      delay: 0.05,
      attack: 0.01,
    });
  }

  /** Victory fanfare */
  playVictory(): void {
    const melody = [
      { freq: 523.25, dur: 0.15 }, // C5
      { freq: 659.25, dur: 0.15 }, // E5
      { freq: 783.99, dur: 0.15 }, // G5
      { freq: 1046.5, dur: 0.4 },  // C6
    ];
    melody.forEach((note, i) => {
      this.tone({
        frequency: note.freq,
        duration: note.dur,
        type: 'triangle',
        volume: 0.4,
        delay: i * 0.15,
        attack: 0.01,
      });
    });
  }

  /** UI click */
  playUiClick(): void {
    this.tone({
      frequency: 1000,
      endFrequency: 1500,
      duration: 0.05,
      type: 'sine',
      volume: 0.2,
      attack: 0.001,
    });
  }

  dispose(): void {
    if (this.context) {
      this.context.close();
      this.context = null;
      this.master = null;
      this.noiseBuffer = null;
    }
  }
}


