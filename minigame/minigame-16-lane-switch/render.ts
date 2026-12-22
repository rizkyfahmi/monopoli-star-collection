import { LayerCache } from '../layerCache';
import { fx } from '../renderQuality';
import { CONFIG } from './config';
import type { Enemy, GameState, Particle, Player, PlayerId } from './types';
import { WORLD_H } from './types';
import type { SafeInsets } from './viewport';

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

const TAU = Math.PI * 2;

/** Jarak vertikal yang disisihkan untuk HUD (tombol jeda, jarak, nyawa) di tengah atas. */
const HUD_SPACE = 88;
/** Lebar dunia yang terlihat (satuan dunia) pada layar landscape umum. */
const VIEW_UNITS = 13.5;
/** Periode ubin bergulir (satuan dunia). Semua unsur berulang membagi periode ini. */
const STEP = 1.4; // jarak tiang pagar / pohon
const ROAD_PERIOD = STEP * 4; // 5.6: lampu jalan tiap 4 langkah, marka tiap 2 langkah
const SCENERY_PERIOD = STEP * 12; // 16.8: 12 langkah pemandangan acak
const MAX_TILE_PX = 4096;

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const hash = (n: number): number => {
  const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
};

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Mengalikan kecerahan warna #rrggbb. */
const shade = (hex: string, f: number): string => {
  const [r, g, b] = rgb(hex);
  const c = (v: number): number => clamp(Math.round(v * f), 0, 255);
  return `rgb(${c(r)},${c(g)},${c(b)})`;
};

/** Warna mobil lalu lintas: netral (abu / perak / putih / hitam) agar tidak tertukar dengan merah, kuning, hijau, biru milik pemain. */
const TRAFFIC = ['#94a3b8', '#e5e7eb', '#475569', '#1f2937', '#a8a29e', '#78716c'] as const;
const trafficColor = (id: number): string => TRAFFIC[Math.floor(hash(id * 3.17) * TRAFFIC.length) % TRAFFIC.length] as string;

const computeMetrics = (width: number, height: number, insets: SafeInsets, dpr: number): Metrics => {
  const availW = Math.max(160, width - insets.left - insets.right);
  const areaTop = insets.top + HUD_SPACE;
  const areaBottom = height - insets.bottom - 8;
  const areaH = Math.max(120, areaBottom - areaTop);
  const s = Math.max(24, Math.min(areaH / 4, availW / VIEW_UNITS));
  const roadH = s * WORLD_H;
  const roadTop = areaTop + (areaH - roadH) / 2;
  return { s, x0: insets.left + availW * 0.26, roadTop, roadBottom: roadTop + roadH, width, height, dpr };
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

// ------------------------------------------------------------------ gambar kendaraan

interface CarStyle {
  body: string;
  edge: string;
  stripe: boolean;
}

/** Mobil sedan menghadap kanan, berpusat di (0, 0). */
const paintCar = (g: CanvasRenderingContext2D, len: number, wid: number, style: CarStyle): void => {
  const hl = len / 2;
  const hw = wid / 2;
  const r = hw * 0.55;

  // Bodi.
  const body = g.createLinearGradient(0, -hw, 0, hw);
  body.addColorStop(0, shade(style.body, 1.22));
  body.addColorStop(0.5, style.body);
  body.addColorStop(1, shade(style.body, 0.68));
  g.fillStyle = body;
  g.beginPath();
  g.roundRect(-hl, -hw, len, wid, r);
  g.fill();
  g.lineWidth = Math.max(1, wid * 0.05);
  g.strokeStyle = style.edge;
  g.stroke();

  // Kilau kap mesin / bagasi.
  const sheen = g.createLinearGradient(-hl, 0, hl, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sheen;
  g.beginPath();
  g.roundRect(-hl, -hw, len, wid * 0.46, r);
  g.fill();

  // Garis balap.
  if (style.stripe) {
    g.fillStyle = 'rgba(255,255,255,0.3)';
    g.fillRect(-hl + len * 0.05, -wid * 0.055, len * 0.9, wid * 0.11);
  }

  // Kabin: kaca gelap + atap berwarna.
  g.fillStyle = '#0a1020';
  g.beginPath();
  g.roundRect(-len * 0.22, -hw * 0.74, len * 0.48, wid * 0.74, wid * 0.14);
  g.fill();
  g.fillStyle = shade(style.body, 1.08);
  g.beginPath();
  g.roundRect(-len * 0.11, -hw * 0.74, len * 0.25, wid * 0.74, wid * 0.08);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.2)';
  g.fillRect(len * 0.2, -hw * 0.6, len * 0.025, wid * 0.6);

  // Lampu depan dan belakang.
  const headX = hl - len * 0.07;
  const tailX = -hl + len * 0.05;
  g.fillStyle = '#fffbe0';
  for (const sign of [-1, 1]) {
    g.beginPath();
    g.ellipse(headX, sign * hw * 0.6, len * 0.055, wid * 0.12, 0, 0, TAU);
    g.fill();
  }
  g.fillStyle = '#ff2d2d';
  for (const sign of [-1, 1]) {
    g.beginPath();
    g.ellipse(tailX, sign * hw * 0.6, len * 0.04, wid * 0.12, 0, 0, TAU);
    g.fill();
  }
};

/** Truk: bak panjang di belakang, kabin berwarna di depan. */
const paintTruck = (g: CanvasRenderingContext2D, len: number, wid: number, color: string): void => {
  const hl = len / 2;
  const hw = wid / 2;
  const trailer = g.createLinearGradient(0, -hw, 0, hw);
  trailer.addColorStop(0, '#e2e8f0');
  trailer.addColorStop(1, '#94a3b8');
  g.fillStyle = trailer;
  g.beginPath();
  g.roundRect(-hl, -hw, len * 0.66, wid, 3);
  g.fill();
  g.strokeStyle = 'rgba(15,23,42,0.28)';
  g.lineWidth = 1;
  for (let i = 1; i < 5; i += 1) {
    const x = -hl + (len * 0.66 * i) / 5;
    g.beginPath();
    g.moveTo(x, -hw + 1);
    g.lineTo(x, hw - 1);
    g.stroke();
  }
  const cab = g.createLinearGradient(0, -hw, 0, hw);
  cab.addColorStop(0, shade(color, 1.25));
  cab.addColorStop(1, shade(color, 0.7));
  g.fillStyle = cab;
  g.beginPath();
  g.roundRect(-hl + len * 0.68, -hw * 0.92, len * 0.32, wid * 0.92, wid * 0.18);
  g.fill();
  g.fillStyle = '#0a1020';
  g.fillRect(hl - len * 0.14, -hw * 0.7, len * 0.09, wid * 0.7);
  g.fillStyle = '#ff2d2d';
  g.fillRect(-hl, -hw * 0.8, 2, wid * 0.3);
  g.fillRect(-hl, hw * 0.5, 2, wid * 0.3);
};

/** Motor: badan ramping dengan pengendara. */
const paintBike = (g: CanvasRenderingContext2D, len: number, wid: number, color: string): void => {
  const hl = len / 2;
  g.fillStyle = '#0f172a';
  g.beginPath();
  g.roundRect(-hl, -wid * 0.12, len, wid * 0.24, wid * 0.12);
  g.fill();
  g.fillStyle = shade(color, 1.4);
  g.beginPath();
  g.ellipse(-len * 0.04, 0, len * 0.26, wid * 0.3, 0, 0, TAU);
  g.fill();
  g.fillStyle = '#e2e8f0';
  g.beginPath();
  g.arc(len * 0.08, 0, wid * 0.2, 0, TAU);
  g.fill();
  g.fillStyle = '#fffbe0';
  g.fillRect(hl - 2, -wid * 0.06, 3, wid * 0.12);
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
  private railTile: Tile | null = null;
  private sceneryTop: Tile | null = null;
  private sceneryBottom: Tile | null = null;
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
    this.drawHeadlights(ctx, m, state);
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
      if (before) {
        if (p.hp < before.hp) {
          this.crashes.push({ id: p.id, wx: p.x + Math.cos(p.angle) * 0.5, wy: p.y + Math.sin(p.angle) * 0.5, born: time });
        } else if (p.alive && p.score - before.score >= CONFIG.SCORE_NEAR_MISS - 1) {
          this.popups.push({ id: p.id, text: `+${CONFIG.SCORE_NEAR_MISS}`, born: time });
        }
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
    const railH = Math.max(4, s * 0.11);

    // Ubin jalan: bercak aspal, marka jalur putus-putus, kolam cahaya lampu jalan.
    this.roadTile = buildTile(ROAD_PERIOD * s, roadH, dpr, (g) => this.paintRoadTile(g, s, roadH));

    // Ubin pagar pengaman: tiang + lampu pantul (dipakai di sisi atas dan bawah).
    this.railTile = buildTile(ROAD_PERIOD * s, railH + s * 0.04, dpr, (g) => this.paintRailTile(g, s, railH));

    // Ubin pemandangan tepi jalan (acak berulang tiap 16,8 satuan): atas dan bawah.
    const topH = Math.max(1, m.roadTop - railH - s * 0.04);
    const botH = Math.max(1, m.height - m.roadBottom - railH - s * 0.04);
    this.sceneryTop = buildTile(SCENERY_PERIOD * s, topH, dpr, (g) => this.paintScenery(g, s, topH, -1));
    this.sceneryBottom = buildTile(SCENERY_PERIOD * s, botH, dpr, (g) => this.paintScenery(g, s, botH, 1));
  }

  private paintRoadTile(g: CanvasRenderingContext2D, s: number, roadH: number): void {
    const period = ROAD_PERIOD * s;
    // Bercak aspal.
    for (let i = 0; i < 14; i += 1) {
      const r = hash(i * 4.31 + 1.7);
      const lane = Math.floor(hash(i * 1.77) * 4);
      const sx = (i / 14 + hash(i * 9.3) / 14) * period;
      const sy = (lane + 0.2 + hash(i * 6.1) * 0.6) * s;
      g.fillStyle = r > 0.78 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.035)';
      wrap(period, (dx) => {
        g.beginPath();
        g.ellipse(sx + dx, sy, s * (0.2 + r * 0.35), s * 0.07, 0, 0, TAU);
        g.fill();
      });
    }

    // Kolam cahaya lampu jalan di aspal (atas dan bawah).
    for (const side of [-1, 1]) {
      const cy = side < 0 ? 0.5 * s : roadH - 0.5 * s;
      const cx = period * 0.25;
      wrap(period, (dx) => {
        const pool = g.createRadialGradient(cx + dx, cy, 0, cx + dx, cy, s * 2.2);
        pool.addColorStop(0, 'rgba(253,224,138,0.2)');
        pool.addColorStop(1, 'rgba(253,224,138,0)');
        g.fillStyle = pool;
        g.fillRect(cx + dx - s * 2.2, 0, s * 4.4, roadH);
      });
    }

    // Marka jalur: putus-putus tiap 2 langkah (2,8), garis tengah kuning.
    const dashPeriod = STEP * 2 * s;
    const lineH = Math.max(2, s * 0.05);
    for (let b = 1; b < 4; b += 1) {
      g.fillStyle = b === 2 ? 'rgba(251,191,36,0.78)' : 'rgba(255,255,255,0.5)';
      for (let k = 0; k < 2; k += 1) {
        g.fillRect(k * dashPeriod + dashPeriod * 0.1, b * s - lineH / 2, s * 0.95, lineH);
      }
    }
  }

  private paintRailTile(g: CanvasRenderingContext2D, s: number, railH: number): void {
    const period = ROAD_PERIOD * s;
    const postStep = STEP * s;
    for (let k = 0; k < 4; k += 1) {
      const px = k * postStep + postStep * 0.5;
      g.fillStyle = '#334155';
      g.fillRect(px - s * 0.03, 0, s * 0.06, railH + s * 0.04);
      if (k % 2 === 0) {
        g.fillStyle = '#ff8a3d';
        g.fillRect(px - s * 0.05, s * 0.02 + railH * 0.25, s * 0.1, railH * 0.5);
      }
    }
    void period;
  }

  private paintScenery(g: CanvasRenderingContext2D, s: number, h: number, side: -1 | 1): void {
    const period = SCENERY_PERIOD * s;
    // Strip rumput terang-gelap: petunjuk gerak (periode 2 langkah).
    g.fillStyle = 'rgba(255,255,255,0.035)';
    for (let k = 0; k < 6; k += 1) g.fillRect(k * STEP * 2 * s, 0, STEP * s, h);

    // Garis dasar tepi jalan: sisi atas tepi di y = h, sisi bawah tepi di y = 0.
    const edge = side < 0 ? h : 0;
    const detailed = fx.level >= 1;

    for (let i = 0; i < 12; i += 1) {
      const seed = i * 7.13 + side * 31.7;
      const r1 = hash(seed);
      const r2 = hash(seed + 5.5);
      const r3 = hash(seed + 9.1);
      const sx = (i * STEP + r1 * 0.8) * s;

      // Tiang lampu jalan tiap 4 langkah (dua kali di sepanjang ubin tidak; 3 kali per ubin).
      if (i % 4 === 0) {
        const lx = i * STEP * s + (ROAD_PERIOD * s * 0.25);
        const poleY = edge + side * 0.3 * s;
        g.strokeStyle = '#475569';
        g.lineWidth = Math.max(2, s * 0.05);
        g.beginPath();
        g.moveTo(lx, poleY);
        g.lineTo(lx, edge - side * 0.05 * s);
        g.stroke();
        g.fillStyle = '#1e293b';
        g.beginPath();
        g.arc(lx, poleY, s * 0.09, 0, TAU);
        g.fill();
        const halo = g.createRadialGradient(lx, edge - side * 0.05 * s, 0, lx, edge - side * 0.05 * s, s * 0.9);
        halo.addColorStop(0, 'rgba(253,224,138,0.35)');
        halo.addColorStop(1, 'rgba(253,224,138,0)');
        g.fillStyle = halo;
        g.fillRect(lx - s * 0.9, edge - side * 0.95 * s, s * 1.8, s * 1.8);
        g.fillStyle = '#fde68a';
        g.beginPath();
        g.arc(lx, edge - side * 0.05 * s, s * 0.07, 0, TAU);
        g.fill();
        continue;
      }

      const dist = (0.55 + r3 * 0.95) * s;
      const cy = edge + side * (0.22 * s + dist);
      if (r2 < 0.6) {
        const radius = (0.34 + r1 * 0.26) * s;
        if (cy + radius < 0 || cy - radius > h) continue;
        wrap(period, (dx) => {
          g.fillStyle = 'rgba(0,0,0,0.35)';
          g.beginPath();
          g.arc(sx + dx + 4, cy + 5, radius, 0, TAU);
          g.fill();
          if (detailed) {
            const canopy = g.createRadialGradient(sx + dx - radius * 0.3, cy - radius * 0.3, radius * 0.1, sx + dx, cy, radius);
            canopy.addColorStop(0, '#3b9255');
            canopy.addColorStop(1, '#14532d');
            g.fillStyle = canopy;
          } else {
            g.fillStyle = '#1f7040';
          }
          g.beginPath();
          g.arc(sx + dx, cy, radius, 0, TAU);
          g.fill();
        });
      } else if (r2 < 0.84) {
        const radius = (0.2 + r1 * 0.14) * s;
        if (cy + radius < 0 || cy - radius > h) continue;
        wrap(period, (dx) => {
          g.fillStyle = '#1b6137';
          g.beginPath();
          g.arc(sx + dx, cy, radius, 0, TAU);
          g.fill();
          g.fillStyle = 'rgba(134,239,172,0.2)';
          g.beginPath();
          g.arc(sx + dx - radius * 0.3, cy - radius * 0.3, radius * 0.45, 0, TAU);
          g.fill();
        });
      } else if (r2 > 0.9) {
        // Papan reklame bercahaya.
        const bw = 1.3 * s;
        const bh = 0.46 * s;
        if (cy + bh < 0 || cy - bh > h) continue;
        wrap(period, (dx) => {
          g.fillStyle = '#1e293b';
          g.fillRect(sx + dx - bw * 0.35, cy - bh * 0.1, s * 0.06, bh * 1.1);
          g.fillRect(sx + dx + bw * 0.3, cy - bh * 0.1, s * 0.06, bh * 1.1);
          const panel = g.createLinearGradient(sx + dx - bw / 2, 0, sx + dx + bw / 2, 0);
          panel.addColorStop(0, '#ec4899');
          panel.addColorStop(1, '#ff6b35');
          g.fillStyle = panel;
          g.beginPath();
          g.roundRect(sx + dx - bw / 2, cy - bh / 2, bw, bh, 4);
          g.fill();
          g.fillStyle = 'rgba(255,255,255,0.75)';
          g.fillRect(sx + dx - bw * 0.36, cy - bh * 0.12, bw * 0.72, bh * 0.1);
          g.fillRect(sx + dx - bw * 0.36, cy + bh * 0.1, bw * 0.46, bh * 0.1);
        });
      }
    }
  }

  // ------------------------------------------------------------ latar

  private drawBackground(ctx: CanvasRenderingContext2D, m: Metrics, cam: number, time: number): void {
    const { width, height, roadTop, roadBottom, s } = m;
    const roadH = roadBottom - roadTop;
    const railH = Math.max(4, s * 0.11);
    const railGap = s * 0.04;

    // 1. Lapisan statis (disalin sekali per frame dari canvas luar-layar). Isi dasar menutup tepi saat kamera bergetar.
    ctx.fillStyle = '#0a1013';
    ctx.fillRect(-8, -8, width + 16, height + 16);
    const key = `${Math.round(roadTop)}|${Math.round(roadBottom)}|${Math.round(s * 100)}|${fx.level >= 1 ? 1 : 0}`;
    const ok = this.bgLayer.draw(ctx, width, height, key, (g) => this.paintStaticBackground(g, m));
    if (!ok) this.paintStaticBackground(ctx, m);

    // 2. Ubin bergulir: pemandangan, jalan, pagar.
    if (this.sceneryTop) drawTiled(ctx, this.sceneryTop, m, cam, SCENERY_PERIOD, 0);
    if (this.sceneryBottom) drawTiled(ctx, this.sceneryBottom, m, cam, SCENERY_PERIOD, roadBottom + railGap + railH);
    if (this.roadTile) drawTiled(ctx, this.roadTile, m, cam, ROAD_PERIOD, roadTop);
    if (this.railTile) {
      drawTiled(ctx, this.railTile, m, cam, ROAD_PERIOD, roadTop - railH - railGap);
      drawTiled(ctx, this.railTile, m, cam, ROAD_PERIOD, roadBottom);
    }

    // 3. Denyut neon tipis di tepi jalan (hanya alpha, tanpa menggambar ulang gradien).
    if (fx.level >= 1) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 2);
      ctx.fillStyle = `rgba(255,107,53,${0.05 + pulse * 0.03})`;
      ctx.fillRect(0, roadTop - s * 0.4, width, s * 0.4);
      ctx.fillRect(0, roadBottom, width, s * 0.4);
    }
    void roadH;
  }

  /** Bagian latar yang tidak bergulir: tanah, aspal dasar, garis tepi, batang pagar. */
  private paintStaticBackground(g: CanvasRenderingContext2D, m: Metrics): void {
    const { width, height, roadTop, roadBottom, s } = m;
    const roadH = roadBottom - roadTop;

    g.fillStyle = '#0a1013';
    g.fillRect(-8, -8, width + 16, height + 16);

    const top = g.createLinearGradient(0, 0, 0, roadTop);
    top.addColorStop(0, '#0a1013');
    top.addColorStop(1, '#173023');
    g.fillStyle = top;
    g.fillRect(-8, -8, width + 16, roadTop + 8);

    const bottom = g.createLinearGradient(0, roadBottom, 0, height);
    bottom.addColorStop(0, '#173023');
    bottom.addColorStop(1, '#0a1013');
    g.fillStyle = bottom;
    g.fillRect(-8, roadBottom, width + 16, height - roadBottom + 8);

    // Aspal.
    const asphalt = g.createLinearGradient(0, roadTop, 0, roadBottom);
    asphalt.addColorStop(0, '#272433');
    asphalt.addColorStop(0.5, '#2e2a3c');
    asphalt.addColorStop(1, '#232030');
    g.fillStyle = asphalt;
    g.fillRect(-8, roadTop, width + 16, roadH);

    // Bayangan lembut pagar jatuh ke aspal.
    const shadowTop = g.createLinearGradient(0, roadTop, 0, roadTop + s * 0.35);
    shadowTop.addColorStop(0, 'rgba(0,0,0,0.35)');
    shadowTop.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = shadowTop;
    g.fillRect(-8, roadTop, width + 16, s * 0.35);
    const shadowBottom = g.createLinearGradient(0, roadBottom - s * 0.35, 0, roadBottom);
    shadowBottom.addColorStop(0, 'rgba(0,0,0,0)');
    shadowBottom.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = shadowBottom;
    g.fillRect(-8, roadBottom - s * 0.35, width + 16, s * 0.35);

    // Garis tepi jalan.
    const edgeH = Math.max(2, s * 0.07);
    g.fillStyle = 'rgba(255,255,255,0.82)';
    g.fillRect(-8, roadTop + s * 0.04, width + 16, edgeH);
    g.fillRect(-8, roadBottom - s * 0.04 - edgeH, width + 16, edgeH);

    // Batang pagar pengaman (tiang dan lampu pantul ada di ubin bergulir).
    const railH = Math.max(4, s * 0.11);
    for (const side of [-1, 1]) {
      const yRail = side < 0 ? roadTop - railH - s * 0.04 : roadBottom + s * 0.04;
      const rail = g.createLinearGradient(0, yRail, 0, yRail + railH);
      rail.addColorStop(0, '#e2e8f0');
      rail.addColorStop(1, '#64748b');
      g.fillStyle = rail;
      g.fillRect(-8, yRail, width + 16, railH);
    }
  }

  private drawStartLine(ctx: CanvasRenderingContext2D, m: Metrics, cam: number): void {
    if (cam >= 30) return;
    const { s, x0, roadTop } = m;
    const sx = x0 + (1.3 - cam) * s;
    if (sx < -s || sx > m.width) return;
    const cell = s * 0.22;
    for (let row = 0; row < 16; row += 1) {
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
    const { s, dpr } = m;
    const len = enemy.width * s;
    const wid = enemy.height * s;
    const pad = Math.max(len, wid) * 0.12;
    const wCss = len + pad * 2;
    const hCss = wid + pad * 2;

    // Bayangan lembut di bawah bodi (digeser sedikit ke bawah-kanan).
    const shadow = this.shadowSprite(m, len, wid);
    this.drawSprite(ctx, shadow, sx + s * 0.03, sy + s * 0.05, 0, len + Math.max(len, wid), wid + Math.max(len, wid), 0.9);

    let body: string = enemy.color;
    let kind: string = enemy.type;
    if (enemy.type === 'car') {
      body = trafficColor(enemy.id);
      kind = `car-${body}`;
    }
    const sprite = this.sprite(kind, `${len.toFixed(1)}`, wCss, hCss, dpr, (g) => {
      if (enemy.type === 'truck') paintTruck(g, len, wid, enemy.color);
      else if (enemy.type === 'motorcycle') paintBike(g, len, wid, enemy.color);
      else paintCar(g, len, wid, { body, edge: shade(body, 0.4), stripe: false });
    });
    this.drawSprite(ctx, sprite, sx, sy, 0, wCss, hCss);
  }

  /** Sorot lampu depan di bawah mobil pemain, mengikuti arah hadap. */
  private drawHeadlights(ctx: CanvasRenderingContext2D, m: Metrics, state: GameState): void {
    if (fx.level < 1) return;
    const { s, x0, roadTop, dpr } = m;
    const reach = s * 3.2;
    const beam = this.sprite('beam', '', reach, s * 1.1, dpr, (g) => {
      g.translate(-reach / 2, 0);
      const grad = g.createLinearGradient(0, 0, reach, 0);
      grad.addColorStop(0, 'rgba(255,244,190,0.26)');
      grad.addColorStop(1, 'rgba(255,244,190,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, -s * 0.14);
      g.lineTo(reach, -s * 0.5);
      g.lineTo(reach, s * 0.5);
      g.lineTo(0, s * 0.14);
      g.closePath();
      g.fill();
    });
    const front = s * CONFIG.CAR_LENGTH * 0.5;
    for (const p of state.players) {
      if (!p.alive) continue;
      const cx = x0 + (p.x - state.cameraX) * s;
      const cy = roadTop + p.y * s;
      const bx = cx + Math.cos(p.angle) * (front + reach / 2);
      const by = cy + Math.sin(p.angle) * (front + reach / 2);
      this.drawSprite(ctx, beam, bx, by, p.angle, reach, s * 1.1);
    }
  }

  /** Lampu rem menyala terang di bagian belakang mobil (ikut kemiringan badan). */
  private drawBrakeLights(ctx: CanvasRenderingContext2D, cx: number, cy: number, angle: number, len: number, wid: number, brake: number): void {
    if (brake < 0.05) return;
    const tailX = -len / 2 + len * 0.05;
    const side = wid / 2 * 0.6;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    for (const sign of [-1, 1]) {
      // Cahaya merah menyebar ke belakang.
      const glow = ctx.createRadialGradient(tailX, sign * side, 0, tailX, sign * side, len * 0.5);
      glow.addColorStop(0, `rgba(255,40,40,${0.75 * brake})`);
      glow.addColorStop(1, 'rgba(255,40,40,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(tailX - len * 0.5, sign * side - len * 0.5, len * 0.9, len);
      // Lampu rem terang.
      ctx.globalAlpha = Math.min(1, 0.4 + brake);
      ctx.fillStyle = '#ff4a3d';
      ctx.beginPath();
      ctx.ellipse(tailX, sign * side, len * 0.055, wid * 0.14, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffd0c8';
      ctx.beginPath();
      ctx.ellipse(tailX, sign * side, len * 0.025, wid * 0.07, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  private drawPlayers(
    ctx: CanvasRenderingContext2D,
    m: Metrics,
    state: GameState,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { s, x0, roadTop, roadBottom, dpr } = m;
    const alive = state.players.filter((p) => p.alive).sort((a, b) => a.y - b.y);
    const len = s * CONFIG.CAR_LENGTH;
    const wid = s * CONFIG.CAR_WIDTH;
    const pad = Math.max(len, wid) * 0.12;
    const wCss = len + pad * 2;
    const hCss = wid + pad * 2;
    const shadow = this.shadowSprite(m, len, wid);
    const animate = state.phase === 'PLAYING' && !reducedMotion;
    const glow = fx.level >= 1;

    ctx.save();
    ctx.beginPath();
    ctx.rect(-8, roadTop - s, m.width + 16, roadBottom - roadTop + s * 2);
    ctx.clip();

    for (const p of alive) {
      const cx = x0 + (p.x - state.cameraX) * s;
      const cy = roadTop + p.y * s;

      // Asap knalpot / semprotan tipis di belakang mobil.
      if (glow && animate && p.speed > 0.25) {
        const back = p.angle + Math.PI;
        for (let k = 0; k < 3; k += 1) {
          const phase = (time * 3 + k / 3) % 1;
          const dist = len / 2 + phase * len * 0.7;
          ctx.fillStyle = `rgba(226,232,240,${0.16 * (1 - phase) * Math.min(1, p.speed)})`;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(back) * dist, cy + Math.sin(back) * dist, wid * (0.08 + phase * 0.12), 0, TAU);
          ctx.fill();
        }
      }

      // Bayangan lembut + cincin warna pemain di bawah mobil agar mudah dikenali.
      this.drawSprite(ctx, shadow, cx + s * 0.03, cy + s * 0.05, p.angle, len + Math.max(len, wid), wid + Math.max(len, wid), 0.95);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.arc(cx, cy, len * 0.62, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Berkedip saat kebal setelah menabrak rintangan.
      const blink = p.invuln > 0 && Math.floor(time * 14) % 2 === 0 ? 0.45 : 1;
      const sprite = this.sprite(`player-${p.id}`, p.color, wCss, hCss, dpr, (g) => {
        paintCar(g, len, wid, { body: p.color, edge: p.outline, stripe: true });
      });
      // Mengerem: badan sedikit "menunduk" (memendek) agar terasa menahan laju.
      const dip = 1 - 0.06 * p.brake;
      this.drawSprite(ctx, sprite, cx, cy, p.angle, wCss * dip, hCss, blink);
      this.drawBrakeLights(ctx, cx, cy, p.angle, len * dip, wid, p.brake);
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
      const ty = cy - Math.max(len, wid) * 0.62 - tagH * 0.6;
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
    ctx.fillStyle = '#05060a';
    for (const p of particles) {
      if (p.kind !== 'skid') continue;
      const x = x0 + (p.x - cam) * s;
      if (x < -s || x > width + s) continue;
      const y = roadTop + p.y * s;
      const life = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = 0.42 * life;
      const len = s * 0.16;
      const thick = Math.max(1.5, s * 0.03);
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


