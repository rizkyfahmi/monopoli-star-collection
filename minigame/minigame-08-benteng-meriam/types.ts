export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export interface Vec2 {
  x: number;
  y: number;
}

export type Phase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED';
export type FinishReason = 'time' | 'survivor' | 'wipe';
export type MonsterKind = 'normal' | 'special';

export interface PlayerDef {
  id: PlayerId;
  index: number;
  name: string;
  shortName: string;
  /** Semua warna solid (tanpa alpha) agar analog tidak transparan. */
  color: string;
  deep: string;
  outline: string;
  base: string;
}

export interface Castle {
  id: PlayerId;
  index: number;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  /** Sudut laras saat ini (rad, 0 = kanan, -PI/2 = atas). */
  angle: number;
  /** Sudut bidikan terakhir dari analog. */
  aimAngle: number;
  holding: boolean;
  hasAim: boolean;
  cooldown: number;
  recoil: number;
  flash: number;
  shake: number;
  pendingAngle: number | null;
  pendingTtl: number;
  tickAcc: number;
  score: number;
  kills: number;
  specials: number;
  shots: number;
  /** Waktu (detik pertandingan) benteng hancur; null bila masih berdiri. */
  diedAt: number | null;
  smokeT: number;
}

export interface Monster {
  id: number;
  kind: MonsterKind;
  x: number;
  y: number;
  px: number;
  py: number;
  hp: number;
  maxHp: number;
  radius: number;
  heading: number;
  speed: number;
  target: number;
  /** Arah orbit monster khusus: 1 = searah jarum jam, -1 = berlawanan jarum jam. */
  dir: 1 | -1;
  /** Sudut & fase lintasan monster khusus mengelilingi hutan tengah. */
  orbitAngle?: number;
  orbitProgress?: number;
  orbitPhase?: 'enter' | 'orbit' | 'exit';
  /** Titik pinggir (kiri/kanan/atas/bawah) untuk serangan melengkung monster kecil. */
  flankX?: number;
  flankY?: number;
  flankDone?: boolean;
  /** Bias lengkung halus agar lintasan serangan langsung tidak kaku lurus. */
  curveBias?: number;
  age: number;
  flash: number;
  stun: number;
  stepPhase: number;
  wobble: number;
  rippleT: number;
  lastHitBy: number;
}

export interface Cannonball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  travel: number;
  trailT: number;
  spin: number;
}

export type ParticleKind =
  | 'smoke'
  | 'spark'
  | 'debris'
  | 'goo'
  | 'flash'
  | 'shock'
  | 'ripple'
  | 'text'
  | 'ember';

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  growth: number;
  rot: number;
  vr: number;
  drag: number;
  color: string;
  color2?: string;
  text?: string;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'aim-tick'; player: number }
  | { type: 'shot'; player: number }
  | { type: 'hit'; special: boolean; player: number }
  | { type: 'kill'; player: number }
  | { type: 'kill-special'; player: number }
  | { type: 'castle-hit'; player: number; hp: number }
  | { type: 'castle-destroyed'; player: number }
  | { type: 'finish'; reason: FinishReason }
  | { type: 'victory' };

export interface Standing {
  id: PlayerId;
  index: number;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  score: number;
  kills: number;
  specials: number;
  survivedMs: number;
  alive: boolean;
  hp: number;
  isWinner: boolean;
}

export interface MatchResult {
  standings: Standing[];
  winners: Standing[];
  draw: boolean;
  reason: FinishReason;
  /** Kriteria yang menentukan pemenang. */
  decidedBy: 'score' | 'survival' | 'castle' | 'last-standing' | 'draw';
  durationMs: number;
}

export interface GameState {
  phase: Phase;
  resumePhase: Phase;
  /** Detik pertandingan yang sudah berjalan (tidak maju saat countdown/pause). */
  time: number;
  countdown: number;
  lastTick: number;
  goFlash: number;
  finishing: FinishReason | null;
  finishTimer: number;
  castles: Castle[];
  monsters: Monster[];
  balls: Cannonball[];
  particles: Particle[];
  normalTimer: number;
  specialTimer: number;
  specialSide: 1 | -1;
  targetBag: number[];
  nextId: number;
  result: MatchResult | null;
  quake: number;
}

/** Peta vektor bidik per pemain (dipakai analog, keyboard, dan bot). */
export type PlayerMoveMap = Record<PlayerId, Vec2>;

export interface PlayerUi {
  id: PlayerId;
  index: number;
  name: string;
  shortName: string;
  color: string;
  deep: string;
  outline: string;
  base: string;
  score: number;
  hp: number;
  alive: boolean;
}

export interface UiState {
  phase: Phase;
  countdown: number;
  timeLeft: number;
  goFlash: number;
  finishing: FinishReason | null;
  players: PlayerUi[];
  result: MatchResult | null;
  specialsActive: number;
}


