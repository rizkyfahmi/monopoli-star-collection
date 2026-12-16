import type { PlayerId } from './types';

/** Angka keseimbangan Fish Frenzy (aturan sama dengan versi aslinya). Satuan: piksel dunia. */

export const ARENA_RADIUS = 250;
export const ROUND_SECONDS = 60;
export const FISH_COUNT = 20;
export const ZONE_HALF = 68;
export const PLAYER_RADIUS = 18;
export const FISH_RADIUS = 11;
export const PLAYER_SPEED = 220;
export const CARRY_MULTIPLIER = 0.92;
export const FISH_WANDER_SPEED = 95;
export const FISH_FLEE_SPEED = 205;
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

export const PLAYER_IDS: readonly PlayerId[] = PLAYER_BLUEPRINTS.map((p) => p.id);

/**
 * Kandang tiap pemain, searah dengan pojok analognya:
 * P1 kiri atas, P2 kanan atas, P3 kiri bawah, P4 kanan bawah.
 * Main berdua: P1 kiri atas, P2 kanan bawah.
 */
export const zoneCenter = (playerId: PlayerId, playerCount: number): { x: number; y: number } => {
  const left = playerId === 'player-1' || playerId === 'player-3';
  const top = playerId === 'player-1' || (playerId === 'player-2' && playerCount > 2);
  return { x: (left ? -1 : 1) * ARENA_RADIUS * 0.92, y: (top ? -1 : 1) * ARENA_RADIUS * 0.62 };
};
