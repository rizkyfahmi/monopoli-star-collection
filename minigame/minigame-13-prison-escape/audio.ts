/**
 * Procedural Web Audio synthesizer for Prison Escape (zero external audio files).
 * Creates sneaky stealth background music and reactive SFX on first user interaction.
 */
import { CENTRAL_BGM, bgm } from '../../src/audio/bgm';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export class PrisonEscapeAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume: number;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private disposed = false;

  constructor(initialVolume = 0.72) {
    this.volume = clamp(initialVolume, 0, 1);
  }

  async unlock(): Promise<void> {
    if (this.disposed || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Browser may require another user gesture.
      }
    }
  }

  setVolume(nextVolume: number): void {
    bgm.setVolume(nextVolume);
    this.volume = clamp(nextVolume, 0, 1);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
    if (this.volume <= 0) {
      this.stopMusic();
    }
  }

  startMusic(): void {
    if (CENTRAL_BGM) return;
    if (this.disposed || this.volume <= 0 || this.musicTimer !== null) return;
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    // Sneaky minor-pentatonic stealth bassline groove (D minor: D2, F2, G2, G#2, A2, C3)
    const bassNotes = [
      73.42, 0, 87.31, 98.0, 103.83, 98.0, 87.31, 0,
      73.42, 0, 110.0, 0, 130.81, 110.0, 98.0, 87.31,
    ];
    const leadTicks = [
      587.33, 0, 0, 698.46, 0, 0, 659.25, 0,
      587.33, 0, 0, 880.0, 0, 783.99, 0, 0,
    ];

    const stepMs = 185;
    this.musicTimer = window.setInterval(() => {
      if (this.disposed || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
        return;
      }
      const idx = this.musicStep % bassNotes.length;
      this.musicStep += 1;
      const now = this.ctx.currentTime;

      const bassFreq = bassNotes[idx];
      if (bassFreq > 0) {
        this.scheduleTone(bassFreq, 'triangle', now, 0.15, 0.14);
      }

      const leadFreq = leadTicks[idx];
      if (leadFreq > 0) {
        this.scheduleTone(leadFreq, 'sine', now, 0.09, 0.045);
      }

      // Soft hi-hat pulse on off-beats
      if (idx % 2 === 1) {
        this.scheduleNoiseBurst(now, 0.03, 0.018, 4200);
      }
    }, stepMs);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playCountdown(count: number): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const freq = count === 1 ? 523.25 : 440;
    this.scheduleTone(freq, 'triangle', ctx.currentTime, 0.14, 0.22);
  }

  playGo(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleTone(587.33, 'triangle', now, 0.1, 0.22);
    this.scheduleTone(880, 'triangle', now + 0.08, 0.22, 0.26);
  }

  playKeyPickup(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleTone(783.99, 'sine', now, 0.09, 0.2);
    this.scheduleTone(1046.5, 'sine', now + 0.06, 0.1, 0.22);
    this.scheduleTone(1318.5, 'triangle', now + 0.12, 0.16, 0.24);
  }

  playKeyDrop(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleTone(987.77, 'triangle', now, 0.07, 0.15);
    this.scheduleTone(659.25, 'triangle', now + 0.06, 0.12, 0.16);
  }

  playKeyUnlock(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.scheduleTone(587.33, 'triangle', now, 0.08, 0.22);
    this.scheduleTone(880.0, 'triangle', now + 0.07, 0.1, 0.24);
    this.scheduleTone(1174.66, 'sine', now + 0.14, 0.22, 0.26);
  }

  playGateOpen(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Heavy metallic lock release followed by a bright open-doorway chord
    this.scheduleTone(196.0, 'sawtooth', now, 0.14, 0.18);
    this.scheduleTone(523.25, 'triangle', now + 0.05, 0.16, 0.24);
    this.scheduleTone(659.25, 'triangle', now + 0.11, 0.18, 0.25);
    this.scheduleTone(783.99, 'sine', now + 0.17, 0.24, 0.26);
    this.scheduleTone(1046.5, 'sine', now + 0.23, 0.34, 0.28);
  }

  playGuardAlert(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // Sharp dual-tone police siren chirp
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.linearRampToValueAtTime(980, now + 0.09);
    osc.frequency.setValueAtTime(640, now + 0.1);
    osc.frequency.linearRampToValueAtTime(1040, now + 0.2);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playWardenRoar(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // Deep guttural forest monster roar + breathy growl burst
    this.scheduleNoiseBurst(now, 0.34, 0.18, 620);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.linearRampToValueAtTime(210, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.42);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.26, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  playCaught(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // Electric taser buzz + descending bust thud
    this.scheduleNoiseBurst(now, 0.16, 0.2, 1800);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.28);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  playLaserZap(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // High-voltage plasma laser zap + descending death sizzle
    this.scheduleNoiseBurst(now, 0.18, 0.22, 2800);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.26);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  playUiClick(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    this.scheduleTone(660, 'sine', ctx.currentTime, 0.05, 0.14);
  }

  playVictory(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    this.stopMusic();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.scheduleTone(
        freq,
        'triangle',
        now + idx * 0.09,
        idx === notes.length - 1 ? 0.45 : 0.14,
        0.24,
      );
    });
  }

  dispose(): void {
    this.disposed = true;
    this.stopMusic();
    if (this.ctx) {
      const closing = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      void closing.close().catch(() => {
        // Ignore close errors on unmount.
      });
    }
  }

  private readyCtx(): AudioContext | null {
    if (this.disposed || this.volume <= 0 || !this.ctx || !this.masterGain) {
      return null;
    }
    if (this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private scheduleTone(
    freq: number,
    type: OscillatorType,
    startTime: number,
    duration: number,
    peakGain: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0008, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.015);
  }

  private scheduleNoiseBurst(
    startTime: number,
    duration: number,
    peakGain: number,
    filterFreq: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const sampleCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    source.start(startTime);
    source.stop(startTime + duration + 0.01);
  }
}


