import type { GameState, Hazard, Monster, Obstacle, Player } from './types';
import { MONSTER_REACH, TRACK_BOTTOM, TRACK_TOP, WORLD_H } from './config';
import type { SafeInsets } from './viewport';
import kapalBiruUrl from './assets/kapal-biru.png';
import kapalHijauUrl from './assets/kapal-hijau.png';
import kapalKuningUrl from './assets/kapal-kuning.png';
import kapalMerahUrl from './assets/kapal-merah.png';

const loadImg = (src: string): HTMLImageElement => Object.assign(new Image(), { src });
const SHIP_IMGS = {
  yellow: loadImg(kapalKuningUrl),
  blue: loadImg(kapalBiruUrl),
  red: loadImg(kapalMerahUrl),
  green: loadImg(kapalHijauUrl),
};

const pickShipImg = (p: Player): HTMLImageElement => {
  const hex = p.color.trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    if (r > 180 && g > 140 && b < 120) return SHIP_IMGS.yellow;
    if (r > 180 && g < 120 && b < 130) return SHIP_IMGS.red;
    if (b > 170 && r < 140) return SHIP_IMGS.blue;
    if (g > 150 && r < 130 && b < 150) return SHIP_IMGS.green;
  }
  if (p.id === 'player-2') return SHIP_IMGS.blue;
  if (p.id === 'player-3') return SHIP_IMGS.red;
  if (p.id === 'player-4') return SHIP_IMGS.green;
  return SHIP_IMGS.yellow;
};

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


const hash = (seed: number): number => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};


const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

const makeCanvas = (w: number, h: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return canvas;
};

const TILE_W = 512;
const SHIP_SCALE = 0.7;

const rng = (i: number): number => hash(i * 1.37 + 4.2);

const oval = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient): void => {
  g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
};

const boulder = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, seed: number): void => {
  const f = g.createLinearGradient(x - rx, y - ry, x + rx, y + ry);
  f.addColorStop(0, '#c3c0ae'); f.addColorStop(0.45, '#737569'); f.addColorStop(1, '#2f3836');
  g.beginPath();
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * TAU, k = 0.92 + rng(seed + i) * 0.14;
    g.lineTo(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k);
  }
  g.closePath(); g.fillStyle = f; g.fill();
  g.strokeStyle = 'rgba(15,30,32,0.7)'; g.lineWidth = 1; g.stroke();
  g.beginPath(); g.moveTo(x - rx * 0.5, y - ry * 0.2); g.lineTo(x, y - ry * 0.6); g.lineTo(x + rx * 0.2, y + ry * 0.4);
  g.strokeStyle = 'rgba(245,240,220,0.3)'; g.stroke();
};

const foamRing = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void => {
  g.strokeStyle = 'rgba(232,252,255,0.75)'; g.lineWidth = 2;
  g.setLineDash([9, 4, 3, 4]); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.stroke(); g.setLineDash([]);
};

/** Ubin laut: air, karang, tebing, dan pulau kecil. Menyambung mulus ke kiri-kanan, tanpa garis jalur. */
const buildSea = (q: number): HTMLCanvasElement => {
  const c = makeCanvas(TILE_W * q, WORLD_H * q), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.scale(q, q);
  const water = g.createLinearGradient(0, 0, 0, WORLD_H);
  water.addColorStop(0, '#2b9c9c'); water.addColorStop(0.22, '#17647f'); water.addColorStop(0.5, '#105373');
  water.addColorStop(0.78, '#17647f'); water.addColorStop(1, '#2b9c9c');
  g.fillStyle = water; g.fillRect(0, 0, TILE_W, WORLD_H);
  const wrap = (paint: () => void): void => {
    for (const dx of [-TILE_W, 0, TILE_W]) { g.save(); g.translate(dx, 0); paint(); g.restore(); }
  };
  g.lineCap = 'round';
  for (let i = 0; i < 260; i += 1) wrap(() => {
    const x = rng(i) * TILE_W, y = rng(i + 500) * WORLD_H, len = 8 + rng(i + 900) * 26;
    g.strokeStyle = i % 4 ? 'rgba(150,220,232,0.16)' : 'rgba(3,35,58,0.28)'; g.lineWidth = 0.6 + rng(i + 70) * 1.8;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + len / 2, y - 3 - rng(i + 7) * 4, x + len, y); g.stroke();
  });
  const corals = ['#d9687c', '#dd8b45', '#8d69ad', '#4f9e63', '#c9b154'];
  for (let i = 0; i < 90; i += 1) wrap(() => {
    const top = i % 2 === 0, x = rng(i + 30) * TILE_W, y = top ? 16 + rng(i + 60) * 36 : WORLD_H - 16 - rng(i + 60) * 36;
    g.globalAlpha = 0.6; g.strokeStyle = corals[i % 5]; g.lineWidth = 1.8;
    for (let j = 0; j < 5; j += 1) {
      const a = -Math.PI / 2 + (j - 2) * 0.5, len = 5 + rng(i * 7 + j) * 5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
      oval(g, x + Math.cos(a) * len, y + Math.sin(a) * len, 1.5, 1.5, corals[i % 5]);
    }
    g.globalAlpha = 1;
  });
  for (let i = 0; i < 44; i += 1) wrap(() => {
    const top = i % 2 === 0, x = (Math.floor(i / 2) / 22) * TILE_W + rng(i) * 14;
    const size = 12 + rng(i + 11) * 12, y = top ? rng(i + 12) * 8 - 2 : WORLD_H - rng(i + 12) * 8 + 2;
    foamRing(g, x, y, size * 1.1, size * 0.8);
    boulder(g, x, y, size, size * 0.75, i * 13);
  });
  for (const [ix, iy] of [[120, 4], [390, WORLD_H - 4]]) wrap(() => {
    foamRing(g, ix, iy, 52, 25);
    oval(g, ix, iy, 47, 21, '#e6cd92'); oval(g, ix + 4, iy, 30, 13, '#4c8f3a');
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * TAU;
      g.strokeStyle = i % 2 ? '#2f7a2c' : '#6fb53d'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(ix, iy); g.quadraticCurveTo(ix + Math.cos(a) * 12, iy + Math.sin(a) * 8 - 6, ix + Math.cos(a) * 23, iy + Math.sin(a) * 16); g.stroke();
    }
  });
  return c;
};

export class RunRenderer {
  private sea: { q: number; canvas: HTMLCanvasElement } | null = null;

  draw(ctx: CanvasRenderingContext2D, state: GameState, options: FrameOptions): void {
    const { width, height, insets, reducedMotion } = options;
    const time = reducedMotion ? 0 : options.time;
    const { scale, offsetX, offsetY } = viewMetrics(width, height, insets);
    const shake = reducedMotion ? 0 : state.shake;
    const q = Math.min(3, Math.max(2, Math.ceil(scale * (ctx.getTransform().a || 1))));
    if (!this.sea || this.sea.q !== q) this.sea = { q, canvas: buildSea(q) };

    const seaBg = ctx.createLinearGradient(0, 0, 0, height);
    seaBg.addColorStop(0, '#2b9c9c');
    seaBg.addColorStop(0.24, '#17647f');
    seaBg.addColorStop(0.5, '#105373');
    seaBg.addColorStop(0.76, '#17647f');
    seaBg.addColorStop(1, '#2b9c9c');
    ctx.fillStyle = seaBg;
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(offsetX + (Math.random() - 0.5) * shake, offsetY + (Math.random() - 0.5) * shake);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(-offsetX / scale, 0, width / scale, WORLD_H);
    ctx.clip();
    const cam = state.cameraX;
    ctx.translate(-cam, 0);
    const left = cam - offsetX / scale - 120, right = cam + (width - offsetX) / scale + 120;
    for (let x = Math.floor(left / TILE_W) * TILE_W; x < right; x += TILE_W) ctx.drawImage(this.sea.canvas, x, 0, TILE_W + 0.6, WORLD_H);
    this.drawWaves(ctx, left, right, time);
    this.drawFence(ctx, left, right, time);
    const near = (o: { x: number; w: number }) => o.x + o.w > left && o.x - o.w < right;
    for (const h of state.hazards) if (near(h)) this.drawHazard(ctx, h, time);
    for (const ramp of state.ramps) this.drawRamp(ctx, ramp.x, ramp.y, time);
    for (const p of state.players) if (!p.alive) this.drawPlayer(ctx, p, time);
    for (const o of state.obstacles) if (near(o)) this.drawObstacle(ctx, o);
    for (const p of state.players) if (p.alive) this.drawPlayer(ctx, p, time);
    for (const p of state.particles) {
      const life = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = life * 0.8;
      oval(ctx, p.x, p.y, p.size, p.size * 0.8, '#e4f8ff');
    }
    ctx.globalAlpha = 1;
    this.drawKraken(ctx, state.monster, time);
    ctx.restore();

    const alert = ctx.createLinearGradient(offsetX, 0, offsetX + 190 * scale, 0);
    alert.addColorStop(0, 'rgba(110,18,30,0.35)');
    alert.addColorStop(1, 'rgba(110,18,30,0)');
    ctx.fillStyle = alert;
    ctx.fillRect(offsetX, 0, 190 * scale, height);
    if (state.phase === 'FINISHED') {
      ctx.fillStyle = 'rgba(6,6,10,0.4)';
      ctx.fillRect(0, 0, width, height);
    }
  }

  private drawWaves(ctx: CanvasRenderingContext2D, left: number, right: number, time: number): void {
    ctx.strokeStyle = 'rgba(215,248,255,0.28)';
    ctx.lineWidth = 1.4;
    for (let i = Math.floor(left / 46); i < right / 46; i += 1) {
      const x = i * 46 + rng(i) * 30 + Math.sin(time + i) * 8;
      const y = TRACK_TOP + rng(i + 40) * (TRACK_BOTTOM - TRACK_TOP);
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 1.8 + i * 2.1);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 10, y - 6, x + 22, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** Tali, tiang kayu, dan pelampung tepat di batas atas-bawah area main. */
  private drawFence(ctx: CanvasRenderingContext2D, left: number, right: number, time: number): void {
    const gap = 90, colors = ['#e2432f', '#f2c12e', '#2f74d0', '#f3f1e6'];
    for (const y of [TRACK_TOP - 4, TRACK_BOTTOM + 4]) {
      for (let i = Math.floor(left / gap); i * gap < right; i += 1) {
        const x = i * gap;
        for (const [color, w] of [['#5b4022', 4], ['#d9b878', 2]] as const) {
          ctx.strokeStyle = color; ctx.lineWidth = w;
          ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.quadraticCurveTo(x + gap / 2, y + 4, x + gap, y - 7); ctx.stroke();
        }
        foamRing(ctx, x, y + 5, 9, 4);
        ctx.fillStyle = '#8a5a2e'; ctx.fillRect(x - 4.5, y - 11, 9, 16);
        ctx.fillStyle = '#4c2f15'; ctx.fillRect(x + 1.5, y - 11, 3, 16);
        oval(ctx, x, y - 11, 4.5, 2.4, '#d9ab70');
        const by = y + Math.sin(time * 2 + i) * 1.5, color = colors[((i % 4) + 4) % 4];
        oval(ctx, x + gap / 2, by, 6, 7, color);
        oval(ctx, x + gap / 2 - 2, by - 3, 2, 2, 'rgba(255,255,255,0.7)');
      }
    }
  }

  /** Peti, barrel, batu karang, dan gelondongan. Selalu mengisi penuh kotak tabrakan. */
  private drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle): void {
    const x = o.x - o.w / 2, y = o.y - o.h / 2;
    ctx.strokeStyle = 'rgba(232,252,255,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([9, 4, 3, 4]);
    ctx.beginPath();
    ctx.roundRect(x - 1, y - 1, o.w + 2, o.h + 2, 7);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 1.2;
    if (o.kind === 'log') {
      const flat = o.w >= o.h;
      const len = flat ? o.w : o.h, thick = flat ? o.h : o.w;
      ctx.save();
      ctx.translate(o.x, o.y);
      if (!flat) ctx.rotate(Math.PI / 2);
      const bark = ctx.createLinearGradient(0, -thick / 2, 0, thick / 2);
      bark.addColorStop(0, '#b07c45'); bark.addColorStop(0.5, '#7b4f27'); bark.addColorStop(1, '#3f2611');
      ctx.fillStyle = bark; ctx.strokeStyle = '#2b1809';
      ctx.beginPath(); ctx.roundRect(-len / 2, -thick / 2, len, thick, thick * 0.3); ctx.fill(); ctx.stroke();
      for (let i = 0; i < 4; i += 1) {
        const ly = -thick * 0.3 + i * thick * 0.2;
        ctx.beginPath(); ctx.moveTo(-len * 0.4 + rng(o.id + i) * 10, ly); ctx.lineTo(len * 0.22 + rng(o.id + i + 9) * 8, ly); ctx.stroke();
      }
      oval(ctx, len / 2 - thick * 0.18, 0, thick * 0.18, thick * 0.45, '#d9ae72');
      ctx.strokeStyle = '#8a5a2e'; ctx.beginPath(); ctx.ellipse(len / 2 - thick * 0.18, 0, thick * 0.08, thick * 0.22, 0, 0, TAU); ctx.stroke();
      ctx.restore();
      return;
    }
    const unit = Math.max(12, Math.min(o.w, o.h, 34));
    const cols = Math.max(1, Math.round(o.w / unit)), rows = Math.max(1, Math.round(o.h / unit));
    const w = o.w / cols, h = o.h / rows;
    for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) {
      const px = x + c * w, py = y + r * h, cx = px + w / 2, cy = py + h / 2;
      if (o.kind === 'rock') {
        boulder(ctx, cx, cy, w * 0.5, h * 0.5, o.id * 7 + r * 3 + c);
      } else if ((o.id + r + c) % 2) {
        const wood = ctx.createLinearGradient(px, 0, px + w, 0);
        wood.addColorStop(0, '#5a3516'); wood.addColorStop(0.4, '#c58a4b'); wood.addColorStop(1, '#4a2a10');
        ctx.fillStyle = wood; ctx.strokeStyle = '#2b1809';
        ctx.beginPath(); ctx.roundRect(px, py, w, h, w * 0.28); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#3c3f42';
        ctx.fillRect(px, py + h * 0.22, w, h * 0.09); ctx.fillRect(px, py + h * 0.72, w, h * 0.09);
        oval(ctx, cx, py + h * 0.12, w * 0.36, h * 0.11, '#d6a566');
      } else {
        ctx.fillStyle = '#a96f34'; ctx.fillRect(px, py, w, h);
        ctx.fillStyle = '#c99250'; ctx.fillRect(px, py, w, h * 0.3);
        ctx.strokeStyle = '#4a2a10'; ctx.lineWidth = 2.5; ctx.strokeRect(px + 1.5, py + 1.5, w - 3, h - 3);
        ctx.beginPath(); ctx.moveTo(px + 3, py + h - 3); ctx.lineTo(px + w - 3, py + h * 0.3); ctx.stroke();
        ctx.lineWidth = 1.2;
      }
    }
  }

  /** Jebakan digambar sebagai pusaran air yang berputar. */
  private drawHazard(ctx: CanvasRenderingContext2D, h: Hazard, time: number): void {
    const unit = Math.max(16, Math.min(h.w, h.h));
    const cols = Math.max(1, Math.round(h.w / unit)), rows = Math.max(1, Math.round(h.h / unit));
    const w = h.w / cols, ht = h.h / rows;
    for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) {
      ctx.save();
      ctx.translate(h.x - h.w / 2 + (c + 0.5) * w, h.y - h.h / 2 + (r + 0.5) * ht);
      ctx.beginPath();
      ctx.roundRect(-w / 2, -ht / 2, w, ht, Math.min(w, ht) * 0.3);
      ctx.clip();
      ctx.scale(w / 2, ht / 2);
      const deep = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.3);
      deep.addColorStop(0, '#01101c'); deep.addColorStop(0.5, '#0a3f5c'); deep.addColorStop(1, '#5fb4c9');
      ctx.fillStyle = deep;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.rotate(-time * 3 - h.seed * 6);
      ctx.lineCap = 'round';
      for (let arm = 0; arm < 7; arm += 1) {
        ctx.rotate(TAU / 7);
        ctx.strokeStyle = h.hitAge >= 0 ? 'rgba(255,190,180,0.9)' : 'rgba(232,252,255,0.85)';
        ctx.lineWidth = arm % 2 ? 0.05 : 0.1;
        ctx.beginPath(); ctx.moveTo(0.95, 0); ctx.bezierCurveTo(0.85, 0.55, 0.3, 0.7, 0.05, 0.2); ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Kapal layar kayu berbendera warna pemain, lengkap dengan wake. */
  private drawPlayer(ctx: CanvasRenderingContext2D, p: Player, time: number): void {
    const motion = clamp01(Math.hypot(p.vx, p.vy) / 60);
    const dir = Math.cos(p.facing) < -0.2 ? -1 : 1;
    const sink = p.alive ? 0 : clamp01(p.deathAge * 1.2);
    if (sink >= 1) return;
    ctx.save();
    // Melayang: kapal naik dan membesar, bayangannya tertinggal di air.
    const air = p.jump > 0 ? Math.sin(Math.PI * clamp01(1 - p.jump / 1.5)) * 0.8 + 0.2 : 0;
    if (air > 0) oval(ctx, p.x, p.y + 8, 18 - air * 4, 8 - air * 2, 'rgba(0,20,35,0.4)');
    ctx.translate(p.x, p.y - air * 22 + Math.sin(time * 4 + p.x * 0.05) * 1.2);
    ctx.scale(1 + air * 0.25, 1 + air * 0.25);
    ctx.globalAlpha = 1 - sink;
    ctx.scale(dir * SHIP_SCALE * (1 - sink * 0.6), SHIP_SCALE * (1 - sink * 0.6));
    ctx.rotate(sink * 2.5 + clamp01(Math.abs(p.vy) / 96) * Math.sign(p.vy) * dir * 0.12);
    ctx.translate(-4, 9);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (air === 0) {
      const shipCy = -8;
      // Buih air di sekitar lambung & haluan kapal
      ctx.strokeStyle = `rgba(220,250,255,${0.22 + motion * 0.28})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(2, shipCy, 32, 13.5, 0, -Math.PI * 0.72, Math.PI * 0.72);
      ctx.stroke();

      // Gelombang V (Kelvin wake) & buih buritan yang sejajar dengan kapal
      const sternX = -26;
      for (let i = 0; i < 4; i += 1) {
        const t = i / 3;
        const alpha = (0.16 + motion * 0.42) * (1 - t * 0.65);
        const reach = sternX - 14 - i * (9 + motion * 7);
        const spread = 8 + i * (4.5 + motion * 2.5) + Math.sin(time * 7 + i * 1.4) * 1.4;
        ctx.strokeStyle = `rgba(232,252,255,${alpha})`;
        ctx.lineWidth = 3.2 - i * 0.55;
        ctx.beginPath();
        ctx.moveTo(reach, shipCy - spread);
        ctx.quadraticCurveTo(sternX - 4, shipCy - 3.5, sternX + 2, shipCy);
        ctx.quadraticCurveTo(sternX - 4, shipCy + 3.5, reach, shipCy + spread);
        ctx.stroke();
      }

      // Jejak buih halus di belakang kemudi
      for (let i = 0; i < 5; i += 1) {
        const bx = sternX - 5 - i * (6 + motion * 3) - ((time * 24 + i * 5) % 8);
        const by = shipCy + Math.sin(time * 6 + i * 2.1) * (1.5 + i * 0.6);
        const br = Math.max(1, 3.2 - i * 0.45);
        oval(ctx, bx, by, br * 1.5, br, `rgba(236,253,255,${0.25 + motion * 0.35 - i * 0.08})`);
      }
    }
    const img = pickShipImg(p);
    if (img.complete && img.naturalWidth > 0) {
      const drawW = 66;
      const drawH = drawW * (img.naturalHeight / img.naturalWidth);
      ctx.drawImage(img, -drawW / 2 + 4, -drawH / 2 - 8, drawW, drawH);
    }
    ctx.restore();
  }

  /** Papan lompat kayu dengan panah, mengapung di air. */
  private drawRamp(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
    ctx.save();
    ctx.translate(x, y);
    foamRing(ctx, 0, 6, 28, 18);
    const wood = ctx.createLinearGradient(-20, 0, 20, 0);
    wood.addColorStop(0, '#6b421d');
    wood.addColorStop(1, '#e0ac68');
    ctx.fillStyle = wood;
    ctx.strokeStyle = '#2b1809';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-20, -18); ctx.lineTo(20, -20); ctx.lineTo(20, 20); ctx.lineTo(-20, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.5;
    for (let i = 0; i < 3; i += 1) {
      ctx.strokeStyle = `rgba(255,224,70,${0.55 + 0.45 * Math.sin(time * 6 - i * 1.4)})`;
      const ax = -12 + i * 10;
      ctx.beginPath(); ctx.moveTo(ax, -9); ctx.lineTo(ax + 7, 0); ctx.lineTo(ax, 9); ctx.stroke();
    }
    ctx.restore();
  }

  /** Kraken: kepala dan tentakel. Terpusat di posisi raksasa, jangkauannya sama. */
  private drawKraken(ctx: CanvasRenderingContext2D, m: Monster, time: number): void {
    ctx.save();
    ctx.translate(m.x, m.y);
    const roar = m.roar > 0 ? 1 + m.roar * 0.12 : 1;
    ctx.scale(roar, roar);
    oval(ctx, 0, 6, 80, 70, 'rgba(2,20,32,0.45)');
    foamRing(ctx, 0, 14, 68 + Math.sin(time * 3) * 3, 52);
    ctx.lineCap = 'round';
    const angles = [-2.35, -1.55, -0.9, -0.4, 0.4, 0.9, 1.55, 2.35];
    angles.forEach((a, i) => {
      const reach = Math.abs(a) < 1 ? MONSTER_REACH + 4 : 78;
      const sway = Math.sin(time * 2.4 + i * 1.3) * 14;
      let px = Math.cos(a) * 26, py = Math.sin(a) * 26;
      const mx = Math.cos(a) * reach * 0.75 - Math.sin(a) * sway, my = Math.sin(a) * reach * 0.75 + Math.cos(a) * sway;
      const ex = Math.cos(a) * reach + Math.sin(a) * sway * 0.6, ey = Math.sin(a) * reach - Math.cos(a) * sway * 0.6;
      const sx = px, sy = py;
      for (let k = 1; k <= 14; k += 1) {
        const t = k / 14, u = 1 - t;
        const nx = u * u * sx + 2 * u * t * mx + t * t * ex, ny = u * u * sy + 2 * u * t * my + t * t * ey;
        const width = 18 * u + 3;
        ctx.strokeStyle = '#1d2b2c'; ctx.lineWidth = width + 2;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
        ctx.strokeStyle = '#4f6b62'; ctx.lineWidth = width;
        ctx.stroke();
        if (k % 2) oval(ctx, nx, ny + width * 0.22, width * 0.18, width * 0.15, '#d3939a');
        px = nx; py = ny;
      }
    });
    const skin = ctx.createRadialGradient(-12, -18, 4, 0, 0, 56);
    skin.addColorStop(0, '#93ad8f'); skin.addColorStop(0.55, '#4f6b62'); skin.addColorStop(1, '#1f3335');
    ctx.strokeStyle = '#13201f'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(-6, 0, 50, 42, 0, 0, TAU); ctx.fillStyle = skin; ctx.fill(); ctx.stroke();
    for (let i = 0; i < 16; i += 1) oval(ctx, -44 + rng(i + 3) * 48, -28 + rng(i + 23) * 56, 2 + rng(i) * 3, 2 + rng(i) * 2, 'rgba(20,38,36,0.45)');
    for (const side of [-1, 1]) {
      const glow = ctx.createRadialGradient(24, side * 16, 0, 24, side * 16, 20);
      glow.addColorStop(0, 'rgba(255,60,40,0.75)'); glow.addColorStop(1, 'rgba(255,60,40,0)');
      oval(ctx, 24, side * 16, 20, 20, glow);
      oval(ctx, 24, side * 16, 10, 7, '#ff4a2a');
      oval(ctx, 26, side * 16, 2.5, 6, '#2a0505');
      ctx.strokeStyle = '#13201f'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(10, side * 30); ctx.quadraticCurveTo(24, side * 22, 38, side * 13); ctx.stroke();
    }
    ctx.restore();
  }
}
