import { fx } from '../renderQuality';
import { CONFIG } from './config';
import type { Enemy, GameState, Particle, Player, PlayerId } from './types';
import { LANES } from './types';
import type { SafeInsets } from './viewport';

/**
 * Renderer Lane Switch (pandangan dari atas, mobil menghadap ke kanan, jalan bergulir ke kanan).
 *
 * Dunia: sumbu x = jarak tempuh (meter), sumbu y = 0..4 (4 jalur setinggi 1 satuan).
 * Posisi mobil pemain di layar = x0 + (distance - cameraX) * s, jadi mobil yang tertinggal tampil di kiri
 * dan yang tancap gas tampil di kanan, persis seperti batas yang dipakai engine.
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
}

const TAU = Math.PI * 2;

/** Jarak vertikal yang disisihkan untuk HUD (tombol jeda, jarak, nyawa) di tengah atas. */
const HUD_SPACE = 88;
/** Lebar dunia yang terlihat (satuan dunia) pada layar landscape umum. */
const VIEW_UNITS = 13.5;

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

/** Warna mobil lalu lintas (sengaja tidak memakai oranye/tosca/kuning/ungu milik pemain). */
const TRAFFIC = ['#e11d48', '#94a3b8', '#2563eb', '#e5e7eb', '#15803d', '#7f1d1d'] as const;
const trafficColor = (id: number): string => TRAFFIC[Math.floor(hash(id * 3.17) * TRAFFIC.length) % TRAFFIC.length] as string;

const computeMetrics = (width: number, height: number, insets: SafeInsets): Metrics => {
  const availW = Math.max(160, width - insets.left - insets.right);
  const areaTop = insets.top + HUD_SPACE;
  const areaBottom = height - insets.bottom - 8;
  const areaH = Math.max(120, areaBottom - areaTop);
  const s = Math.max(24, Math.min(areaH / LANES, availW / VIEW_UNITS));
  const roadH = s * LANES;
  const roadTop = areaTop + (areaH - roadH) / 2;
  return { s, x0: insets.left + availW * 0.26, roadTop, roadBottom: roadTop + roadH, width, height };
};

interface CarStyle {
  body: string;
  edge: string;
  stripe: boolean;
  glow: boolean;
}

/** Mobil sedan menghadap kanan, berpusat di (cx, cy). */
const drawCar = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  len: number,
  wid: number,
  tilt: number,
  style: CarStyle,
): void => {
  const hl = len / 2;
  const hw = wid / 2;
  const r = hw * 0.55;
  ctx.save();
  ctx.translate(cx, cy);
  if (tilt) ctx.rotate(tilt);

  // Bayangan.
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.roundRect(-hl + 2, -hw + hw * 0.22, len, wid, r);
  ctx.fill();

  // Bodi.
  const body = ctx.createLinearGradient(0, -hw, 0, hw);
  body.addColorStop(0, shade(style.body, 1.2));
  body.addColorStop(0.5, style.body);
  body.addColorStop(1, shade(style.body, 0.7));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.roundRect(-hl, -hw, len, wid, r);
  ctx.fill();
  ctx.lineWidth = Math.max(1, wid * 0.05);
  ctx.strokeStyle = style.edge;
  ctx.stroke();

  // Garis balap.
  if (style.stripe) {
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-hl + len * 0.05, -wid * 0.055, len * 0.9, wid * 0.11);
  }

  // Kaca depan/belakang dan atap (atap menutup kabin supaya tidak tampak seperti cincin).
  ctx.fillStyle = '#0a1020';
  ctx.beginPath();
  ctx.roundRect(-len * 0.22, -hw * 0.74, len * 0.48, wid * 0.74, wid * 0.14);
  ctx.fill();
  ctx.fillStyle = shade(style.body, 1.08);
  ctx.beginPath();
  ctx.roundRect(-len * 0.11, -hw * 0.74, len * 0.25, wid * 0.74, wid * 0.08);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(len * 0.2, -hw * 0.6, len * 0.025, wid * 0.6);

  // Lampu depan dan belakang.
  const headX = hl - len * 0.07;
  const tailX = -hl + len * 0.05;
  ctx.fillStyle = '#fffbe0';
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(headX, sign * hw * 0.6, len * 0.055, wid * 0.12, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ff2d2d';
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(tailX, sign * hw * 0.6, len * 0.04, wid * 0.12, 0, 0, TAU);
    ctx.fill();
  }
  if (style.glow) {
    const tail = ctx.createRadialGradient(tailX - 2, 0, 0, tailX - 2, 0, wid * 0.9);
    tail.addColorStop(0, 'rgba(255,45,45,0.16)');
    tail.addColorStop(1, 'rgba(255,45,45,0)');
    ctx.fillStyle = tail;
    ctx.fillRect(tailX - wid, -wid * 0.9, wid * 1.2, wid * 1.8);
  }
  ctx.restore();
};

/** Truk: bak panjang di belakang, kabin berwarna di depan. */
const drawTruck = (ctx: CanvasRenderingContext2D, cx: number, cy: number, len: number, wid: number, color: string): void => {
  const hl = len / 2;
  const hw = wid / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.roundRect(-hl + 2, -hw + hw * 0.2, len, wid, 3);
  ctx.fill();
  const trailer = ctx.createLinearGradient(0, -hw, 0, hw);
  trailer.addColorStop(0, '#e2e8f0');
  trailer.addColorStop(1, '#94a3b8');
  ctx.fillStyle = trailer;
  ctx.beginPath();
  ctx.roundRect(-hl, -hw, len * 0.66, wid, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.28)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i += 1) {
    const x = -hl + (len * 0.66 * i) / 5;
    ctx.beginPath();
    ctx.moveTo(x, -hw + 1);
    ctx.lineTo(x, hw - 1);
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-hl + len * 0.68, -hw * 0.92, len * 0.32, wid * 0.92, wid * 0.18);
  ctx.fill();
  ctx.fillStyle = '#0a1020';
  ctx.fillRect(hl - len * 0.14, -hw * 0.7, len * 0.09, wid * 0.7);
  ctx.fillStyle = '#ff2d2d';
  ctx.fillRect(-hl, -hw * 0.8, 2, wid * 0.3);
  ctx.fillRect(-hl, hw * 0.5, 2, wid * 0.3);
  ctx.restore();
};

/** Motor: badan ramping dengan pengendara. */
const drawBike = (ctx: CanvasRenderingContext2D, cx: number, cy: number, len: number, wid: number, color: string): void => {
  const hl = len / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(1, wid * 0.18, hl, wid * 0.22, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-hl, -wid * 0.12, len, wid * 0.24, wid * 0.12);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(-len * 0.04, 0, len * 0.26, wid * 0.3, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(len * 0.08, 0, wid * 0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fffbe0';
  ctx.fillRect(hl - 2, -wid * 0.06, 3, wid * 0.12);
  ctx.restore();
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

  draw(ctx: CanvasRenderingContext2D, state: GameState, options: LaneSwitchFrameOptions): void {
    const { width, height, time, insets, reducedMotion } = options;
    if (width <= 0 || height <= 0) return;

    const m = computeMetrics(width, height, insets);
    this.track(state, time);

    ctx.save();
    const shakeAge = this.crashes.reduce((age, c) => Math.min(age, time - c.born), Infinity);
    if (!reducedMotion && shakeAge < 0.18) {
      const k = (1 - shakeAge / 0.18) * 3;
      ctx.translate(Math.sin(time * 90) * k, Math.cos(time * 77) * k);
    }

    const cam = state.cameraX;
    this.drawGround(ctx, m, cam);
    this.drawScenery(ctx, m, cam, -1);
    this.drawScenery(ctx, m, cam, 1);
    this.drawRoad(ctx, m, cam, time);
    this.drawTraffic(ctx, m, state);
    this.drawPlayers(ctx, m, state, time, reducedMotion);
    this.drawParticles(ctx, m, state.particles, cam);
    this.drawEffects(ctx, m, state, time, reducedMotion);
    ctx.restore();
  }

  /** Mendeteksi tabrakan (nyawa turun) dan poin dekat-celaka (skor naik sekaligus) dari perubahan state. */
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
          this.crashes.push({ id: p.id, wx: p.distance + 2.2, wy: p.y, born: time });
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

  // ------------------------------------------------------------ latar

  private drawGround(ctx: CanvasRenderingContext2D, m: Metrics, cam: number): void {
    const { width, height, roadTop, roadBottom, s, x0 } = m;
    ctx.fillStyle = '#0a1013';
    ctx.fillRect(-8, -8, width + 16, height + 16);

    const top = ctx.createLinearGradient(0, 0, 0, roadTop);
    top.addColorStop(0, '#0a1013');
    top.addColorStop(1, '#173023');
    ctx.fillStyle = top;
    ctx.fillRect(-8, -8, width + 16, roadTop + 8);

    const bottom = ctx.createLinearGradient(0, roadBottom, 0, height);
    bottom.addColorStop(0, '#173023');
    bottom.addColorStop(1, '#0a1013');
    ctx.fillStyle = bottom;
    ctx.fillRect(-8, roadBottom, width + 16, height - roadBottom + 8);

    // Garis rumput bergulir: petunjuk gerak.
    const period = 3;
    const first = Math.floor((cam - x0 / s) / period) - 1;
    const last = Math.ceil((cam + (width - x0) / s) / period) + 1;
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let k = first; k <= last; k += 1) {
      const sx = x0 + (k * period - cam) * s;
      ctx.fillRect(sx, -8, period * 0.5 * s, roadTop + 8);
      ctx.fillRect(sx, roadBottom, period * 0.5 * s, height - roadBottom + 8);
    }
  }

  private drawScenery(ctx: CanvasRenderingContext2D, m: Metrics, cam: number, side: -1 | 1): void {
    const { width, height, roadTop, roadBottom, s, x0 } = m;
    const step = 1.4;
    const yEdge = side < 0 ? roadTop - 0.22 * s : roadBottom + 0.22 * s;
    const first = Math.floor((cam - x0 / s) / step) - 2;
    const last = Math.ceil((cam + (width - x0) / s) / step) + 2;
    const detailed = fx.level >= 1;

    for (let i = first; i <= last; i += 1) {
      const seed = i * 7.13 + side * 31.7;
      const r1 = hash(seed);
      const r2 = hash(seed + 5.5);
      const r3 = hash(seed + 9.1);
      const sx = x0 + (i * step + r1 * 0.8 - cam) * s;

      // Tiang lampu jalan di sisi jalan.
      if (((i % 4) + 4) % 4 === 0) {
        const lx = x0 + (i * step - cam) * s;
        const poleY = yEdge + side * 0.3 * s;
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = Math.max(2, s * 0.05);
        ctx.beginPath();
        ctx.moveTo(lx, poleY);
        ctx.lineTo(lx, yEdge - side * 0.05 * s);
        ctx.stroke();
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(lx, poleY, s * 0.09, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(lx, yEdge - side * 0.05 * s, s * 0.07, 0, TAU);
        ctx.fill();
        continue;
      }

      const dist = (0.55 + r3 * 0.95) * s;
      const cy = yEdge + side * dist;
      if (r2 < 0.6) {
        const radius = (0.34 + r1 * 0.26) * s;
        if (cy + radius < 0 || cy - radius > height) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.arc(sx + 4, cy + 5, radius, 0, TAU);
        ctx.fill();
        if (detailed) {
          const canopy = ctx.createRadialGradient(sx - radius * 0.3, cy - radius * 0.3, radius * 0.1, sx, cy, radius);
          canopy.addColorStop(0, '#3b9255');
          canopy.addColorStop(1, '#14532d');
          ctx.fillStyle = canopy;
        } else {
          ctx.fillStyle = '#1f7040';
        }
        ctx.beginPath();
        ctx.arc(sx, cy, radius, 0, TAU);
        ctx.fill();
      } else if (r2 < 0.84) {
        const radius = (0.2 + r1 * 0.14) * s;
        if (cy + radius < 0 || cy - radius > height) continue;
        ctx.fillStyle = '#1b6137';
        ctx.beginPath();
        ctx.arc(sx, cy, radius, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(134,239,172,0.2)';
        ctx.beginPath();
        ctx.arc(sx - radius * 0.3, cy - radius * 0.3, radius * 0.45, 0, TAU);
        ctx.fill();
      } else if (r2 > 0.965) {
        // Papan reklame bercahaya.
        const bw = 1.3 * s;
        const bh = 0.46 * s;
        if (cy + bh < 0 || cy - bh > height) continue;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(sx - bw * 0.35, cy - bh * 0.1, s * 0.06, bh * 1.1);
        ctx.fillRect(sx + bw * 0.3, cy - bh * 0.1, s * 0.06, bh * 1.1);
        const panel = ctx.createLinearGradient(sx - bw / 2, 0, sx + bw / 2, 0);
        panel.addColorStop(0, '#ec4899');
        panel.addColorStop(1, '#ff6b35');
        ctx.fillStyle = panel;
        ctx.beginPath();
        ctx.roundRect(sx - bw / 2, cy - bh / 2, bw, bh, 4);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(sx - bw * 0.36, cy - bh * 0.12, bw * 0.72, bh * 0.1);
        ctx.fillRect(sx - bw * 0.36, cy + bh * 0.1, bw * 0.46, bh * 0.1);
      }
    }
  }

  private drawRoad(ctx: CanvasRenderingContext2D, m: Metrics, cam: number, time: number): void {
    const { width, roadTop, roadBottom, s, x0 } = m;
    const roadH = roadBottom - roadTop;
    const first = Math.floor((cam - x0 / s) / 1) - 2;
    const last = Math.ceil((cam + (width - x0) / s) / 1) + 2;

    // Aspal.
    const asphalt = ctx.createLinearGradient(0, roadTop, 0, roadBottom);
    asphalt.addColorStop(0, '#272433');
    asphalt.addColorStop(0.5, '#2e2a3c');
    asphalt.addColorStop(1, '#232030');
    ctx.fillStyle = asphalt;
    ctx.fillRect(-8, roadTop, width + 16, roadH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(-8, roadTop, width + 16, roadH);
    ctx.clip();

    // Bercak aspal.
    if (fx.level >= 1) {
      for (let i = first; i <= last; i += 1) {
        const r = hash(i * 4.31);
        if (r < 0.55) continue;
        const lane = Math.floor(hash(i * 1.77) * LANES);
        const sx = x0 + (i + hash(i * 9.3) - cam) * s;
        ctx.fillStyle = r > 0.85 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.03)';
        ctx.beginPath();
        ctx.ellipse(sx, roadTop + (lane + 0.2 + hash(i * 6.1) * 0.6) * s, s * (0.2 + r * 0.35), s * 0.07, 0, 0, TAU);
        ctx.fill();
      }
    }

    // Kolam cahaya lampu jalan di aspal.
    if (fx.level >= 1) {
      const step = 1.4;
      const f = Math.floor((cam - x0 / s) / step) - 2;
      const l = Math.ceil((cam + (width - x0) / s) / step) + 2;
      for (let i = f; i <= l; i += 1) {
        if (((i % 4) + 4) % 4 !== 0) continue;
        const lx = x0 + (i * step - cam) * s;
        for (const side of [-1, 1]) {
          const cy = side < 0 ? roadTop + 0.5 * s : roadBottom - 0.5 * s;
          const pool = ctx.createRadialGradient(lx, cy, 0, lx, cy, s * 2.2);
          pool.addColorStop(0, 'rgba(253,224,138,0.17)');
          pool.addColorStop(1, 'rgba(253,224,138,0)');
          ctx.fillStyle = pool;
          ctx.fillRect(lx - s * 2.2, roadTop, s * 4.4, roadH);
        }
      }
    }

    // Garis pembatas jalur (putus-putus, tengah kuning).
    const period = 2;
    const dashFirst = Math.floor((cam - x0 / s) / period) - 1;
    const dashLast = Math.ceil((cam + (width - x0) / s) / period) + 1;
    const lineH = Math.max(2, s * 0.05);
    for (let b = 1; b < LANES; b += 1) {
      ctx.fillStyle = b === LANES / 2 ? 'rgba(251,191,36,0.75)' : 'rgba(255,255,255,0.5)';
      const y = roadTop + b * s - lineH / 2;
      for (let k = dashFirst; k <= dashLast; k += 1) {
        ctx.fillRect(x0 + (k * period - cam) * s, y, s * 0.95, lineH);
      }
    }

    // Garis start/finish di awal balapan.
    if (cam < 30) {
      const sx = x0 + (1.3 - cam) * s;
      const cell = s * 0.22;
      for (let row = 0; row < LANES * 4; row += 1) {
        for (let col = 0; col < 2; col += 1) {
          ctx.fillStyle = (row + col) % 2 === 0 ? 'rgba(255,255,255,0.88)' : 'rgba(10,10,20,0.88)';
          ctx.fillRect(sx + col * cell, roadTop + row * cell, cell, cell);
        }
      }
    }
    ctx.restore();

    // Garis tepi jalan.
    const edgeH = Math.max(2, s * 0.07);
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillRect(-8, roadTop + s * 0.04, width + 16, edgeH);
    ctx.fillRect(-8, roadBottom - s * 0.04 - edgeH, width + 16, edgeH);

    // Pagar pengaman + lampu pantul.
    const railH = Math.max(4, s * 0.11);
    for (const side of [-1, 1]) {
      const yRail = side < 0 ? roadTop - railH - s * 0.04 : roadBottom + s * 0.04;
      const rail = ctx.createLinearGradient(0, yRail, 0, yRail + railH);
      rail.addColorStop(0, '#e2e8f0');
      rail.addColorStop(1, '#64748b');
      ctx.fillStyle = rail;
      ctx.fillRect(-8, yRail, width + 16, railH);
      const postStep = 1.2;
      const pf = Math.floor((cam - x0 / s) / postStep) - 1;
      const pl = Math.ceil((cam + (width - x0) / s) / postStep) + 1;
      for (let k = pf; k <= pl; k += 1) {
        const px = x0 + (k * postStep - cam) * s;
        ctx.fillStyle = '#334155';
        ctx.fillRect(px - s * 0.03, yRail - (side > 0 ? 0 : s * 0.02), s * 0.06, railH + s * 0.02);
        if (k % 2 === 0) {
          ctx.fillStyle = '#ff8a3d';
          ctx.fillRect(px - s * 0.05, yRail + railH * 0.25, s * 0.1, railH * 0.5);
        }
      }
    }

    // Cahaya neon oranye tipis di tepi jalan.
    if (fx.level >= 1) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 2);
      ctx.fillStyle = `rgba(255,107,53,${0.07 + pulse * 0.03})`;
      ctx.fillRect(-8, roadTop - s * 0.4, width + 16, s * 0.4);
      ctx.fillRect(-8, roadBottom, width + 16, s * 0.4);
    }
  }

  // ------------------------------------------------------------ kendaraan

  private drawTraffic(ctx: CanvasRenderingContext2D, m: Metrics, state: GameState): void {
    const { s, x0, roadTop, width } = m;
    const glow = fx.level >= 1;
    for (const enemy of state.enemies) {
      if (enemy.x < -9000) continue;
      const sx = x0 + (enemy.x - state.cameraX) * s;
      if (sx < -s * 2 || sx > width + s * 2) continue;
      this.drawEnemy(ctx, enemy, sx, roadTop + enemy.y * s, s, glow);
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy, sx: number, sy: number, s: number, glow: boolean): void {
    const len = enemy.width * s;
    const wid = enemy.height * s;
    if (enemy.type === 'truck') {
      drawTruck(ctx, sx, sy, len, wid, enemy.color);
    } else if (enemy.type === 'motorcycle') {
      drawBike(ctx, sx, sy, len, wid, enemy.color);
    } else {
      const body = trafficColor(enemy.id);
      drawCar(ctx, sx, sy, len, wid, 0, { body, edge: shade(body, 0.4), stripe: false, glow });
    }
  }

  private drawPlayers(
    ctx: CanvasRenderingContext2D,
    m: Metrics,
    state: GameState,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { s, x0, roadTop, roadBottom } = m;
    const glow = fx.level >= 1;
    const alive = state.players.filter((p) => p.alive).sort((a, b) => a.y - b.y);
    const len = s * 0.78;
    const wid = s * 0.56;

    ctx.save();
    ctx.beginPath();
    ctx.rect(-8, roadTop - s, m.width + 16, roadBottom - roadTop + s * 2);
    ctx.clip();

    // Sorot lampu depan di bawah mobil.
    if (glow) {
      for (const p of alive) {
        const cx = x0 + (p.distance - state.cameraX) * s;
        const cy = roadTop + p.y * s;
        const front = cx + len / 2;
        const beam = ctx.createLinearGradient(front, 0, front + s * 3.2, 0);
        beam.addColorStop(0, 'rgba(255,244,190,0.24)');
        beam.addColorStop(1, 'rgba(255,244,190,0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(front, cy - wid * 0.28);
        ctx.lineTo(front + s * 3.2, cy - s * 0.46);
        ctx.lineTo(front + s * 3.2, cy + s * 0.46);
        ctx.lineTo(front, cy + wid * 0.28);
        ctx.closePath();
        ctx.fill();
      }
    }

    for (const p of alive) {
      const cx = x0 + (p.distance - state.cameraX) * s;
      const cy = roadTop + p.y * s;
      this.drawPlayerCar(ctx, p, cx, cy, len, wid, glow, time, state.phase === 'PLAYING' && !reducedMotion);
    }
    ctx.restore();

    // Label pemain di atas mobil (di luar clip supaya tidak terpotong).
    ctx.font = `800 ${Math.max(9, Math.round(s * 0.17))}px "Space Grotesk", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of alive) {
      const cx = x0 + (p.distance - state.cameraX) * s;
      const cy = roadTop + p.y * s;
      const tagW = s * 0.42;
      const tagH = s * 0.22;
      const ty = cy - wid / 2 - tagH * 0.9;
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

  private drawPlayerCar(
    ctx: CanvasRenderingContext2D,
    p: Player,
    cx: number,
    cy: number,
    len: number,
    wid: number,
    glow: boolean,
    time: number,
    animate: boolean,
  ): void {
    // Asap knalpot di belakang mobil.
    if (glow && animate) {
      for (let k = 0; k < 3; k += 1) {
        const phase = (time * 3 + k / 3) % 1;
        ctx.fillStyle = `rgba(226,232,240,${0.16 * (1 - phase)})`;
        ctx.beginPath();
        ctx.arc(cx - len / 2 - phase * len * 0.7, cy + Math.sin(time * 9 + k) * wid * 0.06, wid * (0.08 + phase * 0.12), 0, TAU);
        ctx.fill();
      }
    }

    // Cincin warna pemain di bawah mobil agar mudah dikenali.
    ctx.fillStyle = p.color;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    ctx.ellipse(cx, cy, len * 0.68, wid * 0.82, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;

    drawCar(ctx, cx, cy, len, wid, p.tilt, { body: p.color, edge: p.outline, stripe: true, glow });
  }

  // ------------------------------------------------------------ efek

  private drawParticles(ctx: CanvasRenderingContext2D, m: Metrics, particles: readonly Particle[], cam: number): void {
    const { s, x0, roadTop } = m;
    for (const p of particles) {
      const life = clamp(p.life / p.maxLife, 0, 1);
      const x = x0 + (p.x - cam) * s;
      const y = roadTop + p.y * s;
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
      const x = x0 + (player.distance - state.cameraX) * s;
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
