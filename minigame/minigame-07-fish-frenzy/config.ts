import { seatFor, withPlayerSetup } from '../../src/utils/playerSetup';
import type { PlayerId } from './types';

/** Angka keseimbangan Fish Frenzy. Satuan: piksel dunia. */

export const ARENA_RADIUS = 250;
export const ROUND_SECONDS = 60;
export const FISH_COUNT = 20;
export const ZONE_HALF = 68;
export const PLAYER_RADIUS = 18;
export const FISH_RADIUS = 11;
/**
 * Kecepatan standar karakter semua minigame: 1,9 satuan/dtk untuk badan berjari-jari 0,33
 * (Trap Arena, Petak Retak, Snowball) = sekitar 5,8 jari-jari badan per detik.
 * Di sini diterjemahkan ke piksel dunia lewat jari-jari badan agar gerak terasa sama.
 */
export const STANDARD_SPEED_IN_RADII = 1.9 / 0.33;
export const PLAYER_SPEED = Math.round(PLAYER_RADIUS * STANDARD_SPEED_IN_RADII);
export const CARRY_MULTIPLIER = 0.92;
/**
 * Kecepatan ikan = 1,1 x kecepatan pemain (pemain 1 -> ikan 1,1), konstan: saat berenang biasa,
 * kabur, maupun menggok. Engine juga menjepit kecepatan ikan agar tidak pernah melewatinya.
 */
export const FISH_SPEED_RATIO = 1.1;
export const FISH_SPEED = PLAYER_SPEED * FISH_SPEED_RATIO;
/** Nama lama dipertahankan (alias) agar impor lain tidak rusak; semuanya kini sama dengan FISH_SPEED. */
export const FISH_BASE_SPEED = FISH_SPEED;
export const FISH_FLEE_SPEED = FISH_SPEED;
export const FISH_TURN_BURST_SPEED = FISH_SPEED;
export const FISH_FLEE_TURN_BURST_SPEED = FISH_SPEED;
export const FISH_RECOVER_SPEED = FISH_SPEED;
/** Lama gerak belok tajam, jeda antar-belokan, dan waktu pemulihan (detik). Hanya memengaruhi kelincahan, bukan kecepatan. */
export const FISH_TURN_BURST_SECONDS = 0.38;
export const FISH_TURN_COOLDOWN_SECONDS = 1.05;
export const FISH_RECOVER_SECONDS = 0.42;
/** Ikan terpicu (panik) bila pemain masuk jarak ini. */
export const FLEE_RADIUS = 120;
/** Ikan tetap kabur sebentar setelah pemain menjauh (detik). */
export const PANIC_SECONDS = 0.7;
/** Jarak aman ikan dari tepi kolam dan pagar kandang. */
export const WALL_MARGIN = 30;
export const EDGE_MARGIN = 24;
export const COUNTDOWN_SECONDS = 3;

/** Area pandang dunia (sudah termasuk kandang di pojok). */
export const WORLD_W = 660;
export const WORLD_H = 540;

export const VOLUME_STORAGE_KEY = 'fish-frenzy:volume';

export interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
}

export const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = [
  { id: 'player-1', name: 'Player 1', shortName: 'P1', color: '#FACC15', deepColor: '#A16207', outline: '#FEF9C3' },
  { id: 'player-2', name: 'Player 2', shortName: 'P2', color: '#3B82F6', deepColor: '#1D4ED8', outline: '#DBEAFE' },
  { id: 'player-3', name: 'Player 3', shortName: 'P3', color: '#EF4444', deepColor: '#B91C1C', outline: '#FEE2E2' },
  { id: 'player-4', name: 'Player 4', shortName: 'P4', color: '#22C55E', deepColor: '#15803D', outline: '#DCFCE7' },
];
// Warna mengikuti pilihan pemain di halaman /atur.
withPlayerSetup(PLAYER_BLUEPRINTS);

export const PLAYER_IDS: readonly PlayerId[] = PLAYER_BLUEPRINTS.map((p) => p.id);

/**
 * Kandang tiap pemain, searah dengan pojok analognya:
 * P1 kiri atas, P2 kanan atas, P3 kiri bawah, P4 kanan bawah.
 * Main berdua: P1 kiri atas, P2 kanan bawah.
 */
export const zoneCenter = (playerId: PlayerId, playerCount: number): { x: number; y: number } => {
  const seat = seatFor(playerId);
  const left = seat ? seat.endsWith('left') : playerId === 'player-1' || playerId === 'player-3';
  const top = seat ? seat.startsWith('top') : playerId === 'player-1' || (playerId === 'player-2' && playerCount > 2);
  return { x: (left ? -1 : 1) * ARENA_RADIUS * 0.92, y: (top ? -1 : 1) * ARENA_RADIUS * 0.62 };
};




