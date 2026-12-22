/** Procedural Web Audio API SFX for Armada Bajak Laut (zero external files). */
export class ArmadaAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume: number;
  private disposed = false;

  constructor(initialVolume = 0.72) {
    this.volume = Math.min(1, Math.max(0, initialVolume));
  }

  async unlock(): Promise<void> {
    if (this.disposed || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  setVolume(value: number): void {
    this.volume = Math.min(1, Math.max(0, value));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  playCountdown(value: number): void {
    this.tone(value === 1 ? 660 : 480, 0.12, 'triangle', 0.24);
  }

  playGo(): void {
    this.tone(587.3, 0.1, 'triangle', 0.28, 0);
    this.tone(880, 0.22, 'triangle', 0.3, 0.08);
  }

  playCannonFire(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.volume <= 0) return;

    const now = ctx.currentTime;
    // Deep cannon thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.25);

    // Gunpowder crack noise
    this.noiseBurst(0.18, 950, 0.32);
  }

  playHit(sunk: boolean): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.volume <= 0) return;

    this.noiseBurst(sunk ? 0.38 : 0.24, sunk ? 650 : 1100, sunk ? 0.45 : 0.34);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(sunk ? 130 : 200, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (sunk ? 0.42 : 0.2));
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (sunk ? 0.44 : 0.22));
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + (sunk ? 0.45 : 0.24));

    if (sunk) {
      // Bubbling descent arpeggio
      this.tone(360, 0.1, 'sine', 0.18, 0.16);
      this.tone(280, 0.12, 'sine', 0.18, 0.26);
      this.tone(200, 0.16, 'sine', 0.18, 0.38);
    }
  }

  playSplash(): void {
    this.noiseBurst(0.18, 2200, 0.16);
  }

  playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.tone(freq, idx === 3 ? 0.38 : 0.14, 'triangle', 0.28, idx * 0.1);
    });
  }

  playUiClick(): void {
    this.tone(620, 0.06, 'sine', 0.18);
  }

  dispose(): void {
    this.disposed = true;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.master = null;
      this.noiseBuffer = null;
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

  private noiseBurst(duration: number, cutoffHz: number, volume: number): void {
    const ctx = this.ctx;
    const master = this.master;
    const buf = this.noiseBuffer;
    if (!ctx || !master || !buf || this.volume <= 0) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.volume <= 0) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}
