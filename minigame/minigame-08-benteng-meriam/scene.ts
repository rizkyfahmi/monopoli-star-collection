/**
 * Geometri lingkungan yang dipakai bersama oleh engine (jalur monster, riak sungai)
 * dan renderer (hutan di tengah map, sungai melingkar, jalan setapak melingkar).
 * Semua dalam koordinat dunia 1600×900.
 */

export const FOREST_CX = 800;
export const FOREST_CY = 450;

/** Radius elips dasar hutan tengah. */
export const FOREST_RX = 188;
export const FOREST_RY = 148;

/** Radius elips aliran sungai kecil mengelilingi hutan tengah. */
export const RIVER_RX = 258;
export const RIVER_RY = 198;
export const RIVER_W = 46;

/** Radius elips jalan setapak tanah mengelilingi sungai (jalur patroli monster khusus). */
export const PATH_RX = 342;
export const PATH_RY = 258;
export const PATH_W = 54;

/** Faktor gelombang organik tepi hutan tengah pada sudut tertentu. */
export const forestWave = (angle: number): number =>
  1 +
  0.065 * Math.sin(angle * 3 + 0.5) +
  0.04 * Math.sin(angle * 5 - 1.2) +
  0.025 * Math.cos(angle * 7 + 0.8);

export const forestEdgePoint = (angle: number, extra = 0): { x: number; y: number } => {
  const w = forestWave(angle);
  return {
    x: FOREST_CX + Math.cos(angle) * (FOREST_RX * w + extra),
    y: FOREST_CY + Math.sin(angle) * (FOREST_RY * w + extra),
  };
};

/** Mengembalikan true jika titik berada di dalam area hutan tengah. */
export const inForest = (x: number, y: number, margin = 0): boolean => {
  const dx = x - FOREST_CX;
  const dy = y - FOREST_CY;
  const angle = Math.atan2(dy, dx);
  const w = forestWave(angle);
  const rx = Math.max(10, FOREST_RX * w + margin);
  const ry = Math.max(10, FOREST_RY * w + margin);
  return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
};

/** Titik tengah aliran sungai melingkar pada sudut tertentu. */
export const riverRingPoint = (angle: number): { x: number; y: number } => {
  const w = 1 + 0.03 * Math.sin(angle * 4 + 0.9) + 0.02 * Math.cos(angle * 6 - 0.4);
  return {
    x: FOREST_CX + Math.cos(angle) * RIVER_RX * w,
    y: FOREST_CY + Math.sin(angle) * RIVER_RY * w,
  };
};

/** Mengembalikan true jika titik berada di koridor sungai melingkar. */
export const inRiverCorridor = (x: number, y: number, margin = 0): boolean => {
  const dx = x - FOREST_CX;
  const dy = y - FOREST_CY;
  const angle = Math.atan2(dy, dx);
  const p = riverRingPoint(angle);
  const targetR = Math.hypot(p.x - FOREST_CX, p.y - FOREST_CY);
  const dist = Math.hypot(dx, dy);
  return Math.abs(dist - targetR) < RIVER_W / 2 + margin;
};

/** Titik tengah jalan setapak melingkar pada sudut tertentu. */
export const pathRingPoint = (angle: number): { x: number; y: number } => {
  const w = 1 + 0.022 * Math.sin(angle * 3 + 1.4);
  return {
    x: FOREST_CX + Math.cos(angle) * PATH_RX * w,
    y: FOREST_CY + Math.sin(angle) * PATH_RY * w,
  };
};

/** Mengembalikan true jika titik berada di koridor jalan setapak melingkar. */
export const inPathRing = (x: number, y: number, margin = 0): boolean => {
  const dx = x - FOREST_CX;
  const dy = y - FOREST_CY;
  const angle = Math.atan2(dy, dx);
  const p = pathRingPoint(angle);
  const targetR = Math.hypot(p.x - FOREST_CX, p.y - FOREST_CY);
  const dist = Math.hypot(dx, dy);
  return Math.abs(dist - targetR) < PATH_W / 2 + margin;
};

export const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Hash deterministik 2D -> [0,1), sehingga dekorasi tidak berubah saat layar di-resize. */
export const hash2 = (ix: number, iy: number, salt = 0): number => {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(salt | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
