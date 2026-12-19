import type { PlayerId } from './types';

/** Angka keseimbangan Fish Frenzy (aturan sama dengan versi aslinya). Satuan: piksel dunia. */

export const ARENA_RADIUS = 250;
export const ROUND_SECONDS = 60;
export const FISH_COUNT = 20;
export const ZONE_HALF = 68;
export const PLAYER_RADIUS = 18;
/** Ikan memakai sprite yang sama dengan karakter, sedikit lebih kecil supaya 20 ekor tetap muat di kolam. */
export const FISH_RADIUS = 15;

/**
 * Kecepatan standar karakter semua minigame: 1,9 satuan/dtk untuk badan berjari-jari 0,33
 * (Trap Arena, Petak Retak, Snowball, Coin Collector) = sekitar 5,8 jari-jari badan per detik.
 * Di sini diterjemahkan ke piksel dunia lewat jari-jari badan, jadi gerak karakter terasa sama.
 */
export const STANDARD_SPEED_IN_RADII = 1.9 / 0.33;
export const PLAYER_SPEED = Math.round(PLAYER_RADIUS * STANDARD_SPEED_IN_RADII);
export const CARRY_MULTIPLIER = 0.92;
/** Ikan santai lebih lambat dari pemain, jadi bisa didekati diam-diam. */
export const FISH_WANDER_SPEED = Math.round(PLAYER_SPEED * 0.56);
/**
 * Ikan panik jauh lebih cepat dari pemain (rasio 1,30; paling lambat sekitar 1,2 karena pengali
 * individu 0,92-1,08). Dikejar lurus, jarak pemain tidak pernah menutup; ikan hanya bisa
 * ditangkap lewat jalur potong, ikan yang terpojok di dinding / kandang, atau kepungan antarpemain.
 */
export const FISH_FLEE_RATIO = 1.3;
export const FISH_FLEE_SPEED = Math.round(PLAYER_SPEED * FISH_FLEE_RATIO);
/** Ikan terpicu (panik) bila pemain masuk jarak ini. */
export const FLEE_RADIUS = 110;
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



/* ---------- Efek air ---------- */

/** Di bawah kecepatan ini perenang dianggap diam (gelombang diam menyala). */
export const IDLE_SPEED = 12;
/** Satu putaran gelombang diam (detik) dan jumlah gelombang yang berurutan. */
export const IDLE_RIPPLE_PERIOD = 1.9;
export const IDLE_RIPPLE_COUNT = 3;
/** Jarak tempuh antar riak jejak saat bergerak (piksel dunia). */
export const WAKE_RING_STEP = 20;
/** Batas keras jumlah elemen jejak air supaya FPS aman dengan 4 pemain + 20 ikan. */
export const WAKE_MAX = 320;
