/** Audio prosedural Web Audio API untuk Pirate Lane Battle (ringan & auto-dispose). */
export class PirateLaneAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private volume: number;
  private disposed = false;

  constructor(initialVolume = 0.65) {
    this.volume = Math.min(1, Math.max(0, initialVolume));
  }

  async unlock(): Promise<void> {
    if (this.disposed || typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  playDispatch(): void {
    this.tone(420, 0.08, 'triangle', 0.22, 0);
    this.tone(640, 0.1, 'sine', 0.2, 0.05);
  }

  playClash(): void {
    this.tone(190, 0.07, 'sawtooth', 0.16, 0);
    this.tone(310, 0.06, 'square', 0.12, 0.02);
  }

  playFortressHit(): void {
    this.tone(110, 0.18, 'sawtooth', 0.28, 0);
    this.tone(75, 0.22, 'sine', 0.26, 0.05);
  }

  playZoneCapture(): void {
    this.tone(523.25, 0.09, 'sine', 0.18, 0);
    this.tone(659.25, 0.12, 'triangle', 0.2, 0.07);
  }

  playRoundWin(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, i === 3 ? 0.35 : 0.13, 'triangle', 0.22, i * 0.09),
    );
  }

  dispose(): void {
    this.disposed = true;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.master = null;
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.master || this.volume <= 0) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}
