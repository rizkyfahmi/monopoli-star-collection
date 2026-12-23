import { withPlayerSetup } from '../../src/utils/playerSetup';
import type { EnemyType, PlayerId, Vec2 } from './types';

export const VOLUME_STORAGE_KEY = 'lane-switch:volume';
export const MUSIC_STORAGE_KEY = 'lane-switch:music';

/**
 * Kecepatan standar karakter semua minigame: 1,9 satuan/dtk untuk badan berjari-jari 0,33
 * (Trap Arena, Petak Retak, Snowball, ...). Mobil di sini berbadan (lingkaran) berjari-jari 0,33 juga,
 * jadi kecepatan dasar = kecepatan maks = 1,9 satuan/dtk: terasa sama cepatnya di layar.
 */
const STANDARD_RADIUS = 0.33;
const STANDARD_SPEED = 1.9;

/** Konfigurasi game */
export const CONFIG = {
  // ------------------------------------------------------------ mobil
  /** Jari-jari badan (adu dorong antar-mobil). */
  BODY_RADIUS: STANDARD_RADIUS,
  /** Jari-jari tabrakan terhadap rintangan (sedikit lebih ramah). */
  HIT_RADIUS: 0.29,
  /** Ukuran gambar mobil (satuan dunia). */
  CAR_LENGTH: 0.8,
  CAR_WIDTH: 0.52,

  /** Kecepatan dasar & maksimum mobil (satuan/dtk) = standar semua minigame. */
  BASE_SPEED: STANDARD_SPEED,
  MAX_SPEED: STANDARD_SPEED,
  /** Akselerasi menuju vektor analog (1/dtk, eksponensial berbasis dt). */
  ACCEL: 9,
  /** Peredaman saat analog dilepas (1/dtk). */
  DAMPING: 6.5,
  /** Kemiringan maksimum mobil: 45 derajat. Mobil tidak pernah berputar lebih dari ini. */
  MAX_TILT: Math.PI / 4,
  /** Laju kemiringan menuju sudut target: sudut += selisih * clamp(TURN_RATE * dt, 0, 1). */
  TURN_RATE: 11,
  /** Laju mobil kembali lurus saat tidak ada input. */
  COAST_TURN_RATE: 7,
  /** Laju lampu rem menyala / padam (1/dtk). */
  BRAKE_RESPONSE: 18,
  /** Input ke kiri (sumbu x) lebih kecil dari ini dihitung mengerem. */
  BRAKE_THRESHOLD: 0.2,
  /** Zona mati analog (0..1); sisanya diskalakan ulang ke 0..1. */
  INPUT_DEADZONE: 0.12,

  // ------------------------------------------------------------ batas gerak
  /** Jarak aman dari tepi jalan (satuan dunia). */
  ROAD_MARGIN: 0.05,
  /** Batas posisi mobil relatif terhadap kamera (kiri / kanan). */
  REL_MIN: -2.6,
  REL_MAX: 8.6,
  /** Posisi awal mobil relatif kamera. */
  START_REL: 2.4,

  // ------------------------------------------------------------ adu dorong antar-pemain (tanpa kurangi HP)
  /** Selisih tenaga dorong di bawah ini dianggap seimbang (deadband). */
  PUSH_DEADBAND: 0.14,
  /** Tenaga minimum yang dipakai saat seimbang (balance bias) agar tetap ada yang terdorong. */
  PUSH_BIAS_MIN: 0.3,
  /** Penguncian pihak yang ngalah (detik) agar tidak bolak-balik tiap frame (cooldown). */
  YIELD_HOLD: 0.22,
  /** Kecepatan dorong pihak yang ngalah = BASE + GAIN * keunggulan. */
  KNOCK_BASE: 1.6,
  KNOCK_GAIN: 1.7,
  /** Pemenang ikut terpental tipis (bagian dari kecepatan dorong). */
  RECOIL: 0.25,
  /** Seberapa cepat dorongan mencapai targetnya (1/dtk) dan meluruh (1/dtk). */
  KNOCK_RESPONSE: 16,
  KNOCK_DECAY: 7,
  /** Jeda minimal antar-efek/suara benturan per pasangan (detik). */
  BUMP_COOLDOWN: 0.22,
  /** Kredit "pernah ngalah" meluruh per detik: dipakai agar bergantian saat seimbang. */
  CREDIT_DECAY: 0.6,

  // ------------------------------------------------------------ nyawa & rintangan
  START_HP: 3,
  MAX_HP: 3,
  /** Kebal sesaat setelah menabrak rintangan (detik). */
  INVULN_SECONDS: 1.1,
  /** Dorongan ke belakang saat menabrak rintangan (satuan/dtk). */
  CRASH_KNOCK: 3,

  // ------------------------------------------------------------ kamera / lalu lintas
  /** Kecepatan gulir jalan: naik halus dari BASE ke MAX mengikuti kurva eskalasi. */
  SCROLL_BASE: 2.4,
  SCROLL_MAX: 4.2,
  /** Kecepatan rintangan = gulir * faktor (searah jalan), jadi selalu mendekat dari kanan. */
  TRAFFIC_FACTOR: 0.34,

  /** Kurva eskalasi k(t) = x^n / (1 + x^n), x = t / TAU: mulus, melambat mendekati 1. */
  ESC_TAU: 50,
  ESC_POWER: 1.5,

  /** Gelombang rintangan: jarak antar-gelombang (satuan dunia), makin rapat seiring waktu. */
  WAVE_GAP_START: 6.5,
  WAVE_GAP_MIN: 2.3,
  /** Jumlah rintangan per gelombang: 1 .. MAX (naik seiring eskalasi). */
  WAVE_SIZE_MIN: 1,
  WAVE_SIZE_MAX: 4,
  /** Lebar koridor lolos yang selalu dijamin kosong di tiap gelombang. */
  PASS_GAP: 1.15,
  /** Jarak antar-rintangan sewajah. */
  ENEMY_MARGIN: 0.1,
  /** Batas rintangan aktif (cegah lag). */
  MAX_ENEMIES: 26,
  /** Spawn: jarak di depan kamera (di luar layar kanan). */
  SPAWN_AHEAD: 11.5,
  SPAWN_MAX_AHEAD: 13,
  CULL_BEHIND: 6,

  ENEMY_TYPES: {
    car: { width: 0.8, height: 0.52, color: '#64748b' },
    truck: { width: 1.45, height: 0.7, color: '#475569' },
    motorcycle: { width: 0.5, height: 0.3, color: '#334155' },
  } as const,

  // ------------------------------------------------------------ partikel
  /** Batas total partikel aktif (cegah lag). */
  MAX_PARTICLES: 160,
  PARTICLE_LIFE: 0.8,
  PARTICLE_COUNT_CRASH: 12,
  PARTICLE_COUNT_BUMP: 5,
  /** Selisih arah hadap vs arah gerak (radian) yang dianggap tergelincir (skid). */
  SKID_SLIP: 0.45,
  SKID_MIN_SPEED: 0.7,
  SKID_INTERVAL: 0.04,

  // ------------------------------------------------------------ skor
  SCORE_PER_METER: 1,
  SCORE_NEAR_MISS: 20,
  /** Jarak sentuh bodi ke rintangan yang dihitung "nyaris" (satuan dunia). */
  NEAR_MISS_DISTANCE: 0.26,

  // ------------------------------------------------------------ hitung mundur
  COUNTDOWN_SECONDS: 3,
  GO_FLASH_SECONDS: 0.85,
} as const;

/** Blueprint pemain */
export const PLAYER_BLUEPRINTS: ReadonlyArray<{
  id: PlayerId;
  name: string;
  color: string;
  outline: string;
  deepColor: string;
  shortName: string;
}> = [
  { id: 'player-1', name: 'Pemain 1', color: '#facc15', outline: '#fef08a', deepColor: '#a16207', shortName: 'P1' }, // kuning
  { id: 'player-2', name: 'Pemain 2', color: '#3b82f6', outline: '#bfdbfe', deepColor: '#1d4ed8', shortName: 'P2' }, // biru
  { id: 'player-3', name: 'Pemain 3', color: '#ef4444', outline: '#fecaca', deepColor: '#b91c1c', shortName: 'P3' }, // merah
  { id: 'player-4', name: 'Pemain 4', color: '#22c55e', outline: '#bbf7d0', deepColor: '#15803d', shortName: 'P4' }, // hijau
];
// Warna mengikuti pilihan pemain di halaman /atur.
withPlayerSetup(PLAYER_BLUEPRINTS);

/** Clamp utility */
export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Lerp utility */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Selisih sudut terpendek (-PI..PI]. */
export const shortestAngle = (diff: number): number => {
  const tau = Math.PI * 2;
  let a = (diff + Math.PI) % tau;
  if (a < 0) a += tau;
  return a - Math.PI;
};

/** Kurva eskalasi halus 0..1 dari detik permainan (hitung mundur tidak dihitung). */
export const escalation = (seconds: number): number => {
  const x = Math.max(0, seconds) / CONFIG.ESC_TAU;
  const p = Math.pow(x, CONFIG.ESC_POWER);
  return p / (1 + p);
};

/** Pilih tipe rintangan: mobil paling sering; truk & motor makin sering saat eskalasi naik. */
export function pickEnemyType(rng: () => number, pressure: number): EnemyType {
  const car = 0.7 - 0.2 * pressure;
  const truck = 0.12 + 0.1 * pressure;
  const bike = 0.18 + 0.1 * pressure;
  let pick = rng() * (car + truck + bike);
  pick -= car;
  if (pick <= 0) return 'car';
  pick -= truck;
  if (pick <= 0) return 'truck';
  return 'motorcycle';
}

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

/** Create default input for engine */
export function createDefaultInput(): Record<PlayerId, Vec2> {
  return {
    'player-1': { x: 0, y: 0 },
    'player-2': { x: 0, y: 0 },
    'player-3': { x: 0, y: 0 },
    'player-4': { x: 0, y: 0 },
  };
}

export { ROAD_TOP, ROAD_BOTTOM, WORLD_H } from './types';



