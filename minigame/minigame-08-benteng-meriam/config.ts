import type { PlayerColorInfo } from '../../src/utils/playerColors';
import type { PlayerDef } from './types';

/** Ukuran dunia virtual; kanvas diskalakan "contain" ke layar. */
export const WORLD_W = 1600;
export const WORLD_H = 900;

export const PLAYERS: readonly PlayerDef[] = [
  { id: 'player-1', index: 0, name: 'Player 1', shortName: 'P1', color: '#FACC15', deep: '#A16207', outline: '#FEF9C3', base: '#3A2C06' },
  { id: 'player-2', index: 1, name: 'Player 2', shortName: 'P2', color: '#3B82F6', deep: '#1D4ED8', outline: '#DBEAFE', base: '#0E1F44' },
  { id: 'player-3', index: 2, name: 'Player 3', shortName: 'P3', color: '#EF4444', deep: '#B91C1C', outline: '#FEE2E2', base: '#3F0F0F' },
  { id: 'player-4', index: 3, name: 'Player 4', shortName: 'P4', color: '#22C55E', deep: '#15803D', outline: '#DCFCE7', base: '#0B3018' },
];

/** Warna dasar gelap (tanah benteng) tiap warna pion. Nilai sama dengan warna bawaan di atas. */
const BASE_BY_COLOR: Record<PlayerColorInfo['id'], string> = {
  yellow: '#3A2C06',
  blue: '#0E1F44',
  red: '#3F0F0F',
  green: '#0B3018',
};

/** Definisi pemain dengan warna pilihan lobi (per slot). Tanpa pilihan: PLAYERS bawaan. */
export const playersFor = (colors?: readonly PlayerColorInfo[]): readonly PlayerDef[] =>
  PLAYERS.map((def, index) => {
    const picked = colors?.[index];
    return picked
      ? { ...def, color: picked.color, deep: picked.deepColor, outline: picked.outline, base: BASE_BY_COLOR[picked.id] }
      : def;
  });

/** Posisi benteng saat 4 pemain: sejajar di bawah, urut kiri ke kanan P1..P4. */
export const CASTLE_XS = [410, 670, 930, 1190] as const;

/** Posisi benteng untuk 2 sampai 4 pemain: selalu rata di tengah arena. */
export const castleXsFor = (count: number): number[] => {
  const n = Math.min(4, Math.max(2, Math.round(count)));
  const spacing = n >= 4 ? 260 : n === 3 ? 300 : 380;
  return Array.from({ length: n }, (_, i) => Math.round(WORLD_W / 2 + (i - (n - 1) / 2) * spacing));
};

/** Kunci penyimpanan lokal (tetap memakai kunci game meriam lama agar setelan volume pemain terbawa). */
export const VOLUME_STORAGE_KEY = 'cannon-island:volume';
export const MUSIC_STORAGE_KEY = 'cannon-island:music';
export const CASTLE_Y = 770;
/** Setengah sisi kotak tabrak benteng. */
export const CASTLE_HALF = 76;
export const CASTLE_HP = 3;

export const MATCH_SECONDS = 60;
export const COUNTDOWN_SECONDS = 3;
/** Jeda singkat setelah waktu habis / semua benteng hancur sebelum papan pemenang. */
export const FINISH_DELAY = 1.7;

// Meriam
export const BALL_SPEED = 980;
export const BALL_RADIUS = 9;
export const FIRE_COOLDOWN = 0.42;
export const PENDING_TTL = 0.6;
export const TURN_RATE = 18;
export const MUZZLE_DIST = 46;
export const AIM_LINE_LENGTH = 560;

// Monster
export const NORMAL_HP = 3;
export const NORMAL_RADIUS = 24;
export const SPECIAL_HP_MULT = 4;
export const SPECIAL_HP = NORMAL_HP * SPECIAL_HP_MULT;
export const SPECIAL_RADIUS = 50;
export const SPECIAL_SCORE = 5;
export const SPECIAL_SPEED = 72;
export const SPECIAL_MAX_ACTIVE = 2;
export const NORMAL_MAX_ACTIVE = 16;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Jeda antar monster biasa (detik) menyempit seiring waktu (disesuaikan untuk ronde 1 menit). */
export const normalInterval = (t: number): number => lerp(2.2, 0.95, clamp01(t / 44));
export const normalSpeed = (t: number): number => lerp(52, 86, clamp01(t / 52));




