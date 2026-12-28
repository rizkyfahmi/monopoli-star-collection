import { LayerCache } from '../layerCache';
import { fx } from '../renderQuality';
import { CONFIG } from './config';
import type { Enemy, GameState, Particle, Player, PlayerId } from './types';
import { WORLD_H } from './types';
import type { SafeInsets } from './viewport';

const boatIndexByColor = (color: string): number => {
  const c = color.toLowerCase();
  if (c === '#3b82f6') return 1; // biru
  if (c === '#ef4444') return 2; // merah
  if (c === '#22c55e') return 3; // hijau
  return 0; // kuning
};

/**
 * Renderer Lane Switch (pandangan dari atas, jalan bergulir ke kanan, mobil bebas bergerak 360 derajat).
 *
 * Dunia: sumbu x = jarak tempuh, sumbu y = 0..4 (lebar jalan). Posisi layar = x0 + (x - cameraX) * s.
 *
 * Performa: yang berat digambar SEKALI ke canvas luar-layar lalu cukup disalin per frame:
 *  - lapisan latar statis (rumput, aspal, garis tepi, dasar pagar, cahaya neon) lewat LayerCache,
 *  - ubin berulang yang bergulir (bercak aspal + marka + kolam cahaya lampu, tiang pagar, pemandangan
 *    tepi jalan) yang dibangun ulang hanya saat ukuran / kerapatan piksel berubah (resize),
 *  - sprite mobil dan bayangan lembutnya (di-cache per ukuran, diputar saat digambar).
 */

export interface LaneSwitchFrameOptions {
  width: number;
  height: number;
  time: number;
  insets: SafeInsets;
  reducedMotion: boolean;
}

interface Metrics {
  /** Piksel per satuan dunia. */
  s: number;
  /** Posisi layar (x) untuk world x == cameraX. */
  x0: number;
  roadTop: number;
  roadBottom: number;
  width: number;
  height: number;
  dpr: number;
}

import islandsTopUrl from './assets/islands-top.webp?inline';
import islandsBottomUrl from './assets/islands-bottom.webp?inline';
import boat1Url from './assets/boat1.png';
import boat2Url from './assets/boat2.png';
import boat3Url from './assets/boat3.png';
import boat4Url from './assets/boat4.png';
import barrelUrl from './assets/barrel.webp?inline';
import logUrl from './assets/log.webp?inline';
import rockUrl from './assets/rock.webp?inline';
import wakeUrl from './assets/wake.webp?inline';
const TAU = Math.PI * 2;
const load = (src: string): HTMLImageElement | null => {
  if (typeof Image === 'undefined') return null;
  const image = new Image();
  image.src = src;
  return image;
};
const ART = {
  islandsTop: load(islandsTopUrl),
  islandsBottom: load(islandsBottomUrl),
  boat1: load(boat1Url),
  boat2: load(boat2Url),
  boat3: load(boat3Url),
  boat4: load(boat4Url),
  barrel: load(barrelUrl),
  log: load(logUrl),
  rock: load(rockUrl),
  wake: load(wakeUrl),
};
const ready = (image: HTMLImageElement | null): image is HTMLImageElement => !!image && image.complete && image.naturalWidth > 0;
/** Skala gambar referensi: piksel gambar per unit dunia. */
const REF = 82;

/** Jarak vertikal minimum-maksimum untuk HUD tengah atas sesuai tinggi layar. */
const hudSpaceFor = (height: number): number => clamp(height * 0.145, 50, 84);
/** Periode ubin bergulir (satuan dunia). Semua unsur berulang membagi periode ini. */
const STEP = 1.4; // jarak tiang pagar / pohon
const ROAD_PERIOD = STEP * 4; // 5.6: lampu jalan tiap 4 langkah, marka tiap 2 langkah
const MAX_TILE_PX = 4096;

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const hash = (n: number): number => {
  const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
};

const computeMetrics = (width: number, height: number, insets: SafeInsets, dpr: number): Metrics => {
  const availW = Math.max(160, width - insets.left - insets.right);
  const areaTop = insets.top + hudSpaceFor(height);
  const areaBottom = height - insets.bottom - 8;
  const areaH = Math.max(120, areaBottom - areaTop);
  const viewUnits = clamp((availW / Math.max(200, areaH)) * 6.8, 10.2, 12.8);
  const s = Math.max(24, Math.min(areaH / WORLD_H, availW / viewUnits));
  const roadH = s * WORLD_H;
  const roadTop = areaTop + (areaH - roadH) / 2;
  return { s, x0: insets.left + availW * 0.25, roadTop, roadBottom: roadTop + roadH, width, height, dpr };
};

// ------------------------------------------------------------------ kanvas luar-layar

const makeCanvas = (w: number, h: number): HTMLCanvasElement | null => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
};

interface Tile {
  canvas: HTMLCanvasElement;
  /** Ukuran logis (px CSS) yang diwakili ubin. */
  w: number;
  h: number;
}

/** Bangun ubin w x h (px CSS) pada kerapatan `dpr`; paint menggambar di koordinat CSS. */
const buildTile = (w: number, h: number, dpr: number, paint: (g: CanvasRenderingContext2D) => void): Tile | null => {
  if (w <= 0 || h <= 0) return null;
  // Ubin yang terlalu lebar diturunkan resolusinya agar tidak melewati batas canvas perangkat.
  const k = Math.min(dpr, MAX_TILE_PX / w, MAX_TILE_PX / h);
  const canvas = makeCanvas(w * k, h * k);
  const g = canvas?.getContext('2d');
  if (!canvas || !g) return null;
  g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  g.imageSmoothingQuality = 'high';
  paint(g);
  return { canvas, w, h };
};

/**
 * Tempel ubin berulang secara horizontal pada y. Tiap sambungan dibulatkan ke piksel perangkat
 * supaya tidak ada celah / garis tipis antar-ubin saat jalan bergulir.
 */
const drawTiled = (
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  m: Metrics,
  cam: number,
  period: number,
  y: number,
): void => {
  const { s, x0, width, dpr } = m;
  const snap = (v: number): number => Math.round(v * dpr) / dpr;
  const first = Math.floor((cam - x0 / s) / period) - 1;
  const last = Math.ceil((cam + (width - x0) / s) / period) + 1;
  let left = snap(x0 + (first * period - cam) * s);
  for (let k = first; k <= last; k += 1) {
    const right = snap(x0 + ((k + 1) * period - cam) * s);
    if (right > -4 && left < width + 4) ctx.drawImage(tile.canvas, left, y, right - left, tile.h);
    left = right;
  }
};

/** Gambar fn pada tiga pergeseran (-periode, 0, +periode) supaya bentuk yang melewati tepi ubin menyambung. */
const wrap = (periodPx: number, fn: (dx: number) => void): void => {
  fn(-periodPx);
  fn(0);
  fn(periodPx);
};

interface Popup {
  id: PlayerId;
  text: string;
  born: number;
}

interface CrashFx {
  id: PlayerId;
  wx: number;
  wy: number;
  born: number;
}

export class LaneSwitchRenderer {
  private prev = new Map<PlayerId, { hp: number; score: number }>();
  private popups: Popup[] = [];
  private crashes: CrashFx[] = [];
  private lastElapsed = 0;

  // cache luar-layar
  private readonly bgLayer = new LayerCache();
  private tilesKey = '';
  private roadTile: Tile | null = null;
  private sprites = new Map<string, HTMLCanvasElement>();
  private spritesKey = '';

  draw(ctx: CanvasRenderingContext2D, state: GameState, options: LaneSwitchFrameOptions): void {
    const { width, height, time, insets, reducedMotion } = options;
    if (width <= 0 || height <= 0) return;

    const dpr = ctx.getTransform().a || 1;
    const m = computeMetrics(width, height, insets, dpr);
    this.ensureTiles(m);
    this.checkSpriteCache(m);
    this.track(state, time);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.save();
    const shakeAge = this.crashes.reduce((age, c) => Math.min(age, time - c.born), Infinity);
    if (!reducedMotion && shakeAge < 0.18) {
      const k = (1 - shakeAge / 0.18) * 3;
      ctx.translate(Math.sin(time * 90) * k, Math.cos(time * 77) * k);
    }

    const cam = state.cameraX;
    this.drawBackground(ctx, m, cam, time);
    this.drawStartLine(ctx, m, cam);
    this.drawSkids(ctx, m, state.particles, cam);
    this.drawTraffic(ctx, m, state);
    this.drawPlayers(ctx, m, state, time, reducedMotion);
    this.drawParticles(ctx, m, state.particles, cam);
    this.drawEffects(ctx, m, state, time, reducedMotion);
    ctx.restore();
  }

  /** Mendeteksi tabrakan (nyawa turun) dan poin dekat-celaka (skor naik) dari perubahan state. */
  private track(state: GameState, time: number): void {
    if (state.elapsed < this.lastElapsed - 0.01) {
      this.popups = [];
      this.crashes = [];
      this.prev.clear();
    }
    this.lastElapsed = state.elapsed;

    const next = new Map<PlayerId, { hp: number; score: number }>();
    for (const p of state.players) {
      const before = this.prev.get(p.id);
      if (before && p.hp < before.hp) {
        this.crashes.push({ id: p.id, wx: p.x + Math.cos(p.angle) * 0.5, wy: p.y + Math.sin(p.angle) * 0.5, born: time });
      }
      next.set(p.id, { hp: p.hp, score: p.score });
    }
    this.prev = next;
    this.popups = this.popups.filter((p) => time - p.born < 1.1);
    this.crashes = this.crashes.filter((c) => time - c.born < 0.6);
  }

  // ------------------------------------------------------------ cache

  /** Bangun ulang ubin bergulir hanya saat ukuran / kerapatan piksel berubah (resize). */
  private ensureTiles(m: Metrics): void {
    const key = `${Math.round(m.s * 100)}|${Math.round(m.dpr * 100)}|${Math.round(m.roadTop)}|${Math.round(m.height)}|${fx.level}`;
    if (key === this.tilesKey) return;
    this.tilesKey = key;
    const { s, dpr } = m;
    const roadH = s * WORLD_H;
    this.roadTile = buildTile(ROAD_PERIOD * s, roadH, dpr, (g) => this.paintRoadTile(g, s, roadH));
  }

  private paintRoadTile(g: CanvasRenderingContext2D, s: number, roadH: number): void {
    const period = ROAD_PERIOD * s;
    // Bercak aspal.
    g.strokeStyle = 'rgba(215,245,255,0.42)';
    g.lineWidth = Math.max(1, s * 0.03);
    g.lineCap = 'round';
    for (let i = 0; i < 26; i += 1) {
      const sx = hash(i * 9.3) * period;
      const sy = hash(i * 6.1 + 2) * roadH;
      const w = s * (0.25 + hash(i) * 0.4);
      wrap(period, (dx) => {
        g.beginPath();
        g.moveTo(sx + dx, sy);
        g.quadraticCurveTo(sx + dx + w / 2, sy - s * 0.09, sx + dx + w, sy);
        g.stroke();
      });
    }
  }

  private drawBackground(ctx: CanvasRenderingContext2D, m: Metrics, cam: number, time: number): void {
    const { width, height, roadTop, roadBottom, s } = m;
    ctx.fillStyle = '#07628d';
    ctx.fillRect(-8, -8, width + 16, height + 16);
    const key = `sea|${Math.round(roadTop)}|${Math.round(roadBottom)}|${Math.round(s * 100)}`;
    const ok = this.bgLayer.draw(ctx, width, height, key, (g) => this.paintStaticBackground(g, m));
    if (!ok) this.paintStaticBackground(ctx, m);
    if (this.roadTile) drawTiled(ctx, this.roadTile, m, cam, ROAD_PERIOD, roadTop);
    // Gugusan pulau atas & bawah: diperlebar proporsional bila perlu agar menutup penuh sampai tepi layar atas/bawah
    const baseScale = s / REF;
    if (ready(ART.islandsTop)) {
      const bottomEdgeY = roadTop + s * 0.2;
      const topScale = Math.max(baseScale, bottomEdgeY / ART.islandsTop.naturalHeight);
      const h = ART.islandsTop.naturalHeight * topScale;
      const w = ART.islandsTop.naturalWidth * topScale;
      drawTiled(
        ctx,
        { canvas: ART.islandsTop as unknown as HTMLCanvasElement, w, h },
        m,
        cam,
        w / s,
        bottomEdgeY - h,
      );
    }
    if (ready(ART.islandsBottom)) {
      const topEdgeY = roadBottom - s * 0.1;
      const botScale = Math.max(baseScale, (height - topEdgeY) / ART.islandsBottom.naturalHeight);
      const h = ART.islandsBottom.naturalHeight * botScale;
      const w = ART.islandsBottom.naturalWidth * botScale;
      drawTiled(
        ctx,
        { canvas: ART.islandsBottom as unknown as HTMLCanvasElement, w, h },
        m,
        cam,
        w / s,
        topEdgeY,
      );
    }
    // Burung camar.
    ctx.strokeStyle = '#f8fdff';
    ctx.lineWidth = Math.max(1.5, s * 0.035);
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const span = width + 200;
      const x = ((((hash(i + 3) * span - (cam * s * 0.8 + time * 14)) % span) + span) % span) - 100;
      const y = (i % 2 ? roadBottom + s * 0.25 : roadTop - s * 1.9) + Math.sin(time + i) * s * 0.15;
      const flap = Math.sin(time * 7 + i * 2) * s * 0.05;
      ctx.beginPath();
      ctx.moveTo(x - s * 0.13, y - flap);
      ctx.quadraticCurveTo(x - s * 0.05, y - s * 0.07, x, y);
      ctx.quadraticCurveTo(x + s * 0.05, y - s * 0.07, x + s * 0.13, y - flap);
      ctx.stroke();
    }
  }

  private paintStaticBackground(g: CanvasRenderingContext2D, m: Metrics): void {
    const { width, height, roadTop, roadBottom } = m;
    const at = (y: number): number => clamp(y / height, 0, 1);
    const sea = g.createLinearGradient(0, 0, 0, height);
    // Biru tua di tengah, toska tipis mendekati pantai.
    sea.addColorStop(0, '#0b6c92');
    sea.addColorStop(at(roadTop - 10), '#0a6b91');
    sea.addColorStop(at((roadTop + roadBottom) / 2), '#046190');
    sea.addColorStop(at(roadBottom - 24), '#055a80');
    sea.addColorStop(at(roadBottom + 6), '#0d7c8f');
    sea.addColorStop(1, '#10838f');
    g.fillStyle = sea;
    g.fillRect(-8, -8, width + 16, height + 16);
  }

  private drawStartLine(ctx: CanvasRenderingContext2D, m: Metrics, cam: number): void {
    if (cam >= 30) return;
    const { s, x0, roadTop } = m;
    const sx = x0 + (1.3 - cam) * s;
    if (sx < -s || sx > m.width) return;
    const cell = (s * WORLD_H) / 18;
    for (let row = 0; row < 18; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(255,255,255,0.88)' : 'rgba(10,10,20,0.88)';
        ctx.fillRect(sx + col * cell, roadTop + row * cell, cell, cell);
      }
    }
  }

  // ------------------------------------------------------------ sprite

  /** Sprite kendaraan (+ bayangan lembut) dibuat sekali per ukuran / kerapatan piksel. */
  private sprite(kind: string, key: string, wCss: number, hCss: number, dpr: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement | null {
    const cacheKey = `${kind}|${key}|${Math.round(wCss * dpr)}x${Math.round(hCss * dpr)}`;
    const cached = this.sprites.get(cacheKey);
    if (cached) return cached;
    const canvas = makeCanvas(wCss * dpr, hCss * dpr);
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return null;
    g.setTransform(canvas.width / wCss, 0, 0, canvas.height / hCss, 0, 0);
    g.translate(wCss / 2, hCss / 2);
    g.imageSmoothingQuality = 'high';
    paint(g);
    this.sprites.set(cacheKey, canvas);
    return canvas;
  }

  private checkSpriteCache(m: Metrics): void {
    const key = `${Math.round(m.s * 100)}|${Math.round(m.dpr * 100)}`;
    if (key !== this.spritesKey) {
      this.spritesKey = key;
      this.sprites.clear();
    }
  }

  private shadowSprite(m: Metrics, len: number, wid: number): HTMLCanvasElement | null {
    const pad = Math.max(len, wid) * 0.5;
    const wCss = len + pad * 2;
    const hCss = wid + pad * 2;
    return this.sprite('shadow', '', wCss, hCss, m.dpr, (g) => {
      // Bayangan lembut: digambar di luar kanvas lalu digeser masuk lewat shadowOffset.
      const far = wCss * 3;
      g.shadowColor = 'rgba(0,0,0,0.55)';
      g.shadowBlur = Math.max(2, wid * 0.32) * m.dpr;
      g.shadowOffsetX = far * m.dpr;
      g.shadowOffsetY = 0;
      g.fillStyle = '#000';
      g.beginPath();
      g.roundRect(-len / 2 - far, -wid / 2, len, wid, wid * 0.3);
      g.fill();
    });
  }

  private drawSprite(
    ctx: CanvasRenderingContext2D,
    sprite: HTMLCanvasElement | null,
    cx: number,
    cy: number,
    angle: number,
    wCss: number,
    hCss: number,
    alpha = 1,
  ): void {
    if (!sprite) return;
    ctx.save();
    ctx.translate(cx, cy);
    if (angle) ctx.rotate(angle);
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, -wCss / 2, -hCss / 2, wCss, hCss);
    ctx.restore();
  }

  // ------------------------------------------------------------ kendaraan

  private drawTraffic(ctx: CanvasRenderingContext2D, m: Metrics, state: GameState): void {
    const { s, x0, roadTop, width } = m;
    for (const enemy of state.enemies) {
      if (enemy.dead) continue;
      const sx = x0 + (enemy.x - state.cameraX) * s;
      if (sx < -s * 2 || sx > width + s * 2) continue;
      this.drawEnemy(ctx, m, enemy, sx, roadTop + enemy.y * s);
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, m: Metrics, enemy: Enemy, sx: number, sy: number): void {
    const { s } = m;
    const len = enemy.width * s;
    const wid = enemy.height * s;

    // Bayangan lembut di bawah bodi (digeser sedikit ke bawah-kanan).
    const shadow = this.shadowSprite(m, len, wid);
    this.drawSprite(ctx, shadow, sx + s * 0.03, sy + s * 0.05, 0, len + Math.max(len, wid), wid + Math.max(len, wid), 0.9);

    const art = enemy.type === 'truck' ? ART.log : enemy.type === 'motorcycle' ? ART.rock : ART.barrel;
    const time = performance.now() / 1000 + enemy.id;
    const drawW = len * (enemy.type === 'motorcycle' ? 1.35 : 1.08);
    this.drawRipple(ctx, sx, sy + wid * 0.22, drawW * 0.6, wid * 0.55, time);
    if (!ready(art)) return;
    const float = enemy.type === 'motorcycle' ? 0 : 1;
    const drawH = (drawW * art.naturalHeight) / art.naturalWidth;
    this.drawSprite(ctx, art as unknown as HTMLCanvasElement, sx, sy + Math.sin(time * 2.5) * s * 0.025 * float, Math.sin(time * 1.7) * 0.05 * float, drawW, drawH);
  }

  private drawRipple(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, time: number): void {
    for (let i = 0; i < 2; i += 1) {
      const t = (time * 0.6 + i / 2) % 1;
      ctx.strokeStyle = `rgba(220,248,255,${0.6 * (1 - t)})`;
      ctx.lineWidth = Math.max(1, ry * 0.1);
      ctx.beginPath();
      ctx.ellipse(x, y, rx * (0.9 + t * 0.35), ry * (0.9 + t * 0.35), 0, 0, TAU);
      ctx.stroke();
    }
  }

  /**
   * Membangun sprite kapal beresolusi tajam (progressive multi-step downscale + unsharp mask halus)
   * dan menyimpannya di cache agar tidak blur saat diskalakan kecil di layar.
   */
  private sharpBoatSprite(
    m: Metrics,
    slotIndex: number,
    boat: HTMLImageElement,
    drawW: number,
    drawH: number,
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const superScale = Math.max(m.dpr, 2);
    const targetW = Math.max(2, Math.round(drawW * superScale));
    const targetH = Math.max(2, Math.round(drawH * superScale));
    const key = `boat-sharp:${slotIndex}:${targetW}x${targetH}`;
    const cached = this.sprites.get(key);
    if (cached) return cached;

    // 1. Progressive halving downscale agar garis tepi & detail layar tetap tajam
    let curW = boat.naturalWidth;
    let curH = boat.naturalHeight;
    let src: CanvasImageSource = boat;
    while (curW * 0.5 > targetW && curH * 0.5 > targetH) {
      curW = Math.max(targetW, Math.round(curW * 0.5));
      curH = Math.max(targetH, Math.round(curH * 0.5));
      const step = document.createElement('canvas');
      step.width = curW;
      step.height = curH;
      const sg = step.getContext('2d');
      if (!sg) break;
      sg.imageSmoothingEnabled = true;
      sg.imageSmoothingQuality = 'high';
      sg.drawImage(src, 0, 0, curW, curH);
      src = step;
    }

    const out = document.createElement('canvas');
    out.width = targetW;
    out.height = targetH;
    const og = out.getContext('2d');
    if (!og) return null;
    og.imageSmoothingEnabled = true;
    og.imageSmoothingQuality = 'high';
    og.drawImage(src, 0, 0, targetW, targetH);

    // 2. Penajaman unsharp-mask halus (3x3) khusus RGB agar outline & detail kapal sangat jelas
    try {
      const img = og.getImageData(0, 0, targetW, targetH);
      const d = img.data;
      const copy = new Uint8ClampedArray(d);
      const amount = 0.45;
      for (let y = 1; y < targetH - 1; y += 1) {
        for (let x = 1; x < targetW - 1; x += 1) {
          const i = (y * targetW + x) * 4;
          if (copy[i + 3] < 24) continue;
          const up = i - targetW * 4;
          const dn = i + targetW * 4;
          const lf = i - 4;
          const rt = i + 4;
          for (let c = 0; c < 3; c += 1) {
            const center = copy[i + c];
            const blur = (copy[up + c] + copy[dn + c] + copy[lf + c] + copy[rt + c]) * 0.25;
            d[i + c] = Math.max(0, Math.min(255, Math.round(center + (center - blur) * amount)));
          }
        }
      }
      og.putImageData(img, 0, 0);
    } catch {
      // Abaikan bila lingkungan tidak mengizinkan getImageData
    }

    this.sprites.set(key, out);
    return out;
  }

  private drawPlayers(
    ctx: CanvasRenderingContext2D,
    m: Metrics,
    state: GameState,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { s, x0, roadTop, roadBottom } = m;
    const alive = state.players.filter((p) => p.alive).sort((a, b) => a.y - b.y);
    const len = s * CONFIG.CAR_LENGTH;

    ctx.save();
    ctx.beginPath();
    ctx.rect(-8, roadTop - s, m.width + 16, roadBottom - roadTop + s * 2);
    ctx.clip();

    for (const p of alive) {
      const cx = x0 + (p.x - state.cameraX) * s;
      const cy = roadTop + p.y * s;

      // Asap knalpot / semprotan tipis di belakang mobil.
      const blink = p.invuln > 0 && Math.floor(time * 14) % 2 === 0 ? 0.45 : 1;
      const boatIdx = boatIndexByColor(p.color);
      const boat = [ART.boat1, ART.boat2, ART.boat3, ART.boat4][boatIdx] ?? ART.boat1;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(p.angle);
      if (ready(ART.wake)) {
        const w = s * 1.6 * clamp(0.45 + p.speed * 0.4, 0.45, 1.2);
        const h = s * 0.62 * (reducedMotion ? 1 : 1 + Math.sin(time * 13 + p.y * 5) * 0.08);
        ctx.drawImage(ART.wake, -len * 0.5 - w, -h / 2, w, h);
      }
      if (ready(boat)) {
        const w = len * 1.72;
        const h = (w * boat.naturalHeight) / boat.naturalWidth;
        const sharp = this.sharpBoatSprite(m, boatIdx, boat, w, h);
        ctx.globalAlpha = blink;
        ctx.drawImage(sharp ?? boat, -w / 2, -h / 2, w, h);
      }
      ctx.restore();
    }
    ctx.restore();

    // Label pemain di atas mobil (di luar clip supaya tidak terpotong).
    ctx.font = `800 ${Math.max(9, Math.round(s * 0.17))}px "Space Grotesk", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of alive) {
      const cx = x0 + (p.x - state.cameraX) * s;
      const cy = roadTop + p.y * s;
      const tagW = s * 0.42;
      const tagH = s * 0.22;
      const ty = cy - len * 0.66 - tagH * 0.4;
      ctx.fillStyle = 'rgba(8,6,14,0.78)';
      ctx.beginPath();
      ctx.roundRect(cx - tagW / 2 - 1, ty - tagH / 2 - 1, tagW + 2, tagH + 2, tagH / 2 + 1);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(cx - tagW / 2, ty - tagH / 2, tagW, tagH, tagH / 2);
      ctx.fill();
      ctx.fillStyle = '#120a06';
      ctx.fillText(p.shortName, cx, ty + 0.5);
    }
  }

  // ------------------------------------------------------------ efek

  /** Jejak skid: goresan gelap tipis yang diam di aspal (ikut bergulir bersama jalan). */
  private drawSkids(ctx: CanvasRenderingContext2D, m: Metrics, particles: readonly Particle[], cam: number): void {
    if (fx.level < 1) return;
    const { s, x0, roadTop, width } = m;
    ctx.fillStyle = '#e8fbff';
    for (const p of particles) {
      if (p.kind !== 'skid') continue;
      const x = x0 + (p.x - cam) * s;
      if (x < -s || x > width + s) continue;
      const y = roadTop + p.y * s;
      const life = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = 0.42 * life;
      const len = s * 0.16;
      const thick = Math.max(2, s * 0.06);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.rot);
      ctx.fillRect(-len / 2, -thick / 2, len, thick);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  private drawParticles(ctx: CanvasRenderingContext2D, m: Metrics, particles: readonly Particle[], cam: number): void {
    const { s, x0, roadTop, width } = m;
    for (const p of particles) {
      if (p.kind === 'skid') continue;
      const x = x0 + (p.x - cam) * s;
      if (x < -s || x > width + s) continue;
      const y = roadTop + p.y * s;
      const life = clamp(p.life / p.maxLife, 0, 1);
      if (p.kind === 'spray') {
        ctx.globalAlpha = 0.22 * life;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, y, p.size * (1.6 - life * 0.6), 0, TAU);
        ctx.fill();
        continue;
      }
      const size = p.size * (0.6 + life * 0.6);
      ctx.globalAlpha = life;
      ctx.fillStyle = p.color;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  private drawEffects(
    ctx: CanvasRenderingContext2D,
    m: Metrics,
    state: GameState,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { s, x0, roadTop } = m;

    // Gelombang kejut tabrakan.
    for (const c of this.crashes) {
      const t = clamp((time - c.born) / 0.5, 0, 1);
      const x = x0 + (c.wx - state.cameraX) * s;
      const y = roadTop + c.wy * s;
      ctx.strokeStyle = `rgba(255,214,140,${0.8 * (1 - t)})`;
      ctx.lineWidth = Math.max(2, s * 0.08 * (1 - t));
      ctx.beginPath();
      ctx.arc(x, y, s * (0.25 + t * 0.9), 0, TAU);
      ctx.stroke();
    }

    // Poin dekat-celaka melayang di atas mobil.
    ctx.font = `800 ${Math.max(11, Math.round(s * 0.24))}px "Bricolage Grotesque", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const pop of this.popups) {
      const player = state.players.find((p) => p.id === pop.id);
      if (!player || !player.alive) continue;
      const t = clamp((time - pop.born) / 1.1, 0, 1);
      const rise = reducedMotion ? 0 : t * s * 0.7;
      const x = x0 + (player.x - state.cameraX) * s;
      const y = roadTop + player.y * s - s * 0.62 - rise;
      ctx.globalAlpha = 1 - t * t;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(8,6,14,0.85)';
      ctx.strokeText(pop.text, x, y);
      ctx.fillStyle = player.color;
      ctx.fillText(pop.text, x, y);
    }
    ctx.globalAlpha = 1;
  }
}

export type { Player };
