/**
 * File konfigurasi terpusat untuk Pulau Labirin Bajak Laut.
 * Seluruh konstanta gameplay, fisika, spawn, dan durasi diatur di sini.
 */

export type CornerSlot = 'bottom-left' | 'top-right' | 'top-left' | 'bottom-right';

export interface PulauLabirinConfig {
  /** Ukuran dunia logis 1:1 dengan resolusi asli pulau-labirin-map.jpg (2000×1046). */
  mapWidth: number;
  mapHeight: number;
  /** Resolusi grid collision mask hasil segmentasi warna pulau-labirin-map.jpg. */
  maskCols: number;
  maskRows: number;

  /** Titik start & respawn tetap di atas jembatan kayu (dermaga) sudut kiri bawah. */
  startX: number;
  startY: number;

  /** Kecepatan & fisika gerak karakter. */
  baseSpeed: number;
  sandSpeedMultiplier: number;
  woodStoneSpeedMultiplier: number;
  acceleration: number;
  deceleration: number;
  /** Koreksi perspektif isometrik ringan pada sumbu Y. */
  isoVerticalScale: number;
  /** Radius kolisi karakter agar tidak bisa menembus semak hijau. */
  playerRadius: number;

  /** Aturan peti & kunci. */
  chestCount: number;
  treasureCount: number;
  keyCount: number;
  /** Jarak minimum spawn peti dari titik start (25% dari lebar peta). */
  minChestDistanceRatio: number;
  /** Jarak minimum antar peti agar tersebar merata di seluruh labirin. */
  minChestSpacing: number;
  /** Jarak minimum spawn kunci dari titik start & antar kunci. */
  minKeyDistanceFromStart: number;
  minKeySpacing: number;
  /** Radius interaksi ambil kunci & buka peti otomatis saat mendekat. */
  keyPickupRadius: number;
  chestInteractRadius: number;

  /** Durasi efek & respawn (detik). */
  respawnDelaySeconds: number;
  explosionDurationSeconds: number;
  needKeyMessageSeconds: number;
}

export const PULAU_LABIRIN_CONFIG: PulauLabirinConfig = {
  mapWidth: 2000,
  mapHeight: 1046,
  maskCols: 250,
  maskRows: 131,

  // Tepat di atas papan kayu dermaga sudut kiri bawah pulau-labirin-map.jpg
  startX: 365,
  startY: 912,

  baseSpeed: 220,
  sandSpeedMultiplier: 0.92,
  woodStoneSpeedMultiplier: 1.08,
  acceleration: 11.5,
  deceleration: 9.0,
  isoVerticalScale: 0.88,
  playerRadius: 9,

  chestCount: 10,
  treasureCount: 1,
  keyCount: 2,
  minChestDistanceRatio: 0.18, // 18% dari lebar peta (360 px) agar area kiri labirin tetap kebagian peti
  minChestSpacing: 220,
  minKeyDistanceFromStart: 240,
  minKeySpacing: 180,
  keyPickupRadius: 34,
  chestInteractRadius: 36,

  respawnDelaySeconds: 2.0,
  explosionDurationSeconds: 1.0,
  needKeyMessageSeconds: 1.4,
};

/**
 * Area jembatan kayu (dermaga kiri bawah) yang selalu bisa dilalui & bebas spawn peti/kunci.
 */
export const DOCK_ZONE = {
  minX: 250,
  maxX: 465,
  minY: 825,
  maxY: 1005,
};

/**
 * Offset formasi spawn di atas jembatan kayu dermaga untuk hingga 4 pemain.
 */
export const DOCK_SPAWN_OFFSETS: readonly { dx: number; dy: number }[] = [
  { dx: -16, dy: 12 },
  { dx: 18, dy: -12 },
  { dx: -18, dy: -14 },
  { dx: 18, dy: 14 },
];

/**
 * Koordinat peti kayu & kunci dekoratif bawaan pada pulau-labirin-map.jpg
 * yang disamarkan dengan patch pasir agar tidak membingungkan dengan peti & kunci game.
 */
export const DECORATIVE_CRATE_PATCHES: readonly { x: number; y: number; rx: number; ry: number }[] = [
  { x: 472, y: 192, rx: 28, ry: 20 },
  { x: 798, y: 215, rx: 28, ry: 20 },
  { x: 277, y: 277, rx: 28, ry: 20 },
  { x: 1068, y: 356, rx: 28, ry: 20 },
  { x: 174, y: 465, rx: 28, ry: 20 },
  { x: 248, y: 616, rx: 26, ry: 18 }, // kunci dekoratif bawaan di kiri
  { x: 932, y: 668, rx: 28, ry: 20 },
  { x: 1306, y: 615, rx: 28, ry: 20 },
  { x: 1790, y: 652, rx: 26, ry: 18 },
  { x: 1410, y: 794, rx: 28, ry: 20 },
  { x: 1094, y: 978, rx: 28, ry: 20 },
];
