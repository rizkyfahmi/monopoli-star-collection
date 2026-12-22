import { DOCK_ZONE, PULAU_LABIRIN_CONFIG } from './config';
import type { PulauLabirinConfig } from './config';
import type { SurfaceKind } from './types';

export const CELL_BLOCKED_WATER = 0;
export const CELL_BLOCKED_HEDGE = 1;
export const CELL_BLOCKED_ROCK = 2;
export const CELL_WALKABLE_SAND = 3;
export const CELL_WALKABLE_WOOD = 4;
export const CELL_WALKABLE_STONE = 5;

export interface MapMaskData {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  /** Kode tipe sel (0..5) berukuran cols * rows. */
  cells: Uint8Array;
  /** 1 jika sel dapat dijangkau dari titik start jembatan kayu (hasil BFS). */
  reachable: Uint8Array;
  /** 1 jika sel walkable bersebelahan dengan air laut (untuk efek percikan). */
  nearWater: Uint8Array;
  /** Layer kanvas semak hijau untuk depth-sorting (karakter tertutup di belakang semak). */
  hedgeOverlay: HTMLCanvasElement | null;
  /** Layer overlay debug (merah = kotak rumput hijau, biru = air laut, hijau = area bebas jalan). */
  debugOverlay: HTMLCanvasElement | null;
}

const isWalkableCode = (code: number): boolean => code >= CELL_WALKABLE_SAND;

/**
 * Membangun collision mask langsung dari pulau-labirin-map.jpg:
 * - Hanya blok RUMPUT HIJAU KOTAK-KOTAK (dideteksi dengan Morphological Opening 5×5)
 *   dan air laut di luar pulau yang diblokir.
 * - Seluruh area daratan lainnya (pasir, tanah, bayangan, rumput tipis, batu kecil,
 *   pelataran tengah, pohon palem, dan dermaga kayu) 100% bebas dilewati!
 */
export function buildMapMaskFromImage(
  img: HTMLImageElement,
  config: PulauLabirinConfig = PULAU_LABIRIN_CONFIG,
): MapMaskData {
  const cols = config.maskCols;
  const rows = config.maskRows;
  const cellW = config.mapWidth / cols;
  const cellH = config.mapHeight / rows;

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = cols;
  sampleCanvas.height = rows;
  const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  const cells = new Uint8Array(cols * rows);
  const reachable = new Uint8Array(cols * rows);
  const nearWater = new Uint8Array(cols * rows);

  if (!sctx) {
    return { cols, rows, cellW, cellH, cells, reachable, nearWater, hedgeOverlay: null, debugOverlay: null };
  }

  sctx.drawImage(img, 0, 0, cols, rows);
  const data = sctx.getImageData(0, 0, cols, rows).data;

  const rawWater = new Uint8Array(cols * rows);
  const rawGreen = new Uint8Array(cols * rows);

  // Tahap 1: Pisahkan air laut biru & piksel hijau tua pekat
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const idx = row * cols + col;
      if (col <= 1 || col >= cols - 2 || row <= 1 || row >= rows - 2) {
        rawWater[idx] = 1;
        continue;
      }
      const p = idx * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];

      if (b > r + 14 && b > 95) {
        rawWater[idx] = 1;
      } else if (g >= r - 3 && g > b + 15 && r < 132 && g < 148) {
        rawGreen[idx] = 1;
      }
    }
  }

  // Tahap 2: Morphological Erosion (5×5, minimal 21/25 piksel hijau padat)
  // Membuang 100% daun pohon palem, rumput tipis pinggir jalan, dan bercak kecil —
  // menyisakan HANYA inti blok rumput hijau kotak-kotak!
  const eroded = new Uint8Array(cols * rows);
  for (let row = 2; row < rows - 2; row += 1) {
    for (let col = 2; col < cols - 2; col += 1) {
      let count = 0;
      for (let dr = -2; dr <= 2; dr += 1) {
        const base = (row + dr) * cols + col;
        for (let dc = -2; dc <= 2; dc += 1) {
          count += rawGreen[base + dc];
        }
      }
      if (count >= 21) {
        eroded[row * cols + col] = 1;
      }
    }
  }

  // Tahap 3: Morphological Dilation (radius 2) beririsan dengan rawGreen
  // Mengembalikan kotak rumput hijau tepat hingga tepian kotaknya tanpa meluber ke pasir!
  const hedgeBox = new Uint8Array(cols * rows);
  for (let row = 2; row < rows - 2; row += 1) {
    for (let col = 2; col < cols - 2; col += 1) {
      const idx = row * cols + col;
      if (!rawGreen[idx]) continue;
      let found = 0;
      for (let dr = -2; dr <= 2 && !found; dr += 1) {
        const base = (row + dr) * cols + col;
        for (let dc = -2; dc <= 2; dc += 1) {
          if (eroded[base + dc]) {
            found = 1;
            break;
          }
        }
      }
      if (found) hedgeBox[idx] = 1;
    }
  }

  // Tahap 4: Isi grid akhir — HANYA air laut & blok rumput hijau kotak-kotak yang diblokir.
  // Semua permukaan daratan lainnya (pasir, batu kecil, pelataran tengah, rumput tipis, pohon) BISA DILEWATI!
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const idx = row * cols + col;
      const wx = (col + 0.5) * cellW;
      const wy = (row + 0.5) * cellH;

      if (rawWater[idx]) {
        cells[idx] = CELL_BLOCKED_WATER;
      } else if (hedgeBox[idx]) {
        cells[idx] = CELL_BLOCKED_HEDGE;
      } else if (Math.hypot(wx - 1000, wy - 535) < 92) {
        cells[idx] = CELL_WALKABLE_STONE;
      } else {
        cells[idx] = CELL_WALKABLE_SAND;
      }
    }
  }

  // Pastikan jembatan kayu (dermaga kiri bawah) selalu walkable dan tersambung mulus ke pantai
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const wx = (col + 0.5) * cellW;
      const wy = (row + 0.5) * cellH;
      const dx = 435 - 300;
      const dy = 850 - 965;
      const lenSq = dx * dx + dy * dy;
      const proj = Math.max(0, Math.min(1, ((wx - 300) * dx + (wy - 965) * dy) / lenSq));
      const cx = 300 + proj * dx;
      const cy = 965 + proj * dy;
      const idx = row * cols + col;
      if (Math.hypot(wx - cx, wy - cy) <= 48 && cells[idx] !== CELL_BLOCKED_HEDGE) {
        cells[idx] = CELL_WALKABLE_WOOD;
      }
    }
  }

  // BFS flood-fill dari titik start dermaga agar semua spawn peti & kunci 100% bisa dijangkau
  const startCol = Math.min(cols - 1, Math.max(0, Math.floor(config.startX / cellW)));
  const startRow = Math.min(rows - 1, Math.max(0, Math.floor(config.startY / cellH)));
  const startIdx = startRow * cols + startCol;
  cells[startIdx] = CELL_WALKABLE_WOOD;

  const queue = new Int32Array(cols * rows);
  let head = 0;
  let tail = 0;
  reachable[startIdx] = 1;
  queue[tail++] = startIdx;

  while (head < tail) {
    const cur = queue[head++];
    const c = cur % cols;
    const r = (cur - c) / cols;

    const neighbors = [
      c > 0 ? cur - 1 : -1,
      c < cols - 1 ? cur + 1 : -1,
      r > 0 ? cur - cols : -1,
      r < rows - 1 ? cur + cols : -1,
    ];
    for (const next of neighbors) {
      if (next < 0) continue;
      if (cells[next] === CELL_BLOCKED_WATER) {
        nearWater[cur] = 1;
        continue;
      }
      if (!reachable[next] && isWalkableCode(cells[next])) {
        reachable[next] = 1;
        queue[tail++] = next;
      }
    }
  }

  const hedgeOverlay = buildHedgeOverlay(img, cells, cols, rows, config.mapWidth, config.mapHeight);
  const debugOverlay = buildDebugOverlay(cells, reachable, cols, rows);

  return { cols, rows, cellW, cellH, cells, reachable, nearWater, hedgeOverlay, debugOverlay };
}

/**
 * Fallback mask sederhana untuk pengujian headless tanpa DOM Image.
 */
export function createHeadlessMask(config: PulauLabirinConfig = PULAU_LABIRIN_CONFIG): MapMaskData {
  const cols = config.maskCols;
  const rows = config.maskRows;
  const cellW = config.mapWidth / cols;
  const cellH = config.mapHeight / rows;
  const cells = new Uint8Array(cols * rows);
  const reachable = new Uint8Array(cols * rows);
  const nearWater = new Uint8Array(cols * rows);

  for (let r = 8; r < rows - 8; r += 1) {
    for (let c = 8; c < cols - 8; c += 1) {
      const idx = r * cols + c;
      const wx = (c + 0.5) * cellW;
      const wy = (r + 0.5) * cellH;
      const inDock =
        wx >= DOCK_ZONE.minX &&
        wx <= DOCK_ZONE.maxX &&
        wy >= DOCK_ZONE.minY &&
        wy <= DOCK_ZONE.maxY;
      cells[idx] = inDock ? CELL_WALKABLE_WOOD : CELL_WALKABLE_SAND;
      reachable[idx] = 1;
    }
  }
  return { cols, rows, cellW, cellH, cells, reachable, nearWater, hedgeOverlay: null, debugOverlay: null };
}

function buildHedgeOverlay(
  img: HTMLImageElement,
  cells: Uint8Array,
  cols: number,
  rows: number,
  mapW: number,
  mapH: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const w = Math.round(mapW * 0.5);
  const h = Math.round(mapH * 0.5);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const px = imgData.data;
  const scaleX = cols / w;
  const scaleY = rows / h;

  for (let y = 0; y < h; y += 1) {
    const r = Math.min(rows - 1, Math.floor(y * scaleY));
    for (let x = 0; x < w; x += 1) {
      const c = Math.min(cols - 1, Math.floor(x * scaleX));
      if (cells[r * cols + c] !== CELL_BLOCKED_HEDGE) {
        px[(y * w + x) * 4 + 3] = 0;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function buildDebugOverlay(
  cells: Uint8Array,
  reachable: Uint8Array,
  cols: number,
  rows: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(cols, rows);
  const d = img.data;
  for (let i = 0; i < cols * rows; i += 1) {
    const p = i * 4;
    const code = cells[i];
    if (code === CELL_WALKABLE_WOOD) {
      d[p] = 250; d[p + 1] = 204; d[p + 2] = 21; d[p + 3] = 155; // Kuning = dermaga start
    } else if (reachable[i]) {
      d[p] = 34; d[p + 1] = 197; d[p + 2] = 94; d[p + 3] = 105; // Hijau = area bebas jalan
    } else if (code === CELL_BLOCKED_HEDGE) {
      d[p] = 239; d[p + 1] = 68; d[p + 2] = 68; d[p + 3] = 165; // Merah = kotak rumput hijau (diblokir)
    } else if (code === CELL_BLOCKED_WATER) {
      d[p] = 56; d[p + 1] = 189; d[p + 2] = 248; d[p + 3] = 85; // Biru = air laut
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Cek apakah lingkaran kaki (x, y, r) aman berjalan di atas sel walkable mask. */
export function isPositionWalkable(mask: MapMaskData, x: number, y: number, radius: number): boolean {
  const d = radius * 0.72;
  const samplePoints: [number, number][] = [
    [x, y],
    [x - radius, y],
    [x + radius, y],
    [x, y - radius],
    [x, y + radius],
    [x - d, y - d],
    [x + d, y - d],
    [x - d, y + d],
    [x + d, y + d],
  ];

  for (const [px, py] of samplePoints) {
    const col = Math.floor(px / mask.cellW);
    const row = Math.floor(py / mask.cellH);
    if (col < 0 || col >= mask.cols || row < 0 || row >= mask.rows) return false;
    if (!isWalkableCode(mask.cells[row * mask.cols + col])) return false;
  }
  return true;
}

/** Membaca jenis permukaan di bawah kaki karakter (pasir, kayu dermaga, batu, atau tepi air). */
export function sampleSurface(mask: MapMaskData, x: number, y: number): SurfaceKind {
  const col = Math.min(mask.cols - 1, Math.max(0, Math.floor(x / mask.cellW)));
  const row = Math.min(mask.rows - 1, Math.max(0, Math.floor(y / mask.cellH)));
  const idx = row * mask.cols + col;
  if (mask.nearWater[idx]) return 'water-edge';
  const code = mask.cells[idx];
  if (code === CELL_WALKABLE_WOOD) return 'wood';
  if (code === CELL_WALKABLE_STONE) return 'stone';
  return 'sand';
}

/** Mengembalikan daftar titik acak walkable & reachable di jalur pasir (di luar dermaga & pulau kecil sudut). */
export function collectSpawnCandidates(
  mask: MapMaskData,
  config: PulauLabirinConfig = PULAU_LABIRIN_CONFIG,
): { x: number; y: number }[] {
  const list: { x: number; y: number }[] = [];
  for (let row = 6; row < mask.rows - 6; row += 2) {
    for (let col = 10; col < mask.cols - 10; col += 2) {
      const idx = row * mask.cols + col;
      if (!mask.reachable[idx]) continue;
      if (mask.cells[idx] !== CELL_WALKABLE_SAND) continue;
      if (mask.nearWater[idx]) continue;
      const wx = (col + 0.5) * mask.cellW;
      const wy = (row + 0.5) * mask.cellH;
      // Di luar area jembatan kayu / dermaga
      if (
        wx >= DOCK_ZONE.minX &&
        wx <= DOCK_ZONE.maxX &&
        wy >= DOCK_ZONE.minY &&
        wy <= DOCK_ZONE.maxY
      ) {
        continue;
      }
      // Abaikan 4 pulau kecil dekoratif di sudut laut
      const inCornerIslet =
        (wx < 260 && wy < 240) ||
        (wx > 1720 && wy < 240) ||
        (wx < 240 && wy > 820) ||
        (wx > 1720 && wy > 820);
      if (inCornerIslet) continue;

      if (isPositionWalkable(mask, wx, wy, config.playerRadius * 1.15)) {
        list.push({ x: wx, y: wy });
      }
    }
  }
  return list;
}
