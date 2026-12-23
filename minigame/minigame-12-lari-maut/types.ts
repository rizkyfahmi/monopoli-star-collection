export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

/** COUNTDOWN = menunggu mulai, PLAYING = kejar-kejaran, FINISHED = tersisa satu pemain. */
export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'FINISHED';

/** caught = diterkam pengejar, hazard = terkena jebakan, left-behind = tertinggal di belakang layar. */
export type Cause = 'caught' | 'hazard' | 'left-behind';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Player {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  walkPhase: number;
  stepAccum: number;
  bumpCooldown: number;
  alive: boolean;
  /** Waktu bertahan (ms). null selama belum gugur. */
  survivedMs: number | null;
  cause: Cause | null;
  /** Detik sejak gugur, untuk animasi. */
  deathAge: number;
  /** Jebakan yang menelan pemain ini (untuk animasi masuk lubang). */
  trap: { x: number; y: number; w: number; h: number } | null;
  /** Sisa detik melayang setelah papan lompat; 0 = di air. */
  jump: number;
}

export type ObstacleKind = 'crate' | 'rock' | 'log';

/** Penghalang padat (kotak persegi panjang) berpusat di (x, y). */
export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  seed: number;
}

/** Jebakan duri: menyentuhnya langsung gugur. */
export interface Hazard {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  seed: number;
  /** Detik sejak ada pemain yang masuk; -1 bila belum pernah. */
  hitAge: number;
}

export interface Monster {
  x: number;
  y: number;
  speed: number;
  stepPhase: number;
  roar: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface Standing {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  survivedMs: number;
  alive: boolean;
  cause: Cause | null;
}

export interface MatchResult {
  winnerId: PlayerId;
  /** Jarak tempuh kamera saat pertandingan berakhir (meter). */
  distance: number;
  /** Urut dari yang bertahan paling lama. */
  standings: Standing[];
}

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  elapsedMs: number;
  cameraX: number;
  monster: Monster;
  players: Player[];
  obstacles: Obstacle[];
  hazards: Hazard[];
  ramps: Array<{ id: number; x: number; y: number }>;
  particles: Particle[];
  result: MatchResult | null;
  shake: number;
}

export interface UiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  distance: number;
  aliveCount: number;
  result: MatchResult | null;
  /** Diisi saat pertandingan ini adalah rematch. */
  rematch: string[] | null;
  players: Array<Pick<Player, 'id' | 'name' | 'shortName' | 'color' | 'outline' | 'alive'>>;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'step'; id: PlayerId }
  | { type: 'bump' }
  | { type: 'monster-step'; proximity: number }
  | { type: 'smash' }
  | { type: 'eliminate'; cause: Cause }
  | { type: 'victory' };

export type MoveMap = Record<PlayerId, Vec2>;



