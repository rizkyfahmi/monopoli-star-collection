import type { PlayerDef } from './types';
import type { Seat } from '../../src/utils/playerSetup';
import { seatFor, withPlayerSetup } from '../../src/utils/playerSetup';

/** Ukuran dunia virtual; kanvas diskalakan "contain" ke layar. */
export const WORLD_W = 1600;
export const WORLD_H = 900;

export const PLAYERS: readonly PlayerDef[] = withPlayerSetup([
  { id: 'player-1', index: 0, name: 'Player 1', shortName: 'P1', color: '#FACC15', deep: '#A16207', outline: '#FEF9C3', base: '#3A2C06' },
  { id: 'player-2', index: 1, name: 'Player 2', shortName: 'P2', color: '#3B82F6', deep: '#1D4ED8', outline: '#DBEAFE', base: '#0E1F44' },
  { id: 'player-3', index: 2, name: 'Player 3', shortName: 'P3', color: '#EF4444', deep: '#B91C1C', outline: '#FEE2E2', base: '#3F0F0F' },
  { id: 'player-4', index: 3, name: 'Player 4', shortName: 'P4', color: '#22C55E', deep: '#15803D', outline: '#DCFCE7', base: '#0B3018' },
]);

/** Posisi benteng di 4 sudut layar (disesuaikan agar selaras dengan sudut analog masing-masing pemain). */
export interface CastlePos {
  x: number;
  y: number;
}

const CORNER_TL: CastlePos = { x: 305, y: 205 };
const CORNER_TR: CastlePos = { x: 1295, y: 205 };
const CORNER_BL: CastlePos = { x: 305, y: 695 };
const CORNER_BR: CastlePos = { x: 1295, y: 695 };

const CORNER_POS_BY_SEAT: Record<Seat, CastlePos> = {
  'top-left': CORNER_TL,
  'top-right': CORNER_TR,
  'bottom-left': CORNER_BL,
  'bottom-right': CORNER_BR,
};

/** Posisi benteng untuk 2 sampai 4 pemain (selaras dengan posisi analog sudut di viewport.ts). */
export const castlePositionsFor = (count: number): CastlePos[] => {
  const n = Math.min(4, Math.max(2, Math.round(count)));
  const defaults =
    n === 2
      ? [CORNER_TL, CORNER_BR]
      : n === 3
        ? [CORNER_TL, CORNER_TR, CORNER_BL]
        : [CORNER_TL, CORNER_TR, CORNER_BL, CORNER_BR];
  return defaults.map((fallback, idx) => {
    const seat = seatFor(PLAYERS[idx].id, n);
    return seat ? CORNER_POS_BY_SEAT[seat] : fallback;
  });
};

/** Kunci penyimpanan lokal (tetap memakai kunci game meriam lama agar setelan volume pemain terbawa). */
export const VOLUME_STORAGE_KEY = 'cannon-island:volume';
export const MUSIC_STORAGE_KEY = 'cannon-island:music';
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
export const NORMAL_SCORE = 1;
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


