import type { GameState, Hazard, Monster, Obstacle, Particle, Player } from './types';
import { MONSTER_REACH, PIXELS_PER_METER, PLAYER_RADIUS, TRACK_BOTTOM, TRACK_TOP, WORLD_H } from './config';
import { drawStickman } from './drawStickman';
import type { SafeInsets } from './viewport';

const TAU = Math.PI * 2;

export interface FrameOptions {
  width: number;
  height: number;
  time: number;
  insets: SafeInsets;
  reducedMotion: boolean;
}

/** Skala dunia -> layar dan lebar dunia yang terlihat (dipakai engine untuk membuat peta). */
export const viewMetrics = (
  width: number,
  height: number,
  insets: SafeInsets,
): { scale: number; viewW: number; offsetX: number; offsetY: number } => {
  const availW = Math.max(120, width - insets.left - insets.right);
  const availH = Math.max(120, height - insets.top - insets.bottom);
  const scale = availH / WORLD_H;
  return { scale, viewW: availW / scale, offsetX: insets.left, offsetY: insets.top };
};

/* ------------------------------------------------------------------ */
/* Alat bantu                                                          */
/* ------------------------------------------------------------------ */

const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const hash = (seed: number): number => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Mengalikan kecerahan warna #rrggbb. */
const shade = (hex: string, f: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number): number => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
};

const makeCanvas = (w: number, h: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return canvas;
};

/** Bayangan lembut berlapis (pura-pura blur) di bawah kotak membulat. */
const softShadow = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number, alpha: number): void => {
  for (let i = 3; i >= 1; i -= 1) {
    ctx.fillStyle = `rgba(8,5,2,${(alpha * (4 - i)) / 6})`;
    ctx.beginPath();
    ctx.roundRect(x + 3 - i, y + 5 - i, w + i * 2, h + i * 2, radius + i);
    ctx.fill();
  }
};

/* ------------------------------------------------------------------ */
/* Tekstur yang digambar sekali (resolusi mengikuti layar)             */
/* ------------------------------------------------------------------ */

const TILE_W = 512;
const CROWN_D = 130;
const CROWN_VARIANTS = 4;

const buildGround = (q: number): HTMLCanvasElement => {
  const canvas = makeCanvas(TILE_W * q, WORLD_H * q);
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.scale(q, q);
  const rnd = mulberry32(20240611);
  const wrap = (x: number, r: number, fn: (px: number) => void): void => {
    fn(x);
    if (x - r < 0) fn(x + TILE_W);
    if (x + r > TILE_W) fn(x - TILE_W);
  };
  const edge = (x: number, phase: number): number =>
    Math.sin((TAU * 3 * x) / TILE_W + phase) +
    0.6 * Math.sin((TAU * 7 * x) / TILE_W + phase * 1.7) +
    0.35 * Math.sin((TAU * 13 * x) / TILE_W + phase * 2.3);

  // Lantai hutan di atas dan bawah jalur.
  const floor = g.createLinearGradient(0, 0, 0, WORLD_H);
  floor.addColorStop(0, '#0f1a0a');
  floor.addColorStop(TRACK_TOP / WORLD_H, '#2a4219');
  floor.addColorStop(TRACK_BOTTOM / WORLD_H, '#2a4219');
  floor.addColorStop(1, '#0f1a0a');
  g.fillStyle = floor;
  g.fillRect(0, 0, TILE_W, WORLD_H);

  for (let i = 0; i < 420; i += 1) {
    const top = rnd() < 0.5;
    const x = rnd() * TILE_W;
    const y = top ? rnd() * (TRACK_TOP + 4) : TRACK_BOTTOM - 4 + rnd() * (WORLD_H - TRACK_BOTTOM + 4);
    const r = 1.2 + rnd() * 4.2;
    const roll = rnd();
    g.fillStyle = roll < 0.45 ? 'rgba(70,104,34,0.5)' : roll < 0.75 ? 'rgba(96,74,32,0.5)' : 'rgba(140,96,36,0.42)';
    const rot = rnd() * TAU;
    wrap(x, r * 2, (px) => {
      g.beginPath();
      g.ellipse(px, y, r * 1.6, r, rot, 0, TAU);
      g.fill();
    });
  }
  // Pakis dan semak kecil.
  for (let i = 0; i < 36; i += 1) {
    const top = i % 2 === 0;
    const x = rnd() * TILE_W;
    const y = top ? 4 + rnd() * (TRACK_TOP - 10) : TRACK_BOTTOM + 6 + rnd() * (WORLD_H - TRACK_BOTTOM - 10);
    wrap(x, 14, (px) => {
      g.lineCap = 'round';
      for (let f = 0; f < 7; f += 1) {
        const a = (f / 7) * TAU + rnd() * 0.3;
        const len = 7 + rnd() * 6;
        g.strokeStyle = f % 2 ? '#3d7a26' : '#2e5f1c';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(px, y);
        g.quadraticCurveTo(px + Math.cos(a) * len * 0.6, y + Math.sin(a) * len * 0.6 - 1.5, px + Math.cos(a) * len, y + Math.sin(a) * len);
        g.stroke();
      }
    });
  }

  // Jalur tanah dengan tepi tak beraturan.
  g.beginPath();
  g.moveTo(0, TRACK_TOP + edge(0, 0.4) * 1.6);
  for (let x = 0; x <= TILE_W; x += 4) g.lineTo(x, TRACK_TOP + edge(x, 0.4) * 1.6);
  for (let x = TILE_W; x >= 0; x -= 4) g.lineTo(x, TRACK_BOTTOM + edge(x, 2.1) * 1.6);
  g.closePath();
  const dirt = g.createLinearGradient(0, TRACK_TOP, 0, TRACK_BOTTOM);
  dirt.addColorStop(0, '#54391f');
  dirt.addColorStop(0.1, '#6f512d');
  dirt.addColorStop(0.5, '#8c6b41');
  dirt.addColorStop(0.9, '#6f512d');
  dirt.addColorStop(1, '#54391f');
  g.fillStyle = dirt;
  g.fill();

  g.save();
  g.clip();
  // Bercak tanah terang/gelap yang lembut.
  for (let i = 0; i < 56; i += 1) {
    const x = rnd() * TILE_W;
    const y = TRACK_TOP + rnd() * (TRACK_BOTTOM - TRACK_TOP);
    const r = 16 + rnd() * 46;
    const light = rnd() < 0.5;
    wrap(x, r, (px) => {
      const blob = g.createRadialGradient(px, y, 0, px, y, r);
      blob.addColorStop(0, light ? 'rgba(176,140,88,0.2)' : 'rgba(40,26,12,0.24)');
      blob.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = blob;
      g.fillRect(px - r, y - r, r * 2, r * 2);
    });
  }
  // Bekas roda gerobak yang melengkung pelan.
  for (const [row, phase, k] of [[0.34, 0.6, 1], [0.66, 2.4, 2]] as const) {
    const base = TRACK_TOP + (TRACK_BOTTOM - TRACK_TOP) * row;
    const path = (dy: number): void => {
      g.beginPath();
      for (let x = 0; x <= TILE_W; x += 4) {
        const y = base + dy + Math.sin((TAU * k * x) / TILE_W + phase) * 6 + Math.sin((TAU * 5 * x) / TILE_W) * 0.8;
        if (x === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
    };
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(30,18,8,0.3)';
    g.lineWidth = 7;
    path(0);
    g.stroke();
    g.strokeStyle = 'rgba(214,176,120,0.16)';
    g.lineWidth = 1.4;
    path(-3.6);
    g.stroke();
    path(3.8);
    g.stroke();
  }
  // Butiran halus.
  for (let i = 0; i < 2600; i += 1) {
    const x = rnd() * TILE_W;
    const y = TRACK_TOP + rnd() * (TRACK_BOTTOM - TRACK_TOP);
    const roll = rnd();
    g.fillStyle = roll < 0.4 ? 'rgba(30,20,9,0.38)' : roll < 0.8 ? 'rgba(200,164,110,0.3)' : 'rgba(120,150,70,0.28)';
    const r = 0.35 + rnd() * 0.9;
    g.fillRect(x, y, r, r);
  }
  // Kerikil dengan sorot dan bayangan.
  for (let i = 0; i < 64; i += 1) {
    const x = rnd() * TILE_W;
    const y = TRACK_TOP + 4 + rnd() * (TRACK_BOTTOM - TRACK_TOP - 8);
    const rx = 1.2 + rnd() * 3.6;
    const ry = rx * (0.6 + rnd() * 0.35);
    const rot = rnd() * TAU;
    const tone = 0.7 + rnd() * 0.5;
    wrap(x, rx + 2, (px) => {
      g.fillStyle = 'rgba(20,12,5,0.4)';
      g.beginPath();
      g.ellipse(px + 1, y + 1.4, rx, ry, rot, 0, TAU);
      g.fill();
      const stone = g.createRadialGradient(px - rx * 0.3, y - ry * 0.3, 0.2, px, y, rx * 1.1);
      stone.addColorStop(0, shade('#c9bfae', tone));
      stone.addColorStop(1, shade('#6f665a', tone));
      g.fillStyle = stone;
      g.beginPath();
      g.ellipse(px, y, rx, ry, rot, 0, TAU);
      g.fill();
    });
  }
  g.restore();

  // Rumput di tepi jalur.
  for (const [edgeY, dir, phase] of [[TRACK_TOP, -1, 0.4], [TRACK_BOTTOM, 1, 2.1]] as const) {
    g.lineCap = 'round';
    for (let x = 0; x < TILE_W; x += 1.7) {
      const y = edgeY + edge(x, phase) * 1.6;
      const len = 3 + rnd() * 8;
      const lean = (rnd() - 0.5) * 2.4;
      g.strokeStyle = shade(rnd() < 0.5 ? '#3f7d26' : '#5f9b30', 0.7 + rnd() * 0.5);
      g.lineWidth = 0.7 + rnd() * 0.6;
      g.beginPath();
      g.moveTo(x, y - dir * 1.5);
      g.lineTo(x + lean, y + dir * len);
      g.stroke();
    }
    // Bayangan tajuk pohon jatuh ke jalur.
    const dark = g.createLinearGradient(0, edgeY, 0, edgeY - dir * -34);
    dark.addColorStop(0, 'rgba(8,14,4,0.5)');
    dark.addColorStop(1, 'rgba(8,14,4,0)');
    g.fillStyle = dark;
    g.fillRect(0, dir < 0 ? edgeY : edgeY - 34, TILE_W, 34);
  }
  return canvas;
};

const buildCrown = (variant: number, q: number): HTMLCanvasElement => {
  const canvas = makeCanvas(CROWN_D * q, CROWN_D * q);
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.scale(q, q);
  g.translate(CROWN_D / 2, CROWN_D / 2);
  const rnd = mulberry32(900 + variant * 31);
  const palettes = [
    ['#0e2209', '#1b3d10', '#2e6a1b', '#53953a'],
    ['#0d2813', '#194a21', '#2b7336', '#58a755'],
    ['#182809', '#30511a', '#5a8c22', '#92c040'],
    ['#1d2409', '#3e4d14', '#6b7e1c', '#a6b538'],
  ];
  const palette = palettes[variant % palettes.length];
  g.fillStyle = 'rgba(0,0,0,0.38)';
  g.beginPath();
  g.arc(4, 6, CROWN_D * 0.4, 0, TAU);
  g.fill();
  for (let layer = 0; layer < 4; layer += 1) {
    const count = 28 - layer * 3;
    const spread = CROWN_D * 0.36 - layer * CROWN_D * 0.045;
    for (let i = 0; i < count; i += 1) {
      const a = rnd() * TAU;
      const d = Math.sqrt(rnd()) * spread;
      const r = 11 + rnd() * (12 - layer * 1.6);
      const x = Math.cos(a) * d - layer * 2.4;
      const y = Math.sin(a) * d - layer * 2.4;
      const grad = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.08, x, y, r);
      grad.addColorStop(0, palette[Math.min(3, layer + 1)]);
      grad.addColorStop(1, palette[layer]);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  }
  for (let i = 0; i < 200; i += 1) {
    const a = rnd() * TAU;
    const d = Math.sqrt(rnd()) * CROWN_D * 0.38;
    g.fillStyle = rnd() < 0.5 ? 'rgba(190,230,110,0.34)' : 'rgba(8,24,6,0.34)';
    g.beginPath();
    g.ellipse(Math.cos(a) * d - 3, Math.sin(a) * d - 3, 1.2 + rnd() * 2, 0.7 + rnd() * 1.2, rnd() * TAU, 0, TAU);
    g.fill();
  }
  return canvas;
};

/** Pola bintik kasar untuk tekstur kulit raksasa. */
const buildSkin = (): HTMLCanvasElement => {
  const canvas = makeCanvas(96, 96);
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  const rnd = mulberry32(77);
  for (let i = 0; i < 520; i += 1) {
    const dark = rnd() < 0.55;
    g.fillStyle = dark ? 'rgba(14,30,10,0.5)' : 'rgba(170,205,130,0.34)';
    g.beginPath();
    g.ellipse(rnd() * 96, rnd() * 96, 0.5 + rnd() * 1.7, 0.4 + rnd() * 1.1, rnd() * TAU, 0, TAU);
    g.fill();
  }
  g.strokeStyle = 'rgba(16,34,12,0.4)';
  g.lineWidth = 0.7;
  for (let i = 0; i < 26; i += 1) {
    const x = rnd() * 96;
    const y = rnd() * 96;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + (rnd() - 0.5) * 14, y + (rnd() - 0.5) * 14, x + (rnd() - 0.5) * 18, y + (rnd() - 0.5) * 18);
    g.stroke();
  }
  return canvas;
};

/** Gambar yang dilukis sekali lalu ditempel berkali-kali (jauh lebih ringan daripada menggambar ulang tiap frame). */
interface Sprite {
  canvas: HTMLCanvasElement;
  x0: number;
  y0: number;
  w: number;
  h: number;
}

const makeSprite = (x0: number, y0: number, w: number, h: number, q: number, paint: (g: CanvasRenderingContext2D) => void): Sprite => {
  const canvas = makeCanvas(w * q, h * q);
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.scale(q, q);
  g.translate(-x0, -y0);
  paint(g);
  return { canvas, x0, y0, w, h };
};

const blit = (ctx: CanvasRenderingContext2D, s: Sprite, x = 0, y = 0): void => {
  ctx.drawImage(s.canvas, x + s.x0, y + s.y0, s.w, s.h);
};

const radialSprite = (size: number, color: string, q: number): Sprite =>
  makeSprite(-size, -size, size * 2, size * 2, q, (g) => {
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, size);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(-size, -size, size * 2, size * 2);
  });

interface MonsterSprites {
  body: Sprite;
  headClosed: Sprite;
  headOpen: Sprite;
  foot: Sprite;
  hand: Sprite;
}

interface Assets {
  quality: number;
  ground: HTMLCanvasElement;
  crowns: HTMLCanvasElement[];
  blob: Sprite;
  dust: Sprite;
  shaft: Sprite;
  playerShadow: Sprite;
  giantShadow: Sprite;
  monster: MonsterSprites;
}

interface CanopyLayer {
  parallax: number;
  cell: number;
  yRange: [number, number];
  scale: [number, number];
  seed: number;
  alpha: number;
}

const MID_CANOPY: CanopyLayer = { parallax: 1.12, cell: 74, yRange: [-6, 8], scale: [0.5, 0.7], seed: 11, alpha: 1 };
const FAR_CANOPY: CanopyLayer = { parallax: 1.38, cell: 118, yRange: [-52, -30], scale: [0.85, 1.15], seed: 47, alpha: 0.96 };

/* ------------------------------------------------------------------ */
/* Renderer                                                            */
/* ------------------------------------------------------------------ */

/** Menggambar Lari Maut ke canvas 2D. Tidak mengubah state permainan. */
export class RunRenderer {
  private assets: Assets | null = null;
  /** Sprite rintangan dan jebakan, dibuat sekali per ukuran (batasnya dijaga agar memori tidak membengkak). */
  private sprites = new Map<string, Sprite>();
  private overlay: { key: string; canvas: HTMLCanvasElement } | null = null;

  private getAssets(scale: number, dpr: number): Assets {
    // Tekstur dibuat sesuai kerapatan piksel layar (dibulatkan 0,5), dibatasi 2,5x agar ringan.
    const quality = Math.min(2.5, Math.max(1, Math.round(scale * dpr * 2) / 2));
    if (!this.assets || this.assets.quality !== quality) {
      const crownQ = Math.min(2, quality);
      this.sprites.clear();
      const skin = buildSkin();
      this.assets = {
        quality,
        ground: buildGround(quality),
        crowns: Array.from({ length: CROWN_VARIANTS }, (_, i) => buildCrown(i, crownQ)),
        blob: radialSprite(40, 'rgba(255,236,170,0.55)', 1),
        dust: radialSprite(44, 'rgba(190,156,104,0.9)', 1),
        shaft: makeSprite(0, 0, 150, 380, 1, (g) => {
          const grad = g.createLinearGradient(0, 0, 0, 380);
          grad.addColorStop(0, 'rgba(255,232,160,0.5)');
          grad.addColorStop(1, 'rgba(255,232,160,0)');
          g.fillStyle = grad;
          g.beginPath();
          g.moveTo(130, 0);
          g.lineTo(150, 0);
          g.lineTo(20, 380);
          g.lineTo(0, 380);
          g.closePath();
          g.fill();
        }),
        playerShadow: makeSprite(-26, -20, 52, 40, Math.min(2, quality), (g) => {
          const grad = g.createRadialGradient(1.5, 5, 1, 1.5, 5, 21);
          grad.addColorStop(0, 'rgba(10,6,2,0.5)');
          grad.addColorStop(1, 'rgba(10,6,2,0)');
          g.fillStyle = grad;
          g.beginPath();
          g.ellipse(1.5, 5, 21, 15, 0, 0, TAU);
          g.fill();
        }),
        giantShadow: makeSprite(-170, -170, 400, 400, 0.5, (g) => {
          const grad = g.createRadialGradient(30, 14, 10, 30, 14, 190);
          grad.addColorStop(0, 'rgba(4,6,2,0.55)');
          grad.addColorStop(0.6, 'rgba(4,6,2,0.28)');
          grad.addColorStop(1, 'rgba(4,6,2,0)');
          g.fillStyle = grad;
          g.fillRect(-170, -170, 400, 400);
        }),
        monster: buildMonsterSprites(quality, skin),
      };
    }
    return this.assets;
  }

  /** Mengambil (atau membuat) sprite rintangan/jebakan untuk ukuran dan varian yang sama. */
  private cachedSprite(key: string, w: number, h: number, pad: number, paint: (g: CanvasRenderingContext2D) => void): Sprite {
    const hit = this.sprites.get(key);
    if (hit) {
      this.sprites.delete(key);
      this.sprites.set(key, hit);
      return hit;
    }
    const q = this.assets ? this.assets.quality : 1;
    const sprite = makeSprite(-w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2, q, paint);
    this.sprites.set(key, sprite);
    if (this.sprites.size > 260) {
      const oldest = this.sprites.keys().next().value;
      if (oldest !== undefined) this.sprites.delete(oldest);
    }
    return sprite;
  }

  /** Vinyet, semburat merah di kiri, dan warna hangat: digambar sekali dalam resolusi rendah lalu ditarik. */
  private getOverlay(width: number, height: number, offsetX: number, scale: number): HTMLCanvasElement {
    const key = `${width}x${height}|${offsetX}|${scale.toFixed(3)}`;
    if (this.overlay && this.overlay.key === key) return this.overlay.canvas;
    const k = 0.25;
    const canvas = makeCanvas(width * k, height * k);
    const g = canvas.getContext('2d') as CanvasRenderingContext2D;
    g.scale(k, k);
    const vignette = g.createRadialGradient(width / 2, height / 2, height * 0.45, width / 2, height / 2, Math.max(width, height) * 0.78);
    vignette.addColorStop(0, 'rgba(6,10,3,0)');
    vignette.addColorStop(1, 'rgba(6,10,3,0.5)');
    g.fillStyle = vignette;
    g.fillRect(0, 0, width, height);
    const alert = g.createLinearGradient(offsetX, 0, offsetX + 190 * scale, 0);
    alert.addColorStop(0, 'rgba(110,18,14,0.5)');
    alert.addColorStop(1, 'rgba(110,18,14,0)');
    g.fillStyle = alert;
    g.fillRect(offsetX, 0, 190 * scale, height);
    g.fillStyle = 'rgba(255,196,120,0.045)';
    g.fillRect(0, 0, width, height);
    this.overlay = { key, canvas };
    return canvas;
  }

  draw(ctx: CanvasRenderingContext2D, state: GameState, options: FrameOptions): void {
    const { width, height, insets, time, reducedMotion } = options;
    const { scale, viewW, offsetX, offsetY } = viewMetrics(width, height, insets);
    const shake = reducedMotion ? 0 : state.shake;
    const dpr = ctx.getTransform().a || 1;
    const assets = this.getAssets(scale, dpr);

    ctx.fillStyle = '#0a0f07';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(offsetX + (Math.random() - 0.5) * shake, offsetY + (Math.random() - 0.5) * shake);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, viewW, WORLD_H);
    ctx.clip();
    const cam = state.cameraX;
    ctx.translate(-cam, 0);

    const left = cam - 120;
    const right = cam + viewW + 120;
    this.drawGround(ctx, assets, left, right);
    this.drawDistanceMarks(ctx, left, right);
    this.drawDappledLight(ctx, assets, cam, viewW, time);
    this.drawCanopy(ctx, assets, cam, viewW, MID_CANOPY);
    this.drawGiantShadow(ctx, assets, state.monster);
    for (const hazard of state.hazards) if (hazard.x + hazard.w > left && hazard.x - hazard.w < right) this.drawHazard(ctx, assets, hazard);
    for (const player of state.players) if (!player.alive) this.drawPlayer(ctx, assets, player);
    for (const obstacle of state.obstacles) if (obstacle.x + obstacle.w > left && obstacle.x - obstacle.w < right) this.drawObstacle(ctx, obstacle);
    for (const player of state.players) if (player.alive) this.drawPlayer(ctx, assets, player);
    this.drawParticles(ctx, state.particles);
    this.drawMonster(ctx, assets, state.monster, time);
    this.drawCanopy(ctx, assets, cam, viewW, FAR_CANOPY);
    this.drawLightShafts(ctx, assets, cam, viewW, time);
    this.drawLeaves(ctx, cam, viewW, time);
    ctx.restore();

    ctx.drawImage(this.getOverlay(width, height, offsetX, scale), 0, 0, width, height);

    if (state.phase === 'FINISHED') {
      ctx.fillStyle = 'rgba(6,6,10,0.4)';
      ctx.fillRect(0, 0, width, height);
    }
  }

  /* ---------- latar ---------- */

  private drawGround(ctx: CanvasRenderingContext2D, assets: Assets, left: number, right: number): void {
    const start = Math.floor(left / TILE_W) * TILE_W;
    for (let x = start; x < right; x += TILE_W) {
      // +0,6 px tumpang tindih agar tidak ada garis tipis di sambungan ubin.
      ctx.drawImage(assets.ground, x, 0, TILE_W + 0.6, WORLD_H);
    }
  }

  /** Garis kapur dan tulisan jarak tiap 10 m ("10 m" adalah ujung area start tempat gerbang pertama berdiri). */
  private drawDistanceMarks(ctx: CanvasRenderingContext2D, left: number, right: number): void {
    const mark = 10 * PIXELS_PER_METER;
    for (let x = Math.ceil(left / mark) * mark; x < right; x += mark) {
      if (x < mark) continue;
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#f2e8cf';
      for (let y = TRACK_TOP + 3; y < TRACK_BOTTOM - 3; y += 11) {
        const len = 7 + hash(x + y) * 3;
        ctx.fillRect(x - 1.8 + (hash(y + x * 0.1) - 0.5) * 1.2, y, 3.6, len);
      }
      ctx.globalAlpha = 0.62;
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(30,18,8,0.55)';
      const label = `${Math.round(x / PIXELS_PER_METER)} m`;
      ctx.strokeText(label, x + 9, TRACK_TOP + 19);
      ctx.fillText(label, x + 9, TRACK_TOP + 19);
      ctx.restore();
    }
  }

  private drawDappledLight(ctx: CanvasRenderingContext2D, assets: Assets, cam: number, viewW: number, time: number): void {
    const f = 1.12;
    ctx.save();
    ctx.translate((1 - f) * cam, 0);
    const cell = 110;
    const i0 = Math.floor((f * cam - 60) / cell);
    const i1 = Math.ceil((f * cam + viewW + 60) / cell);
    for (let i = i0; i <= i1; i += 1) {
      for (let k = 0; k < 2; k += 1) {
        const s = i * 7.3 + k * 3.1;
        const x = i * cell + hash(s) * cell;
        const y = TRACK_TOP + 10 + hash(s + 1.7) * (TRACK_BOTTOM - TRACK_TOP - 20);
        const rx = 16 + hash(s + 2.9) * 30;
        const ry = rx * (0.45 + hash(s + 4.1) * 0.35);
        ctx.globalAlpha = 0.2 + 0.2 * (0.5 + 0.5 * Math.sin(time * 0.8 + hash(s + 5.3) * 6));
        ctx.drawImage(assets.blob.canvas, x - rx, y - ry, rx * 2, ry * 2);
      }
    }
    ctx.restore();
  }

  private drawCanopy(ctx: CanvasRenderingContext2D, assets: Assets, cam: number, viewW: number, layer: CanopyLayer): void {
    const f = layer.parallax;
    ctx.save();
    ctx.translate((1 - f) * cam, 0);
    ctx.globalAlpha = layer.alpha;
    const i0 = Math.floor((f * cam - 150) / layer.cell);
    const i1 = Math.ceil((f * cam + viewW + 150) / layer.cell);
    for (let i = i0; i <= i1; i += 1) {
      for (let side = 0; side < 2; side += 1) {
        const s = i * 13.7 + side * 91.3 + layer.seed;
        const x = i * layer.cell + hash(s) * layer.cell;
        const sc = lerp(layer.scale[0], layer.scale[1], hash(s + 1.3));
        const d = CROWN_D * sc;
        const off = lerp(layer.yRange[0], layer.yRange[1], hash(s + 2.7));
        const y = side === 0 ? off : WORLD_H - off;
        const sprite = assets.crowns[Math.floor(hash(s + 3.9) * CROWN_VARIANTS) % CROWN_VARIANTS];
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(hash(s + 5.1) * TAU);
        ctx.drawImage(sprite, -d / 2, -d / 2, d, d);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawLightShafts(ctx: CanvasRenderingContext2D, assets: Assets, cam: number, viewW: number, time: number): void {
    ctx.save();
    for (let k = 0; k < 3; k += 1) {
      const x = cam + viewW * (0.28 + k * 0.27) + Math.sin(time * 0.12 + k * 2) * 26;
      ctx.globalAlpha = 0.16 + 0.05 * Math.sin(time * 0.5 + k);
      ctx.drawImage(assets.shaft.canvas, x - 20, -10, 150 + k * 20, WORLD_H + 20);
    }
    ctx.restore();
  }

  private drawLeaves(ctx: CanvasRenderingContext2D, cam: number, viewW: number, time: number): void {
    const span = viewW + 80;
    for (let i = 0; i < 14; i += 1) {
      const speed = 12 + hash(i * 3.3) * 22;
      const f = 1.3 + hash(i * 1.9) * 0.4;
      const base = (hash(i * 7.1) * span + time * speed) % span;
      const x = cam * (1 - f) + (cam * f - 40 + base);
      const y = 20 + hash(i * 5.7) * (WORLD_H - 40) + Math.sin(time * 1.3 + i) * 12;
      const size = 2.2 + hash(i * 2.3) * 2.6;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(time * (0.6 + hash(i) * 1.2) + i);
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = hash(i * 4.4) < 0.5 ? '#8fb83a' : '#c3a23a';
      ctx.beginPath();
      ctx.ellipse(0, 0, size, size * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ---------- rintangan ---------- */

  private drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle): void {
    const rw = Math.max(2, Math.round(o.w / 2) * 2);
    const rh = Math.max(2, Math.round(o.h / 2) * 2);
    const variant = Math.floor(o.seed * 6) % 6;
    const pad = 10;
    const sprite = this.cachedSprite(`${o.kind}|${rw}|${rh}|${variant}`, rw, rh, pad, (g) => {
      const proto: Obstacle = { id: 0, kind: o.kind, x: 0, y: 0, w: rw, h: rh, seed: (variant + 0.5) / 6 };
      if (o.kind === 'crate') this.drawCrate(g, proto);
      else if (o.kind === 'rock') this.drawRock(g, proto);
      else this.drawLog(g, proto);
    });
    const sx = o.w / rw;
    const sy = o.h / rh;
    ctx.drawImage(sprite.canvas, o.x + sprite.x0 * sx, o.y + sprite.y0 * sy, sprite.w * sx, sprite.h * sy);
  }

  private drawCrate(ctx: CanvasRenderingContext2D, o: Obstacle): void {
    const x = o.x - o.w / 2;
    const y = o.y - o.h / 2;
    const { w, h } = o;
    const tone = 0.88 + o.seed * 0.28;
    softShadow(ctx, x, y, w, h, 3, 0.5);
    const base = ctx.createLinearGradient(x, y, x + w, y + h);
    base.addColorStop(0, shade('#c99353', tone));
    base.addColorStop(1, shade('#8d5c2a', tone));
    ctx.fillStyle = base;
    ctx.fillRect(x, y, w, h);
    // Papan dan serat kayu.
    const planks = Math.max(2, Math.round(w / 11));
    for (let i = 0; i < planks; i += 1) {
      const px = x + (i * w) / planks;
      const pw = w / planks;
      ctx.fillStyle = i % 2 ? 'rgba(255,225,160,0.07)' : 'rgba(40,20,6,0.09)';
      ctx.fillRect(px, y, pw, h);
      ctx.strokeStyle = 'rgba(50,28,10,0.42)';
      ctx.lineWidth = 0.9;
      for (let k = 0; k < 3; k += 1) {
        const gx = px + pw * (0.25 + 0.25 * k) + (hash(o.seed * 40 + i * 5 + k) - 0.5) * 2;
        ctx.beginPath();
        ctx.moveTo(gx, y + 3);
        ctx.bezierCurveTo(gx + 1.5, y + h * 0.35, gx - 1.5, y + h * 0.65, gx, y + h - 3);
        ctx.stroke();
      }
      if (i > 0) {
        ctx.strokeStyle = 'rgba(32,16,4,0.6)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px, y + h);
        ctx.stroke();
      }
    }
    // Rangka dan palang silang.
    ctx.strokeStyle = shade('#5b3817', tone);
    ctx.lineWidth = 3.4;
    ctx.strokeRect(x + 1.7, y + 1.7, w - 3.4, h - 3.4);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 2, y + 2);
    ctx.lineTo(x + w - 2, y + h - 2);
    ctx.moveTo(x + w - 2, y + 2);
    ctx.lineTo(x + 2, y + h - 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,224,160,0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 3.4, y + 1.2);
    ctx.lineTo(x + w - 1.2, y + 1.2);
    ctx.moveTo(x + 1.2, y + 3.4);
    ctx.lineTo(x + 1.2, y + h - 1.2);
    ctx.stroke();
    // Paku.
    for (const [nx, ny] of [[5, 5], [w - 5, 5], [5, h - 5], [w - 5, h - 5]] as const) {
      ctx.fillStyle = '#1f1a15';
      ctx.beginPath();
      ctx.arc(x + nx + 0.4, y + ny + 0.5, 1.7, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(x + nx, y + ny, 1.3, 0, TAU);
      ctx.fill();
    }
  }

  private drawRock(ctx: CanvasRenderingContext2D, o: Obstacle): void {
    const n = 10;
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * TAU + (hash(o.seed * 31 + i) - 0.5) * 0.35;
      const k = 0.84 + hash(o.seed * 17 + i * 1.3) * 0.2;
      pts.push([o.x + Math.cos(a) * (o.w / 2) * k, o.y + Math.sin(a) * (o.h / 2) * k]);
    }
    const trace = (): void => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < n; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
    };
    ctx.fillStyle = 'rgba(8,5,2,0.36)';
    ctx.save();
    ctx.translate(4, 6);
    trace();
    ctx.fill();
    ctx.restore();
    const grad = ctx.createRadialGradient(o.x - o.w * 0.22, o.y - o.h * 0.28, 1, o.x, o.y, o.w * 0.62);
    grad.addColorStop(0, '#d3d6da');
    grad.addColorStop(0.55, '#8d949d');
    grad.addColorStop(1, '#4c535c');
    ctx.fillStyle = grad;
    trace();
    ctx.fill();
    ctx.save();
    trace();
    ctx.clip();
    // Bidang pecahan batu: terang di kiri atas, gelap di kanan bawah.
    for (let k = 0; k < 4; k += 1) {
      const a = pts[(k * 2 + 1) % n];
      const b = pts[(k * 2 + 3) % n];
      ctx.fillStyle = k < 2 ? 'rgba(255,255,255,0.13)' : 'rgba(10,14,20,0.2)';
      ctx.beginPath();
      ctx.moveTo(o.x, o.y);
      ctx.lineTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.closePath();
      ctx.fill();
    }
    // Lumut di sisi atas.
    if (hash(o.seed * 9.1) > 0.35) {
      for (let k = 0; k < 4; k += 1) {
        const mx = o.x - o.w * 0.3 + hash(o.seed + k) * o.w * 0.5;
        const my = o.y - o.h * 0.34 + hash(o.seed * 2 + k) * o.h * 0.3;
        const mg = ctx.createRadialGradient(mx, my, 0, mx, my, 6);
        mg.addColorStop(0, 'rgba(96,150,48,0.75)');
        mg.addColorStop(1, 'rgba(96,150,48,0)');
        ctx.fillStyle = mg;
        ctx.fillRect(mx - 6, my - 6, 12, 12);
      }
    }
    ctx.strokeStyle = 'rgba(24,28,34,0.5)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(o.x - o.w * 0.1, o.y - o.h * 0.1);
    ctx.lineTo(o.x + o.w * 0.12, o.y + o.h * 0.18);
    ctx.lineTo(o.x + o.w * 0.2, o.y + o.h * 0.3);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#2a3038';
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    trace();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pts[n - 2][0], pts[n - 2][1]);
    ctx.lineTo(pts[n - 1][0], pts[n - 1][1]);
    ctx.lineTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.stroke();
  }

  private drawLog(ctx: CanvasRenderingContext2D, o: Obstacle): void {
    const x = o.x - o.w / 2;
    const y = o.y - o.h / 2;
    const { w, h } = o;
    const radius = Math.min(w / 2, 11);
    softShadow(ctx, x, y, w, h, radius, 0.55);
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#3e2410');
    grad.addColorStop(0.22, '#82522a');
    grad.addColorStop(0.5, '#a97439');
    grad.addColorStop(0.8, '#6c4220');
    grad.addColorStop(1, '#341e0d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.clip();
    // Alur kulit kayu memanjang.
    for (let k = 1; k <= 5; k += 1) {
      const bx = x + (w * k) / 6;
      ctx.strokeStyle = k % 2 ? 'rgba(28,14,4,0.45)' : 'rgba(210,160,100,0.18)';
      ctx.lineWidth = k % 2 ? 1.1 : 0.9;
      ctx.beginPath();
      for (let yy = y; yy <= y + h; yy += 5) {
        const wob = Math.sin(yy * 0.19 + o.seed * 20 + k * 2) * 1.6 + Math.sin(yy * 0.07 + k) * 1.1;
        if (yy === y) ctx.moveTo(bx + wob, yy);
        else ctx.lineTo(bx + wob, yy);
      }
      ctx.stroke();
    }
    // Retakan melintang dan mata kayu.
    ctx.strokeStyle = 'rgba(22,10,2,0.5)';
    ctx.lineWidth = 0.9;
    for (let yy = y + 12; yy < y + h - 8; yy += 17 + hash(yy + o.seed) * 14) {
      ctx.beginPath();
      ctx.moveTo(x + 2, yy);
      ctx.lineTo(x + w * (0.35 + hash(yy) * 0.4), yy + 2.4);
      ctx.stroke();
    }
    const knots = h > 70 ? 2 : 1;
    for (let k = 0; k < knots; k += 1) {
      const kx = x + w * (0.3 + hash(o.seed * 5 + k) * 0.4);
      const ky = y + h * ((k + 0.5) / knots) + (hash(o.seed * 7 + k) - 0.5) * 14;
      for (let r = 4.4; r > 0.5; r -= 1.2) {
        ctx.strokeStyle = `rgba(30,14,4,${0.7 - r * 0.08})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.ellipse(kx, ky, r * 0.9, r * 1.2, 0, 0, TAU);
        ctx.stroke();
      }
    }
    if (hash(o.seed * 3.7) > 0.4) {
      const my = y + h * (0.2 + hash(o.seed * 2.2) * 0.6);
      const mg = ctx.createRadialGradient(x + w * 0.3, my, 0, x + w * 0.3, my, 11);
      mg.addColorStop(0, 'rgba(92,150,44,0.7)');
      mg.addColorStop(1, 'rgba(92,150,44,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(x - 2, my - 12, w, 24);
    }
    ctx.restore();
    // Ujung kayu yang terpotong menampakkan lingkaran tahun.
    for (const cap of [y + 3.4, y + h - 3.4]) {
      ctx.fillStyle = '#c99a5b';
      ctx.beginPath();
      ctx.ellipse(o.x, cap, w / 2 - 2.4, 3.2, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,52,20,0.6)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.ellipse(o.x, cap, w / 4, 1.6, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = '#25130a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.stroke();
  }

  /** Jebakan duri: bagian diamnya dari sprite, darah dan kilatan saat terkena digambar langsung. */
  private drawHazard(ctx: CanvasRenderingContext2D, _assets: Assets, h: Hazard): void {
    const rw = Math.max(2, Math.round(h.w / 2) * 2);
    const rh = Math.max(2, Math.round(h.h / 2) * 2);
    const variant = Math.floor(h.seed * 6) % 6;
    const sprite = this.cachedSprite(`haz|${rw}|${rh}|${variant}`, rw, rh, 10, (g) => {
      this.paintHazard(g, { id: 0, x: 0, y: 0, w: rw, h: rh, seed: (variant + 0.5) / 6, hitAge: -1 });
    });
    const sx = h.w / rw;
    const sy = h.h / rh;
    ctx.drawImage(sprite.canvas, h.x + sprite.x0 * sx, h.y + sprite.y0 * sy, sprite.w * sx, sprite.h * sy);
    if (h.hitAge >= 0) {
      ctx.fillStyle = 'rgba(120,10,10,0.55)';
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath();
        ctx.ellipse(h.x + (hash(h.seed + i) - 0.5) * h.w * 0.7, h.y + (hash(h.seed * 2 + i) - 0.5) * h.h * 0.7, 3 + hash(i + h.seed) * 4, 2 + hash(i * 3 + h.seed) * 3, hash(i) * 3, 0, TAU);
        ctx.fill();
      }
      if (h.hitAge < 0.4) {
        ctx.fillStyle = `rgba(239,68,68,${0.4 * (1 - h.hitAge / 0.4)})`;
        ctx.beginPath();
        ctx.roundRect(h.x - h.w / 2, h.y - h.h / 2, h.w, h.h, 9);
        ctx.fill();
      }
    }
  }

  private paintHazard(ctx: CanvasRenderingContext2D, h: Hazard): void {
    const x = h.x - h.w / 2;
    const y = h.y - h.h / 2;
    ctx.fillStyle = 'rgba(8,5,2,0.4)';
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 4, h.w, h.h, 11);
    ctx.fill();
    const rim = ctx.createLinearGradient(x, y, x, y + h.h);
    rim.addColorStop(0, '#6a4a28');
    rim.addColorStop(1, '#3d2813');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.roundRect(x - 2, y - 2, h.w + 4, h.h + 4, 11);
    ctx.fill();
    const hole = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, Math.max(h.w, h.h) * 0.62);
    hole.addColorStop(0, '#020101');
    hole.addColorStop(1, '#1f130a');
    ctx.fillStyle = hole;
    ctx.beginPath();
    ctx.roundRect(x + 2.5, y + 2.5, h.w - 5, h.h - 5, 8);
    ctx.fill();
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * TAU + h.seed;
      ctx.fillStyle = 'rgba(112,82,48,0.7)';
      ctx.beginPath();
      ctx.ellipse(h.x + Math.cos(a) * (h.w * 0.5), h.y + Math.sin(a) * (h.h * 0.5), 2.2, 1.5, a, 0, TAU);
      ctx.fill();
    }
    const cols = Math.max(2, Math.floor(h.w / 16));
    const rows = Math.max(2, Math.floor(h.h / 16));
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < rows; r += 1) {
        const sx = x + (c + 0.5) * (h.w / cols) + (hash(h.seed * 9 + c * 3 + r) - 0.5) * 2;
        const sy = y + (r + 0.5) * (h.h / rows) + (hash(h.seed * 5 + c + r * 4) - 0.5) * 2;
        const rad = 5;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath();
        ctx.ellipse(sx + 1.8, sy + 2.6, rad * 0.9, rad * 0.65, 0.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#26282c';
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, TAU);
        ctx.fill();
        const cone = ctx.createRadialGradient(sx - rad * 0.35, sy - rad * 0.4, 0.3, sx, sy, rad * 0.95);
        cone.addColorStop(0, '#f4f6f8');
        cone.addColorStop(0.5, '#9aa3ad');
        cone.addColorStop(1, '#4b525a');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.arc(sx, sy, rad * 0.78, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath();
        ctx.arc(sx - rad * 0.3, sy - rad * 0.38, rad * 0.16, 0, TAU);
        ctx.fill();
      }
    }
  }

  /* ---------- pemain dan efek ---------- */

  private drawPlayer(ctx: CanvasRenderingContext2D, assets: Assets, player: Player): void {
    const r = PLAYER_RADIUS * 1.05;
    ctx.save();
    ctx.translate(player.x, player.y);
    if (!player.alive) {
      const age = player.deathAge;
      if (player.cause === 'hazard') {
        ctx.globalAlpha = Math.max(0, 1 - age * 1.4);
        ctx.scale(Math.max(0.2, 1 - age * 0.8), Math.max(0.2, 1 - age * 0.8));
      } else {
        ctx.globalAlpha = Math.max(0, 1 - age * 1.1);
        ctx.scale(1 + age * 0.4, Math.max(0.15, 1 - age * 1.8));
      }
      if (ctx.globalAlpha <= 0) {
        ctx.restore();
        return;
      }
    } else {
      // Bayangan kontak yang lembut (sprite).
      blit(ctx, assets.playerShadow);
    }
    ctx.rotate(player.facing);
    const speed = Math.hypot(player.vx, player.vy);
    drawStickman(ctx, player, r, Math.sin(player.walkPhase), 0, Math.min(1, speed / 60));
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const p of particles) {
      const life = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = life * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.5 - life * 0.5), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- raksasa ---------- */

  /** Bayangan raksasa yang jatuh ke tanah di depannya (sprite besar, resolusi rendah). */
  private drawGiantShadow(ctx: CanvasRenderingContext2D, assets: Assets, m: Monster): void {
    blit(ctx, assets.giantShadow, m.x, m.y);
  }

  /** Raksasa pengejar: bagian diamnya (badan, kepala, kaki, tangan) dari sprite; hanya posisi/sudutnya yang dihitung per frame. */
  private drawMonster(ctx: CanvasRenderingContext2D, assets: Assets, m: Monster, time: number): void {
    // stepPhase dihitung dalam "langkah" (1 langkah = 64 px tanah yang bergeser di bawah kaki).
    const phase = m.stepPhase;
    const sway = Math.sin(phase * Math.PI) * 6;
    const bob = Math.sin(phase * TAU) * 1.4;
    const breathe = 1 + Math.sin(time * 2.6) * 0.012;
    const roar = m.roar > 0 ? 1 + m.roar * 0.12 : 1;
    const S = assets.monster;

    ctx.save();
    ctx.translate(m.x, m.y + bob);
    ctx.rotate(Math.sin(phase * Math.PI) * 0.02);
    ctx.scale(roar * breathe, roar * breathe);

    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(10, 12, 76, 64, 0, 0, TAU);
    ctx.fill();
    for (const side of [-1, 1]) {
      ctx.globalAlpha = 0.24 + 0.06 * Math.sin(time * 5 + side);
      blit(ctx, assets.dust, 34, side * 52);
    }
    ctx.globalAlpha = 1;

    // Dua telapak kaki melangkah bergantian. Saat menapak, telapak bergeser ke belakang persis
    // secepat tanah bergulir di bawahnya (jarak langkah 64 px), jadi kaki tidak terlihat meluncur.
    for (const side of [-1, 1] as const) {
      const cycle = ((((phase + (side === 1 ? 1 : 0)) % 2) + 2) % 2) / 2;
      let footX: number;
      let lift = 0;
      if (cycle < 0.5) {
        footX = 32 * (1 - 4 * cycle);
      } else {
        const u = (cycle - 0.5) * 2;
        footX = -32 + 64 * (u * u * (3 - 2 * u));
        lift = Math.sin(Math.PI * u);
      }
      const fx = 8 + footX;
      const fy = side * 50;
      ctx.fillStyle = `rgba(0,0,0,${0.34 * (1 - 0.5 * lift)})`;
      ctx.beginPath();
      ctx.ellipse(fx + 3, fy + 6, 22, 14, 0, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.translate(fx, fy - lift * 4);
      ctx.scale(1 + lift * 0.14, 1 + lift * 0.14);
      blit(ctx, S.foot);
      ctx.restore();
    }

    // Lengan berotot: empat goresan tebal (tepi, kulit, otot, sorot) + ikat lengan + tangan bercakar.
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      const reach = MONSTER_REACH - 20 + Math.sin(phase * Math.PI + side) * 8;
      const ex = reach + 20;
      const ey = side * (28 + sway * 0.5);
      const cy = side * (46 + sway * side);
      const arm = (dy: number): void => {
        ctx.beginPath();
        ctx.moveTo(0, side * 40 + dy);
        ctx.quadraticCurveTo(reach * 0.5, cy + dy, ex, ey + dy);
      };
      ctx.strokeStyle = '#162b12';
      ctx.lineWidth = 31;
      arm(0);
      ctx.stroke();
      ctx.strokeStyle = '#3f6b3a';
      ctx.lineWidth = 27;
      arm(0);
      ctx.stroke();
      ctx.strokeStyle = '#5b8c4f';
      ctx.lineWidth = 12;
      arm(side * -4.5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(184,226,150,0.35)';
      ctx.lineWidth = 3.2;
      arm(side * -8);
      ctx.stroke();
      const bx = reach * 0.58;
      const by = side * (40 + (cy / side - 40) * 0.5 - 2);
      ctx.strokeStyle = '#3a2412';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(bx, by - 15);
      ctx.lineTo(bx + 1.5, by + 15);
      ctx.stroke();
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx - 1, by - 15);
      ctx.lineTo(bx + 0.5, by + 15);
      ctx.stroke();
      blit(ctx, S.hand, reach + 24, ey);
    }

    blit(ctx, S.body);
    blit(ctx, m.roar > 0 ? S.headOpen : S.headClosed);
    // Mata berdenyut.
    ctx.fillStyle = `rgba(255,110,50,${0.1 + 0.08 * Math.sin(time * 6)})`;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(40, side * 9, 8.5, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Bagian-bagian raksasa (dilukis sekali)                              */
/* ------------------------------------------------------------------ */

const buildMonsterSprites = (q: number, skinCanvas: HTMLCanvasElement): MonsterSprites => {
  const mq = Math.min(2, q);
  const tex = (g: CanvasRenderingContext2D, alpha: number): void => {
    const pattern = g.createPattern(skinCanvas, 'repeat');
    if (!pattern) return;
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = pattern;
    g.fill();
    g.restore();
  };

  const foot = makeSprite(-26, -18, 56, 36, mq, (g) => {
    const grad = g.createRadialGradient(-5, -5, 2, 0, 0, 22);
    grad.addColorStop(0, '#6f9259');
    grad.addColorStop(1, '#26401f');
    g.fillStyle = grad;
    g.strokeStyle = '#13240f';
    g.lineWidth = 2.4;
    g.beginPath();
    g.ellipse(0, 0, 20, 13, 0, 0, TAU);
    g.fill();
    g.stroke();
    tex(g, 0.5);
    for (let c = -1; c <= 1; c += 1) {
      g.fillStyle = '#ece3c3';
      g.strokeStyle = '#8a7f5c';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(15, c * 6 - 2.6);
      g.quadraticCurveTo(22, c * 6.5 - 1, 26, c * 7);
      g.quadraticCurveTo(21, c * 6 + 1.5, 15, c * 6 + 2.6);
      g.closePath();
      g.fill();
      g.stroke();
    }
  });

  const hand = makeSprite(-22, -28, 64, 56, mq, (g) => {
    const grad = g.createRadialGradient(-6, -6, 2, 0, 0, 20);
    grad.addColorStop(0, '#7aa166');
    grad.addColorStop(1, '#2e5429');
    g.fillStyle = grad;
    g.strokeStyle = '#13240f';
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(0, 0, 18, 0, TAU);
    g.fill();
    g.stroke();
    for (let c = 0; c < 3; c += 1) {
      const fy = (c - 1) * 10;
      g.fillStyle = '#5d8e50';
      g.strokeStyle = '#13240f';
      g.lineWidth = 2.2;
      g.beginPath();
      g.ellipse(16, fy, 8.5, 5, 0, 0, TAU);
      g.fill();
      g.stroke();
      g.fillStyle = '#efe6c6';
      g.strokeStyle = '#7d724e';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(20, fy - 3.4);
      g.quadraticCurveTo(30, fy - 1.5, 34, fy + 1.5);
      g.quadraticCurveTo(27, fy + 2.4, 20, fy + 3.4);
      g.closePath();
      g.fill();
      g.stroke();
    }
  });

  const body = makeSprite(-84, -84, 168, 168, mq, (g) => {
    const grad = g.createRadialGradient(-14, -18, 6, 0, 0, 78);
    grad.addColorStop(0, '#7fa769');
    grad.addColorStop(0.55, '#4a7640');
    grad.addColorStop(1, '#223a1d');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(0, 0, 62, 56, 0, 0, TAU);
    g.fill();
    g.save();
    g.beginPath();
    g.ellipse(0, 0, 62, 56, 0, 0, TAU);
    g.clip();
    g.beginPath();
    g.rect(-70, -64, 140, 128);
    tex(g, 0.55);
    g.strokeStyle = 'rgba(18,38,14,0.55)';
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(-60, 0);
    g.lineTo(18, 0);
    g.stroke();
    for (let i = 0; i < 6; i += 1) {
      const px = -48 + i * 11;
      g.beginPath();
      g.arc(px, 0, 3.4, 0, TAU);
      g.fillStyle = 'rgba(140,184,110,0.55)';
      g.fill();
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(px, side * 5);
        g.quadraticCurveTo(px + 6, side * 22, px + 2, side * 44);
        g.stroke();
      }
    }
    g.fillStyle = '#4a2f18';
    g.fillRect(-26, -62, 11, 124);
    g.fillStyle = '#7a5230';
    g.fillRect(-24, -62, 2.4, 124);
    for (let i = 0; i < 6; i += 1) {
      g.fillStyle = '#cbd5e1';
      g.beginPath();
      g.arc(-20.5, -50 + i * 20, 1.7, 0, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(6,14,4,0.28)';
    g.beginPath();
    g.ellipse(18, 8, 62, 56, 0, 0, TAU);
    g.ellipse(0, 0, 62, 56, 0, 0, TAU);
    g.fill('evenodd');
    g.restore();
    g.strokeStyle = '#13240f';
    g.lineWidth = 3.6;
    g.beginPath();
    g.ellipse(0, 0, 62, 56, 0, 0, TAU);
    g.stroke();
    for (const side of [-1, 1]) {
      const pad = g.createRadialGradient(-2, side * 40 - 3, 1, 0, side * 40, 19);
      pad.addColorStop(0, '#8a6038');
      pad.addColorStop(1, '#3a2312');
      g.fillStyle = pad;
      g.strokeStyle = '#1f1208';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(2, side * 40, 17, 19, 0, 0, TAU);
      g.fill();
      g.stroke();
      g.fillStyle = '#d3d9df';
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * TAU + 0.6;
        g.beginPath();
        g.arc(2 + Math.cos(a) * 11, side * 40 + Math.sin(a) * 12, 1.6, 0, TAU);
        g.fill();
      }
    }
    // Surai di punggung kepala.
    g.strokeStyle = '#1c1a14';
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    for (let i = 0; i < 16; i += 1) {
      const a = Math.PI * (0.62 + (i / 15) * 0.76);
      const wob = Math.sin(i * 1.7) * 2;
      g.beginPath();
      g.moveTo(20 + Math.cos(a) * 16, Math.sin(a) * 22);
      g.quadraticCurveTo(8 + Math.cos(a) * 26, Math.sin(a) * 34 + wob, -4 + Math.cos(a) * 36, Math.sin(a) * 42 + wob);
      g.stroke();
    }
  });

  const paintHead = (g: CanvasRenderingContext2D, open: number): void => {
    const head = g.createRadialGradient(18, -8, 3, 26, 0, 32);
    head.addColorStop(0, '#9fc588');
    head.addColorStop(0.6, '#6aa05c');
    head.addColorStop(1, '#31572b');
    g.fillStyle = head;
    g.strokeStyle = '#13240f';
    g.lineWidth = 3.2;
    g.beginPath();
    g.arc(26, 0, 28, 0, TAU);
    g.fill();
    g.stroke();
    g.save();
    g.beginPath();
    g.arc(26, 0, 27, 0, TAU);
    g.clip();
    g.beginPath();
    g.rect(-4, -30, 60, 60);
    tex(g, 0.4);
    g.restore();
    for (const side of [-1, 1]) {
      const horn = g.createLinearGradient(18, side * 16, 50, side * 40);
      horn.addColorStop(0, '#ddd2ae');
      horn.addColorStop(1, '#a89b72');
      g.fillStyle = horn;
      g.strokeStyle = '#4f452a';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(14, side * 17);
      g.quadraticCurveTo(34, side * 40, 56, side * 38);
      g.quadraticCurveTo(40, side * 28, 31, side * 12);
      g.closePath();
      g.fill();
      g.stroke();
      g.strokeStyle = 'rgba(70,58,30,0.55)';
      g.lineWidth = 1;
      for (let r = 0; r < 3; r += 1) {
        g.beginPath();
        g.moveTo(24 + r * 8, side * (25 + r * 3));
        g.lineTo(27 + r * 8, side * (17 + r * 3));
        g.stroke();
      }
      g.strokeStyle = '#17240f';
      g.lineWidth = 4.2;
      g.beginPath();
      g.moveTo(30, side * 3);
      g.lineTo(47, side * 13);
      g.stroke();
    }
    for (const side of [-1, 1]) {
      const eye = g.createRadialGradient(40, side * 9, 0, 40, side * 9, 11);
      eye.addColorStop(0, 'rgba(255,120,60,0.6)');
      eye.addColorStop(1, 'rgba(239,68,68,0)');
      g.fillStyle = eye;
      g.beginPath();
      g.arc(40, side * 9, 11, 0, TAU);
      g.fill();
      g.fillStyle = '#ff3b30';
      g.beginPath();
      g.ellipse(40, side * 9, 5.2, 4, side * 0.35, 0, TAU);
      g.fill();
      g.fillStyle = '#2a0505';
      g.beginPath();
      g.ellipse(41.2, side * 9, 1.4, 3, 0, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.beginPath();
      g.arc(38.8, side * 9 - 1.2, 0.9, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#1b2d16';
    for (const side of [-1, 1]) {
      g.beginPath();
      g.ellipse(50, side * 4, 1.6, 2.2, 0, 0, TAU);
      g.fill();
    }
    g.fillStyle = '#2a0707';
    g.strokeStyle = '#13240f';
    g.lineWidth = 1.6;
    g.beginPath();
    g.ellipse(46, 0, 5.5 + open * 6, 8.5 + open * 8, 0, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = '#8a1a1a';
    g.beginPath();
    g.ellipse(46.5, 0, 2.6 + open * 3, 4 + open * 4, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#f4edd2';
    g.strokeStyle = '#7d724e';
    g.lineWidth = 0.8;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(44, side * (6 + open * 5));
      g.quadraticCurveTo(54, side * (7 + open * 6), 56, side * (14 + open * 7));
      g.quadraticCurveTo(48, side * (11 + open * 5), 43, side * (9 + open * 4));
      g.closePath();
      g.fill();
      g.stroke();
    }
  };
  const headClosed = makeSprite(-6, -48, 80, 96, mq, (g) => paintHead(g, 0));
  const headOpen = makeSprite(-6, -48, 80, 96, mq, (g) => paintHead(g, 1));
  return { body, headClosed, headOpen, foot, hand };
};

export { clamp01 };

