import type { PlayerId, Vec2 } from './types';
import { seatFor, withPlayerSetup } from '../../src/utils/playerSetup';

/** Semua angka keseimbangan dan tata letak ruangan. Satuan: unit ruangan 16 x 9. */

export const ROOM_W = 16;
export const ROOM_H = 9;

/** Papan soal besar di bagian atas. */
export const BOARD = { x: 0.6, y: 0.15, w: 14.8, h: 2.65 } as const;
/** Papan nilai di atas tiap petak jawaban. */
export const SIGN = { y: 2.98, h: 1.0 } as const;

export const OPTION_COUNT = 5;
export const TILE_W = 2.5;
export const TILE_H = 2.45;
export const TILE_GAP = 0.45;
export const TILE_Y = 4.15;
export const TILE_X0 = (ROOM_W - OPTION_COUNT * TILE_W - (OPTION_COUNT - 1) * TILE_GAP) / 2;

/** Batas atas area yang bisa diinjak. */
export const FLOOR_TOP = TILE_Y;

/**
 * Ruangan ini 16 unit lebarnya (minigame 3: 11 petak), jadi 2,8 unit/detik
 * terlihat sama cepatnya di layar dengan 1,9 petak/detik di minigame 1-3.
 */
export const PLAYER_SPEED = 2.8;
export const PLAYER_RADIUS = 0.45;

export const COUNTDOWN_SECONDS = 3;
/** Lama animasi ledakan / lantai terbuka / lantai dibangun ulang sebelum soal berikutnya. */
export const REVEAL_SECONDS = 2.7;
/** Lantai dan petak yang hancur mulai naik lagi dari bawah pada detik ini (sejak REVEAL mulai). */
export const REBUILD_START = 1.2;
/** Selisih waktu mulai naik antara sisi bawah dan sisi atas ruangan (gelombang dari bawah ke atas). */
export const REBUILD_WAVE = 0.55;
/** Lama satu bagian lantai naik sampai utuh. */
export const REBUILD_RISE = 0.55;
/** Jumlah baris lantai di luar petak (dipakai renderer dan aturan jatuh). */
export const FLOOR_ROWS = 5;
export const FALL_SECONDS = 1;

export const VOLUME_STORAGE_KEY = 'quiz-room:volume';
export const MUSIC_STORAGE_KEY = 'quiz-room:music';

/** Waktu menjawab: soal sulit diberi waktu lebih, lalu makin sempit supaya permainan pasti selesai. */
export const roundSeconds = (round: number): number => {
  if (round <= 4) return 9;
  if (round <= 10) return 10;
  return Math.max(6, 11 - (round - 10) * 0.5);
};

export interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  spawn: Vec2;
}

/** Menentukan apakah pemain berada di layar bagian atas (rotasi 180°) atau layar bawah (0°). */
export const isTopHalfPlayer = (playerId: PlayerId, playerCount: number): boolean => {
  const seat = seatFor(playerId, playerCount);
  if (seat) return seat.startsWith('top');
  return playerId === 'player-1' || (playerId === 'player-2' && playerCount > 2);
};

export const spawnForSeat = (playerId: PlayerId, playerCount: number, fallback: Vec2): Vec2 => {
  const seat = seatFor(playerId, playerCount);
  if (!seat) return fallback;
  return { x: seat === 'top-left' || seat === 'bottom-right' ? 10 : 6, y: 7.75 };
};

/**
 * Posisi awal di tepi bawah ruangan masing-masing (di bawah 5 petak jawaban).
 * Pada layar atas yang diputar 180°, x = 10 tampil di kiri layar dan x = 6 tampil di kanan layar,
 * sehingga tiap pemain muncul tepat dekat analog sudutnya masing-masing.
 */
export const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = withPlayerSetup([
  { id: 'player-1', name: 'Player 1', shortName: 'P1', color: '#FACC15', deepColor: '#A16207', outline: '#FEF9C3', spawn: { x: 10, y: 7.75 } },
  { id: 'player-2', name: 'Player 2', shortName: 'P2', color: '#3B82F6', deepColor: '#1D4ED8', outline: '#DBEAFE', spawn: { x: 6, y: 7.75 } },
  { id: 'player-3', name: 'Player 3', shortName: 'P3', color: '#EF4444', deepColor: '#B91C1C', outline: '#FEE2E2', spawn: { x: 6, y: 7.75 } },
  { id: 'player-4', name: 'Player 4', shortName: 'P4', color: '#22C55E', deepColor: '#15803D', outline: '#DCFCE7', spawn: { x: 10, y: 7.75 } },
]);

export const PLAYER_IDS: readonly PlayerId[] = PLAYER_BLUEPRINTS.map((p) => p.id);
