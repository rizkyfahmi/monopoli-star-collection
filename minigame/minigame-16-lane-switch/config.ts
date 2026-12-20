import type { PlayerId, Vec2 } from './types';


export const VOLUME_STORAGE_KEY = 'lane-switch:volume';
export const MUSIC_STORAGE_KEY = 'lane-switch:music';

/** Konfigurasi game */
export const CONFIG = {
  /** Jumlah jalur */
  LANES: 4,
  /** Lebar jalur (world units) */
  LANE_WIDTH: 1,
  /** Tinggi dunia */
  WORLD_H: 4,
  
  /** Kecepatan pemain (meter/detik) */
  PLAYER_SPEED: 9,
  /** Kecepatan animasi perpindahan jalur */
  LANE_SWITCH_SPEED: 5,
  /** Maksimum kemiringan visual (radian) */
  MAX_TILT: 0.35,
  /** Kecepatan return tilt ke 0 */
  TILT_RETURN_SPEED: 4,
  
  /** Nyawa awal */
  START_HP: 3,
  /** Maksimum nyawa */
  MAX_HP: 3,
  
  /** Kamera: jarak lead di depan pemain (meter) */
  CAMERA_LEAD: 0,
  /** Kamera: kecepatan maksimal mengikuti (meter/detik) */
  CAMERA_MAX_SPEED: 60,
  /** Kamera: faktor minimum zoom */
  CAMERA_MIN_FACTOR: 0.8,
  
  /** Spawn enemy: jarak minimal depan kamera */
  SPAWN_AHEAD: 13,
  /** Spawn enemy: jarak maksimal depan kamera */
  SPAWN_MAX_AHEAD: 46,
  /** Spawn enemy: interval dasar (detik) */
  SPAWN_INTERVAL_BASE: 1.25,
  /** Spawn enemy: interval minimum (detik) */
  SPAWN_INTERVAL_MIN: 0.42,
  /** Rata-rata kecepatan mendekat musuh terhadap kamera (m/dtk), dasar jarak antar-musuh. */
  SPAWN_CLOSING_REF: 4.5,
  /** Jeda pindah jalur (dtk): tekan baru / tahan terus. */
  LANE_STEP_COOLDOWN: 0.13,
  LANE_HOLD_COOLDOWN: 0.3,
  /** Ambang analog (0-1) agar dianggap menekan arah. */
  ANALOG_THRESHOLD: 0.45,
  /** Spawn enemy: peningkatan difficulty per meter */
  DIFFICULTY_INCREASE_PER_METER: 0.0008,
  
  /** Kecepatan dasar musuh (meter/detik) */
  ENEMY_BASE_SPEED: 3,
  /** Kecepatan maksimal musuh (meter/detik) */
  ENEMY_MAX_SPEED: 7,
  /** Variasi kecepatan musuh */
  ENEMY_SPEED_VARIANCE: 2,
  
  /** Tipe musuh dan properti */
  ENEMY_TYPES: {
    car: { width: 0.8, height: 0.55, weight: 0.5, color: '#e11d48' },
    truck: { width: 1.0, height: 0.7, weight: 0.2, color: '#78350f' },
    motorcycle: { width: 0.5, height: 0.4, weight: 0.3, color: '#1e1b4b' },
  } as const,
  
  /** Efek partikel */
  PARTICLE_LIFE: 0.8,
  PARTICLE_COUNT_CRASH: 12,
  PARTICLE_COUNT_OVERTAKE: 6,
  
  /** Score */
  SCORE_PER_METER: 1,
  SCORE_OVERTAKE: 50,
  SCORE_NEAR_MISS: 20,
  
  /** Hitung mundur */
  COUNTDOWN_SECONDS: 3,
  GO_FLASH_SECONDS: 0.85,
  
  /** Batas layar (world units dari kamera) */
  CULL_BEHIND: 30,
  CULL_AHEAD: 200,
  
  /** Collision detection */
  PLAYER_COLLISION_LENGTH: 0.96,
  PLAYER_COLLISION_WIDTH: 0.68,
  COLLISION_MARGIN_X: 0.15,
  COLLISION_MARGIN_Y: 0.1,
  
  /** Near miss detection */
  NEAR_MISS_THRESHOLD: 0.5,
} as const;

/** Blueprint pemain */
export const PLAYER_BLUEPRINTS: ReadonlyArray<{
  id: PlayerId;
  name: string;
  color: string;
  outline: string;
  deepColor: string;
  shortName: string;
  /** Jalur awal */
  startLane: number;
}> = [
  { id: 'player-1', name: 'Pemain 1', color: '#ff6b35', outline: '#ffb380', deepColor: '#c4431a', shortName: 'P1', startLane: 0 },
  { id: 'player-2', name: 'Pemain 2', color: '#4ecdc4', outline: '#a0f0e8', deepColor: '#2a9d96', shortName: 'P2', startLane: 1 },
  { id: 'player-3', name: 'Pemain 3', color: '#ffe66d', outline: '#fff3b0', deepColor: '#d4b840', shortName: 'P3', startLane: 2 },
  { id: 'player-4', name: 'Pemain 4', color: '#a855f7', outline: '#d8b4fe', deepColor: '#7e22ce', shortName: 'P4', startLane: 3 },
];

/** Pilih tipe musuh berdasarkan weight */
export function pickEnemyType(rng: () => number): keyof typeof CONFIG.ENEMY_TYPES {
  const types = Object.entries(CONFIG.ENEMY_TYPES) as [keyof typeof CONFIG.ENEMY_TYPES, typeof CONFIG.ENEMY_TYPES.car][];
  const totalWeight = types.reduce((sum, [, t]) => sum + t.weight, 0);
  let pick = rng() * totalWeight;
  for (const [type, data] of types) {
    pick -= data.weight;
    if (pick <= 0) return type;
  }
  return 'car';
}

/** Generate warna acak untuk musuh */
export function randomEnemyColor(_rng: () => number, baseColor: string): string {
  return baseColor;
}

/** Clamp utility */
export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Lerp utility */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Generate seed-based RNG */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Re-export constants from types for convenience
export { LANES, LANE_WIDTH, WORLD_H, ROAD_TOP, ROAD_BOTTOM, laneCenterY } from './types';

/** Create default input for engine */
export function createDefaultInput(): Record<PlayerId, Vec2> {
  return {
    'player-1': { x: 0, y: 0 },
    'player-2': { x: 0, y: 0 },
    'player-3': { x: 0, y: 0 },
    'player-4': { x: 0, y: 0 },
  };
}

