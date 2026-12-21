/** Minimal sound effects using the Web Audio API (no external files needed). */

type SoundKind =
  | 'bomb-tick'
  | 'bomb-throw'
  | 'bomb-catch'
  | 'bomb-explode'
  | 'eliminated'
  | 'victory'
  | 'ui-click'
  | 'countdown';

class Synth {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    detune = 0
  ): void {
    try {
      const ctx = this.getContext();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.value = detune;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec);
    } catch {
      // Audio may be blocked; ignore silently
    }
  }

  private playNoise(durationSec: number, volume = 0.08): void {
    try {
      const ctx = this.getContext();
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;
      const bufferSize = ctx.sampleRate * durationSec;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      noise.connect(gain);
      gain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + durationSec);
    } catch {
      // ignore
    }
  }

  play(kind: SoundKind): void {
    switch (kind) {
      case 'bomb-tick':
        // Short high beep that speeds up as fuse runs low — caller controls pitch
        this.playTone(880, 0.05, 'square', 0.06);
        break;
      case 'bomb-throw':
        this.playTone(600, 0.12, 'square', 0.1);
        this.playTone(900, 0.08, 'square', 0.08);
        break;
      case 'bomb-catch':
        this.playTone(1200, 0.1, 'sine', 0.1);
        break;
      case 'bomb-explode':
        this.playNoise(0.35, 0.14);
        this.playTone(150, 0.5, 'sawtooth', 0.1);
        break;
      case 'eliminated':
        this.playTone(220, 0.4, 'sawtooth', 0.1);
        this.playTone(160, 0.4, 'sawtooth', 0.08);
        break;
      case 'victory':
        this.playTone(523, 0.18, 'sine', 0.12);
        this.playTone(659, 0.18, 'sine', 0.12);
        this.playTone(784, 0.18, 'sine', 0.12);
        this.playTone(1046, 0.35, 'sine', 0.15);
        break;
      case 'ui-click':
        this.playTone(800, 0.05, 'sine', 0.05);
        break;
      case 'countdown':
        this.playTone(600, 0.1, 'square', 0.06);
        break;
    }
  }

  playTickWithPitch(timeLeft: number, fuseDuration: number): void {
    // Faster tick as timer runs low
    const pct = timeLeft / Math.max(fuseDuration, 0.01);
    const freq = 440 + (1 - pct) * 600; // 440Hz to 1040Hz
    const vol = 0.04 + (1 - pct) * 0.06;
    this.playTone(freq, 0.04, 'square', vol);
  }

  resume(): void {
    try {
      this.getContext().resume();
    } catch {
      // ignore
    }
  }
}

const synth = new Synth();

export const audio = {
  play: (kind: SoundKind) => synth.play(kind),
  tick: (timeLeft: number, fuseDuration: number) => synth.playTickWithPitch(timeLeft, fuseDuration),
  resume: () => synth.resume(),
};


export function initAudio(_opts: { volume?: number; musicEnabled?: boolean }): void {
  synth.resume();
}

export function playSFX(kind: SoundKind): void {
  synth.play(kind);
}
