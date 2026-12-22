/** Sintesis SFX prosedural Web Audio API untuk Pirate Sumo (tanpa file audio eksternal). */
export class PirateSumoAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private volume: number;
  private disposed = false;
  private lastCollideAt = 0;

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
      this.noiseBuf = this.buildNoise(this.ctx);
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

  playCountdown(val: number): void {
    this.tone(val === 1 ? 660 : 460, 0.13, 'triangle', 0.25);
  }

  playGo(): void {
    this.tone(523.25, 0.11, 'triangle', 0.28, 0);
    this.tone(783.99, 0.22, 'triangle', 0.32, 0.09);
  }

  playPush(power: number): void {
    const p = Math.min(1, Math.max(0.2, power));
    this.tone(170 + p * 90, 0.09, 'sine', 0.18 * p);
    this.noise(0.08, 1200, 0.12 * p);
  }

  playCollide(intensity: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.volume <= 0) return;

    const now = ctx.currentTime;
    if (now - this.lastCollideAt < 0.14) return;
    this.lastCollideAt = now;

    const k = Math.min(1, Math.max(0.25, intensity));
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145 + k * 55, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.11);
    gain.gain.setValueAtTime(0.36 * k, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playSplash(): void {
    this.noise(0.32, 1650, 0.34);
    this.tone(240, 0.12, 'sine', 0.2, 0.02);
    this.tone(150, 0.18, 'sine', 0.18, 0.12);
  }

  playPowerUp(): void {
    this.tone(587.3, 0.09, 'sine', 0.22, 0);
    this.tone(880, 0.14, 'sine', 0.24, 0.07);
  }

  playRoundWin(): void {
    this.tone(440, 0.11, 'triangle', 0.22, 0);
    this.tone(554.37, 0.11, 'triangle', 0.22, 0.09);
    this.tone(659.25, 0.22, 'triangle', 0.26, 0.18);
  }

  playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.tone(f, idx === 3 ? 0.38 : 0.14, 'triangle', 0.28, idx * 0.1);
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
      this.noiseBuf = null;
    }
  }

  private buildNoise(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.45);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private noise(duration: number, cutoffHz: number, volume: number): void {
    const ctx = this.ctx;
    const master = this.master;
    const buf = this.noiseBuf;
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
