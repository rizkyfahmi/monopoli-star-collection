import { CASTLE_HALF, CASTLE_XS, CASTLE_Y, WORLD_H, WORLD_W } from './config';
import {
  PATH_W,
  RIVER_W,
  hash2,
  inForest,
  inPathTunnel,
  inRiverCorridor,
  leftEdge,
  mulberry32,
  pathY,
  riverY,
  rightEdge,
  topEdge,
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
  /** Kanopi pohon (digambar di atas monster agar mereka muncul dari bawah daun). */
  fg: HTMLCanvasElement;
  /** Vinyet dan cahaya matahari. */
  light: HTMLCanvasElement;
}

const MAX_PIXELS = 4_300_000;

/** Posisi benteng yang dipakai saat membangun latar (bergantung jumlah pemain). Diisi buildEnvironment. */
let castleXsInUse: readonly number[] = CASTLE_XS;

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
  ctx.arc(0, 0, TREE_R, 0, Math.PI * 2);
  ctx.fill();

  const base = ctx.createRadialGradient(-10, -12, 6, 0, 0, 58);
  base.addColorStop(0, palette.mid);
  base.addColorStop(1, palette.dark);
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.arc(0, 0, 57, 0, Math.PI * 2);
  ctx.fill();

  const clump = (cx: number, cy: number, r: number): void => {
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    g.addColorStop(0, palette.light);
    g.addColorStop(0.55, palette.mid);
    g.addColorStop(1, palette.dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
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
    const offset = rng() * Math.PI * 2;
    for (let i = 0; i < count; i += 1) {
      const a = offset + (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      const d = dist * (0.9 + rng() * 0.2);
      clump(Math.cos(a) * d, Math.sin(a) * d, radius * (0.85 + rng() * 0.3));
    }
  }

  // Tekstur daun.
  for (let i = 0; i < 190; i += 1) {
    const a = rng() * Math.PI * 2;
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
    ctx.ellipse(0, 0, 3.6 + rng() * 2.4, 1.6 + rng() * 1.1, 0, 0, Math.PI * 2);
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
  ctx.arc(0, 0, 57, 0, Math.PI * 2);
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

const isCarved = (x: number, y: number): boolean => inPathTunnel(x, y) || inRiverCorridor(x, y, 22);

/** Hutan dengan margin: kanopi pohon sedikit menjorok ke padang agar tepi hutan tidak tajam. */
const inForestMargin = (x: number, y: number, margin: number): boolean =>
  y < topEdge(x) + margin || x < leftEdge(y) + margin || x > rightEdge(y) - margin;

const generateTrees = (view: ViewRect): Tree[] => {
  const CELL = 62;
  const trees: Tree[] = [];
  const ix0 = Math.floor((view.x0 - 140) / CELL);
  const ix1 = Math.ceil((view.x1 + 140) / CELL);
  const iy0 = Math.floor((view.y0 - 140) / CELL);
  const iy1 = Math.ceil((view.y1 + 140) / CELL);
  for (let ix = ix0; ix <= ix1; ix += 1) {
    for (let iy = iy0; iy <= iy1; iy += 1) {
      const ux = (ix + 0.5 + (hash2(ix, iy, 21) - 0.5) * 0.9) * CELL;
      const uy = (iy + 0.5 + (hash2(ix, iy, 22) - 0.5) * 0.9) * CELL;
      if (inForestMargin(ux, uy, 14) && !isCarved(ux, uy)) {
        trees.push({
          x: ux,
          y: uy,
          r: 30 + hash2(ix, iy, 23) * 20,
          rot: hash2(ix, iy, 24) * Math.PI * 2,
          variant: Math.floor(hash2(ix, iy, 25) * PALETTES.length),
          under: true,
        });
      }
      const mx = (ix + 0.15 + hash2(ix, iy, 11) * 0.7) * CELL;
      const my = (iy + 0.15 + hash2(ix, iy, 12) * 0.7) * CELL;
      if (inForestMargin(mx, my, 30) && !isCarved(mx, my)) {
        trees.push({
          x: mx,
          y: my,
          r: 38 + hash2(ix, iy, 13) * 24,
          rot: hash2(ix, iy, 14) * Math.PI * 2,
          variant: Math.floor(hash2(ix, iy, 15) * PALETTES.length),
          under: false,
        });
      }
    }
  }
  return trees;
};

// ----------------------------------------------------------- ground bits

const forestPath = (view: ViewRect): Path2D => {
  const path = new Path2D();
  const pad = 120;
  const x0 = view.x0 - pad;
  const x1 = view.x1 + pad;
  const y0 = view.y0 - pad;
  const y1 = view.y1 + pad;
  // atas
  path.moveTo(x0, y0);
  path.lineTo(x1, y0);
  for (let x = x1; x >= x0; x -= 10) path.lineTo(x, topEdge(x));
  path.closePath();
  // kiri
  path.moveTo(x0, y0);
  for (let y = y0; y <= y1; y += 10) path.lineTo(leftEdge(y), y);
  path.lineTo(x0, y1);
  path.closePath();
  // kanan
  path.moveTo(x1, y0);
  for (let y = y0; y <= y1; y += 10) path.lineTo(rightEdge(y), y);
  path.lineTo(x1, y1);
  path.closePath();
  return path;
};

const riverLine = (ctx: CanvasRenderingContext2D, view: ViewRect, offset = 0): void => {
  ctx.beginPath();
  for (let x = view.x0 - 40; x <= view.x1 + 40; x += 10) {
    const y = riverY(x) + offset;
    if (x === view.x0 - 40) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
};

const pathLine = (ctx: CanvasRenderingContext2D, view: ViewRect, offset = 0): void => {
  ctx.beginPath();
  for (let x = view.x0 - 40; x <= view.x1 + 40; x += 10) {
    const y = pathY(x) + offset;
    if (x === view.x0 - 40) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
};

const strokeWith = (ctx: CanvasRenderingContext2D, width: number, style: string): void => {
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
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

const paintRiver = (ctx: CanvasRenderingContext2D, view: ViewRect): void => {
  const W = RIVER_W;
  riverLine(ctx, view);
  strokeWith(ctx, W + 54, 'rgba(78,62,38,0.30)');
  riverLine(ctx, view);
  strokeWith(ctx, W + 32, '#6a5a3d');
  riverLine(ctx, view);
  strokeWith(ctx, W + 18, '#4c5f4a');
  riverLine(ctx, view);
  strokeWith(ctx, W + 6, '#4f8f8b');
  riverLine(ctx, view);
  strokeWith(ctx, W - 8, '#2f7886');
  riverLine(ctx, view);
  strokeWith(ctx, W * 0.62, '#22627e');
  riverLine(ctx, view);
  strokeWith(ctx, W * 0.3, '#184c6f');

  // Pantulan langit yang diam.
  const STEP = 34;
  for (let ix = Math.floor(view.x0 / STEP); ix <= Math.ceil(view.x1 / STEP); ix += 1) {
    const r = hash2(ix, 7, 91);
    if (r > 0.75) continue;
    const x = (ix + hash2(ix, 7, 92)) * STEP;
    const off = (hash2(ix, 7, 93) - 0.5) * W * 0.78;
    const len = 18 + hash2(ix, 7, 94) * 44;
    ctx.strokeStyle = r < 0.3 ? 'rgba(220,244,250,0.22)' : 'rgba(150,205,225,0.18)';
    ctx.lineWidth = 1.6 + hash2(ix, 7, 95) * 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, riverY(x) + off);
    ctx.lineTo(x + len, riverY(x + len) + off);
    ctx.stroke();
  }

  // Buih di tepi air.
  ctx.setLineDash([18, 9, 5, 13]);
  for (const side of [-1, 1]) {
    riverLine(ctx, view, side * (W / 2 + 1));
    strokeWith(ctx, 2.2, 'rgba(236,250,248,0.5)');
  }
  ctx.setLineDash([]);

  // Batu tepi sungai, kerikil, dan alang-alang.
  const STONE = 30;
  for (let ix = Math.floor(view.x0 / STONE); ix <= Math.ceil(view.x1 / STONE); ix += 1) {
    for (const side of [-1, 1]) {
      const salt = side > 0 ? 100 : 200;
      const r = hash2(ix, 3, salt);
      if (r > 0.62) continue;
      const x = (ix + hash2(ix, 3, salt + 1)) * STONE;
      const dist = W / 2 + 2 + hash2(ix, 3, salt + 2) * 22;
      const y = riverY(x) + side * dist;
      if (r < 0.28) {
        const rx = 5 + hash2(ix, 3, salt + 3) * 8;
        const ry = rx * (0.6 + hash2(ix, 3, salt + 4) * 0.3);
        ctx.fillStyle = 'rgba(10,20,12,0.32)';
        ctx.beginPath();
        ctx.ellipse(x + 3, y + 4, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        const sg = ctx.createRadialGradient(x - rx * 0.3, y - ry * 0.4, 1, x, y, rx * 1.1);
        sg.addColorStop(0, '#c4c0b6');
        sg.addColorStop(0.6, '#8d897f');
        sg.addColorStop(1, '#5b5851');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, hash2(ix, 3, salt + 5) * 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (r < 0.46) {
        ctx.strokeStyle = r < 0.37 ? '#3f6a2c' : '#587f35';
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        for (let b = 0; b < 6; b += 1) {
          const bx = x + (b - 3) * 2.2;
          ctx.beginPath();
          ctx.moveTo(bx, y + 4);
          ctx.quadraticCurveTo(bx + (b - 2.5) * 2, y - 5, bx + (b - 2.5) * 3.4, y - 11 - (b % 3) * 3);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = '#a39c8d';
        for (let b = 0; b < 4; b += 1) {
          ctx.beginPath();
          ctx.arc(x + hash2(ix, b, salt + 6) * 14 - 7, y + hash2(ix, b, salt + 7) * 8 - 4, 1.6 + hash2(ix, b, salt + 8) * 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Batu besar di tengah sungai dengan riak putih.
  const BIG = 250;
  for (let ix = Math.floor(view.x0 / BIG); ix <= Math.ceil(view.x1 / BIG); ix += 1) {
    if (hash2(ix, 5, 300) > 0.7) continue;
    const x = (ix + hash2(ix, 5, 301)) * BIG;
    const y = riverY(x) + (hash2(ix, 5, 302) - 0.5) * W * 0.4;
    const r = 11 + hash2(ix, 5, 303) * 9;
    ctx.strokeStyle = 'rgba(240,252,252,0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(x, y, r + 8, r * 0.78 + 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(8,24,34,0.4)';
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 5, r, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    const rg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, 1, x, y, r * 1.1);
    rg.addColorStop(0, '#bdb9ac');
    rg.addColorStop(0.55, '#85816f');
    rg.addColorStop(1, '#4f4d42');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.8, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(86,120,52,0.65)';
    ctx.beginPath();
    ctx.ellipse(x + r * 0.2, y + r * 0.2, r * 0.45, r * 0.3, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
};

const paintPath = (ctx: CanvasRenderingContext2D, view: ViewRect): void => {
  pathLine(ctx, view);
  strokeWith(ctx, PATH_W + 26, 'rgba(70,58,34,0.30)');
  pathLine(ctx, view);
  strokeWith(ctx, PATH_W + 6, '#6c5334');
  pathLine(ctx, view);
  strokeWith(ctx, PATH_W - 4, '#8e6f46');
  pathLine(ctx, view);
  strokeWith(ctx, PATH_W * 0.62, '#9d7d52');
  pathLine(ctx, view);
  strokeWith(ctx, PATH_W * 0.28, '#aa8a5c');

  // Bekas roda gerobak.
  for (const off of [-15, 15]) {
    pathLine(ctx, view, off);
    ctx.setLineDash([42, 16, 20, 10]);
    strokeWith(ctx, 3, 'rgba(74,54,30,0.45)');
    ctx.setLineDash([]);
  }

  // Kerikil dan rumput liar di jalan.
  const STEP = 20;
  for (let ix = Math.floor(view.x0 / STEP); ix <= Math.ceil(view.x1 / STEP); ix += 1) {
    for (let k = 0; k < 2; k += 1) {
      const r = hash2(ix, k, 400);
      if (r > 0.7) continue;
      const x = (ix + hash2(ix, k, 401)) * STEP;
      const y = pathY(x) + (hash2(ix, k, 402) - 0.5) * PATH_W * 0.95;
      if (r < 0.4) {
        ctx.fillStyle = r < 0.2 ? '#c2b79c' : '#6a5a40';
        ctx.beginPath();
        ctx.ellipse(x, y, 1.6 + hash2(ix, k, 403) * 2.4, 1.2 + hash2(ix, k, 404) * 1.6, hash2(ix, k, 405) * 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = '#557c30';
        ctx.lineWidth = 1.2;
        for (let b = 0; b < 3; b += 1) {
          ctx.beginPath();
          ctx.moveTo(x + b * 2, y);
          ctx.lineTo(x + b * 2 + (b - 1) * 2, y - 6 - b);
          ctx.stroke();
        }
      }
    }
  }
};

const paintCastleAprons = (ctx: CanvasRenderingContext2D): void => {
  for (const cx of castleXsInUse) {
    const half = CASTLE_HALF + 44;
    ctx.save();
    ctx.translate(cx, CASTLE_Y + 6);
    const g = ctx.createRadialGradient(0, 0, 40, 0, 0, half * 1.25);
    g.addColorStop(0, 'rgba(116,92,58,0.95)');
    g.addColorStop(0.62, 'rgba(110,92,58,0.78)');
    g.addColorStop(1, 'rgba(110,92,58,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, half * 1.25, half * 1.12, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 60; i += 1) {
      const a = hash2(cx, i, 500) * Math.PI * 2;
      const d = (0.45 + hash2(cx, i, 501) * 0.75) * half;
      ctx.fillStyle = hash2(cx, i, 502) < 0.5 ? 'rgba(180,170,150,0.6)' : 'rgba(70,56,36,0.5)';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d * 0.9, 1.4 + hash2(cx, i, 503) * 2.4, 1.1 + hash2(cx, i, 504) * 1.6, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
};

const nearCastle = (x: number, y: number, pad: number): boolean =>
  castleXsInUse.some((cx) => Math.abs(x - cx) < CASTLE_HALF + pad && Math.abs(y - CASTLE_Y) < CASTLE_HALF + pad);

const openGround = (x: number, y: number, pad = 0): boolean =>
  !inForest(x, y) &&
  !inRiverCorridor(x, y, 24 + pad) &&
  Math.abs(y - pathY(x)) > PATH_W / 2 + 6 + pad &&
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
          ctx.arc(fx, fy, 2.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e8a817';
          ctx.beginPath();
          ctx.arc(fx, fy, 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Batu besar.
  const ROCK = 130;
  for (let ix = Math.floor(view.x0 / ROCK); ix <= Math.ceil(view.x1 / ROCK); ix += 1) {
    for (let iy = Math.floor(view.y0 / ROCK); iy <= Math.ceil(view.y1 / ROCK); iy += 1) {
      if (hash2(ix, iy, 700) > 0.3) continue;
      const x = (ix + hash2(ix, iy, 701)) * ROCK;
      const y = (iy + hash2(ix, iy, 702)) * ROCK;
      if (!openGround(x, y, 12)) continue;
      const r = 9 + hash2(ix, iy, 703) * 12;
      ctx.fillStyle = 'rgba(8,18,10,0.34)';
      ctx.beginPath();
      ctx.ellipse(x + r * 0.35, y + r * 0.5, r * 1.1, r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      const rg = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r * 1.15);
      rg.addColorStop(0, '#cfcabd');
      rg.addColorStop(0.5, '#95907f');
      rg.addColorStop(1, '#575449');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.82, hash2(ix, iy, 704) * 3, 0, Math.PI * 2);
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
      ctx.ellipse(x + r * 0.15, y + r * 0.3, r * 0.5, r * 0.28, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Semak.
  const BUSH = 170;
  for (let ix = Math.floor(view.x0 / BUSH); ix <= Math.ceil(view.x1 / BUSH); ix += 1) {
    for (let iy = Math.floor(view.y0 / BUSH); iy <= Math.ceil(view.y1 / BUSH); iy += 1) {
      if (hash2(ix, iy, 800) > 0.42) continue;
      const x = (ix + hash2(ix, iy, 801)) * BUSH;
      const y = (iy + hash2(ix, iy, 802)) * BUSH;
      if (!openGround(x, y, 22)) continue;
      const r = 13 + hash2(ix, iy, 803) * 9;
      ctx.fillStyle = 'rgba(6,18,8,0.34)';
      ctx.beginPath();
      ctx.ellipse(x + 5, y + 7, r * 1.35, r * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      for (let k = 0; k < 6; k += 1) {
        const a = (k / 6) * Math.PI * 2 + hash2(ix, iy, 804);
        const bx = x + Math.cos(a) * r * 0.55;
        const by = y + Math.sin(a) * r * 0.5;
        const br = r * (0.55 + hash2(ix, iy, 810 + k) * 0.2);
        const bg = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.35, 1, bx, by, br);
        bg.addColorStop(0, '#78b04b');
        bg.addColorStop(0.6, '#3f7a2e');
        bg.addColorStop(1, '#244d22');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      if (hash2(ix, iy, 820) < 0.4) {
        ctx.fillStyle = '#d94a4a';
        for (let k = 0; k < 5; k += 1) {
          ctx.beginPath();
          ctx.arc(x + (hash2(ix, iy, 830 + k) - 0.5) * r * 1.4, y + (hash2(ix, iy, 840 + k) - 0.5) * r * 1.1, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
};

const paintForestFloor = (ctx: CanvasRenderingContext2D, view: ViewRect, trees: Tree[]): void => {
  const forest = forestPath(view);
  ctx.fillStyle = 'rgba(14,26,14,0.5)';
  // Blur menghaluskan batas hutan di browser yang mendukung ctx.filter (aman bila diabaikan).
  ctx.filter = 'blur(16px)';
  ctx.fill(forest);
  ctx.filter = 'none';
  ctx.save();
  ctx.lineJoin = 'round';
  const bands: Array<[number, string]> = [
    [150, 'rgba(10,22,12,0.07)'],
    [110, 'rgba(10,22,12,0.08)'],
    [76, 'rgba(10,22,12,0.09)'],
    [48, 'rgba(10,22,12,0.10)'],
    [22, 'rgba(10,22,12,0.10)'],
  ];
  for (const [width, color] of bands) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke(forest);
  }
  ctx.restore();

  // Serasah: pakis, daun gugur, jamur.
  const CELL = 40;
  for (let ix = Math.floor(view.x0 / CELL); ix <= Math.ceil(view.x1 / CELL); ix += 1) {
    for (let iy = Math.floor(view.y0 / CELL); iy <= Math.ceil(view.y1 / CELL); iy += 1) {
      const x = (ix + hash2(ix, iy, 900)) * CELL;
      const y = (iy + hash2(ix, iy, 901)) * CELL;
      if (!inForest(x, y)) continue;
      const r = hash2(ix, iy, 902);
      if (r < 0.28) {
        ctx.strokeStyle = r < 0.14 ? '#2c5a2a' : '#3b6f31';
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        for (let b = 0; b < 7; b += 1) {
          const a = -Math.PI / 2 + (b - 3) * 0.42;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8 - 3, x + Math.cos(a) * 15, y + Math.sin(a) * 15);
          ctx.stroke();
        }
      } else if (r < 0.5) {
        ctx.fillStyle = r < 0.4 ? '#6b4a22' : '#8a6a2c';
        ctx.beginPath();
        ctx.ellipse(x, y, 3, 1.6, hash2(ix, iy, 903) * 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (r > 0.97) {
        ctx.fillStyle = '#e9e1cd';
        ctx.fillRect(x - 0.8, y, 1.6, 4);
        ctx.fillStyle = '#c4452e';
        ctx.beginPath();
        ctx.ellipse(x, y, 4.4, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff4de';
        ctx.fillRect(x - 1.5, y - 1, 1.2, 1.2);
      }
    }
  }

  // Bayangan pohon jatuh ke tanah di tepi hutan.
  for (const tree of trees) {
    if (tree.under) continue;
    const sg = ctx.createRadialGradient(tree.x + 10, tree.y + 15, tree.r * 0.2, tree.x + 10, tree.y + 15, tree.r * 1.15);
    sg.addColorStop(0, 'rgba(4,12,6,0.42)');
    sg.addColorStop(1, 'rgba(4,12,6,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(tree.x + 10, tree.y + 15, tree.r * 1.15, 0, Math.PI * 2);
    ctx.fill();
  }
};

const paintTunnelShade = (ctx: CanvasRenderingContext2D, view: ViewRect): void => {
  // Mulut lorong hutan: gelap makin ke dalam.
  for (const side of [-1, 1]) {
    const edgeX = side < 0 ? leftEdge(pathY(view.x0)) : rightEdge(pathY(view.x1));
    const farX = side < 0 ? view.x0 : view.x1;
    const g = ctx.createLinearGradient(edgeX + side * -10, 0, farX, 0);
    g.addColorStop(0, 'rgba(5,10,6,0)');
    g.addColorStop(0.6, 'rgba(5,10,6,0.5)');
    g.addColorStop(1, 'rgba(5,10,6,0.78)');
    ctx.fillStyle = g;
    const y = side < 0 ? pathY(view.x0 + 100) : pathY(view.x1 - 100);
    ctx.fillRect(Math.min(edgeX, farX) - 40, y - 90, Math.abs(edgeX - farX) + 80, 180);
  }
};

// ----------------------------------------------------------------- build

export const buildEnvironment = (layout: Layout, castleXs: readonly number[] = CASTLE_XS): Environment => {
  castleXsInUse = castleXs;
  const { view } = layout;
  const px = layout.scale * layout.dpr;
  const pw = layout.cssW * layout.dpr;
  const ph = layout.cssH * layout.dpr;

  const trees = generateTrees(view);

  // ---- bg
  const bg = makeCanvas(pw, ph);
  const bctx = ctx2d(bg);
  applyWorld(bctx, layout);
  paintGround(bctx, view);
  paintRiver(bctx, view);
  paintPath(bctx, view);
  paintCastleAprons(bctx);
  paintDecor(bctx, view);
  paintForestFloor(bctx, view, trees);
  paintTunnelShade(bctx, view);

  // ---- fg (kanopi)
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
    fctx.arc(tree.x, tree.y, tree.r * 1.02, 0, Math.PI * 2);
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
  const vignette = lctx.createRadialGradient(layout.cssW / 2, layout.cssH / 2, diag * 0.28, layout.cssW / 2, layout.cssH / 2, diag * 0.62);
  vignette.addColorStop(0, 'rgba(6,12,8,0)');
  vignette.addColorStop(0.3, 'rgba(6,12,8,0.03)');
  vignette.addColorStop(0.65, 'rgba(6,12,8,0.2)');
  vignette.addColorStop(1, 'rgba(6,12,8,0.52)');
  lctx.fillStyle = vignette;
  lctx.fillRect(0, 0, layout.cssW, layout.cssH);

  return { bg, fg, light };
};



