/** Player ID type */
export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

/** 4 jalur tetap */
export const LANES = 4;
export const LANE_WIDTH = 1; // satuan dunia: 1 unit per jalur
export const WORLD_H = LANES * LANE_WIDTH; // 4

/** Posisi Y tengah jalur (0-index dari atas) */
export const laneCenterY = (lane: number): number => (lane + 0.5) * LANE_WIDTH;

/** Posisi Y batas atas/bawah jalan */
export const ROAD_TOP = 0;
export const ROAD_BOTTOM = WORLD_H;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Player {
  id: PlayerId;
  name: string;
  color: string;
  outline: string;
  deepColor: string;
  shortName: string;
  /** Jalur target (0-3) */
  targetLane: number;
  /** Posisi Y aktual (interpolasi saat animasi) */
  y: number;
  /** Velositas Y untuk animasi smooth */
  vy: number;
  /** Kemiringan visual (radian) */
  tilt: number;
  /** Nyawa tersisa */
  hp: number;
  maxHp: number;
  /** Apakah masih hidup */
  alive: boolean;
  /** Jarak tempuh (meter) */
  distance: number;
  /** Score */
  score: number;
}

export interface Enemy {
  id: number;
  /** Jalur (0-3) */
  lane: number;
  /** Posisi X (world) */
  x: number;
  /** Posisi Y (world) - tengah jalur */
  y: number;
  /** Kecepatan (world units per second) */
  speed: number;
  /** Lebar mobil musuh */
  width: number;
  /** Tinggi mobil musuh */
  height: number;
  /** Tipe musuh: 'car', 'truck', 'motorcycle' */
  type: 'car' | 'truck' | 'motorcycle';
  /** Warna */
  color: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  players: Player[];
  enemies: Enemy[];
  particles: Particle[];
  cameraX: number;
  /** Jarak terjauh (meter) */
  maxDistance: number;
  /** Waktu permainan */
  elapsed: number;
  /** Winner ID */
  winnerId: PlayerId | null;
  /** Rematch players */
  rematch: PlayerId[] | null;
  /** Fase sebelum jeda. */
  resumePhase: 'COUNTDOWN' | 'PLAYING' | null;
}

export interface UiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  players: Player[];
  distance: number;
  winnerId: PlayerId | null;
  rematch: PlayerId[] | null;
}

/** Vektor arah tiap pemain (analog sentuh atau keyboard, sudah digabung): x = pindah jalur, y = gas / rem. */
export type MoveMap = Record<PlayerId, Vec2>;

export interface GameEvent {
  type: 'countdown' | 'go' | 'lane-change' | 'crash' | 'overtake' | 'victory' | 'spawn-enemy' | 'eliminate';
  value?: number;
  id?: PlayerId;
  lane?: number;
  enemyId?: number;
}

/** Player info untuk HUD */
export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  deepColor: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  distance: number;
  score: number;
}

/** UI State dengan PlayerHudInfo */
export interface LaneSwitchUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  players: PlayerHudInfo[];
  distance: number;
  winnerId: PlayerId | null;
  rematch: PlayerId[] | null;
}

