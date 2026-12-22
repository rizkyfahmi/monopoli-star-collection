import { HIPPO_MAX_LUNGE_TRAVEL, HIPPO_REST_HEAD_DIST, POND_RADIUS } from './engine';
import type {
  Ball,
  CornerLauncher,
  FloatingPopup,
  GameState,
  HippoPlayer,
  Particle,
  PondViewport,
} from './types';

export interface HungryHipposRenderOptions {
  width: number;
  height: number;
  time: number;
  topInset: number;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
  reducedMotion: boolean;
}

const TAU = Math.PI * 2;
/** Half-span of the world that must fit on screen (pond + stone rim + diagonal hippo rigs). */
const WORLD_EXTENT_HALF = 6.55;
/** Outer radius of the carved stone pond rim. */
const RIM_OUTER = POND_RADIUS + 0.78;
/** World-space light direction (top-left sun through the jungle canopy). */
const LIGHT_X = -0.62;
const LIGHT_Y = -0.78;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hash = (seed: number): number => {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Mixes a #RRGGBB color toward black (amount < 0) or white (amount > 0). */
const shade = (hex: string, amount: number): string => {
  const n = Number.parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const t = amount < 0 ? 0 : 255;
  const p = Math.abs(amount);
  r = Math.round((t - r) * p + r);
  g = Math.round((t - g) * p + g);
  b = Math.round((t - b) * p + b);
  return `rgb(${r}, ${g}, ${b})`;
};

export class HungryHipposRenderer {
  private staticCanvas: HTMLCanvasElement | null = null;
  private cachedKey = '';

  computeViewport(options: HungryHipposRenderOptions): PondViewport {
    const availW = Math.max(140, options.width - options.leftInset - options.rightInset);
    const availH = Math.max(140, options.height - options.topInset - options.bottomInset);
    const scale = Math.min(availW, availH) / (WORLD_EXTENT_HALF * 2);
    return {
      centerX: options.leftInset + availW * 0.5,
      centerY: options.topInset + availH * 0.5,
      scale,
      width: options.width,
      height: options.height,
    };
  }

  draw(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    options: HungryHipposRenderOptions,
  ): void {
    const { width, height, time, reducedMotion } = options;
    if (width <= 0 || height <= 0) return;

    const vp = this.computeViewport(options);
    const transform = ctx.getTransform();
    const dpr = clamp(Math.hypot(transform.a, transform.b) || 1, 1, 2);

    // 1. Cached static jungle oasis, pond floor and carved stone rim
    this.ensureStaticLayer(vp, dpr);
    if (this.staticCanvas) {
      ctx.drawImage(this.staticCanvas, 0, 0, width, height);
    }

    ctx.save();
    if (state.screenShake > 0 && !reducedMotion) {
      const mag = state.screenShake * vp.scale * 0.2;
      ctx.translate(Math.sin(time * 62) * mag, Math.cos(time * 53) * mag);
    }

    // 2. Animated water surface (caustics, ripples, glints) clipped inside the pond
    this.drawAnimatedWater(ctx, vp, time, reducedMotion);
    this.drawRimGlow(ctx, state, vp, time, reducedMotion);

    // 3. Stone spillway launchers, marbles, hippos
    this.drawLaunchers(ctx, state.launchers, vp, time, reducedMotion);
    this.drawBalls(ctx, state.balls, vp, time, reducedMotion);

    // Draw hippos back-to-front (top seats first) for correct overlap
    const ordered = [...state.hippos].sort((a, b) => a.seatDirY - b.seatDirY);
    for (const hippo of ordered) {
      this.drawHippo(ctx, hippo, vp, time, reducedMotion);
    }
    for (const hippo of state.hippos) {
      this.drawHippoStatus(ctx, hippo, vp, time, reducedMotion);
    }

    this.drawParticles(ctx, state.particles, vp);
    this.drawPopups(ctx, state.popups, vp);
    ctx.restore();

    // 4. Soft cinematic vignette
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.42,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78,
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(2, 10, 6, 0.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  // ---------------------------------------------------------------------------
  // Static layer (jungle + stone pond) — rebuilt only on resize
  // ---------------------------------------------------------------------------

  private ensureStaticLayer(vp: PondViewport, dpr: number): void {
    if (typeof document === 'undefined') return;
    const pw = Math.max(1, Math.round(vp.width * dpr));
    const ph = Math.max(1, Math.round(vp.height * dpr));
    const key = `${pw}x${ph}:${vp.centerX.toFixed(1)}:${vp.centerY.toFixed(1)}:${vp.scale.toFixed(2)}`;
    if (this.staticCanvas && this.cachedKey === key) return;

    if (!this.staticCanvas) this.staticCanvas = document.createElement('canvas');
    this.staticCanvas.width = pw;
    this.staticCanvas.height = ph;
    this.cachedKey = key;

    const off = this.staticCanvas.getContext('2d');
    if (!off) return;
    off.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawJungle(off, vp);
    this.drawPondFloor(off, vp);
    this.drawStoneRim(off, vp);
  }

  private drawJungle(ctx: CanvasRenderingContext2D, vp: PondViewport): void {
    const { width, height, centerX, centerY, scale } = vp;

    // Mossy forest floor with warm sunlight pooling from the top-left
    const ground = ctx.createRadialGradient(
      width * 0.3,
      height * 0.15,
      scale,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.85,
    );
    ground.addColorStop(0, '#5C7A34');
    ground.addColorStop(0.45, '#3C5A26');
    ground.addColorStop(1, '#1B2E14');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, width, height);

    // Dirt clearing around the pond
    const dirt = ctx.createRadialGradient(centerX, centerY, scale * 5.6, centerX, centerY, scale * 8.6);
    dirt.addColorStop(0, 'rgba(120, 92, 58, 0.85)');
    dirt.addColorStop(1, 'rgba(120, 92, 58, 0)');
    ctx.fillStyle = dirt;
    ctx.beginPath();
    ctx.arc(centerX, centerY, scale * 8.6, 0, TAU);
    ctx.fill();

    // Grass / soil speckle texture
    for (let i = 0; i < 520; i += 1) {
      const x = hash(i * 3.1) * width;
      const y = hash(i * 7.7 + 2) * height;
      const r = (0.02 + hash(i * 1.9) * 0.05) * scale;
      ctx.fillStyle = hash(i * 5.3) > 0.5 ? 'rgba(30, 48, 18, 0.35)' : 'rgba(150, 168, 90, 0.18)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }

    // Shallow stream pools around the oasis with lily pads & lotus
    const pools: ReadonlyArray<readonly [number, number, number, number]> = [
      [-8.6, -4.8, 2.4, 1.3],
      [8.4, -5.0, 2.2, 1.2],
      [-8.8, 5.2, 2.3, 1.2],
      [8.9, 4.9, 2.5, 1.3],
    ];
    for (let i = 0; i < pools.length; i += 1) {
      const [wx, wy, rx, ry] = pools[i];
      const px = centerX + wx * scale;
      const py = centerY + wy * scale;
      const water = ctx.createRadialGradient(px, py, 0, px, py, rx * scale);
      water.addColorStop(0, '#3E8C86');
      water.addColorStop(0.75, '#22605E');
      water.addColorStop(1, 'rgba(34, 70, 50, 0)');
      ctx.fillStyle = water;
      ctx.beginPath();
      ctx.ellipse(px, py, rx * scale, ry * scale, 0.2, 0, TAU);
      ctx.fill();
      for (let k = 0; k < 3; k += 1) {
        this.drawLilyPad(
          ctx,
          px + (hash(i * 9 + k) - 0.5) * rx * scale * 1.1,
          py + (hash(i * 13 + k) - 0.5) * ry * scale * 0.9,
          scale * (0.28 + hash(i + k * 4) * 0.14),
          hash(i * 3 + k) * TAU,
          k === 0,
        );
      }
    }

    // Boulders scattered in the clearing
    const rocks: ReadonlyArray<readonly [number, number, number]> = [
      [-7.2, -1.8, 0.75], [-7.6, 2.2, 0.6], [7.3, -2.2, 0.7], [7.5, 1.6, 0.8],
      [-3.4, -6.9, 0.6], [3.8, -6.8, 0.65], [-2.6, 6.9, 0.55], [3.1, 7.0, 0.7],
      [-9.8, 0.2, 0.9], [9.9, -0.4, 0.95],
    ];
    for (let i = 0; i < rocks.length; i += 1) {
      const [wx, wy, r] = rocks[i];
      this.drawBoulder(ctx, centerX + wx * scale, centerY + wy * scale, r * scale, i + 1);
    }

    // Tropical ferns & palm fronds framing the scene
    const ferns: ReadonlyArray<readonly [number, number, number, number]> = [
      [-10.5, -6.2, 2.6, 0.6], [-6.5, -7.6, 2.0, 1.2], [6.8, -7.5, 2.2, 2.0],
      [10.6, -6.0, 2.7, 2.6], [-10.4, 6.4, 2.8, -0.6], [-6.0, 7.7, 2.0, -1.4],
      [6.2, 7.6, 2.1, -2.0], [10.5, 6.3, 2.8, -2.5], [-11.2, 0.6, 2.2, 0.1],
      [11.2, 0.2, 2.2, 3.1], [0.8, -8.2, 1.9, 1.6], [-0.6, 8.3, 1.9, -1.6],
    ];
    for (let i = 0; i < ferns.length; i += 1) {
      const [wx, wy, len, ang] = ferns[i];
      this.drawFern(ctx, centerX + wx * scale, centerY + wy * scale, len * scale, ang, i);
    }

    // Dappled canopy shadows
    for (let i = 0; i < 26; i += 1) {
      const x = hash(i * 17.3) * width;
      const y = hash(i * 29.1) * height;
      const r = (1.2 + hash(i * 4.4) * 2.4) * scale;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(6, 16, 6, 0.28)');
      g.addColorStop(1, 'rgba(6, 16, 6, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    }
  }

  private drawLilyPad(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    notch: number,
    flower: boolean,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(8, 30, 24, 0.35)';
    ctx.beginPath();
    ctx.ellipse(r * 0.1, r * 0.12, r, r * 0.86, 0, 0, TAU);
    ctx.fill();
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#7DBE4A');
    g.addColorStop(1, '#2F6B22');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.ellipse(0, 0, r, r * 0.86, 0, notch + 0.22, notch + TAU - 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 240, 150, 0.25)';
    ctx.lineWidth = Math.max(0.8, r * 0.05);
    for (let i = 0; i < 6; i += 1) {
      const a = notch + 0.6 + i * 0.9;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.72);
      ctx.stroke();
    }
    if (flower) {
      for (let p = 0; p < 8; p += 1) {
        const a = (p / 8) * TAU;
        ctx.fillStyle = p % 2 === 0 ? '#F9A8D4' : '#FBCFE8';
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22, r * 0.26, r * 0.11, a, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.12, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBoulder(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(10, 18, 8, 0.45)';
    ctx.beginPath();
    ctx.ellipse(r * 0.18, r * 0.3, r * 1.05, r * 0.7, 0, 0, TAU);
    ctx.fill();
    const g = ctx.createRadialGradient(-r * 0.4, -r * 0.5, r * 0.1, 0, 0, r * 1.1);
    g.addColorStop(0, '#B9B4A2');
    g.addColorStop(0.55, '#7E7A6C');
    g.addColorStop(1, '#45433A');
    ctx.fillStyle = g;
    ctx.beginPath();
    const pts = 9;
    for (let i = 0; i < pts; i += 1) {
      const a = (i / pts) * TAU;
      const rr = r * (0.8 + hash(seed * 11 + i) * 0.25);
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr * 0.78;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    // Moss cap
    ctx.fillStyle = 'rgba(96, 140, 52, 0.75)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.2, -r * 0.42, r * 0.55, r * 0.22, -0.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private drawFern(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    len: number,
    angle: number,
    seed: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    const fronds = 5;
    for (let f = 0; f < fronds; f += 1) {
      const a = angle + (f - (fronds - 1) / 2) * 0.42 + (hash(seed * 7 + f) - 0.5) * 0.2;
      const l = len * (0.75 + hash(seed * 3 + f) * 0.3);
      ctx.save();
      ctx.rotate(a);
      // Rachis
      ctx.strokeStyle = '#2B4A1A';
      ctx.lineWidth = Math.max(1, len * 0.025);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(l * 0.5, -l * 0.08, l, l * 0.04);
      ctx.stroke();
      // Leaflets
      const leaflets = 11;
      for (let k = 1; k <= leaflets; k += 1) {
        const t = k / (leaflets + 1);
        const px = l * t;
        const py = -l * 0.08 * Math.sin(t * Math.PI);
        const size = l * 0.17 * (1 - t * 0.65);
        for (const side of [-1, 1]) {
          ctx.fillStyle = (k + f) % 2 === 0 ? '#3F7A2A' : '#4E8E33';
          ctx.beginPath();
          ctx.ellipse(px + size * 0.3, py + side * size * 0.6, size, size * 0.32, side * 0.9, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawPondFloor(ctx: CanvasRenderingContext2D, vp: PondViewport): void {
    const { centerX, centerY, scale } = vp;
    const r = POND_RADIUS * scale;

    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, r, 0, TAU);
    ctx.clip();

    // Deep turquoise water body with depth gradient
    const deep = ctx.createRadialGradient(
      centerX - r * 0.15,
      centerY - r * 0.2,
      r * 0.1,
      centerX,
      centerY,
      r,
    );
    deep.addColorStop(0, '#5FC4C0');
    deep.addColorStop(0.6, '#2E9A9B');
    deep.addColorStop(1, '#16666C');
    ctx.fillStyle = deep;
    ctx.fillRect(centerX - r, centerY - r, r * 2, r * 2);

    // Submerged pebble floor
    for (let i = 0; i < 160; i += 1) {
      const a = hash(i * 2.3) * TAU;
      const d = Math.sqrt(hash(i * 5.1)) * r * 0.97;
      const px = centerX + Math.cos(a) * d;
      const py = centerY + Math.sin(a) * d;
      const pr = (0.08 + hash(i * 8.7) * 0.16) * scale;
      ctx.fillStyle = hash(i * 1.7) > 0.5 ? 'rgba(210, 230, 210, 0.16)' : 'rgba(20, 70, 70, 0.22)';
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 1.3, pr, hash(i) * 3, 0, TAU);
      ctx.fill();
    }

    // Inner wall shadow cast by the stone rim (light from top-left)
    const wallShadow = ctx.createRadialGradient(
      centerX + LIGHT_X * r * 0.12,
      centerY + LIGHT_Y * r * 0.12,
      r * 0.78,
      centerX,
      centerY,
      r * 1.02,
    );
    wallShadow.addColorStop(0, 'rgba(4, 30, 34, 0)');
    wallShadow.addColorStop(1, 'rgba(4, 30, 34, 0.6)');
    ctx.fillStyle = wallShadow;
    ctx.fillRect(centerX - r, centerY - r, r * 2, r * 2);
    ctx.restore();
  }

  private drawStoneRim(ctx: CanvasRenderingContext2D, vp: PondViewport): void {
    const { centerX, centerY, scale } = vp;
    const r0 = POND_RADIUS * scale;
    const r1 = RIM_OUTER * scale;

    ctx.save();
    ctx.translate(centerX, centerY);

    // Ground contact shadow around the rim
    ctx.fillStyle = 'rgba(12, 18, 8, 0.45)';
    ctx.beginPath();
    ctx.arc(scale * 0.14, scale * 0.22, r1 + scale * 0.12, 0, TAU);
    ctx.arc(scale * 0.14, scale * 0.22, r0, 0, TAU, true);
    ctx.fill();

    // Mortar bed
    ctx.fillStyle = '#3A3a32';
    ctx.beginPath();
    ctx.arc(0, 0, r1, 0, TAU);
    ctx.arc(0, 0, r0, 0, TAU, true);
    ctx.fill();

    // Individual carved stones
    const stones = 30;
    const gap = 0.018;
    for (let i = 0; i < stones; i += 1) {
      const a0 = (i / stones) * TAU + gap;
      const a1 = ((i + 1) / stones) * TAU - gap;
      const mid = (a0 + a1) / 2;
      const jitterIn = (hash(i * 3.3) - 0.5) * scale * 0.06;
      const jitterOut = (hash(i * 6.1) - 0.5) * scale * 0.1;
      const ri = r0 + scale * 0.03 + jitterIn;
      const ro = r1 - scale * 0.03 + jitterOut;

      // Light facing: stones facing the light are brighter
      const facing = Math.cos(mid) * LIGHT_X + Math.sin(mid) * LIGHT_Y;
      const tone = hash(i * 9.9);
      const base = tone > 0.66 ? '#9C978A' : tone > 0.33 ? '#8A8679' : '#A8A394';
      const mx = Math.cos(mid) * (ri + ro) * 0.5;
      const my = Math.sin(mid) * (ri + ro) * 0.5;
      const g = ctx.createRadialGradient(
        mx + LIGHT_X * scale * 0.3,
        my + LIGHT_Y * scale * 0.3,
        scale * 0.05,
        mx,
        my,
        scale * 0.75,
      );
      g.addColorStop(0, shade(base.startsWith('#') ? base : '#9C978A', 0.22 + facing * 0.12));
      g.addColorStop(1, shade(base.startsWith('#') ? base : '#9C978A', -0.3 + facing * 0.12));

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, ro, a0, a1);
      ctx.arc(0, 0, ri, a1, a0, true);
      ctx.closePath();
      ctx.fill();

      // Top bevel highlight on the outer edge & dark lip on the water edge
      ctx.strokeStyle = 'rgba(240, 236, 220, 0.35)';
      ctx.lineWidth = Math.max(1, scale * 0.04);
      ctx.beginPath();
      ctx.arc(0, 0, ro - scale * 0.04, a0 + 0.01, a1 - 0.01);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(20, 24, 18, 0.55)';
      ctx.lineWidth = Math.max(1, scale * 0.05);
      ctx.beginPath();
      ctx.arc(0, 0, ri + scale * 0.02, a0, a1);
      ctx.stroke();

      // Cracks & moss tufts
      if (hash(i * 4.4) > 0.55) {
        ctx.strokeStyle = 'rgba(40, 38, 32, 0.45)';
        ctx.lineWidth = Math.max(0.8, scale * 0.02);
        ctx.beginPath();
        const ca = a0 + (a1 - a0) * hash(i * 2.2);
        ctx.moveTo(Math.cos(ca) * ro * 0.995, Math.sin(ca) * ro * 0.995);
        ctx.lineTo(Math.cos(ca + 0.03) * (ri + ro) * 0.5, Math.sin(ca + 0.03) * (ri + ro) * 0.5);
        ctx.stroke();
      }
      if (hash(i * 7.7) > 0.45) {
        const ma = a0 + (a1 - a0) * hash(i * 1.3);
        const mr = ro - scale * 0.1;
        ctx.fillStyle = 'rgba(92, 136, 50, 0.8)';
        ctx.beginPath();
        ctx.ellipse(Math.cos(ma) * mr, Math.sin(ma) * mr, scale * 0.2, scale * 0.09, ma + Math.PI / 2, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Animated per-frame layers
  // ---------------------------------------------------------------------------

  private drawAnimatedWater(
    ctx: CanvasRenderingContext2D,
    vp: PondViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale } = vp;
    const r = POND_RADIUS * scale;
    const t = reducedMotion ? 0 : time;

    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, r, 0, TAU);
    ctx.clip();

    // Caustic light network
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineWidth = Math.max(1, scale * 0.045);
    for (let k = 0; k < 9; k += 1) {
      const baseY = centerY - r + (k + 0.5) * (r * 2) / 9;
      ctx.strokeStyle = `rgba(200, 255, 245, ${0.05 + (k % 3) * 0.015})`;
      ctx.beginPath();
      for (let s = 0; s <= 24; s += 1) {
        const x = centerX - r + (s / 24) * r * 2;
        const y =
          baseY +
          Math.sin(s * 0.9 + t * 1.3 + k * 1.7) * scale * 0.22 +
          Math.cos(s * 0.45 - t * 0.9 + k) * scale * 0.14;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Sun glints sparkling on the surface
    for (let i = 0; i < 14; i += 1) {
      const a = hash(i * 3.7) * TAU;
      const d = Math.sqrt(hash(i * 9.2)) * r * 0.9;
      const tw = 0.5 + 0.5 * Math.sin(t * (2 + hash(i) * 2) + i * 1.9);
      if (tw < 0.55) continue;
      const gx = centerX + Math.cos(a) * d;
      const gy = centerY + Math.sin(a) * d;
      ctx.fillStyle = `rgba(255, 255, 255, ${(tw - 0.55) * 1.1})`;
      ctx.beginPath();
      ctx.ellipse(gx, gy, scale * 0.12, scale * 0.035, -0.5, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // Soft reflective sheen from the top-left
    const sheen = ctx.createLinearGradient(centerX - r, centerY - r, centerX + r * 0.2, centerY + r * 0.2);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(centerX - r, centerY - r, r * 2, r * 2);
    ctx.restore();
  }

  private drawRimGlow(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: PondViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    if (!state.frenzy && !state.suddenDeath) return;
    const pulse = reducedMotion ? 0.8 : 0.5 + Math.sin(time * (state.suddenDeath ? 15 : 10)) * 0.38;
    ctx.save();
    ctx.strokeStyle = state.suddenDeath
      ? `rgba(244, 63, 94, ${pulse})`
      : `rgba(251, 191, 36, ${pulse})`;
    ctx.shadowColor = state.suddenDeath ? '#EF4444' : '#F97316';
    ctx.shadowBlur = vp.scale * 0.7;
    ctx.lineWidth = Math.max(2.5, vp.scale * 0.14);
    ctx.beginPath();
    ctx.arc(vp.centerX, vp.centerY, POND_RADIUS * vp.scale - vp.scale * 0.05, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  private drawLaunchers(
    ctx: CanvasRenderingContext2D,
    launchers: readonly CornerLauncher[],
    vp: PondViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale } = vp;
    for (const launcher of launchers) {
      ctx.save();
      ctx.translate(centerX + launcher.x * scale, centerY + launcher.y * scale);
      ctx.rotate(launcher.aimAngle); // +X points into the pond

      // Carved stone spillway chute crossing the rim
      ctx.fillStyle = 'rgba(10, 16, 8, 0.4)';
      ctx.beginPath();
      ctx.roundRect(-scale * 0.95 + 3, -scale * 0.42 + 4, scale * 1.2, scale * 0.84, scale * 0.16);
      ctx.fill();

      const stone = ctx.createLinearGradient(0, -scale * 0.42, 0, scale * 0.42);
      stone.addColorStop(0, '#B4AE9E');
      stone.addColorStop(1, '#6B675B');
      ctx.fillStyle = stone;
      ctx.strokeStyle = '#3C3A32';
      ctx.lineWidth = Math.max(1, scale * 0.035);
      ctx.beginPath();
      ctx.roundRect(-scale * 0.95, -scale * 0.42, scale * 1.2, scale * 0.84, scale * 0.16);
      ctx.fill();
      ctx.stroke();

      // Water channel with flowing stripes
      ctx.fillStyle = '#2C8D8E';
      ctx.beginPath();
      ctx.roundRect(-scale * 0.9, -scale * 0.22, scale * 1.15, scale * 0.44, scale * 0.12);
      ctx.fill();
      const flow = reducedMotion ? 0 : (time * 2.2) % 1;
      ctx.strokeStyle = 'rgba(220, 255, 250, 0.45)';
      ctx.lineWidth = Math.max(1, scale * 0.03);
      for (let i = 0; i < 3; i += 1) {
        const x = -scale * 0.85 + ((i / 3 + flow) % 1) * scale * 1.05;
        ctx.beginPath();
        ctx.moveTo(x, -scale * 0.12);
        ctx.lineTo(x + scale * 0.14, scale * 0.12);
        ctx.stroke();
      }

      // Queued marble waiting in the chute
      const qx = -scale * 0.42 - launcher.recoil * scale * 0.2;
      this.drawMarbleBody(
        ctx,
        qx,
        0,
        scale * 0.2,
        launcher.queuedKind === 'golden' ? '#F5B50A' : launcher.queuedKind === 'bomb' ? '#1F2328' : '#DC2626',
        launcher.queuedKind === 'golden' ? '#FFF6C2' : launcher.queuedKind === 'bomb' ? '#9CA3AF' : '#FECACA',
      );

      // Splash spray when firing
      if (launcher.recoil > 0.4) {
        ctx.fillStyle = `rgba(230, 255, 255, ${(launcher.recoil - 0.4) * 1.2})`;
        for (let i = 0; i < 5; i += 1) {
          ctx.beginPath();
          ctx.arc(scale * (0.3 + i * 0.08), (hash(i * 3 + launcher.id) - 0.5) * scale * 0.5, scale * 0.05, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  private drawMarbleBody(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    color: string,
    highlight: string,
  ): void {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.18, highlight);
    g.addColorStop(0.6, color);
    g.addColorStop(1, color.startsWith('#') ? shade(color, -0.55) : color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    // Rim light from water reflection
    ctx.strokeStyle = 'rgba(180, 255, 250, 0.35)';
    ctx.lineWidth = Math.max(0.8, r * 0.1);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.9, Math.PI * 0.15, Math.PI * 0.75);
    ctx.stroke();
    // Specular hotspot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.22, r * 0.13, -0.6, 0, TAU);
    ctx.fill();
  }

  private drawBalls(
    ctx: CanvasRenderingContext2D,
    balls: readonly Ball[],
    vp: PondViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale } = vp;
    for (const ball of balls) {
      const bx = centerX + ball.x * scale;
      const by = centerY + ball.y * scale;
      const r = ball.radius * scale * clamp(ball.spawnAge / 0.12, 0.35, 1);
      const speed = Math.hypot(ball.vx, ball.vy);

      // Wake ripple behind fast-moving marbles
      if (speed > 1.2 && !reducedMotion) {
        const ang = Math.atan2(ball.vy, ball.vx);
        ctx.strokeStyle = 'rgba(220, 255, 250, 0.28)';
        ctx.lineWidth = Math.max(1, scale * 0.03);
        ctx.beginPath();
        ctx.arc(bx, by, r * 1.35, ang + Math.PI * 0.6, ang + Math.PI * 1.4);
        ctx.stroke();
      }

      // Underwater shadow (offset away from light) + water contact ring
      ctx.fillStyle = 'rgba(6, 40, 44, 0.42)';
      ctx.beginPath();
      ctx.ellipse(bx - LIGHT_X * r * 0.5, by - LIGHT_Y * r * 0.5, r * 1.05, r * 0.85, 0, 0, TAU);
      ctx.fill();

      if (ball.kind === 'golden') {
        const aura = ctx.createRadialGradient(bx, by, r * 0.3, bx, by, r * 2.4);
        aura.addColorStop(0, 'rgba(255, 224, 102, 0.6)');
        aura.addColorStop(1, 'rgba(255, 200, 40, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(bx, by, r * 2.4, 0, TAU);
        ctx.fill();
        this.drawMarbleBody(ctx, bx, by, r, '#E7A400', '#FFF3B0');
        // Rotating star twinkle
        ctx.save();
        ctx.translate(bx + r * 0.3, by - r * 0.35);
        ctx.rotate(reducedMotion ? 0.4 : time * 3 + ball.id);
        ctx.fillStyle = 'rgba(255, 255, 240, 0.95)';
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * TAU;
          const sr = i % 2 === 0 ? r * 0.55 : r * 0.12;
          if (i === 0) ctx.moveTo(Math.cos(a) * sr, Math.sin(a) * sr);
          else ctx.lineTo(Math.cos(a) * sr, Math.sin(a) * sr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (ball.kind === 'bomb') {
        // Classic cast-iron bomb with short spikes and lit fuse
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(ball.spin);
        ctx.fillStyle = '#2A2E33';
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * TAU;
          ctx.save();
          ctx.rotate(a);
          ctx.beginPath();
          ctx.moveTo(r * 0.8, -r * 0.16);
          ctx.lineTo(r * 1.22, 0);
          ctx.lineTo(r * 0.8, r * 0.16);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
        this.drawMarbleBody(ctx, bx, by, r * 0.95, '#23272B', '#7A828C');
        // Fuse cap & burning spark
        ctx.fillStyle = '#4B5563';
        ctx.fillRect(bx + r * 0.25, by - r * 1.05, r * 0.38, r * 0.3);
        ctx.strokeStyle = '#8B6B3A';
        ctx.lineWidth = Math.max(1, r * 0.14);
        ctx.beginPath();
        ctx.moveTo(bx + r * 0.44, by - r * 1.0);
        ctx.quadraticCurveTo(bx + r * 0.75, by - r * 1.45, bx + r * 0.6, by - r * 1.6);
        ctx.stroke();
        const flick = reducedMotion ? 1 : 0.7 + Math.abs(Math.sin(time * 22 + ball.id)) * 0.5;
        const spark = ctx.createRadialGradient(bx + r * 0.6, by - r * 1.62, 0, bx + r * 0.6, by - r * 1.62, r * 0.5 * flick);
        spark.addColorStop(0, '#FFFFFF');
        spark.addColorStop(0.35, '#FDE047');
        spark.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = spark;
        ctx.beginPath();
        ctx.arc(bx + r * 0.6, by - r * 1.62, r * 0.5 * flick, 0, TAU);
        ctx.fill();
      } else {
        this.drawMarbleBody(ctx, bx, by, r, ball.color, ball.highlight);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Mechanical Hippo (drawn in a local frame where +X points OUTWARD from the pond)
  // ---------------------------------------------------------------------------

  private drawHippo(
    ctx: CanvasRenderingContext2D,
    hippo: HippoPlayer,
    vp: PondViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;
    const angle = Math.atan2(hippo.seatDirY, hippo.seatDirX);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Light direction expressed in the hippo's local frame
    const lx = LIGHT_X * cos + LIGHT_Y * sin;
    const ly = -LIGHT_X * sin + LIGHT_Y * cos;

    const col = hippo.color;
    const dark = hippo.deepColor;
    const lite = hippo.lightColor;
    const outline = 'rgba(20, 12, 6, 0.75)';

    ctx.save();
    ctx.translate(centerX, centerY);
    if (hippo.shakeTimer > 0 && !reducedMotion) {
      const j = hippo.shakeTimer * s * 0.16;
      ctx.translate(Math.sin(time * 75) * j, Math.cos(time * 68) * j);
    }
    ctx.rotate(angle);

    const glossy = (cx: number, cy: number, r: number): CanvasGradient => {
      const g = ctx.createRadialGradient(cx + lx * r * 0.45, cy + ly * r * 0.45, r * 0.06, cx, cy, r * 1.05);
      g.addColorStop(0, lite);
      g.addColorStop(0.35, col);
      g.addColorStop(1, dark);
      return g;
    };

    // ---- Base plate (metal, painted in player color) ----
    const baseX = 6.15 * s;
    ctx.fillStyle = 'rgba(10, 14, 6, 0.45)';
    ctx.beginPath();
    ctx.roundRect(baseX - s * 0.95 - lx * s * 0.15, -s * 1.15 - ly * s * 0.15, s * 1.9, s * 2.3, s * 0.22);
    ctx.fill();
    const plate = ctx.createLinearGradient(baseX - s, -s * 1.1, baseX + s, s * 1.1);
    plate.addColorStop(0, shade(col, 0.1));
    plate.addColorStop(1, shade(col, -0.45));
    ctx.fillStyle = plate;
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.2, s * 0.04);
    ctx.beginPath();
    ctx.roundRect(baseX - s * 0.95, -s * 1.12, s * 1.9, s * 2.24, s * 0.22);
    ctx.fill();
    ctx.stroke();
    // Rivets
    ctx.fillStyle = shade(col, -0.6);
    for (const [rx, ry] of [[-0.78, -0.95], [0.78, -0.95], [-0.78, 0.95], [0.78, 0.95]]) {
      ctx.beginPath();
      ctx.arc(baseX + rx * s, ry * s, s * 0.06, 0, TAU);
      ctx.fill();
    }

    // ---- Gear on the side of the plate ----
    const gx = baseX + s * 0.35;
    const gy = s * 0.82;
    ctx.fillStyle = '#5B5246';
    ctx.beginPath();
    for (let i = 0; i < 20; i += 1) {
      const a = (i / 20) * TAU + (reducedMotion ? 0 : hippo.leverPress * 1.4);
      const rr = i % 2 === 0 ? s * 0.34 : s * 0.27;
      if (i === 0) ctx.moveTo(gx + Math.cos(a) * rr, gy + Math.sin(a) * rr);
      else ctx.lineTo(gx + Math.cos(a) * rr, gy + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8A8073';
    ctx.beginPath();
    ctx.arc(gx, gy, s * 0.12, 0, TAU);
    ctx.fill();

    // ---- Coil spring behind the body ----
    const springX0 = baseX + s * 0.05;
    const springX1 = baseX + s * 0.75;
    ctx.strokeStyle = '#2E2E2E';
    ctx.lineWidth = Math.max(1.6, s * 0.07);
    ctx.beginPath();
    const coils = 7;
    for (let i = 0; i <= coils * 2; i += 1) {
      const t = i / (coils * 2);
      const x = springX0 + (springX1 - springX0) * t * (1 - hippo.leverPress * 0.25);
      const y = (i % 2 === 0 ? -1 : 1) * s * 0.22;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(200, 200, 200, 0.4)';
    ctx.lineWidth = Math.max(0.8, s * 0.025);
    ctx.stroke();

    // ---- Lever arm with ball knob ----
    const pivotX = baseX + s * 0.55;
    const pivotY = -s * 0.78;
    const leverAng = -0.55 + hippo.leverPress * 0.8;
    const leverLen = s * 1.05;
    const knobX = pivotX + Math.cos(leverAng) * leverLen;
    const knobY = pivotY + Math.sin(leverAng) * leverLen * 0.55 - leverLen * 0.35;
    ctx.strokeStyle = '#3A3A3A';
    ctx.lineWidth = Math.max(2, s * 0.1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    ctx.lineTo(knobX, knobY);
    ctx.stroke();
    ctx.fillStyle = '#2A2A2A';
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, s * 0.13, 0, TAU);
    ctx.fill();
    const knob = ctx.createRadialGradient(knobX + lx * s * 0.08, knobY + ly * s * 0.08, s * 0.02, knobX, knobY, s * 0.2);
    knob.addColorStop(0, '#FFFFFF');
    knob.addColorStop(0.35, lite);
    knob.addColorStop(1, dark);
    ctx.fillStyle = knob;
    ctx.beginPath();
    ctx.arc(knobX, knobY, s * 0.2, 0, TAU);
    ctx.fill();

    // ---- Rear body (big rounded barrel) ----
    const bodyX = 5.45 * s;
    ctx.fillStyle = 'rgba(8, 12, 4, 0.45)';
    ctx.beginPath();
    ctx.ellipse(bodyX - lx * s * 0.2, -ly * s * 0.2, s * 1.18, s * 1.12, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = glossy(bodyX, 0, s * 1.15);
    ctx.strokeStyle = outline;
    ctx.lineWidth = Math.max(1.4, s * 0.05);
    ctx.beginPath();
    ctx.ellipse(bodyX, 0, s * 1.12, s * 1.06, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // Back seam & panel bolts (toy-mechanical look)
    ctx.strokeStyle = shade(col, -0.35);
    ctx.lineWidth = Math.max(1, s * 0.035);
    ctx.beginPath();
    ctx.ellipse(bodyX + s * 0.05, 0, s * 0.72, s * 0.8, 0, -1.2, 1.2);
    ctx.stroke();
    // Back knob on top of the body (the "tail lever" in the reference)
    ctx.fillStyle = '#3A3A3A';
    ctx.beginPath();
    ctx.roundRect(bodyX + s * 0.35, -s * 0.12, s * 0.7, s * 0.24, s * 0.08);
    ctx.fill();
    // Legs
    for (const side of [-1, 1]) {
      ctx.fillStyle = glossy(bodyX - s * 0.35, side * s * 0.98, s * 0.36);
      ctx.strokeStyle = outline;
      ctx.beginPath();
      ctx.ellipse(bodyX - s * 0.35, side * s * 0.98, s * 0.34, s * 0.26, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = shade(col, -0.55);
      for (let t = -1; t <= 1; t += 1) {
        ctx.beginPath();
        ctx.arc(bodyX - s * 0.62, side * s * 0.98 + t * s * 0.1, s * 0.045, 0, TAU);
        ctx.fill();
      }
    }

    // ---- Telescoping neck ----
    const headX = (HIPPO_REST_HEAD_DIST - hippo.extension * HIPPO_MAX_LUNGE_TRAVEL) * s;
    const neckEnd = bodyX - s * 0.7;
    if (neckEnd > headX) {
      const neck = ctx.createLinearGradient(0, -s * 0.5, 0, s * 0.5);
      neck.addColorStop(0, shade(col, 0.15));
      neck.addColorStop(0.5, col);
      neck.addColorStop(1, shade(col, -0.45));
      ctx.fillStyle = neck;
      ctx.strokeStyle = outline;
      ctx.beginPath();
      ctx.roundRect(headX, -s * 0.48, neckEnd - headX, s * 0.96, s * 0.2);
      ctx.fill();
      ctx.stroke();
      // Accordion ridges on the extended neck
      ctx.strokeStyle = shade(col, -0.4);
      ctx.lineWidth = Math.max(0.8, s * 0.03);
      for (let x = headX + s * 0.7; x < neckEnd - s * 0.1; x += s * 0.22) {
        ctx.beginPath();
        ctx.moveTo(x, -s * 0.44);
        ctx.lineTo(x, s * 0.44);
        ctx.stroke();
      }
    }

    // ---- Head ----
    const mouthOpen = hippo.hitboxActive
      ? 1
      : hippo.lungeStage === 'EXTENDING'
        ? clamp(hippo.extension * 1.2, 0, 1)
        : hippo.lungeStage === 'RETRACTING'
          ? clamp(hippo.extension, 0, 1)
          : 0;
    const chew = hippo.chewTimer > 0 && !reducedMotion ? Math.abs(Math.sin(time * 30)) * 0.35 : 0;
    const open = Math.max(mouthOpen, chew);

    ctx.save();
    ctx.translate(headX, 0);

    // Head shadow
    ctx.fillStyle = 'rgba(6, 30, 30, 0.35)';
    ctx.beginPath();
    ctx.ellipse(-s * 0.2 - lx * s * 0.2, -ly * s * 0.2, s * 0.95, s * 0.82, 0, 0, TAU);
    ctx.fill();

    // Lower jaw (slides forward when open)
    const jawShift = open * s * 0.42;
    ctx.fillStyle = glossy(-s * 0.55 - jawShift, 0, s * 0.7);
    ctx.strokeStyle = outline;
    ctx.beginPath();
    ctx.roundRect(-s * 1.05 - jawShift, -s * 0.66, s * 1.05, s * 1.32, s * 0.38);
    ctx.fill();
    ctx.stroke();

    if (open > 0.05) {
      // Pink mouth interior, tongue & ivory teeth
      ctx.fillStyle = '#7F1D3A';
      ctx.beginPath();
      ctx.roundRect(-s * 0.95 - jawShift * 0.9, -s * 0.54, s * 0.4 + jawShift * 0.95, s * 1.08, s * 0.3);
      ctx.fill();
      ctx.fillStyle = '#F472B6';
      ctx.beginPath();
      ctx.ellipse(-s * 0.62 - jawShift * 0.5, 0, s * 0.28 + jawShift * 0.25, s * 0.34, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#FFF8E7';
      for (const ty of [-0.42, 0.42]) {
        ctx.beginPath();
        ctx.moveTo(-s * 0.98 - jawShift * 0.9, ty * s - s * 0.08);
        ctx.lineTo(-s * 0.72 - jawShift * 0.9, ty * s);
        ctx.lineTo(-s * 0.98 - jawShift * 0.9, ty * s + s * 0.08);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Upper head & snout
    ctx.fillStyle = glossy(-s * 0.1, 0, s * 0.85);
    ctx.strokeStyle = outline;
    ctx.beginPath();
    ctx.ellipse(s * 0.08, 0, s * 0.62, s * 0.7, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-s * 0.82 + (open > 0.05 ? s * 0.18 : 0), -s * 0.62, s * 0.92, s * 1.24, s * 0.4);
    ctx.fill();
    ctx.stroke();

    // Nostrils
    const noseX = -s * 0.62 + (open > 0.05 ? s * 0.18 : 0);
    for (const side of [-1, 1]) {
      ctx.fillStyle = shade(col, -0.25);
      ctx.beginPath();
      ctx.ellipse(noseX, side * s * 0.26, s * 0.14, s * 0.12, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(20, 10, 6, 0.85)';
      ctx.beginPath();
      ctx.ellipse(noseX - s * 0.02, side * s * 0.26, s * 0.06, s * 0.045, 0, 0, TAU);
      ctx.fill();
    }

    // Ears
    for (const side of [-1, 1]) {
      ctx.fillStyle = glossy(s * 0.55, side * s * 0.55, s * 0.18);
      ctx.strokeStyle = outline;
      ctx.beginPath();
      ctx.ellipse(s * 0.55, side * s * 0.56, s * 0.16, s * 0.2, side * 0.4, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = shade(col, -0.45);
      ctx.beginPath();
      ctx.ellipse(s * 0.53, side * s * 0.56, s * 0.07, s * 0.1, side * 0.4, 0, TAU);
      ctx.fill();
    }

    // Bulging eyes
    const dazed = hippo.exhaustedTimer > 0 || hippo.frozenTimer > 0;
    for (const side of [-1, 1]) {
      const ex = s * 0.12;
      const ey = side * s * 0.34;
      ctx.fillStyle = glossy(ex, ey, s * 0.24);
      ctx.beginPath();
      ctx.arc(ex, ey, s * 0.23, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = outline;
      ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.beginPath();
      ctx.arc(ex - s * 0.04, ey, s * 0.16, 0, TAU);
      ctx.fill();
      ctx.stroke();
      if (dazed) {
        ctx.strokeStyle = '#1F1A14';
        ctx.lineWidth = Math.max(1.2, s * 0.04);
        const k = s * 0.07;
        ctx.beginPath();
        ctx.moveTo(ex - s * 0.04 - k, ey - k);
        ctx.lineTo(ex - s * 0.04 + k, ey + k);
        ctx.moveTo(ex - s * 0.04 + k, ey - k);
        ctx.lineTo(ex - s * 0.04 - k, ey + k);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1B140E';
        ctx.beginPath();
        ctx.arc(ex - s * 0.09, ey, s * 0.085, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - s * 0.11, ey - s * 0.04, s * 0.03, 0, TAU);
        ctx.fill();
      }
    }

    // Water splash spray at the mouth when chomping
    if (hippo.hitboxActive && !reducedMotion) {
      ctx.fillStyle = 'rgba(230, 255, 255, 0.8)';
      for (let i = 0; i < 7; i += 1) {
        const a = Math.PI + (i - 3) * 0.32;
        const d = s * (1.15 + hash(i + time) * 0.35);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * d - jawShift, Math.sin(a) * d, s * 0.05, 0, TAU);
        ctx.fill();
      }
    }

    // Ice block when frozen by a bomb
    if (hippo.frozenTimer > 0) {
      ctx.fillStyle = 'rgba(165, 225, 255, 0.5)';
      ctx.strokeStyle = 'rgba(235, 250, 255, 0.95)';
      ctx.lineWidth = Math.max(1.6, s * 0.05);
      ctx.beginPath();
      ctx.roundRect(-s * 1.2, -s * 0.85, s * 2.0, s * 1.7, s * 0.18);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.beginPath();
      ctx.moveTo(-s * 0.9, -s * 0.55);
      ctx.lineTo(-s * 0.45, -s * 0.15);
      ctx.moveTo(s * 0.2, s * 0.2);
      ctx.lineTo(s * 0.55, s * 0.55);
      ctx.stroke();
    }

    ctx.restore(); // head
    ctx.restore(); // hippo frame
  }

  /** Upright stamina bar, status label and dizzy stars (not rotated with the hippo). */
  private drawHippoStatus(
    ctx: CanvasRenderingContext2D,
    hippo: HippoPlayer,
    vp: PondViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;
    const bx = centerX + hippo.seatDirX * 4.55 * s;
    const by = centerY + hippo.seatDirY * 4.55 * s + (hippo.seatDirY < 0 ? -s * 1.55 : s * 1.55);

    // Dizzy stars orbiting the head
    if (hippo.exhaustedTimer > 0) {
      const hx = centerX + hippo.seatDirX * HIPPO_REST_HEAD_DIST * s;
      const hy = centerY + hippo.seatDirY * HIPPO_REST_HEAD_DIST * s;
      for (let i = 0; i < 3; i += 1) {
        const a = (reducedMotion ? 0 : time * 5.5) + (i / 3) * TAU;
        const sx = hx + Math.cos(a) * s * 0.6;
        const sy = hy + Math.sin(a) * s * 0.32 - s * 0.6;
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        for (let k = 0; k < 10; k += 1) {
          const ka = (k / 10) * TAU - Math.PI / 2;
          const kr = k % 2 === 0 ? s * 0.15 : s * 0.06;
          if (k === 0) ctx.moveTo(sx + Math.cos(ka) * kr, sy + Math.sin(ka) * kr);
          else ctx.lineTo(sx + Math.cos(ka) * kr, sy + Math.sin(ka) * kr);
        }
        ctx.closePath();
        ctx.fill();
      }
    }

    // Compact stamina pill
    const w = s * 1.5;
    const h = Math.max(5, s * 0.17);
    ctx.fillStyle = 'rgba(10, 16, 10, 0.72)';
    ctx.beginPath();
    ctx.roundRect(bx - w / 2 - 2, by - h / 2 - 2, w + 4, h + 4, h);
    ctx.fill();
    const ratio = clamp(hippo.stamina / hippo.maxStamina, 0, 1);
    const fill =
      hippo.frozenTimer > 0
        ? '#38BDF8'
        : hippo.exhaustedTimer > 0
          ? '#EF4444'
          : ratio < 0.35
            ? '#FBBF24'
            : '#4ADE80';
    if (ratio > 0.01) {
      const g = ctx.createLinearGradient(0, by - h / 2, 0, by + h / 2);
      g.addColorStop(0, shade(fill, 0.3));
      g.addColorStop(1, fill);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(bx - w / 2, by - h / 2, w * ratio, h, h / 2);
      ctx.fill();
    }

    if (hippo.frozenTimer > 0 || hippo.exhaustedTimer > 0) {
      const label = hippo.frozenTimer > 0 ? 'BEKU!' : 'LELAH!';
      const fs = Math.max(10, Math.round(s * 0.3));
      ctx.font = `900 ${fs}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = Math.max(2, fs * 0.2);
      ctx.strokeStyle = 'rgba(8, 12, 8, 0.85)';
      ctx.strokeText(label, bx, by - h);
      ctx.fillStyle = hippo.frozenTimer > 0 ? '#7DD3FC' : '#FCA5A5';
      ctx.fillText(label, bx, by - h);
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: readonly Particle[], vp: PondViewport): void {
    if (particles.length === 0) return;
    const { centerX, centerY, scale } = vp;
    ctx.save();
    for (const p of particles) {
      const px = centerX + p.x * scale;
      const py = centerY + p.y * scale;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const size = Math.max(1.4, p.size * scale);
      ctx.globalAlpha = alpha;
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.4, scale * 0.05 * alpha);
        ctx.beginPath();
        ctx.arc(px, py, size + (1 - alpha) * scale * 0.7, 0, TAU);
        ctx.stroke();
      } else if (p.kind === 'confetti' || p.kind === 'ice') {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-size * 0.7, -size * 0.45, size * 1.4, size * 0.9);
        ctx.restore();
      } else {
        // Water droplets / sparks / crumbs
        ctx.fillStyle = p.kind === 'crumb' ? 'rgba(225, 255, 255, 0.9)' : p.color;
        ctx.beginPath();
        ctx.arc(px, py, size * (0.6 + alpha * 0.4), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawPopups(ctx: CanvasRenderingContext2D, popups: readonly FloatingPopup[], vp: PondViewport): void {
    if (popups.length === 0) return;
    const { centerX, centerY, scale } = vp;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const p of popups) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const px = centerX + p.x * scale;
      const py = centerY + p.y * scale;
      const fs = Math.max(14, Math.round(scale * 0.5 * p.scale));
      ctx.globalAlpha = Math.min(1, alpha * 1.4);
      ctx.font = `900 ${fs}px sans-serif`;
      ctx.strokeStyle = 'rgba(6, 20, 30, 0.9)';
      ctx.lineWidth = Math.max(3, fs * 0.22);
      ctx.strokeText(p.text, px, py);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, px, py);
    }
    ctx.restore();
  }
}


