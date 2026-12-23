import { CASTLE_HALF, WORLD_H, WORLD_W, castlePositionsFor } from './config';
import type { CastlePos } from './config';
import {
  FOREST_CX,
  FOREST_CY,
  FOREST_RX,
  FOREST_RY,
  PATH_W,
  RIVER_W,
  forestEdgePoint,
  hash2,
  inForest,
  inPathRing,
  inRiverCorridor,
  mulberry32,
  pathRingPoint,
  riverRingPoint,
} from './scene';

export interface ViewRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Pemetaan dunia -> layar ("contain"), plus bagian dunia yang kelihatan. */
export interface Layout {
  cssW: number;
  cssH: number;
  dpr: number;
  scale: number;
  offX: number;
  offY: number;
  view: ViewRect;
}

export interface Environment {
  /** Tanah, sungai, jalan setapak, dekorasi (statis). */
  bg: HTMLCanvasElement;
  /** Kanopi pohon hutan tengah (digambar di atas monster agar mereka muncul dari bawah daun). */
  fg: HTMLCanvasElement;
  /** Vinyet dan cahaya matahari. */
  light: HTMLCanvasElement;
}

const TAU = Math.PI * 2;
const MAX_PIXELS = 4_300_000;

/** Posisi benteng yang dipakai saat membangun latar (bergantung jumlah pemain). Diisi buildEnvironment. */
let castlesInUse: readonly CastlePos[] = castlePositionsFor(4);

export const computeLayout = (cssW: number, cssH: number, rawDpr: number): Layout => {
  let dpr = Math.min(2, Math.max(1, rawDpr));
  while (cssW * cssH * dpr * dpr > MAX_PIXELS && dpr > 1) dpr -= 0.25;
  dpr = Math.max(1, dpr);
  const scale = Math.min(cssW / WORLD_W, cssH / WORLD_H);
  const offX = (cssW - WORLD_W * scale) / 2;
  const offY = (cssH - WORLD_H * scale) / 2;
  return {
    cssW,
    cssH,
    dpr,
    scale,
    offX,
    offY,
    view: { x0: -offX / scale, y0: -offY / scale, x1: (cssW - offX) / scale, y1: (cssH - offY) / scale },
  };
};

export const makeCanvas = (w: number, h: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
};

const ctx2d = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D tidak tersedia');
  return ctx;
};

const applyWorld = (ctx: CanvasRenderingContext2D, layout: Layout): void => {
  const k = layout.scale * layout.dpr;
  ctx.setTransform(k, 0, 0, k, layout.offX * layout.dpr, layout.offY * layout.dpr);
};

// ---------------------------------------------------------------- trees

interface Palette {
  dark: string;
  mid: string;
  light: string;
  leaf: string;
}

const PALETTES: Palette[] = [
  { dark: '#1b4222', mid: '#2c6a30', light: '#58994a', leaf: '#7db652' },
  { dark: '#1a3d2c', mid: '#295f43', light: '#4c9066', leaf: '#6fb27c' },
  { dark: '#28461a', mid: '#437228', light: '#78a73c', leaf: '#a4c457' },
  { dark: '#1e3b1d', mid: '#33672a', light: '#5f9d47', leaf: '#86bd5a' },
  { dark: '#25401b', mid: '#487729', light: '#88ab44', leaf: '#bccd62' },
];

const TREE_R = 64;

/** Sprite kanopi pohon dari atas, dirender resolusi layar sekali saja. */
const makeTreeSprite = (seed: number, palette: Palette, px: number): HTMLCanvasElement => {
  const size = Math.ceil(TREE_R * 2 * px);
  const canvas = makeCanvas(size, size);
  const ctx = ctx2d(canvas);
  ctx.scale(px, px);
  ctx.translate(TREE_R, TREE_R);
  const rng = mulberry32(seed);

  // Bayangan lembut di tepi supaya kanopi bertumpuk terasa berlapis.
  const rim = ctx.createRadialGradient(0, 0, 38, 0, 0, TREE_R);
  rim.addColorStop(0, 'rgba(4,12,6,0.55)');
  rim.addColorStop(0.7, 'rgba(4,12,6,0.28)');
  rim.addColorStop(1, 'rgba(4,12,6,0)');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(0, 0, TREE_R, 0, TAU);
  ctx.fill();

  const base = ctx.createRadialGradient(-10, -12, 6, 0, 0, 58);
  base.addColorStop(0, palette.mid);
  base.addColorStop(1, palette.dark);
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(0, 0, 57, 0, TAU);
  ctx.fill();

  const clump = (cx: number, cy: number, r: number): void => {
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    g.addColorStop(0, palette.light);
    g.addColorStop(0.55, palette.mid);
    g.addColorStop(1, palette.dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,18,8,0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  };

  const rings: Array<[number, number, number]> = [
    [10, 40, 25],
    [6, 21, 22],
    [1, 0, 24],
  ];
  for (const [count, dist, radius] of rings) {
    const offset = rng() * TAU;
    for (let i = 0; i < count; i += 1) {
      const a = offset + (i / count) * TAU + (rng() - 0.5) * 0.35;
      const d = dist * (0.9 + rng() * 0.2);
      clump(Math.cos(a) * d, Math.sin(a) * d, radius * (0.85 + rng() * 0.3));
    }
  }

  // Tekstur daun.
  for (let i = 0; i < 190; i += 1) {
    const a = rng() * TAU;
    const d = Math.sqrt(rng()) * 54;
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    const lit = (-x - y) / 80 + (rng() - 0.5) * 0.6;
    ctx.fillStyle = lit > 0.25 ? palette.leaf : lit > -0.1 ? palette.light : palette.dark;
    ctx.globalAlpha = 0.5 + rng() * 0.4;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.6 + rng() * 2.4, 1.6 + rng() * 1.1, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Cahaya matahari dari kiri atas.
  const sun = ctx.createRadialGradient(-22, -24, 2, -14, -16, 46);
  sun.addColorStop(0, 'rgba(255,244,186,0.34)');
  sun.addColorStop(1, 'rgba(255,244,186,0)');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(0, 0, 57, 0, TAU);
  ctx.fill();
  return canvas;
};

interface Tree {
  x: number;
  y: number;
  r: number;
  rot: number;
  variant: number;
  under: boolean;
}

/** Bangun pepohonan rapat khusus di hutan tengah map. */
const generateTrees = (): Tree[] => {
  const CELL = 52;
  const trees: Tree[] = [];
  const xMin = FOREST_CX - FOREST_RX - 60;
  const xMax = FOREST_CX + FOREST_RX + 60;
  const yMin = FOREST_CY - FOREST_RY - 60;
  const yMax = FOREST_CY + FOREST_RY + 60;
  const ix0 = Math.floor(xMin / CELL);
  const ix1 = Math.ceil(xMax / CELL);
  const iy0 = Math.floor(yMin / CELL);
  const iy1 = Math.ceil(yMax / CELL);

  for (let ix = ix0; ix <= ix1; ix += 1) {
    for (let iy = iy0; iy <= iy1; iy += 1) {
      const ux = (ix + 0.5 + (hash2(ix, iy, 21) - 0.5) * 0.85) * CELL;
      const uy = (iy + 0.5 + (hash2(ix, iy, 22) - 0.5) * 0.85) * CELL;
      if (inForest(ux, uy, 4)) {
        trees.push({
          x: ux,
          y: uy,
          r: 32 + hash2(ix, iy, 23) * 18,
          rot: hash2(ix, iy, 24) * TAU,
          variant: Math.floor(hash2(ix, iy, 25) * PALETTES.length),
          under: true,
        });
      }
      const mx = (ix + 0.18 + hash2(ix, iy, 11) * 0.64) * CELL;
      const my = (iy + 0.18 + hash2(ix, iy, 12) * 0.64) * CELL;
      if (inForest(mx, my, -6)) {
        trees.push({
          x: mx,
          y: my,
          r: 38 + hash2(ix, iy, 13) * 20,
          rot: hash2(ix, iy, 14) * TAU,
          variant: Math.floor(hash2(ix, iy, 15) * PALETTES.length),
          under: false,
        });
      }
    }
  }

  // Pastikan inti hutan tengah tertutup kanopi rimbun tanpa celah.
  trees.push({
    x: FOREST_CX,
    y: FOREST_CY,
    r: 56,
    rot: 0.4,
    variant: 0,
    under: false,
  });
  return trees;
};

// ----------------------------------------------------------- ground bits

const forestPath = (): Path2D => {
  const path = new Path2D();
  const STEPS = 96;
  for (let i = 0; i <= STEPS; i += 1) {
    const a = (i / STEPS) * TAU;
    const p = forestEdgePoint(a);
    if (i === 0) path.moveTo(p.x, p.y);
    else path.lineTo(p.x, p.y);
  }
  path.closePath();
  return path;
};

const riverRing = (ctx: CanvasRenderingContext2D, offset = 0): void => {
  const STEPS = 120;
  ctx.beginPath();
  for (let i = 0; i <= STEPS; i += 1) {
    const a = (i / STEPS) * TAU;
    const p = riverRingPoint(a);
    const dx = p.x - FOREST_CX;
    const dy = p.y - FOREST_CY;
    const n = Math.hypot(dx, dy) || 1;
    const x = p.x + (dx / n) * offset;
    const y = p.y + (dy / n) * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
};

const pathRing = (ctx: CanvasRenderingContext2D, offset = 0): void => {
  const STEPS = 120;
  ctx.beginPath();
  for (let i = 0; i <= STEPS; i += 1) {
    const a = (i / STEPS) * TAU;
    const p = pathRingPoint(a);
    const dx = p.x - FOREST_CX;
    const dy = p.y - FOREST_CY;
    const n = Math.hypot(dx, dy) || 1;
    const x = p.x + (dx / n) * offset;
    const y = p.y + (dy / n) * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
};

const strokeWith = (ctx: CanvasRenderingContext2D, width: number, style: string): void => {
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
};

const paintGround = (ctx: CanvasRenderingContext2D, view: ViewRect): void => {
  const w = view.x1 - view.x0;
  const h = view.y1 - view.y0;
  const g = ctx.createLinearGradient(view.x0, view.y0, view.x1, view.y1);
  g.addColorStop(0, '#5f8f3c');
  g.addColorStop(0.5, '#4f8034');
  g.addColorStop(1, '#41702d');
  ctx.fillStyle = g;
  ctx.fillRect(view.x0, view.y0, w, h);

  // Bercak warna rumput yang lembut.
  const PATCH = 90;
  for (let ix = Math.floor(view.x0 / PATCH) - 1; ix <= Math.ceil(view.x1 / PATCH); ix += 1) {
    for (let iy = Math.floor(view.y0 / PATCH) - 1; iy <= Math.ceil(view.y1 / PATCH); iy += 1) {
      const r = hash2(ix, iy, 1);
      if (r > 0.7) continue;
      const x = (ix + hash2(ix, iy, 2)) * PATCH;
      const y = (iy + hash2(ix, iy, 3)) * PATCH;
      const radius = 50 + hash2(ix, iy, 4) * 70;
      const light = r < 0.32;
      const pg = ctx.createRadialGradient(x, y, 0, x, y, radius);
      pg.addColorStop(0, light ? 'rgba(150,190,80,0.26)' : 'rgba(20,52,24,0.26)');
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = pg;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }

  // Helai rumput halus, dikelompokkan per warna.
  const colors = ['rgba(30,70,28,0.55)', 'rgba(96,150,52,0.55)', 'rgba(150,190,80,0.4)', 'rgba(24,56,24,0.5)'];
  const paths = colors.map(() => new Path2D());
  const CELL = 24;
  for (let ix = Math.floor(view.x0 / CELL); ix <= Math.ceil(view.x1 / CELL); ix += 1) {
    for (let iy = Math.floor(view.y0 / CELL); iy <= Math.ceil(view.y1 / CELL); iy += 1) {
      for (let k = 0; k < 2; k += 1) {
        const x = (ix + hash2(ix, iy, 30 + k)) * CELL;
        const y = (iy + hash2(ix, iy, 40 + k)) * CELL;
        const bucket = Math.floor(hash2(ix, iy, 50 + k) * colors.length);
        const len = 4 + hash2(ix, iy, 60 + k) * 6;
        const lean = (hash2(ix, iy, 70 + k) - 0.5) * 6;
        paths[bucket].moveTo(x, y);
        paths[bucket].quadraticCurveTo(x + lean * 0.4, y - len * 0.6, x + lean, y - len);
      }
    }
  }
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.3;
  paths.forEach((p, i) => {
    ctx.strokeStyle = colors[i];
    ctx.stroke(p);
  });
};

const paintRiver = (ctx: CanvasRenderingContext2D): void => {
  const W = RIVER_W;
  riverRing(ctx);
  strokeWith(ctx, W + 38, 'rgba(78,62,38,0.28)');
  riverRing(ctx);
  strokeWith(ctx, W + 22, '#6a5a3d');
  riverRing(ctx);
  strokeWith(ctx, W + 12, '#4c5f4a');
  riverRing(ctx);
  strokeWith(ctx, W + 4, '#4f8f8b');
  riverRing(ctx);
  strokeWith(ctx, W - 6, '#2f7886');
  riverRing(ctx);
  strokeWith(ctx, W * 0.6, '#22627e');
  riverRing(ctx);
  strokeWith(ctx, W * 0.3, '#184c6f');

  // Pantulan langit di permukaan air melingkar.
  for (let i = 0; i < 44; i += 1) {
    const r = hash2(i, 7, 91);
    if (r > 0.78) continue;
    const a1 = (i / 44) * TAU + hash2(i, 7, 92) * 0.1;
    const a2 = a1 + 0.05 + hash2(i, 7, 94) * 0.07;
    const off = (hash2(i, 7, 93) - 0.5) * W * 0.65;
    const p1 = riverRingPoint(a1);
    const p2 = riverRingPoint(a2);
    const n1 = Math.hypot(p1.x - FOREST_CX, p1.y - FOREST_CY) || 1;
    const n2 = Math.hypot(p2.x - FOREST_CX, p2.y - FOREST_CY) || 1;
    ctx.strokeStyle = r < 0.3 ? 'rgba(220,244,250,0.22)' : 'rgba(150,205,225,0.18)';
    ctx.lineWidth = 1.4 + hash2(i, 7, 95) * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.x + ((p1.x - FOREST_CX) / n1) * off, p1.y + ((p1.y - FOREST_CY) / n1) * off);
    ctx.lineTo(p2.x + ((p2.x - FOREST_CX) / n2) * off, p2.y + ((p2.y - FOREST_CY) / n2) * off);
    ctx.stroke();
  }

  // Buih di tepi air.
  ctx.setLineDash([14, 9, 5, 11]);
  for (const side of [-1, 1]) {
    riverRing(ctx, side * (W / 2));
    strokeWith(ctx, 2, 'rgba(236,250,248,0.48)');
  }
  ctx.setLineDash([]);

  // Batu tepi sungai dan alang-alang di sekitar sungai melingkar.
  for (let i = 0; i < 52; i += 1) {
    for (const side of [-1, 1]) {
      const salt = side > 0 ? 100 : 200;
      const r = hash2(i, 3, salt);
      if (r > 0.52) continue;
      const a = (i / 52) * TAU + hash2(i, 3, salt + 1) * 0.08;
      const p = riverRingPoint(a);
      const dx = p.x - FOREST_CX;
      const dy = p.y - FOREST_CY;
      const n = Math.hypot(dx, dy) || 1;
      const dist = W / 2 + 4 + hash2(i, 3, salt + 2) * 14;
      const x = p.x + (dx / n) * side * dist;
      const y = p.y + (dy / n) * side * dist;
      if (inForest(x, y, -4)) continue;
      if (r < 0.26) {
        const rx = 4 + hash2(i, 3, salt + 3) * 6;
        const ry = rx * (0.65 + hash2(i, 3, salt + 4) * 0.25);
        ctx.fillStyle = 'rgba(10,20,12,0.32)';
        ctx.beginPath();
        ctx.ellipse(x + 2, y + 3, rx, ry, 0, 0, TAU);
        ctx.fill();
        const sg = ctx.createRadialGradient(x - rx * 0.3, y - ry * 0.4, 1, x, y, rx * 1.1);
        sg.addColorStop(0, '#c4c0b6');
        sg.addColorStop(0.6, '#8d897f');
        sg.addColorStop(1, '#5b5851');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, hash2(i, 3, salt + 5) * 3, 0, TAU);
        ctx.fill();
      } else {
        ctx.strokeStyle = r < 0.38 ? '#3f6a2c' : '#587f35';
        ctx.lineWidth = 1.3;
        ctx.lineCap = 'round';
        for (let b = 0; b < 5; b += 1) {
          const bx = x + (b - 2) * 2.1;
          ctx.beginPath();
          ctx.moveTo(bx, y + 3);
          ctx.quadraticCurveTo(bx + (b - 2) * 1.8, y - 5, bx + (b - 2) * 3, y - 9 - (b % 3) * 2.5);
          ctx.stroke();
        }
      }
    }
  }
};

const paintPath = (ctx: CanvasRenderingContext2D): void => {
  pathRing(ctx);
  strokeWith(ctx, PATH_W + 20, 'rgba(70,58,34,0.28)');
  pathRing(ctx);
  strokeWith(ctx, PATH_W + 4, '#6c5334');
  pathRing(ctx);
  strokeWith(ctx, PATH_W - 4, '#8e6f46');
  pathRing(ctx);
  strokeWith(ctx, PATH_W * 0.62, '#9d7d52');
  pathRing(ctx);
  strokeWith(ctx, PATH_W * 0.28, '#aa8a5c');

  // Bekas roda gerobak melingkar.
  for (const off of [-12, 12]) {
    pathRing(ctx, off);
    ctx.setLineDash([34, 14, 18, 10]);
    strokeWith(ctx, 2.6, 'rgba(74,54,30,0.42)');
    ctx.setLineDash([]);
  }

  // Kerikil kecil di sepanjang jalan setapak.
  for (let i = 0; i < 84; i += 1) {
    const r = hash2(i, 1, 400);
    if (r > 0.7) continue;
    const a = (i / 84) * TAU + hash2(i, 1, 401) * 0.05;
    const p = pathRingPoint(a);
    const dx = p.x - FOREST_CX;
    const dy = p.y - FOREST_CY;
    const n = Math.hypot(dx, dy) || 1;
    const off = (hash2(i, 1, 402) - 0.5) * PATH_W * 0.9;
    const x = p.x + (dx / n) * off;
    const y = p.y + (dy / n) * off;
    if (r < 0.45) {
      ctx.fillStyle = r < 0.22 ? '#c2b79c' : '#6a5a40';
      ctx.beginPath();
      ctx.ellipse(x, y, 1.5 + hash2(i, 1, 403) * 2.2, 1.1 + hash2(i, 1, 404) * 1.5, hash2(i, 1, 405) * 3, 0, TAU);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#557c30';
      ctx.lineWidth = 1.2;
      for (let b = 0; b < 3; b += 1) {
        ctx.beginPath();
        ctx.moveTo(x + b * 2, y);
        ctx.lineTo(x + b * 2 + (b - 1) * 2, y - 5 - b);
        ctx.stroke();
      }
    }
  }
};

const paintCastleAprons = (ctx: CanvasRenderingContext2D): void => {
  for (const pos of castlesInUse) {
    const half = CASTLE_HALF + 42;
    ctx.save();
    ctx.translate(pos.x, pos.y + 4);
    const g = ctx.createRadialGradient(0, 0, 38, 0, 0, half * 1.22);
    g.addColorStop(0, 'rgba(116,92,58,0.95)');
    g.addColorStop(0.62, 'rgba(110,92,58,0.78)');
    g.addColorStop(1, 'rgba(110,92,58,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, half * 1.22, half * 1.12, 0, 0, TAU);
    ctx.fill();
    const seed = Math.round(pos.x * 13 + pos.y * 7);
    for (let i = 0; i < 56; i += 1) {
      const a = hash2(seed, i, 500) * TAU;
      const d = (0.45 + hash2(seed, i, 501) * 0.72) * half;
      ctx.fillStyle = hash2(seed, i, 502) < 0.5 ? 'rgba(180,170,150,0.6)' : 'rgba(70,56,36,0.5)';
      ctx.beginPath();
      ctx.ellipse(
        Math.cos(a) * d,
        Math.sin(a) * d * 0.9,
        1.4 + hash2(seed, i, 503) * 2.4,
        1.1 + hash2(seed, i, 504) * 1.6,
        a,
        0,
        TAU,
      );
      ctx.fill();
    }
    ctx.restore();
  }
};

const nearCastle = (x: number, y: number, pad: number): boolean =>
  castlesInUse.some((pos) => Math.abs(x - pos.x) < CASTLE_HALF + pad && Math.abs(y - pos.y) < CASTLE_HALF + pad);

const openGround = (x: number, y: number, pad = 0): boolean =>
  !inForest(x, y, 18 + pad) &&
  !inRiverCorridor(x, y, 22 + pad) &&
  !inPathRing(x, y, 10 + pad) &&
  !nearCastle(x, y, 36 + pad);

const paintDecor = (ctx: CanvasRenderingContext2D, view: ViewRect): void => {
  // Rumpun rumput tinggi dan bunga liar.
  const CELL = 46;
  const flowerColors = ['#fdf6d8', '#ffd84a', '#f4a0c0', '#c7a6f0', '#ffffff'];
  for (let ix = Math.floor(view.x0 / CELL); ix <= Math.ceil(view.x1 / CELL); ix += 1) {
    for (let iy = Math.floor(view.y0 / CELL); iy <= Math.ceil(view.y1 / CELL); iy += 1) {
      const r = hash2(ix, iy, 600);
      const x = (ix + hash2(ix, iy, 601)) * CELL;
      const y = (iy + hash2(ix, iy, 602)) * CELL;
      if (!openGround(x, y)) continue;
      if (r < 0.34) {
        const dark = hash2(ix, iy, 603) < 0.5;
        ctx.strokeStyle = dark ? '#2f5d27' : '#6ea23f';
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        const n = 4 + Math.floor(hash2(ix, iy, 604) * 4);
        for (let b = 0; b < n; b += 1) {
          const bx = x + (b - n / 2) * 2.2;
          ctx.beginPath();
          ctx.moveTo(bx, y + 3);
          ctx.quadraticCurveTo(bx + (b - n / 2) * 1.8, y - 6, bx + (b - n / 2) * 3, y - 10 - (b % 3) * 3);
          ctx.stroke();
        }
      } else if (r < 0.43) {
        const color = flowerColors[Math.floor(hash2(ix, iy, 605) * flowerColors.length)];
        for (let f = 0; f < 3; f += 1) {
          const fx = x + (hash2(ix, iy, 606 + f) - 0.5) * 16;
          const fy = y + (hash2(ix, iy, 610 + f) - 0.5) * 12;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(fx, fy, 2.3, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#e8a817';
          ctx.beginPath();
          ctx.arc(fx, fy, 0.9, 0, TAU);
          ctx.fill();
        }
      }
    }
  }

  // Batu besar.
  const ROCK = 140;
  for (let ix = Math.floor(view.x0 / ROCK); ix <= Math.ceil(view.x1 / ROCK); ix += 1) {
    for (let iy = Math.floor(view.y0 / ROCK); iy <= Math.ceil(view.y1 / ROCK); iy += 1) {
      if (hash2(ix, iy, 700) > 0.28) continue;
      const x = (ix + hash2(ix, iy, 701)) * ROCK;
      const y = (iy + hash2(ix, iy, 702)) * ROCK;
      if (!openGround(x, y, 12)) continue;
      const r = 9 + hash2(ix, iy, 703) * 11;
      ctx.fillStyle = 'rgba(8,18,10,0.34)';
      ctx.beginPath();
      ctx.ellipse(x + r * 0.35, y + r * 0.5, r * 1.1, r * 0.8, 0, 0, TAU);
      ctx.fill();
      const rg = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r * 1.15);
      rg.addColorStop(0, '#cfcabd');
      rg.addColorStop(0.5, '#95907f');
      rg.addColorStop(1, '#575449');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.82, hash2(ix, iy, 704) * 3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,38,32,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.4, y);
      ctx.lineTo(x + r * 0.1, y + r * 0.25);
      ctx.lineTo(x + r * 0.5, y - r * 0.1);
      ctx.stroke();
      ctx.fillStyle = 'rgba(92,128,56,0.6)';
      ctx.beginPath();
      ctx.ellipse(x + r * 0.15, y + r * 0.3, r * 0.5, r * 0.28, 0.4, 0, TAU);
      ctx.fill();
    }
  }

  // Semak dekorasi di padang rumput luar.
  const BUSH = 180;
  for (let ix = Math.floor(view.x0 / BUSH); ix <= Math.ceil(view.x1 / BUSH); ix += 1) {
    for (let iy = Math.floor(view.y0 / BUSH); iy <= Math.ceil(view.y1 / BUSH); iy += 1) {
      if (hash2(ix, iy, 800) > 0.38) continue;
      const x = (ix + hash2(ix, iy, 801)) * BUSH;
      const y = (iy + hash2(ix, iy, 802)) * BUSH;
      if (!openGround(x, y, 22)) continue;
      const r = 12 + hash2(ix, iy, 803) * 8;
      ctx.fillStyle = 'rgba(6,18,8,0.34)';
      ctx.beginPath();
      ctx.ellipse(x + 5, y + 7, r * 1.35, r * 1.05, 0, 0, TAU);
      ctx.fill();
      for (let k = 0; k < 6; k += 1) {
        const a = (k / 6) * TAU + hash2(ix, iy, 804);
        const bx = x + Math.cos(a) * r * 0.55;
        const by = y + Math.sin(a) * r * 0.5;
        const br = r * (0.55 + hash2(ix, iy, 810 + k) * 0.2);
        const bg = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.35, 1, bx, by, br);
        bg.addColorStop(0, '#78b04b');
        bg.addColorStop(0.6, '#3f7a2e');
        bg.addColorStop(1, '#244d22');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, TAU);
        ctx.fill();
      }
      if (hash2(ix, iy, 820) < 0.4) {
        ctx.fillStyle = '#d94a4a';
        for (let k = 0; k < 5; k += 1) {
          ctx.beginPath();
          ctx.arc(x + (hash2(ix, iy, 830 + k) - 0.5) * r * 1.4, y + (hash2(ix, iy, 840 + k) - 0.5) * r * 1.1, 1.6, 0, TAU);
          ctx.fill();
        }
      }
    }
  }
};

const paintForestFloor = (ctx: CanvasRenderingContext2D, trees: Tree[]): void => {
  const forest = forestPath();
  ctx.fillStyle = 'rgba(12,24,12,0.58)';
  ctx.filter = 'blur(14px)';
  ctx.fill(forest);
  ctx.filter = 'none';
  ctx.save();
  ctx.lineJoin = 'round';
  const bands: Array<[number, string]> = [
    [68, 'rgba(10,22,12,0.08)'],
    [44, 'rgba(10,22,12,0.10)'],
    [24, 'rgba(10,22,12,0.12)'],
  ];
  for (const [width, color] of bands) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke(forest);
  }
  ctx.restore();

  // Serasah: pakis, daun gugur, jamur di bawah hutan tengah.
  const CELL = 36;
  const ix0 = Math.floor((FOREST_CX - FOREST_RX - 30) / CELL);
  const ix1 = Math.ceil((FOREST_CX + FOREST_RX + 30) / CELL);
  const iy0 = Math.floor((FOREST_CY - FOREST_RY - 30) / CELL);
  const iy1 = Math.ceil((FOREST_CY + FOREST_RY + 30) / CELL);
  for (let ix = ix0; ix <= ix1; ix += 1) {
    for (let iy = iy0; iy <= iy1; iy += 1) {
      const x = (ix + hash2(ix, iy, 900)) * CELL;
      const y = (iy + hash2(ix, iy, 901)) * CELL;
      if (!inForest(x, y, 10)) continue;
      const r = hash2(ix, iy, 902);
      if (r < 0.3) {
        ctx.strokeStyle = r < 0.15 ? '#2c5a2a' : '#3b6f31';
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        for (let b = 0; b < 7; b += 1) {
          const a = -Math.PI / 2 + (b - 3) * 0.42;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8 - 3, x + Math.cos(a) * 15, y + Math.sin(a) * 15);
          ctx.stroke();
        }
      } else if (r < 0.55) {
        ctx.fillStyle = r < 0.42 ? '#6b4a22' : '#8a6a2c';
        ctx.beginPath();
        ctx.ellipse(x, y, 3, 1.6, hash2(ix, iy, 903) * 3, 0, TAU);
        ctx.fill();
      } else if (r > 0.94) {
        ctx.fillStyle = '#e9e1cd';
        ctx.fillRect(x - 0.8, y, 1.6, 4);
        ctx.fillStyle = '#c4452e';
        ctx.beginPath();
        ctx.ellipse(x, y, 4.4, 3, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff4de';
        ctx.fillRect(x - 1.5, y - 1, 1.2, 1.2);
      }
    }
  }

  // Bayangan pohon jatuh ke tanah di sekitar hutan tengah.
  for (const tree of trees) {
    if (tree.under) continue;
    const sg = ctx.createRadialGradient(tree.x + 10, tree.y + 15, tree.r * 0.2, tree.x + 10, tree.y + 15, tree.r * 1.15);
    sg.addColorStop(0, 'rgba(4,12,6,0.42)');
    sg.addColorStop(1, 'rgba(4,12,6,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(tree.x + 10, tree.y + 15, tree.r * 1.15, 0, TAU);
    ctx.fill();
  }
};

// ----------------------------------------------------------------- build

export const buildEnvironment = (
  layout: Layout,
  castles: readonly CastlePos[] = castlePositionsFor(4),
): Environment => {
  castlesInUse = castles;
  const { view } = layout;
  const px = layout.scale * layout.dpr;
  const pw = layout.cssW * layout.dpr;
  const ph = layout.cssH * layout.dpr;

  const trees = generateTrees();

  // ---- bg
  const bg = makeCanvas(pw, ph);
  const bctx = ctx2d(bg);
  applyWorld(bctx, layout);
  paintGround(bctx, view);
  paintRiver(bctx);
  paintPath(bctx);
  paintCastleAprons(bctx);
  paintDecor(bctx, view);
  paintForestFloor(bctx, trees);

  // ---- fg (kanopi hutan tengah)
  const fg = makeCanvas(pw, ph);
  const fctx = ctx2d(fg);
  applyWorld(fctx, layout);
  const sprites = PALETTES.map((palette, i) => makeTreeSprite(1000 + i * 37, palette, px));
  const drawTree = (tree: Tree): void => {
    const k = tree.r / TREE_R;
    fctx.save();
    fctx.translate(tree.x, tree.y);
    fctx.rotate(tree.rot);
    fctx.scale(k, k);
    fctx.drawImage(sprites[tree.variant], -TREE_R, -TREE_R, TREE_R * 2, TREE_R * 2);
    fctx.restore();
  };
  const under = trees.filter((t) => t.under).sort((a, b) => a.y - b.y);
  const main = trees.filter((t) => !t.under).sort((a, b) => a.y - b.y);
  for (const tree of under) {
    drawTree(tree);
    fctx.fillStyle = 'rgba(4,12,6,0.4)';
    fctx.beginPath();
    fctx.arc(tree.x, tree.y, tree.r * 1.02, 0, TAU);
    fctx.fill();
  }
  for (const tree of main) drawTree(tree);

  // ---- light
  const light = makeCanvas(pw, ph);
  const lctx = ctx2d(light);
  lctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
  const sun = lctx.createLinearGradient(0, 0, layout.cssW * 0.75, layout.cssH * 0.9);
  sun.addColorStop(0, 'rgba(255,236,182,0.17)');
  sun.addColorStop(0.45, 'rgba(255,236,182,0.03)');
  sun.addColorStop(1, 'rgba(18,28,64,0.16)');
  lctx.fillStyle = sun;
  lctx.fillRect(0, 0, layout.cssW, layout.cssH);
  const diag = Math.hypot(layout.cssW, layout.cssH);
  const vignette = lctx.createRadialGradient(
    layout.cssW / 2,
    layout.cssH / 2,
    diag * 0.28,
    layout.cssW / 2,
    layout.cssH / 2,
    diag * 0.62,
  );
  vignette.addColorStop(0, 'rgba(6,12,8,0)');
  vignette.addColorStop(0.3, 'rgba(6,12,8,0.03)');
  vignette.addColorStop(0.65, 'rgba(6,12,8,0.2)');
  vignette.addColorStop(1, 'rgba(6,12,8,0.52)');
  lctx.fillStyle = vignette;
  lctx.fillRect(0, 0, layout.cssW, layout.cssH);

  return { bg, fg, light };
};
