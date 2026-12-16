import type { PlayerId } from './types';

/** Angka keseimbangan Lari Maut. Satuan: piksel dunia (tinggi jalur = WORLD_H). */

export const WORLD_H = 360;
export const TRACK_TOP = 34;
export const TRACK_BOTTOM = WORLD_H - 34;
export const PLAYER_RADIUS = 13;
export const PLAYER_SPEED = 185;
/** Kecepatan kamera / raksasa: mulai pelan lalu makin cepat sampai batas. */
export const CAMERA_START_SPEED = 80;
export const CAMERA_ACCEL = 3;
export const CAMERA_MAX_SPEED = 215;
/** Raksasa berdiri di belakang tepi kiri layar; tangannya menjangkau MONSTER_REACH ke kanan. */
export const MONSTER_OFFSET = 60;
export const MONSTER_REACH = 90;
export const MONSTER_HALF_H = 66;
export const LEFT_EDGE_MARGIN = 14;
export const COUNTDOWN_SECONDS = 3;
export const SPAWN_AHEAD = 150;
export const FIRST_OBSTACLE_AHEAD = 420;
/** Jarak tempuh dihitung per 20 piksel = 1 meter. */
export const PIXELS_PER_METER = 20;

export const VOLUME_STORAGE_KEY = 'lari-maut:volume';
export const MUSIC_STORAGE_KEY = 'lari-maut:music';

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
