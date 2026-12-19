import type { PlayerId } from './types';

/** Angka keseimbangan Cannon Island (aturan sama dengan versi aslinya). Satuan: piksel dunia. */

export const ARENA_W = 960;
export const ARENA_H = 540;
export const ROUND_SECONDS = 60;
export const MAX_HP = 3;
/** Kecepatan putar moncong (derajat per detik). */
export const AIM_SPEED_DEG = 200;
/** Moncong harus sudah searah bidikan sebelum menembak (derajat). */
export const AIM_TOLERANCE_DEG = 10;
/** Satu analog dipakai untuk membidik: selama didorong, meriam menembak otomatis tiap jeda ini. */
export const FIRE_INTERVAL = 0.38;
export const BULLET_SPEED = 460;
export const BULLET_RADIUS = 6;
export const BULLET_DAMAGE = 1;
export const CANNON_RADIUS = 26;
export const MONSTER_HP = 3;
export const MONSTER_SPEED = 55;
export const MONSTER_RADIUS = 18;
export const MONSTER_SPAWN_INTERVAL = 1.4;
export const MAX_MONSTERS = 8;
export const INITIAL_MONSTERS = 4;
export const SCORE_PER_KILL = 1;
export const COUNTDOWN_SECONDS = 3;

export const VOLUME_STORAGE_KEY = 'cannon-island:volume';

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
 * Posisi meriam searah pojok analog masing-masing.
 * Berdua: P1 kiri atas, P2 kanan bawah. Bertiga / berempat: 4 pojok pulau.
 */
export const cannonSpawn = (playerId: PlayerId, playerCount: number): { x: number; y: number } => {
  if (playerCount <= 2) {
    return playerId === 'player-1'
      ? { x: ARENA_W * 0.3, y: ARENA_H * 0.3 }
      : { x: ARENA_W * 0.7, y: ARENA_H * 0.7 };
  }
  const left = playerId === 'player-1' || playerId === 'player-3';
  const top = playerId === 'player-1' || playerId === 'player-2';
  return { x: ARENA_W * (left ? 0.34 : 0.66), y: ARENA_H * (top ? 0.3 : 0.71) };
};

