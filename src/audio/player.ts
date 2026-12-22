import type { LeadVoice, TrackDef } from './tracks';

const STEPS_PER_BAR = 16;
const LOOP_BARS = 8;
const LOOP_STEPS = STEPS_PER_BAR * LOOP_BARS;

const mulberry32 = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const midiToHz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
const getNoise = (ctx: BaseAudioContext): AudioBuffer => {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < data.length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
};

/** Nada (MIDI) dari derajat tangga nada; derajat boleh melewati satu oktaf atau negatif. */
const degreeToMidi = (def: TrackDef, degree: number): number => {
  const len = def.scale.length;
  const octave = Math.floor(degree / len);
  const index = ((degree % len) + len) % len;
  return def.root + def.scale[index] + octave * 12;
};

const hit = (pattern: string | undefined, step: number): number => {
  if (!pattern) return 0;
  const c = pattern[step % STEPS_PER_BAR];
  if (c === 'X') return 1.25;
  if (c === 'x') return 1;
  if (c === 'o') return 0.5;
  return 0;
};

/** Menyusun melodi 8 bar yang selalu sama untuk seed yang sama. */
const makeLead = (def: TrackDef): (number | null)[] => {
  const out: (number | null)[] = new Array(LOOP_STEPS).fill(null);
  if (!def.lead) return out;
  const rnd = mulberry32(def.lead.seed);
  const density = def.lead.density;
  const maxDegree = def.scale.length + 3;
  let last = def.prog[0] + 2;
  const walk = [-2, -1, -1, 0, 1, 1, 2];
  const makeBar = (bar: number, ending: boolean): void => {
    const chord = def.prog[bar % def.prog.length];
    const tones = [chord, chord + 2, chord + 4, chord + 7];
    for (let s = 0; s < STEPS_PER_BAR; s += 1) {
      const index = bar * STEPS_PER_BAR + s;
      const strong = s === 0 || s === 8;
      const eighth = s % 2 === 0;
      const chance = strong ? 0.92 : eighth ? density : density * 0.22;
      if (rnd() > chance) continue;
      let degree: number;
      if (strong) {
        degree = tones.reduce((best, tone) => (Math.abs(tone - last) < Math.abs(best - last) ? tone : best), tones[0]);
      } else {
        degree = last + walk[Math.floor(rnd() * walk.length)];
      }
      degree = Math.max(0, Math.min(maxDegree, degree));
      if (ending && s >= 12) degree = s === 12 ? chord + 4 : chord;
      out[index] = degree;
      last = degree;
    }
  };
  for (let bar = 0; bar < 4; bar += 1) makeBar(bar, false);
  for (let bar = 0; bar < 3; bar += 1) {
    for (let s = 0; s < STEPS_PER_BAR; s += 1) out[(4 + bar) * STEPS_PER_BAR + s] = out[bar * STEPS_PER_BAR + s];
  }
  last = def.prog[0] + 2;
  makeBar(7, true);
  return out;
};

interface ToneOptions {
  wave: OscillatorType;
  gain: number;
  attack?: number;
  decay: number;
  hold?: number;
  cutoff?: number;
  detune?: number;
  glideFrom?: number;
  filterEnv?: number;
}

/** Memainkan nada-nada satu lagu secara berurutan dengan jadwal Web Audio yang presisi. */
export class TrackPlayer {
  private readonly ctx: BaseAudioContext;
  private readonly out: AudioNode;
  private readonly def: TrackDef;
  private readonly lead: (number | null)[];
  private readonly stepDuration: number;
  private step = 0;
  private nextTime: number;

  constructor(ctx: BaseAudioContext, out: AudioNode, def: TrackDef, startTime: number) {
    this.ctx = ctx;
    this.out = out;
    this.def = def;
    this.lead = makeLead(def);
    this.stepDuration = 60 / def.bpm / 4;
    this.nextTime = startTime;
  }

  /** Menjadwalkan semua langkah yang jatuh sebelum waktu `until`. */
  scheduleUntil(until: number): void {
    while (this.nextTime < until) {
      const swing = this.step % 2 === 1 ? (this.def.swing ?? 0) * this.stepDuration : 0;
      this.playStep(this.step % LOOP_STEPS, this.nextTime + swing);
      this.step += 1;
      this.nextTime += this.stepDuration;
    }
  }

  private tone(freq: number, time: number, options: ToneOptions): void {
    const ctx = this.ctx;
    const attack = options.attack ?? 0.005;
    const hold = options.hold ?? 0;
    const end = time + attack + hold + options.decay;
    const osc = ctx.createOscillator();
    osc.type = options.wave;
    if (options.glideFrom) {
      osc.frequency.setValueAtTime(options.glideFrom, time);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq), time + 0.06);
    } else {
      osc.frequency.setValueAtTime(freq, time);
    }
    if (options.detune) osc.detune.value = options.detune;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(options.gain, time + attack);
    gain.gain.setValueAtTime(options.gain, time + attack + hold);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    let node: AudioNode = osc;
    if (options.cutoff) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const base = options.cutoff;
      filter.frequency.setValueAtTime(base * (1 + (options.filterEnv ?? 0)), time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(120, base), time + Math.min(0.25, options.decay));
      filter.Q.value = 0.8;
      osc.connect(filter);
      node = filter;
    }
    node.connect(gain).connect(this.out);
    osc.start(time);
    osc.stop(end + 0.03);
  }

  private noise(time: number, duration: number, gainValue: number, type: BiquadFilterType, freq: number, attack = 0.002): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = getNoise(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = type === 'bandpass' ? 1.2 : 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(gainValue, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    src.connect(filter).connect(gain).connect(this.out);
    src.start(time, Math.random() * 0.5);
    src.stop(time + duration + 0.02);
  }

  private kick(time: number, level: number, kind: 'soft' | 'hard' | 'retro'): void {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const startHz = kind === 'hard' ? 170 : kind === 'retro' ? 140 : 120;
    const endHz = kind === 'hard' ? 42 : 48;
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + 0.11);
    const gain = ctx.createGain();
    const length = kind === 'soft' ? 0.3 : 0.24;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.85 * level, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(gain).connect(this.out);
    osc.start(time);
    osc.stop(time + length + 0.03);
  }

  private snare(time: number, level: number, kind: 'soft' | 'hard' | 'retro'): void {
    this.noise(time, kind === 'soft' ? 0.12 : 0.17, 0.42 * level, 'bandpass', kind === 'retro' ? 2600 : 1900);
    this.tone(kind === 'hard' ? 190 : 170, time, { wave: 'triangle', gain: 0.28 * level, decay: 0.11, glideFrom: 240 });
  }

  private hat(time: number, level: number, kind: 'closed' | 'shaker' | 'bell'): void {
    if (kind === 'shaker') this.noise(time, 0.07, 0.2 * level, 'bandpass', 6200, 0.012);
    else if (kind === 'bell') {
      this.noise(time, 0.04, 0.12 * level, 'highpass', 8000);
      this.tone(3520, time, { wave: 'sine', gain: 0.05 * level, decay: 0.12 });
    } else this.noise(time, 0.045, 0.2 * level, 'highpass', 7500);
  }

  private tom(time: number, level: number): void {
    this.tone(105, time, { wave: 'sine', gain: 0.6 * level, decay: 0.26, glideFrom: 190 });
    this.noise(time, 0.05, 0.1 * level, 'lowpass', 900);
  }

  private clap(time: number, level: number): void {
    for (let i = 0; i < 3; i += 1) this.noise(time + i * 0.011, 0.07, 0.26 * level, 'bandpass', 1500);
  }

  private leadNote(def: TrackDef, degree: number, time: number): void {
    const lead = def.lead;
    if (!lead) return;
    const midi = degreeToMidi(def, degree) + lead.octave * 12;
    const hz = midiToHz(midi);
    const voices: Record<LeadVoice, () => void> = {
      pluck: () => this.tone(hz, time, { wave: 'triangle', gain: lead.gain, decay: 0.3, cutoff: 3200, filterEnv: 1.5 }),
      bell: () => {
        this.tone(hz, time, { wave: 'sine', gain: lead.gain, decay: 0.7 });
        this.tone(hz * 3, time, { wave: 'sine', gain: lead.gain * 0.18, decay: 0.25 });
      },
      soft: () => this.tone(hz, time, { wave: 'sine', gain: lead.gain, attack: 0.02, decay: 0.45, detune: 4 }),
      saw: () => this.tone(hz, time, { wave: 'sawtooth', gain: lead.gain, attack: 0.01, decay: 0.28, cutoff: 2200, filterEnv: 1.2, detune: 6 }),
      square: () => this.tone(hz, time, { wave: 'square', gain: lead.gain, decay: 0.2, cutoff: 2400 }),
      chip: () => this.tone(hz, time, { wave: 'square', gain: lead.gain * 0.8, decay: 0.16, cutoff: 3600 }),
    };
    voices[lead.voice]();
  }

  private playStep(step: number, time: number): void {
    const def = this.def;
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    const chordDegree = def.prog[bar % def.prog.length];
    const kind = def.drums.kind ?? 'soft';
    const drumGain = def.drums.gain ?? 0.8;

    const kick = hit(def.drums.kick, s);
    if (kick) this.kick(time, kick * drumGain, kind);
    const snare = hit(def.drums.snare, s);
    if (snare) this.snare(time, snare * drumGain, kind);
    const hat = hit(def.drums.hat, s);
    if (hat) this.hat(time, hat * drumGain, def.drums.hatKind ?? 'closed');
    const tom = hit(def.drums.tom, s);
    if (tom) this.tom(time, tom * drumGain);
    const clap = hit(def.drums.clap, s);
    if (clap) this.clap(time, clap * drumGain);

    if (def.bass) {
      const c = def.bass.pattern[s];
      if (c && c !== '.') {
        const offsets: Record<string, number> = { '0': 0, '3': 2, '5': 4, '8': 7 };
        const degree = chordDegree + (offsets[c] ?? 0);
        const midi = degreeToMidi(def, degree) - 12 * (def.bass.down ?? 1);
        this.tone(midiToHz(midi), time, {
          wave: def.bass.wave, gain: def.bass.gain, decay: def.bass.decay, hold: 0.02,
          cutoff: def.bass.cutoff, filterEnv: 1.6,
        });
      }
    }

    if (def.pad && s === 0) {
      const barLength = this.stepDuration * STEPS_PER_BAR;
      for (const [index, offset] of [0, 2, 4].entries()) {
        const midi = degreeToMidi(def, chordDegree + offset) + (def.pad.octave ?? 0) * 12;
        this.tone(midiToHz(midi), time, {
          wave: def.pad.wave, gain: def.pad.gain, attack: barLength * 0.3, hold: barLength * 0.25, decay: barLength * 0.55,
          cutoff: def.pad.cutoff, detune: index === 1 ? 7 : index === 2 ? -6 : 0,
        });
      }
    }

    if (def.arp && s % def.arp.every === 0) {
      const k = Math.floor(s / def.arp.every) + Math.floor(step / STEPS_PER_BAR) * 3;
      const shape = def.arp.shape;
      const tone = shape[k % shape.length];
      const midi = degreeToMidi(def, chordDegree + (tone % 3) * 2 + Math.floor(tone / 3) * 7) + def.arp.octave * 12;
      this.tone(midiToHz(midi), time, { wave: def.arp.wave, gain: def.arp.gain, decay: def.arp.decay, cutoff: 3000 });
    }

    const note = this.lead[step];
    if (note !== null && note !== undefined) this.leadNote(def, note, time);
  }
}

