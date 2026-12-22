/**
 * Seluruh suara dibuat dengan Web Audio API (tanpa berkas audio), jadi langsung jalan.
 * - SFX: bidik, tembak, hit, monster hancur, monster khusus (+5), benteng kena/hancur, kemenangan.
 * - Ambience: aliran sungai + angin lembut.
 * - Musik latar prosedural yang bisa di-mute.
 */

import { CENTRAL_BGM, bgm } from '../../src/audio/bgm';

type AudioCtor = typeof AudioContext;

interface ToneOpts {
  type?: OscillatorType;
  freq: number;
  freqEnd?: number;
  dur: number;
  gain?: number;
  attack?: number;
  delay?: number;
  bus?: GainNode;
  filter?: { type: BiquadFilterType; freq: number; q?: number };
}

interface NoiseOpts {
  dur: number;
  gain?: number;
  delay?: number;
  type?: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  attack?: number;
  bus?: GainNode;
}

const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);

export class BentengMeriamAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private amb: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume: number;
  private musicOn: boolean;
  private paused = false;
  private started = false;
  private lastTick = 0;
  private lastHit = 0;
  private ambSources: AudioScheduledSourceNode[] = [];
  private musicTimer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private musicActive = false;

  constructor(volume: number, musicOn: boolean) {
    this.volume = volume;
    this.musicOn = musicOn;
  }

  /** Harus dipanggil dari gestur pengguna (sentuh/klik) agar browser mengizinkan suara. */
  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctor: AudioCtor | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      const ctx = this.ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(comp).connect(ctx.destination);
      this.sfx = ctx.createGain();
      this.sfx.gain.value = 1;
      this.sfx.connect(this.master);
      this.music = ctx.createGain();
      this.music.gain.value = this.musicOn ? 0.5 : 0;
      this.music.connect(this.master);
      this.amb = ctx.createGain();
      this.amb.gain.value = 0.9;
      this.amb.connect(this.master);
      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        /* diabaikan */
      }
    }
    if (!this.started) {
      this.started = true;
      this.startAmbience();
    }
    this.applyMusicState();
  }

  dispose(): void {
    this.stopMusicLoop();
    this.ambSources.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* sudah berhenti */
      }
    });
    this.ambSources = [];
    void this.ctx?.close();
    this.ctx = null;
  }

  setVolume(volume: number): void {
    bgm.setVolume(volume);
    this.volume = volume;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(volume, this.ctx.currentTime, 0.03);
  }

  setMusicEnabled(on: boolean): void {
    bgm.setMusicEnabled(on);
    this.musicOn = on;
    if (this.music && this.ctx) this.music.gain.setTargetAtTime(on ? (this.paused ? 0.18 : 0.5) : 0, this.ctx.currentTime, 0.08);
    this.applyMusicState();
  }

  /** Saat pause musik diredam; saat game over musik berhenti. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (this.music && this.ctx && this.musicOn) {
      this.music.gain.setTargetAtTime(paused ? 0.18 : 0.5, this.ctx.currentTime, 0.08);
    }
    if (this.amb && this.ctx) this.amb.gain.setTargetAtTime(paused ? 0.4 : 0.9, this.ctx.currentTime, 0.1);
  }

  setMusicActive(active: boolean): void {
    this.musicActive = active;
    this.applyMusicState();
  }

  // -------------------------------------------------------------- helpers

  private get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !!this.sfx;
  }

  private tone(o: ToneOpts): void {
    const ctx = this.ctx;
    const bus = o.bus ?? this.sfx;
    if (!ctx || !bus) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), t0 + o.dur);
    const peak = o.gain ?? 0.3;
    const attack = o.attack ?? 0.006;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    let node: AudioNode = osc;
    if (o.filter) {
      const f = ctx.createBiquadFilter();
      f.type = o.filter.type;
      f.frequency.value = o.filter.freq;
      f.Q.value = o.filter.q ?? 0.7;
      osc.connect(f);
      node = f;
    }
    node.connect(g).connect(bus);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05);
  }

  private burst(o: NoiseOpts): void {
    const ctx = this.ctx;
    const bus = o.bus ?? this.sfx;
    if (!ctx || !bus || !this.noise) return;
    const t0 = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loopStart = Math.random();
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'lowpass';
    f.frequency.setValueAtTime(o.freq, t0);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t0 + o.dur);
    f.Q.value = o.q ?? 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.gain ?? 0.3, t0 + (o.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t0, Math.random());
    src.stop(t0 + o.dur + 0.05);
  }

  // ------------------------------------------------------------------ SFX

  playUiClick(): void {
    if (!this.ready) return;
    this.tone({ type: 'triangle', freq: 520, freqEnd: 640, dur: 0.07, gain: 0.12 });
  }

  playCountdown(value: number): void {
    if (!this.ready) return;
    this.tone({ type: 'sine', freq: value === 1 ? 740 : 560, dur: 0.18, gain: 0.22 });
    this.tone({ type: 'triangle', freq: value === 1 ? 1480 : 1120, dur: 0.1, gain: 0.06 });
  }

  playGo(): void {
    if (!this.ready) return;
    this.tone({ type: 'triangle', freq: 880, dur: 0.14, gain: 0.24 });
    this.tone({ type: 'triangle', freq: 1175, dur: 0.34, gain: 0.26, delay: 0.1 });
    this.burst({ dur: 0.3, gain: 0.08, type: 'highpass', freq: 2500, delay: 0.1 });
  }

  /** Bunyi roda gigi/kayu halus saat meriam berputar. Pitch beda per pemain. */
  playAimTick(player: number): void {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTick < 0.055) return;
    this.lastTick = now;
    const base = 150 + player * 22;
    this.tone({ type: 'triangle', freq: base * 1.9, freqEnd: base, dur: 0.045, gain: 0.05, attack: 0.002 });
    this.burst({ dur: 0.03, gain: 0.035, type: 'bandpass', freq: 2300 + player * 160, q: 2, attack: 0.002 });
  }

  playShot(): void {
    if (!this.ready) return;
    this.tone({ type: 'sine', freq: 135, freqEnd: 38, dur: 0.42, gain: 0.85, attack: 0.003 });
    this.tone({ type: 'triangle', freq: 260, freqEnd: 60, dur: 0.18, gain: 0.25, attack: 0.002 });
    this.burst({ dur: 0.45, gain: 0.55, type: 'lowpass', freq: 1500, freqEnd: 140, q: 0.6, attack: 0.002 });
    this.burst({ dur: 0.07, gain: 0.32, type: 'highpass', freq: 1800, attack: 0.001 });
    this.burst({ dur: 0.5, gain: 0.12, type: 'bandpass', freq: 600, freqEnd: 180, delay: 0.05 });
  }

  playHit(special: boolean): void {
    if (!this.ready || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHit < 0.03) return;
    this.lastHit = now;
    this.tone({ type: 'triangle', freq: special ? 180 : 260, freqEnd: special ? 70 : 100, dur: 0.12, gain: 0.34 });
    this.burst({ dur: 0.09, gain: 0.3, type: 'bandpass', freq: special ? 520 : 900, freqEnd: 300, q: 1.2 });
    this.burst({ dur: 0.04, gain: 0.18, type: 'highpass', freq: 3000 });
  }

  playMonsterDie(): void {
    if (!this.ready) return;
    this.tone({ type: 'sawtooth', freq: 190, freqEnd: 55, dur: 0.28, gain: 0.16, filter: { type: 'lowpass', freq: 700 } });
    this.burst({ dur: 0.28, gain: 0.34, type: 'lowpass', freq: 900, freqEnd: 180 });
    this.tone({ type: 'sine', freq: 320, freqEnd: 120, dur: 0.1, gain: 0.2, delay: 0.02 });
  }

  playSpecialDie(): void {
    if (!this.ready) return;
    this.tone({ type: 'sine', freq: 110, freqEnd: 30, dur: 0.9, gain: 0.8 });
    this.tone({ type: 'sawtooth', freq: 150, freqEnd: 34, dur: 0.85, gain: 0.22, filter: { type: 'lowpass', freq: 600 } });
    this.burst({ dur: 0.9, gain: 0.6, type: 'lowpass', freq: 1800, freqEnd: 90, q: 0.5 });
    this.burst({ dur: 0.25, gain: 0.3, type: 'highpass', freq: 2200, delay: 0.02 });
    // dentingan koin untuk +5 poin
    [988, 1319, 1760].forEach((f, i) => {
      this.tone({ type: 'triangle', freq: f, dur: 0.32, gain: 0.2, delay: 0.18 + i * 0.09 });
      this.tone({ type: 'sine', freq: f * 2, dur: 0.2, gain: 0.06, delay: 0.18 + i * 0.09 });
    });
  }

  playCastleHit(): void {
    if (!this.ready) return;
    this.tone({ type: 'sine', freq: 95, freqEnd: 42, dur: 0.5, gain: 0.7 });
    this.burst({ dur: 0.55, gain: 0.7, type: 'lowpass', freq: 1400, freqEnd: 130, q: 0.7 });
    for (let i = 0; i < 6; i += 1) {
      this.burst({ dur: 0.05, gain: 0.12, type: 'bandpass', freq: 1800 + Math.random() * 2400, q: 3, delay: 0.1 + i * 0.07 + Math.random() * 0.04 });
    }
    this.tone({ type: 'square', freq: 220, freqEnd: 110, dur: 0.18, gain: 0.07, delay: 0.05, filter: { type: 'lowpass', freq: 900 } });
  }

  playCastleDestroyed(): void {
    if (!this.ready) return;
    this.tone({ type: 'sine', freq: 80, freqEnd: 24, dur: 1.4, gain: 0.9 });
    this.burst({ dur: 1.5, gain: 0.8, type: 'lowpass', freq: 1200, freqEnd: 70, q: 0.5 });
    for (let i = 0; i < 12; i += 1) {
      this.burst({ dur: 0.07, gain: 0.14, type: 'bandpass', freq: 1200 + Math.random() * 2600, q: 3, delay: 0.2 + i * 0.09 });
    }
    [196, 147, 110].forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.6, gain: 0.14, delay: 0.3 + i * 0.22 }));
  }

  playVictory(): void {
    if (!this.ready) return;
    const notes = [72, 76, 79, 84, 79, 84, 88];
    notes.forEach((n, i) => {
      const t = i * 0.15;
      this.tone({ type: 'triangle', freq: midi(n), dur: i === notes.length - 1 ? 0.9 : 0.26, gain: 0.22, delay: t });
      this.tone({ type: 'square', freq: midi(n - 12), dur: 0.2, gain: 0.05, delay: t, filter: { type: 'lowpass', freq: 1200 } });
    });
    this.tone({ type: 'sine', freq: midi(48), dur: 1.2, gain: 0.3, delay: 0.9 });
    this.burst({ dur: 0.6, gain: 0.08, type: 'highpass', freq: 4000, delay: 0.9 });
  }

  // ------------------------------------------------------------- ambience

  private startAmbience(): void {
    const ctx = this.ctx;
    if (!ctx || !this.amb || !this.noise) return;
    const layer = (type: BiquadFilterType, freq: number, q: number, gain: number, lfoRate: number, lfoDepth: number, filterLfo: number): void => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = lfoRate;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = lfoDepth;
      lfo.connect(lfoGain).connect(g.gain);
      const lfo2 = ctx.createOscillator();
      lfo2.frequency.value = lfoRate * 0.6;
      const lfo2Gain = ctx.createGain();
      lfo2Gain.gain.value = filterLfo;
      lfo2.connect(lfo2Gain).connect(f.frequency);
      src.connect(f).connect(g).connect(this.amb as GainNode);
      src.start();
      lfo.start();
      lfo2.start();
      this.ambSources.push(src, lfo, lfo2);
    };
    // aliran sungai
    layer('bandpass', 760, 0.5, 0.05, 0.17, 0.018, 220);
    layer('lowpass', 420, 0.4, 0.04, 0.09, 0.012, 110);
    // percikan halus
    layer('highpass', 3600, 0.4, 0.007, 0.31, 0.004, 400);
    // angin di antara pepohonan
    layer('bandpass', 260, 0.7, 0.025, 0.05, 0.015, 90);
  }

  // ---------------------------------------------------------------- music

  private applyMusicState(): void {
    // Musik latar dipegang BGM pusat (lihat src/audio); audio game hanya untuk efek dan suasana sungai.
    const should = !CENTRAL_BGM && this.musicOn && this.musicActive && this.ready;
    if (should) this.startMusicLoop();
    else this.stopMusicLoop();
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null || !this.ctx) return;
    this.nextStepTime = this.ctx.currentTime + 0.1;
    this.step = 0;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 60);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  /** Mars ringan nada minor (Am - F - G - Em), 16 langkah per bar. */
  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx || !this.music) return;
    const bpm = 104;
    const stepDur = 60 / bpm / 4;
    const chords: number[][] = [
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
      [52, 55, 59],
    ];
    const bassRoots = [45, 41, 43, 40];
    const melody: Array<number | null> = [
      69, null, null, 72, null, 71, null, 69,
      null, null, 67, null, 69, null, null, null,
      65, null, null, 69, null, 67, null, 65,
      null, null, 64, null, 65, null, null, null,
      67, null, null, 71, null, 69, null, 67,
      null, null, 62, null, 64, null, 67, null,
      64, null, null, 67, null, 66, null, 64,
      null, null, 59, null, 62, null, null, null,
    ];
    while (this.nextStepTime < ctx.currentTime + 0.3) {
      const t = this.nextStepTime;
      const s = this.step;
      const bar = Math.floor(s / 16) % 4;
      const inBar = s % 16;
      const delay = t - ctx.currentTime;
      const bus = this.music;
      // bass
      if (inBar === 0 || inBar === 8) {
        this.tone({ type: 'triangle', freq: midi(bassRoots[bar]), dur: stepDur * 6, gain: 0.34, delay, bus, filter: { type: 'lowpass', freq: 500 } });
      }
      if (inBar === 6 || inBar === 14) {
        this.tone({ type: 'triangle', freq: midi(bassRoots[bar] + 7), dur: stepDur * 2, gain: 0.2, delay, bus, filter: { type: 'lowpass', freq: 500 } });
      }
      // drum
      if (inBar === 0 || inBar === 8) {
        this.tone({ type: 'sine', freq: 120, freqEnd: 45, dur: 0.16, gain: 0.5, delay, bus });
      }
      if (inBar === 4 || inBar === 12) {
        this.burst({ dur: 0.12, gain: 0.16, type: 'bandpass', freq: 1800, q: 0.9, delay, bus });
        this.tone({ type: 'triangle', freq: 200, freqEnd: 150, dur: 0.07, gain: 0.1, delay, bus });
      }
      if (inBar % 2 === 0) {
        this.burst({ dur: 0.03, gain: 0.04, type: 'highpass', freq: 6000, delay, bus });
      }
      // pad lembut
      if (inBar === 0) {
        for (const note of chords[bar]) {
          this.tone({ type: 'sawtooth', freq: midi(note), dur: stepDur * 15, gain: 0.05, attack: 0.25, delay, bus, filter: { type: 'lowpass', freq: 900 } });
        }
      }
      // melodi
      const note = melody[s % melody.length];
      if (note !== null && note !== undefined) {
        this.tone({ type: 'triangle', freq: midi(note), dur: stepDur * 2.6, gain: 0.17, delay, bus });
        this.tone({ type: 'sine', freq: midi(note + 12), dur: stepDur * 1.6, gain: 0.04, delay, bus });
      }
      this.nextStepTime += stepDur;
      this.step += 1;
    }
  }
}



