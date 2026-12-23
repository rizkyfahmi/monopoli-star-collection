import { withPlayerSetup } from '../../src/utils/playerSetup';
import type { PlayerId, Vec2 } from './types';

/** Semua angka keseimbangan permainan ada di sini. */

export const GRID_COLS = 11;
export const GRID_ROWS = 7;

/** Kecepatan karakter (petak per detik), sama dengan minigame 1. */
export const PLAYER_SPEED = 1.9;
/** Jari-jari badan, dipakai untuk tumbukan dan cek jatuh. */
export const PLAYER_RADIUS = 0.33;
/** Jari-jari pijakan kaki. Di pojok, lingkaran ini bisa menyentuh 4 petak. */
export const FOOT_RADIUS = 0.25;
/** Jarak tambahan sebelum sebuah petak dianggap sudah ditinggalkan. */
export const CONTACT_SLACK = 0.07;
/** Bagian badan minimal yang harus berada di atas lantai agar tidak jatuh. */
export const MIN_SUPPORT = 0.3;

/** Berdiam di satu petak selama ini = retak satu tingkat lagi. */
export const DWELL_SECONDS = 1;
/** Jeda getar sebelum petak runtuh: waktu untuk menyelamatkan diri. */
export const CRUMBLE_DELAY = 0.5;
export const FALL_SECONDS = 0.9;
export const FINISH_DELAY = 1.2;
export const COUNTDOWN_SECONDS = 3;

/**
 * false: ronde selesai saat tersisa 1 pemain (dia pemenangnya).
 * true : pemain terakhir tetap main sampai jatuh, sehingga selisih waktunya
 *        dengan juara 2 ikut tercatat.
 */
export const PLAY_UNTIL_ALL_FALL = false;

/** Selisih jatuh sampai sekian detik dianggap bersamaan (seri). */
export const TIE_WINDOW = 0.15;

export const VOLUME_STORAGE_KEY = 'crack-arena:volume';

export interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  spawn: Vec2;
}

/** Posisi awal di tengah petak, searah dengan pojok analog masing-masing. */
export const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = [
  { id: 'player-1', name: 'Player 1', shortName: 'P1', color: '#FACC15', deepColor: '#A16207', outline: '#FEF9C3', spawn: { x: 1.5, y: 1.5 } },
  { id: 'player-2', name: 'Player 2', shortName: 'P2', color: '#3B82F6', deepColor: '#1D4ED8', outline: '#DBEAFE', spawn: { x: GRID_COLS - 1.5, y: 1.5 } },
  { id: 'player-3', name: 'Player 3', shortName: 'P3', color: '#EF4444', deepColor: '#B91C1C', outline: '#FEE2E2', spawn: { x: 1.5, y: GRID_ROWS - 1.5 } },
  { id: 'player-4', name: 'Player 4', shortName: 'P4', color: '#22C55E', deepColor: '#15803D', outline: '#DCFCE7', spawn: { x: GRID_COLS - 1.5, y: GRID_ROWS - 1.5 } },
];
// Warna mengikuti pilihan pemain di halaman /atur.
withPlayerSetup(PLAYER_BLUEPRINTS);

export const PLAYER_IDS: readonly PlayerId[] = PLAYER_BLUEPRINTS.map((p) => p.id);


