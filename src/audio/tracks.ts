/**
 * Definisi musik latar (BGM) untuk lobby dan tiap mini game.
 * Semua musik disintesis lewat Web Audio, jadi tidak ada file audio yang perlu diunduh.
 * Pola drum/bass memakai 16 karakter per bar (1 karakter = 1 langkah 1/16):
 *   '.' diam, 'o' pelan, 'x' normal, 'X' aksen. Pola bass memakai digit: 0 akar, 3 terts, 5 kuint, 8 oktaf.
 */
export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
} as const;

export type LeadVoice = 'pluck' | 'bell' | 'soft' | 'saw' | 'square' | 'chip';

export interface TrackDef {
  id: string;
  /** Nama untuk dokumentasi saja. */
  name: string;
  bpm: number;
  swing?: number;
  /** Nada akar (nomor MIDI). */
  root: number;
  scale: readonly number[];
  /** Akar akor tiap bar (derajat tangga nada), 4 bar lalu diulang. */
  prog: readonly number[];
  drums: {
    kick?: string;
    snare?: string;
    hat?: string;
    tom?: string;
    clap?: string;
    kind?: 'soft' | 'hard' | 'retro';
    hatKind?: 'closed' | 'shaker' | 'bell';
    gain?: number;
  };
  bass?: { wave: OscillatorType; pattern: string; cutoff: number; gain: number; decay: number; down?: number };
  lead?: { voice: LeadVoice; density: number; octave: number; seed: number; gain: number };
  arp?: { wave: OscillatorType; every: 1 | 2 | 4; shape: readonly number[]; octave: number; gain: number; decay: number };
  pad?: { wave: OscillatorType; gain: number; cutoff: number; octave?: number };
}

export const LOBBY_TRACK = 'lobby';

export const TRACKS: Record<string, TrackDef> = {
  // Lobi: santai, hangat, terasa menunggu permainan dimulai.
  lobby: {
    id: 'lobby', name: 'Ruang Tunggu', bpm: 94, swing: 0.14, root: 48, scale: SCALES.major, prog: [0, 5, 3, 4],
    drums: { kick: 'x.......x.....o.', snare: '....o.......o...', hat: '..o...o...o...o.', kind: 'soft', hatKind: 'shaker', gain: 0.8 },
    bass: { wave: 'triangle', pattern: '0.....0.5.....3.', cutoff: 900, gain: 0.5, decay: 0.35 },
    lead: { voice: 'bell', density: 0.42, octave: 1, seed: 11, gain: 0.34 },
    arp: { wave: 'sine', every: 2, shape: [0, 1, 2, 1], octave: 1, gain: 0.12, decay: 0.3 },
    pad: { wave: 'triangle', gain: 0.1, cutoff: 1400 },
  },
  // Lantai Neraka: gelap, panas, mendesak.
  'trap-arena': {
    id: 'trap-arena', name: 'Lantai Neraka', bpm: 148, root: 50, scale: SCALES.phrygian, prog: [0, 0, 1, 0],
    drums: { kick: 'x...x...x...x..x', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.xx', tom: '..............o.', kind: 'hard', hatKind: 'closed', gain: 0.95 },
    bass: { wave: 'sawtooth', pattern: '0.0.0.0.0.0.0.0.', cutoff: 500, gain: 0.5, decay: 0.16 },
    lead: { voice: 'saw', density: 0.28, octave: 1, seed: 23, gain: 0.22 },
    pad: { wave: 'sawtooth', gain: 0.06, cutoff: 500 },
  },
  // Persembahan Monster: riang, petualangan laut bersama monster gurita.
  'fruit-memory': {
    id: 'fruit-memory', name: 'Persembahan Monster', bpm: 112, swing: 0.1, root: 55, scale: SCALES.major, prog: [0, 3, 4, 0],
    drums: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.', kind: 'soft', hatKind: 'shaker', gain: 0.75 },
    bass: { wave: 'triangle', pattern: '0..0..5.0..0..3.', cutoff: 1000, gain: 0.5, decay: 0.22 },
    lead: { voice: 'pluck', density: 0.55, octave: 1, seed: 37, gain: 0.34 },
    arp: { wave: 'sine', every: 4, shape: [2, 1, 0, 1], octave: 2, gain: 0.1, decay: 0.4 },
    pad: { wave: 'triangle', gain: 0.08, cutoff: 1600 },
  },
  // Perang Salju: lonceng kereta luncur, playful.
  'snowball-arena': {
    id: 'snowball-arena', name: 'Perang Salju', bpm: 108, swing: 0.08, root: 53, scale: SCALES.major, prog: [0, 3, 0, 4],
    drums: { kick: 'x.......x.......', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', kind: 'soft', hatKind: 'bell', gain: 0.7 },
    bass: { wave: 'sine', pattern: '0...0...5...3...', cutoff: 900, gain: 0.55, decay: 0.3 },
    lead: { voice: 'bell', density: 0.5, octave: 2, seed: 53, gain: 0.28 },
    arp: { wave: 'triangle', every: 2, shape: [0, 2, 1, 2], octave: 1, gain: 0.1, decay: 0.2 },
    pad: { wave: 'sine', gain: 0.09, cutoff: 2200 },
  },
  // Armada Bajak Laut: irama pelaut petualangan yang bersemangat.
  'armada-bajak-laut': {
    id: 'armada-bajak-laut', name: 'Armada Bajak Laut', bpm: 124, swing: 0.22, root: 50, scale: SCALES.dorian, prog: [0, 6, 3, 4],
    drums: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', tom: '............x.x.', kind: 'hard', hatKind: 'shaker', gain: 0.8 },
    bass: { wave: 'triangle', pattern: '0..0..5.0..3..5.', cutoff: 820, gain: 0.45, decay: 0.2 },
    lead: { voice: 'soft', density: 0.48, octave: 1, seed: 67, gain: 0.26 },
    arp: { wave: 'triangle', every: 2, shape: [0, 2, 1, 2], octave: 2, gain: 0.08, decay: 0.16 },
    pad: { wave: 'sine', gain: 0.08, cutoff: 1400 },
  },
  // Kuis Meledak: panggung acara kuis, ketukan jam.
  'ruang-kuis': {
    id: 'ruang-kuis', name: 'Kuis Meledak', bpm: 120, root: 48, scale: SCALES.lydian, prog: [0, 1, 4, 0],
    drums: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', clap: '....x.......x...', kind: 'retro', hatKind: 'closed', gain: 0.7 },
    bass: { wave: 'sawtooth', pattern: '0.0.0.5.0.0.3.5.', cutoff: 800, gain: 0.4, decay: 0.15 },
    lead: { voice: 'chip', density: 0.5, octave: 1, seed: 71, gain: 0.26 },
    arp: { wave: 'square', every: 1, shape: [0, 2, 1, 2], octave: 2, gain: 0.05, decay: 0.08 },
    pad: { wave: 'triangle', gain: 0.07, cutoff: 1500 },
  },
  // Pirate Sumo: tabuhan genderang taiko bajak laut yang penuh tenaga.
  'pirate-sumo': {
    id: 'pirate-sumo', name: 'Pirate Sumo', bpm: 118, swing: 0.12, root: 48, scale: SCALES.dorian, prog: [0, 0, 3, 4],
    drums: { kick: 'x...x...x..x....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', tom: '..x...x...x...x.', kind: 'hard', hatKind: 'shaker', gain: 0.82 },
    bass: { wave: 'triangle', pattern: '0..0.0..3..0.5..', cutoff: 760, gain: 0.52, decay: 0.22 },
    lead: { voice: 'soft', density: 0.44, octave: 1, seed: 83, gain: 0.26 },
    arp: { wave: 'triangle', every: 2, shape: [0, 2, 1, 2], octave: 2, gain: 0.08, decay: 0.16 },
    pad: { wave: 'sine', gain: 0.09, cutoff: 1400 },
  },
  // Benteng Meriam: lagu pelaut yang bergoyang.
  'cannon-island': {
    id: 'cannon-island', name: 'Benteng Meriam', bpm: 122, swing: 0.3, root: 50, scale: SCALES.dorian, prog: [0, 3, 0, 4],
    drums: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', tom: '..............x.', kind: 'hard', hatKind: 'shaker', gain: 0.85 },
    bass: { wave: 'triangle', pattern: '0.....5.0.....3.', cutoff: 900, gain: 0.55, decay: 0.2 },
    lead: { voice: 'saw', density: 0.5, octave: 1, seed: 97, gain: 0.2 },
    pad: { wave: 'sawtooth', gain: 0.06, cutoff: 900 },
  },
  // Kejaran Raksasa: cepat, genting, tabuhan langkah raksasa.
  'lari-maut': {
    id: 'lari-maut', name: 'Kejaran Raksasa', bpm: 164, root: 47, scale: SCALES.phrygian, prog: [0, 0, 1, 0],
    drums: { kick: 'x..x..x.x..x..x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', tom: 'x.......x.......', kind: 'hard', hatKind: 'closed', gain: 1 },
    bass: { wave: 'sawtooth', pattern: '0.0.00.0.0.0.00.0', cutoff: 480, gain: 0.5, decay: 0.1 },
    lead: { voice: 'saw', density: 0.3, octave: 1, seed: 131, gain: 0.2 },
    pad: { wave: 'sawtooth', gain: 0.06, cutoff: 420 },
  },
  // Pulau Labirin Bajak Laut: petualangan pulau tropis, misterius tapi ceria.
  'pulau-labirin': {
    id: 'pulau-labirin', name: 'Pulau Labirin Bajak Laut', bpm: 108, root: 50, scale: SCALES.dorian, prog: [0, 3, 4, 0],
    drums: { kick: 'x.....x...x.....', snare: '....o.......o...', hat: 'o.o.o.o.o.o.o.o.', tom: '......x.......o.', kind: 'soft', hatKind: 'shaker', gain: 0.72 },
    bass: { wave: 'triangle', pattern: '0...3...4...0...', cutoff: 540, gain: 0.62, decay: 0.3 },
    lead: { voice: 'pluck', density: 0.34, octave: 1, seed: 149, gain: 0.3 },
    pad: { wave: 'triangle', gain: 0.09, cutoff: 760 },
  },
  // Gasing Galaksi: epik, luar angkasa, bentrokan.
  'gangsing-arena': {
    id: 'gangsing-arena', name: 'Gasing Galaksi', bpm: 152, root: 52, scale: SCALES.phrygian, prog: [0, 1, 0, 5],
    drums: { kick: 'x...x...x..xx...', snare: '....X.......X..x', hat: 'x.xxx.xxx.xxx.xx', tom: '..............xx', kind: 'hard', hatKind: 'closed', gain: 0.95 },
    bass: { wave: 'sawtooth', pattern: '0.0.0.0.0.00.0.0', cutoff: 600, gain: 0.45, decay: 0.12 },
    lead: { voice: 'saw', density: 0.4, octave: 1, seed: 179, gain: 0.22 },
    arp: { wave: 'sawtooth', every: 1, shape: [0, 2, 1, 2], octave: 2, gain: 0.05, decay: 0.09 },
    pad: { wave: 'sawtooth', gain: 0.08, cutoff: 800 },
  },
  // Ekspedisi Bajak Laut: melaju kencang di lautan berarus deras.
  'lane-switch': {
    id: 'lane-switch', name: 'Ekspedisi Bajak Laut', bpm: 138, root: 45, scale: SCALES.minor, prog: [0, 5, 3, 4],
    drums: { kick: 'x...x...x...x..x', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', kind: 'hard', hatKind: 'closed', gain: 0.9 },
    bass: { wave: 'sawtooth', pattern: '0.0.0.00.0.0.0.5', cutoff: 700, gain: 0.45, decay: 0.14 },
    lead: { voice: 'square', density: 0.46, octave: 1, seed: 211, gain: 0.2 },
    arp: { wave: 'square', every: 1, shape: [0, 2, 1, 2], octave: 2, gain: 0.05, decay: 0.08 },
    pad: { wave: 'sawtooth', gain: 0.07, cutoff: 900 },
  },
  // Pirate Lane Battle: mars perang bajak laut heroik & ritmis.
  'pirate-lane-battle': {
    id: 'pirate-lane-battle', name: 'Pirate Lane Battle', bpm: 130, root: 50, scale: SCALES.dorian, prog: [0, 5, 3, 4],
    drums: { kick: 'x...x..xx...x...', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', tom: '......o.......xx', kind: 'hard', hatKind: 'closed', gain: 0.92 },
    bass: { wave: 'triangle', pattern: '0.0.5.0.3.3.4.4.', cutoff: 580, gain: 0.58, decay: 0.18 },
    lead: { voice: 'saw', density: 0.42, octave: 1, seed: 227, gain: 0.24 },
    pad: { wave: 'triangle', gain: 0.08, cutoff: 820 },
  },
};




