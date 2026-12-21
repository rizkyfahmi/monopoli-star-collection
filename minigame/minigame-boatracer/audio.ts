/** Boat Racer — Zero-asset audio synthesizer */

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

export class BoatRacerAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private volume: number;

  constructor(initialVolume = 0.7) {
    this.volume = clampVolume(initialVolume);
  }

  getVolume(): number {
    return this.volume;
  }

  setVolume(volume: number): void {
    this.volume = clampVolume(volume);
    if (!this.context || !this.master) return;
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.volume, now, 0.04);
  }

  private ensureContext(): AudioContext | null {
    if (this.volume <= 0) return null;
    if (!this.context) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.context = new AC();
        this.master = this.context.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.context.destination);
      }
    }
    if (this.context && this.context.state === 'suspended') {
      this.context.resume().catch(() => {});
    }
    return this.context;
  }

  async unlock(): Promise<void> {
    if (this.volume <= 0) return;
    const context = this.ensureContext();
    if (!context) return;
    if (context.state === 'suspended') {
      try {
        await context.resume();
      } catch {
        // The browser may reject resume outside a user gesture; the next gesture retries.
      }
    }
  }

  private playTone(options: ToneOptions): void {
    const context = this.ensureContext();
    if (!context) return;

    const {
      frequency,
      endFrequency,
      duration,
      type = 'sine',
      volume = 0.1,
      delay = 0,
      attack = 0.005,
    } = options;

    const now = context.currentTime + delay;
    const osc = context.createOscillator();
    const gain = context.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    if (endFrequency) {
      osc.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    }

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume * this.volume, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.master!);
    osc.start(now);
    osc.stop(now + duration);
  }

  private playNoise(options: NoiseOptions): void {
    const context = this.ensureContext();
    if (!context) return;

    const { duration, volume, filterStart, filterEnd, delay = 0, type = 'bandpass' } = options;
    const now = context.currentTime + delay;

    const len = Math.floor(context.sampleRate * duration);
    const buf = context.createBuffer(1, len, context.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }

    const src = context.createBufferSource();
    src.buffer = buf;

    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(filterStart, now);
    filter.frequency.exponentialRampToValueAtTime(filterEnd, now + duration);
    filter.Q.value = 1.4;

    const gain = context.createGain();
    gain.gain.setValueAtTime(volume * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master!);
    src.start(now);
  }

  /** UI button click */
  playUiClick(): void {
    this.playTone({ frequency: 520, endFrequency: 640, duration: 0.07, type: 'triangle', volume: 0.05 });
  }

  /** Countdown tick */
  playCountdown(): void {
    this.playTone({
      frequency: 520,
      duration: 0.14,
      type: 'triangle',
      volume: 0.14,
      endFrequency: 440,
    });
  }

  /** Countdown GO */
  playGo(): void {
    this.playTone({
      frequency: 780,
      duration: 0.32,
      type: 'triangle',
      volume: 0.18,
      endFrequency: 1040,
    });
  }

  /** Paddle tap splash */
  playTap(): void {
    this.playNoise({
      duration: 0.06,
      volume: 0.08,
      filterStart: 950,
      filterEnd: 300,
    });
  }

  /** Finish line crossed */
  playFinish(): void {
    this.playTone({
      frequency: 660,
      duration: 0.14,
      type: 'sine',
      volume: 0.14,
    });
    setTimeout(() => {
      this.playTone({
        frequency: 880,
        duration: 0.24,
        type: 'sine',
        volume: 0.14,
      });
    }, 90);
  }

  /** Victory fanfare */
  playWinFanfare(): void {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => {
        this.playTone({
          frequency: f,
          duration: 0.22,
          type: 'triangle',
          volume: 0.14,
        });
      }, i * 95);
    });
  }

  dispose(): void {
    if (this.context) {
      this.context.close().catch(() => {});
      this.context = null;
      this.master = null;
    }
  }
}