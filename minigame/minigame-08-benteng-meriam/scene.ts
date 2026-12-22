/**
 * Geometri lingkungan yang dipakai bersama oleh engine (jalur monster, riak sungai)
 * dan renderer (hutan, sungai, jalan setapak). Semua dalam koordinat dunia.
 */

export const RIVER_W = 78;
export const PATH_W = 70;

export const riverY = (x: number): number =>
  338 + 38 * Math.sin(x / 230 + 0.6) + 14 * Math.sin(x / 83 + 2.1);

/** Jalan setapak yang dilalui monster khusus dari hutan kiri ke hutan kanan. */
export const pathY = (x: number): number => 556 + 22 * Math.sin(x / 260 + 1.3);

export const topEdge = (x: number): number =>
  168 + 24 * Math.sin(x / 150 + 0.4) + 12 * Math.sin(x / 53 + 1.7);
export const leftEdge = (y: number): number =>
  214 + 28 * Math.sin(y / 130 + 0.9) + 12 * Math.sin(y / 49 + 0.2);
export const rightEdge = (y: number): number =>
  1600 - (214 + 28 * Math.sin(y / 120 + 2.2) + 12 * Math.sin(y / 51 + 1.1));

export const inForest = (x: number, y: number): boolean =>
  y < topEdge(x) || x < leftEdge(y) || x > rightEdge(y);

/** Lorong terbuka di hutan samping tempat jalan setapak masuk. */
export const inPathTunnel = (x: number, y: number): boolean =>
  Math.abs(y - pathY(x)) < 66 && (x < leftEdge(y) + 50 || x > rightEdge(y) - 50);

export const inRiverCorridor = (x: number, y: number, margin = 0): boolean =>
  Math.abs(y - riverY(x)) < RIVER_W / 2 + margin;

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



