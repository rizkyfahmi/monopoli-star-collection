import { CENTER_OBSTACLE_RADIUS, ISLAND_RADIUS } from './engine';
import type {
  ArenaViewport,
  GameState,
  GangsingTop,
  Particle,
  PlayerId,
  Vec2,
} from './types';

export interface GangsingArenaRenderOptions {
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
const WORLD_SPAN_X = 14.4;
const WORLD_SPAN_Y = 12.2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hash = (seed: number): number => {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Bentuk kontur pantai pulau pasir yang sedikit organik mengelilingi ISLAND_RADIUS. */
const islandEdgeRadius = (angle: number): number =>
  ISLAND_RADIUS +
  Math.sin(angle * 3 + 0.6) * 0.08 +
  Math.cos(angle * 5 - 1.2) * 0.055 +
  Math.sin(angle * 8 + 2.1) * 0.03;

const traceIslandPath = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  radialOffset = 0,
): void => {
  const steps = 96;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * TAU;
    const r = (islandEdgeRadius(a) + radialOffset) * s;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
};

const drawRock = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  seed: number,
  submerged = false,
): void => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(hash(seed * 3.1) * TAU);

  // Bayangan batu
  if (!submerged) {
    ctx.fillStyle = 'rgba(42, 30, 18, 0.34)';
    ctx.beginPath();
    ctx.ellipse(rx * 0.18, ry * 0.24, rx * 1.05, ry * 0.92, 0, 0, TAU);
    ctx.fill();
  }

  const pts = 8;
  ctx.beginPath();
  for (let i = 0; i < pts; i += 1) {
    const a = (i / pts) * TAU;
    const k = 0.78 + hash(seed + i * 7.3) * 0.36;
    const px = Math.cos(a) * rx * k;
    const py = Math.sin(a) * ry * k;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();

  const grad = ctx.createLinearGradient(-rx, -ry, rx, ry);
  if (submerged) {
    grad.addColorStop(0, 'rgba(32, 92, 108, 0.55)');
    grad.addColorStop(0.55, 'rgba(18, 66, 86, 0.5)');
    grad.addColorStop(1, 'rgba(10, 42, 62, 0.45)');
  } else {
    grad.addColorStop(0, '#cfc8bc');
    grad.addColorStop(0.45, '#8c887f');
    grad.addColorStop(1, '#4b4944');
  }
  ctx.fillStyle = grad;
  ctx.fill();

  if (!submerged) {
    ctx.strokeStyle = 'rgba(38, 34, 28, 0.65)';
    ctx.lineWidth = Math.max(1, rx * 0.08);
    ctx.stroke();

    // Faset terang sinar matahari di sisi atas-kiri
    ctx.fillStyle = 'rgba(255, 250, 240, 0.28)';
    ctx.beginPath();
    ctx.ellipse(-rx * 0.22, -ry * 0.22, rx * 0.42, ry * 0.26, -0.4, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
};

const drawBush = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  seed: number,
): void => {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(28, 34, 16, 0.28)';
  ctx.beginPath();
  ctx.ellipse(r * 0.16, r * 0.22, r * 1.05, r * 0.9, 0, 0, TAU);
  ctx.fill();

  const tufts = 7;
  for (let i = 0; i < tufts; i += 1) {
    const a = (i / tufts) * TAU + hash(seed + i) * 0.4;
    const dist = i === 0 ? 0 : r * (0.35 + hash(seed + i * 5) * 0.35);
    const lx = Math.cos(a) * dist;
    const ly = Math.sin(a) * dist;
    const lr = r * (0.42 + hash(seed + i * 9) * 0.25);

    const g = ctx.createRadialGradient(lx - lr * 0.25, ly - lr * 0.25, lr * 0.1, lx, ly, lr);
    g.addColorStop(0, i % 2 === 0 ? '#9be043' : '#7ac936');
    g.addColorStop(0.65, '#3e8e26');
    g.addColorStop(1, '#1e5415');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
};

const drawPalmCanopy = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  time: number,
  seed: number,
  shadowOnly = false,
): void => {
  ctx.save();
  ctx.translate(x, y);
  const fronds = 9;
  const sway = Math.sin(time * 1.45 + seed) * 0.055;

  for (let i = 0; i < fronds; i += 1) {
    const a = (i / fronds) * TAU + seed + sway * (i % 2 === 0 ? 1 : -0.7);
    const len = radius * (0.86 + hash(seed + i * 11) * 0.24);
    const w = len * 0.22;

    ctx.save();
    ctx.rotate(a);

    if (shadowOnly) {
      ctx.fillStyle = 'rgba(42, 34, 22, 0.24)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.45, -w, len, 0);
      ctx.quadraticCurveTo(len * 0.45, w, 0, 0);
      ctx.fill();
      ctx.restore();
      continue;
    }

    // Daun pelepah kelapa berlapis
    const leafGrad = ctx.createLinearGradient(0, -w, len, w);
    leafGrad.addColorStop(0, '#2a6b1b');
    leafGrad.addColorStop(0.45, i % 2 === 0 ? '#5bb82e' : '#4ba626');
    leafGrad.addColorStop(0.85, '#8ad943');
    leafGrad.addColorStop(1, '#3d7d1e');
    ctx.fillStyle = leafGrad;
    ctx.strokeStyle = 'rgba(20, 48, 12, 0.55)';
    ctx.lineWidth = Math.max(0.8, radius * 0.02);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.42, -w * 1.05, len, 0);
    ctx.quadraticCurveTo(len * 0.42, w * 1.05, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tulang daun tengah terang
    ctx.strokeStyle = 'rgba(212, 245, 130, 0.65)';
    ctx.lineWidth = Math.max(1, radius * 0.028);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len * 0.88, 0);
    ctx.stroke();

    ctx.restore();
  }

  if (!shadowOnly) {
    // Buah kelapa kecil di pusat mahkota
    for (let c = 0; c < 3; c += 1) {
      const ca = (c / 3) * TAU + seed;
      ctx.fillStyle = '#5c3a1e';
      ctx.strokeStyle = '#2e1a0b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(Math.cos(ca) * radius * 0.12, Math.sin(ca) * radius * 0.12, radius * 0.09, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
};

const drawShipwreck = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
): void => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.56);

  const L = scale * 2.35;
  const W = scale * 0.72;

  // Buih ombak di sekitar bangkai kapal
  ctx.strokeStyle = 'rgba(224, 250, 255, 0.45)';
  ctx.lineWidth = Math.max(1.5, scale * 0.06);
  ctx.beginPath();
  ctx.ellipse(0, 0, L * 0.6, W * 0.75, 0, 0, TAU);
  ctx.stroke();

  // Bayangan lambung di dalam air
  ctx.fillStyle = 'rgba(6, 36, 54, 0.5)';
  ctx.beginPath();
  ctx.ellipse(scale * 0.1, scale * 0.14, L * 0.54, W * 0.58, 0, 0, TAU);
  ctx.fill();

  // Lambung kayu tua
  const hullGrad = ctx.createLinearGradient(-L * 0.5, -W * 0.5, L * 0.5, W * 0.5);
  hullGrad.addColorStop(0, '#4e311c');
  hullGrad.addColorStop(0.5, '#7c5333');
  hullGrad.addColorStop(1, '#3b2413');
  ctx.fillStyle = hullGrad;
  ctx.strokeStyle = '#24140a';
  ctx.lineWidth = Math.max(1.2, scale * 0.04);
  ctx.beginPath();
  ctx.moveTo(-L * 0.5, -W * 0.42);
  ctx.lineTo(L * 0.2, -W * 0.48);
  ctx.quadraticCurveTo(L * 0.52, -W * 0.3, L * 0.56, 0);
  ctx.quadraticCurveTo(L * 0.52, W * 0.3, L * 0.2, W * 0.48);
  ctx.lineTo(-L * 0.5, W * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dek bagian dalam & rusuk kayu
  ctx.fillStyle = '#382213';
  ctx.beginPath();
  ctx.ellipse(-L * 0.04, 0, L * 0.38, W * 0.32, 0, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = '#9a6e48';
  ctx.lineWidth = Math.max(1, scale * 0.035);
  for (let i = -3; i <= 3; i += 1) {
    const rx = i * L * 0.1;
    ctx.beginPath();
    ctx.moveTo(rx, -W * 0.36);
    ctx.lineTo(rx, W * 0.36);
    ctx.stroke();
  }

  // Tiang haluan (bowsprit) & sisa layar sobek
  ctx.strokeStyle = '#6c4728';
  ctx.lineWidth = Math.max(2, scale * 0.06);
  ctx.beginPath();
  ctx.moveTo(L * 0.42, 0);
  ctx.lineTo(L * 0.86, 0);
  ctx.stroke();

  ctx.fillStyle = 'rgba(235, 228, 212, 0.78)';
  ctx.beginPath();
  ctx.moveTo(L * 0.2, -W * 0.32);
  ctx.quadraticCurveTo(L * 0.38, -W * 0.05, L * 0.48, W * 0.22);
  ctx.lineTo(L * 0.16, W * 0.18);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
};

export class GangsingArenaRenderer {
  private staticCanvas: HTMLCanvasElement | null = null;
  private cachedKey = '';
  private trailHistory: Map<PlayerId, Vec2[]> = new Map();

  computeViewport(options: GangsingArenaRenderOptions): ArenaViewport {
    const availW = Math.max(160, options.width - options.leftInset - options.rightInset);
    const availH = Math.max(140, options.height - options.topInset - options.bottomInset);
    const scale = Math.min(availW / WORLD_SPAN_X, availH / WORLD_SPAN_Y);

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
    options: GangsingArenaRenderOptions,
  ): void {
    const { width, height, time, reducedMotion } = options;
    if (width <= 0 || height <= 0) return;

    const vp = this.computeViewport(options);
    const transform = ctx.getTransform();
    const dpr = clamp(Math.hypot(transform.a, transform.b) || 1, 1, 2);

    this.ensureStaticLayer(vp, dpr);
    if (this.staticCanvas) {
      ctx.drawImage(this.staticCanvas, 0, 0, width, height);
    }

    ctx.save();
    if (state.screenShake > 0 && !reducedMotion) {
      const mag = state.screenShake * vp.scale * 0.18;
      ctx.translate(Math.sin(time * 68) * mag, Math.cos(time * 59) * mag);
    }

    // 1. Ombak pantai berbusa & riak laut dinamis di sekitar pulau
    this.drawAnimatedOceanFoam(ctx, vp, time, reducedMotion);

    // 2. Bayangan lembut pohon kelapa tengah di atas pasir (di bawah gangsing)
    this.drawCenterPalmShadows(ctx, vp, time, reducedMotion);

    // 3. Jejak lintasan & partikel latar belakang
    this.updateAndDrawRibbonTrails(ctx, state, vp, reducedMotion);
    this.drawParticlesLayer(ctx, state.particles, vp, true);

    // 4. Gangsing metalik 3D realistis
    for (const top of state.players) {
      if (!top.alive) continue;
      this.drawRealisticMetallicGangsing(ctx, top, vp, time, reducedMotion);
    }

    // 5. Pangkal batu, batang, dan kanopi 2 pohon kelapa tropis di tengah pulau
    this.drawCenterPalmTrees(ctx, vp, time, reducedMotion);

    // 6. Partikel percikan api benturan, cipratan air, & konfeti
    this.drawParticlesLayer(ctx, state.particles, vp, false);

    ctx.restore();
  }

  private ensureStaticLayer(vp: ArenaViewport, dpr: number): void {
    if (typeof document === 'undefined') return;
    const pw = Math.max(1, Math.round(vp.width * dpr));
    const ph = Math.max(1, Math.round(vp.height * dpr));
    const key = `${pw}x${ph}:${vp.centerX.toFixed(1)}:${vp.centerY.toFixed(1)}:${vp.scale.toFixed(2)}`;
    if (this.staticCanvas && this.cachedKey === key) return;

    if (!this.staticCanvas) {
      this.staticCanvas = document.createElement('canvas');
    }
    this.staticCanvas.width = pw;
    this.staticCanvas.height = ph;
    this.cachedKey = key;

    const off = this.staticCanvas.getContext('2d');
    if (!off) return;

    off.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.renderStaticScene(off, vp);
  }

  private renderStaticScene(ctx: CanvasRenderingContext2D, vp: ArenaViewport): void {
    const { centerX: cx, centerY: cy, scale: s, width, height } = vp;

    // 1. Lautan Tropis (Biru dalam di tepi -> Pirus jernih di sekitar pulau)
    const oceanGrad = ctx.createRadialGradient(cx, cy, ISLAND_RADIUS * s * 0.88, cx, cy, Math.max(width, height) * 0.72);
    oceanGrad.addColorStop(0, '#5eead4');
    oceanGrad.addColorStop(0.18, '#22c1d6');
    oceanGrad.addColorStop(0.42, '#0891b2');
    oceanGrad.addColorStop(0.74, '#0369a1');
    oceanGrad.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Tekstur gelombang & kilau air halus di lautan
    ctx.save();
    for (let i = 0; i < 160; i += 1) {
      const wx = hash(i * 19.3 + 2) * width;
      const wy = hash(i * 31.7 + 5) * height;
      const wl = (14 + hash(i * 43.1) * 32) * (s / 70);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(207, 250, 254, 0.16)' : 'rgba(6, 54, 84, 0.14)';
      ctx.lineWidth = Math.max(1, s * 0.025);
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.quadraticCurveTo(wx + wl * 0.5, wy - wl * 0.18, wx + wl, wy);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Batu karang bawah laut (terlihat samar di air pirus jernih)
    for (let i = 0; i < 22; i += 1) {
      const a = (i / 22) * TAU + hash(i * 9.7) * 0.25;
      const dist = (ISLAND_RADIUS + 0.75 + hash(i * 13.3) * 2.5) * s;
      const rx = (0.28 + hash(i * 5.9) * 0.36) * s;
      const ry = rx * (0.68 + hash(i * 11.1) * 0.3);
      drawRock(ctx, cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, rx, ry, i * 17 + 3, true);
    }

    // 4. Pulau-pulau kecil berbatu di sudut lautan (seperti gambar referensi)
    const cornerIslets = [
      { x: cx - 7.9 * s, y: cy - 5.3 * s, r: 2.1 * s, palm: true },
      { x: cx + 8.0 * s, y: cy - 5.2 * s, r: 2.2 * s, palm: true },
      { x: cx + 7.8 * s, y: cy + 5.4 * s, r: 2.0 * s, palm: true },
    ];
    for (let idx = 0; idx < cornerIslets.length; idx += 1) {
      const isl = cornerIslets[idx];
      // Halo air dangkal di sekitar pulau sudut
      const shallow = ctx.createRadialGradient(isl.x, isl.y, isl.r * 0.7, isl.x, isl.y, isl.r * 1.65);
      shallow.addColorStop(0, 'rgba(94, 234, 212, 0.55)');
      shallow.addColorStop(1, 'rgba(94, 234, 212, 0)');
      ctx.fillStyle = shallow;
      ctx.beginPath();
      ctx.arc(isl.x, isl.y, isl.r * 1.65, 0, TAU);
      ctx.fill();

      // Pasir pulau sudut
      ctx.fillStyle = '#ebd0a2';
      ctx.beginPath();
      ctx.arc(isl.x, isl.y, isl.r, 0, TAU);
      ctx.fill();

      // Bebatuan & semak tropis di pulau sudut
      for (let b = 0; b < 5; b += 1) {
        const ba = (b / 5) * TAU + idx;
        drawRock(
          ctx,
          isl.x + Math.cos(ba) * isl.r * 0.72,
          isl.y + Math.sin(ba) * isl.r * 0.72,
          s * 0.36,
          s * 0.28,
          idx * 40 + b * 7,
        );
      }
      drawBush(ctx, isl.x, isl.y, isl.r * 0.62, idx * 23 + 9);
      if (isl.palm) {
        drawPalmCanopy(ctx, isl.x, isl.y, s * 1.05, 0, idx * 1.9 + 0.4);
      }
    }

    // 5. Bangkai kapal bajak laut kayu di laut kiri-bawah (seperti referensi)
    drawShipwreck(ctx, cx - 6.95 * s, cy + 4.05 * s, s * 1.1);
    drawRock(ctx, cx - 7.2 * s, cy + 5.15 * s, s * 0.44, s * 0.34, 912);

    // 6. Ring air dangkal & tepian pasir basah Pulau Utama
    const lagoonGrad = ctx.createRadialGradient(cx, cy, (ISLAND_RADIUS - 0.1) * s, cx, cy, (ISLAND_RADIUS + 1.25) * s);
    lagoonGrad.addColorStop(0, 'rgba(204, 251, 241, 0.72)');
    lagoonGrad.addColorStop(0.45, 'rgba(45, 212, 191, 0.35)');
    lagoonGrad.addColorStop(1, 'rgba(45, 212, 191, 0)');
    ctx.fillStyle = lagoonGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, (ISLAND_RADIUS + 1.25) * s, 0, TAU);
    ctx.fill();

    // Pasir basah luar
    traceIslandPath(ctx, cx, cy, s, 0.1);
    ctx.fillStyle = '#c8a36c';
    ctx.fill();

    // Pasir pantai utama hangat keemasan
    traceIslandPath(ctx, cx, cy, s, -0.02);
    const sandGrad = ctx.createRadialGradient(cx - s * 0.9, cy - s * 0.8, s * 0.4, cx, cy, ISLAND_RADIUS * s);
    sandGrad.addColorStop(0, '#faebd0');
    sandGrad.addColorStop(0.55, '#f0d3a5');
    sandGrad.addColorStop(0.88, '#dfb982');
    sandGrad.addColorStop(1, '#c99f65');
    ctx.fillStyle = sandGrad;
    ctx.fill();

    // Tekstur butiran pasir & gelombang pasir halus
    ctx.save();
    traceIslandPath(ctx, cx, cy, s, -0.06);
    ctx.clip();
    for (let i = 0; i < 420; i += 1) {
      const a = hash(i * 17.7) * TAU;
      const dist = Math.sqrt(hash(i * 29.3)) * (ISLAND_RADIUS - 0.15) * s;
      const sx = cx + Math.cos(a) * dist;
      const sy = cy + Math.sin(a) * dist;
      const sr = (0.025 + hash(i * 41.1) * 0.045) * s;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 252, 240, 0.32)' : 'rgba(154, 114, 62, 0.18)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // 7. Dekorasi batu pantai, semak kecil, & kayu apung di tepian pasir
    const rimDecor = [
      { a: -2.45, dist: ISLAND_RADIUS - 0.26, kind: 'rock', r: 0.36 },
      { a: -2.28, dist: ISLAND_RADIUS - 0.44, kind: 'bush', r: 0.34 },
      { a: -0.78, dist: ISLAND_RADIUS - 0.28, kind: 'rock', r: 0.44 },
      { a: -0.98, dist: ISLAND_RADIUS - 0.46, kind: 'bush', r: 0.4 },
      { a: -0.22, dist: ISLAND_RADIUS - 0.38, kind: 'bush', r: 0.36 },
      { a: 0.65, dist: ISLAND_RADIUS - 0.28, kind: 'rock', r: 0.4 },
      { a: 0.82, dist: ISLAND_RADIUS - 0.48, kind: 'bush', r: 0.36 },
      { a: 2.38, dist: ISLAND_RADIUS - 0.28, kind: 'rock', r: 0.46 },
      { a: 2.15, dist: ISLAND_RADIUS - 0.26, kind: 'rock', r: 0.32 },
      { a: 2.52, dist: ISLAND_RADIUS - 0.48, kind: 'bush', r: 0.4 },
      { a: 2.95, dist: ISLAND_RADIUS - 0.26, kind: 'rock', r: 0.34 },
    ] as const;

    for (let i = 0; i < rimDecor.length; i += 1) {
      const d = rimDecor[i];
      const dx = cx + Math.cos(d.a) * d.dist * s;
      const dy = cy + Math.sin(d.a) * d.dist * s;
      if (d.kind === 'rock') {
        drawRock(ctx, dx, dy, d.r * s, d.r * 0.78 * s, 300 + i * 19);
      } else {
        drawBush(ctx, dx, dy, d.r * s, 500 + i * 23);
      }
    }

    // Batang kayu apung kecil di tepi pantai
    for (const [a, dist, rot] of [[-2.7, ISLAND_RADIUS - 0.52, -0.3], [1.85, ISLAND_RADIUS - 0.44, 0.7]] as const) {
      ctx.save();
      ctx.translate(cx + Math.cos(a) * dist * s, cy + Math.sin(a) * dist * s);
      ctx.rotate(rot);
      ctx.fillStyle = '#8b6848';
      ctx.strokeStyle = '#4a3522';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-0.34 * s, -0.055 * s, 0.68 * s, 0.11 * s, 0.05 * s);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawAnimatedOceanFoam(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX: cx, centerY: cy, scale: s } = vp;
    const t = reducedMotion ? 0 : time;

    ctx.save();
    // 2 lapis ombak buih putih yang menyapu lembut tepi pantai pulau
    for (let wave = 0; wave < 2; wave += 1) {
      const phase = (t * 0.42 + wave * 0.5) % 1;
      const offset = 0.06 + Math.sin(phase * Math.PI) * 0.24;
      const alpha = (1 - Math.abs(phase - 0.5) * 1.65) * 0.68;
      if (alpha <= 0.02) continue;

      traceIslandPath(ctx, cx, cy, s, offset);
      ctx.strokeStyle = `rgba(240, 253, 255, ${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(2, s * (0.095 - wave * 0.03));
      ctx.setLineDash([s * 0.45, s * 0.18, s * 0.22, s * 0.16]);
      ctx.lineDashOffset = -t * s * (0.28 + wave * 0.14);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Garis buih tipis tepat di batas air pulau
    traceIslandPath(ctx, cx, cy, s, 0.04);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = Math.max(1.5, s * 0.045);
    ctx.stroke();
    ctx.restore();
  }

  private drawCenterPalmShadows(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX: cx, centerY: cy, scale: s } = vp;
    const t = reducedMotion ? 0 : time;
    drawPalmCanopy(ctx, cx - 0.72 * s, cy + 0.52 * s, s * 1.05, t, 0.4, true);
    drawPalmCanopy(ctx, cx + 0.15 * s, cy + 0.62 * s, s * 1.0, t, 2.2, true);
  }

  private drawCenterPalmTrees(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX: cx, centerY: cy, scale: s } = vp;
    const t = reducedMotion ? 0 : time;
    const r = CENTER_OBSTACLE_RADIUS * s;

    // Batu & semak hijau di pangkal pohon kelapa tengah (rintangan tengah)
    drawBush(ctx, cx - r * 0.35, cy + r * 0.25, r * 0.62, 701);
    drawBush(ctx, cx + r * 0.38, cy + r * 0.18, r * 0.56, 702);
    drawBush(ctx, cx, cy - r * 0.32, r * 0.52, 703);

    drawRock(ctx, cx - r * 0.42, cy - r * 0.12, r * 0.42, r * 0.34, 801);
    drawRock(ctx, cx + r * 0.46, cy + r * 0.22, r * 0.46, r * 0.36, 802);
    drawRock(ctx, cx - r * 0.05, cy + r * 0.46, r * 0.38, r * 0.3, 803);

    // Dua batang pohon kelapa melengkung ke kiri-atas dan kanan-atas
    const trunks = [
      { bx: cx - r * 0.12, by: cy + r * 0.04, tx: cx - s * 0.46, ty: cy - s * 0.74, cpx: cx - s * 0.16, cpy: cy - s * 0.45 },
      { bx: cx + r * 0.14, by: cy + r * 0.06, tx: cx + s * 0.44, ty: cy - s * 0.7, cpx: cx + s * 0.2, cpy: cy - s * 0.42 },
    ];

    for (const tr of trunks) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#3d2514';
      ctx.lineWidth = s * 0.22;
      ctx.beginPath();
      ctx.moveTo(tr.bx, tr.by);
      ctx.quadraticCurveTo(tr.cpx, tr.cpy, tr.tx, tr.ty);
      ctx.stroke();

      ctx.strokeStyle = '#8b5e34';
      ctx.lineWidth = s * 0.16;
      ctx.stroke();

      // Ruas batang kelapa
      ctx.strokeStyle = 'rgba(54, 32, 16, 0.55)';
      ctx.lineWidth = Math.max(1, s * 0.025);
      for (let k = 1; k <= 5; k += 1) {
        const u = k / 6;
        const px = (1 - u) * (1 - u) * tr.bx + 2 * (1 - u) * u * tr.cpx + u * u * tr.tx;
        const py = (1 - u) * (1 - u) * tr.by + 2 * (1 - u) * u * tr.cpy + u * u * tr.ty;
        ctx.beginPath();
        ctx.arc(px, py, s * 0.075, 0, Math.PI);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Mahkota daun kelapa bergoyang lembut
    drawPalmCanopy(ctx, trunks[0].tx, trunks[0].ty, s * 0.96, t, 0.4, false);
    drawPalmCanopy(ctx, trunks[1].tx, trunks[1].ty, s * 0.92, t, 2.2, false);
  }

  private updateAndDrawRibbonTrails(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;

    for (const top of state.players) {
      if (!top.alive || reducedMotion) {
        this.trailHistory.delete(top.id);
        continue;
      }

      let history = this.trailHistory.get(top.id);
      if (!history) {
        history = [];
        this.trailHistory.set(top.id, history);
      }

      const last = history[history.length - 1];
      if (!last || Math.hypot(top.x - last.x, top.y - last.y) > 0.09) {
        history.push({ x: top.x, y: top.y });
        if (history.length > 14) history.shift();
      }

      if (history.length < 3) continue;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < history.length; i += 1) {
        const prev = history[i - 1];
        const curr = history[i];
        const ratio = i / history.length;
        ctx.strokeStyle = top.inWater ? '#E0F7FA' : top.lightColor;
        ctx.globalAlpha = ratio * 0.36;
        ctx.lineWidth = Math.max(1.5, ratio * top.radius * s * 0.65);
        ctx.beginPath();
        ctx.moveTo(centerX + prev.x * s, centerY + prev.y * s);
        ctx.lineTo(centerX + curr.x * s, centerY + curr.y * s);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawRealisticMetallicGangsing(
    ctx: CanvasRenderingContext2D,
    top: GangsingTop,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const { centerX, centerY, scale: s } = vp;
    const r = top.radius * s * 1.08;

    const lowSpin = top.spinPower <= 30;
    const wobbleAmp = !lowSpin || reducedMotion ? 0 : (top.spinPower <= 15 ? 0.12 : 0.06) * r;
    const wx = Math.cos(top.wobblePhase) * wobbleAmp;
    const wy = Math.sin(top.wobblePhase) * wobbleAmp;

    const px = centerX + top.x * s + wx;
    const py = centerY + top.y * s + wy;

    ctx.save();
    ctx.translate(px, py);

    // 1. Bayangan kontak & riak air jika menyentuh laut
    ctx.fillStyle = top.inWater ? 'rgba(4, 34, 52, 0.5)' : 'rgba(54, 38, 18, 0.42)';
    ctx.beginPath();
    ctx.ellipse(r * 0.12 - wx * 0.4, r * 0.2 - wy * 0.4, r * 1.04, r * 0.94, 0, 0, TAU);
    ctx.fill();

    if (top.inWater) {
      const pulse = 1 + Math.sin(time * 14) * 0.08;
      ctx.strokeStyle = 'rgba(224, 250, 255, 0.85)';
      ctx.lineWidth = Math.max(2, r * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.24 * pulse, 0, TAU);
      ctx.stroke();
    }

    const aura = ctx.createRadialGradient(0, 0, r * 0.35, 0, 0, r * 1.32);
    aura.addColorStop(0, `${top.color}55`);
    aura.addColorStop(0.65, `${top.glowColor}20`);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.32, 0, TAU);
    ctx.fill();

    ctx.save();
    if (lowSpin && !reducedMotion) {
      const tiltScale = top.spinPower <= 15 ? 0.9 : 0.95;
      ctx.rotate(top.wobblePhase * 0.5);
      ctx.scale(1, tiltScale);
      ctx.rotate(-top.wobblePhase * 0.5);
    }

    const flashWhite = top.hitFlash > 0.14;

    // --- ROTATING METALLIC BEYBLADE ASSEMBLY ---
    ctx.save();
    ctx.rotate(reducedMotion ? top.slotIndex * 0.7 : top.spinAngle);

    // 2. Outer 6-Wing Titanium Saw-Blade Attack Ring
    const blades = 6;
    for (let i = 0; i < blades; i += 1) {
      ctx.save();
      ctx.rotate((i / blades) * TAU);

      const bladeGrad = ctx.createLinearGradient(r * 0.4, -r * 0.4, r * 1.12, r * 0.35);
      if (flashWhite) {
        bladeGrad.addColorStop(0, '#FFFFFF');
        bladeGrad.addColorStop(1, '#CBD5E1');
      } else {
        bladeGrad.addColorStop(0, '#F1F5F9');
        bladeGrad.addColorStop(0.38, '#94A3B8');
        bladeGrad.addColorStop(0.75, '#334155');
        bladeGrad.addColorStop(1, '#0F172A');
      }

      ctx.fillStyle = bladeGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = Math.max(1, r * 0.055);
      ctx.beginPath();
      ctx.moveTo(r * 0.5, -r * 0.22);
      ctx.quadraticCurveTo(r * 0.98, -r * 0.36, r * 1.12, r * 0.08);
      ctx.lineTo(r * 0.96, r * 0.24);
      ctx.quadraticCurveTo(r * 0.78, r * 0.38, r * 0.48, r * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(r * 0.58, -r * 0.21);
      ctx.quadraticCurveTo(r * 0.95, -r * 0.3, r * 1.08, r * 0.06);
      ctx.stroke();

      ctx.fillStyle = '#0B111E';
      ctx.beginPath();
      ctx.ellipse(r * 0.78, -r * 0.02, r * 0.14, r * 0.05, 0.22, 0, TAU);
      ctx.fill();

      ctx.restore();
    }

    // 3. Sculpted Anodized Colored Metal Armor Ring
    const armorGrad = ctx.createRadialGradient(-r * 0.24, -r * 0.24, r * 0.06, 0, 0, r * 0.84);
    if (flashWhite) {
      armorGrad.addColorStop(0, '#FFFFFF');
      armorGrad.addColorStop(1, top.lightColor);
    } else {
      armorGrad.addColorStop(0, top.lightColor);
      armorGrad.addColorStop(0.42, top.color);
      armorGrad.addColorStop(0.82, top.deepColor);
      armorGrad.addColorStop(1, '#0F172A');
    }
    ctx.fillStyle = armorGrad;
    ctx.strokeStyle = '#0B101B';
    ctx.lineWidth = Math.max(1.4, r * 0.075);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0, TAU);
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + 0.26;
      ctx.strokeStyle = 'rgba(9, 14, 24, 0.7)';
      ctx.lineWidth = Math.max(1, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4);
      ctx.lineTo(Math.cos(a + 0.24) * r * 0.76, Math.sin(a + 0.24) * r * 0.76);
      ctx.stroke();

      const bx = Math.cos(a + 0.52) * r * 0.58;
      const by = Math.sin(a + 0.52) * r * 0.58;
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = Math.max(0.8, r * 0.035);
      ctx.beginPath();
      ctx.arc(bx, by, r * 0.085, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // 4. Recessed Dark Gunmetal Core Collar
    ctx.fillStyle = '#111827';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = Math.max(1, r * 0.045);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.4, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // 5. Glowing Central Energy Crystal Core
    const coreGrad = ctx.createRadialGradient(-r * 0.08, -r * 0.08, r * 0.02, 0, 0, r * 0.3);
    coreGrad.addColorStop(0, '#FFFFFF');
    coreGrad.addColorStop(0.38, top.lightColor);
    coreGrad.addColorStop(0.8, top.color);
    coreGrad.addColorStop(1, top.deepColor);
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.29, 0, TAU);
    ctx.fill();

    ctx.restore(); // end rotating Beyblade assembly

    // 6. High-RPM Circular Spin-Blur Rim Streaks
    if (!reducedMotion) {
      ctx.save();
      ctx.rotate(-time * (4 + (top.spinPower / 100) * 8));
      ctx.lineCap = 'round';

      ctx.strokeStyle = `${top.lightColor}AA`;
      ctx.lineWidth = Math.max(1.3, r * 0.065);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.05, 0.15, 1.45);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = Math.max(1, r * 0.045);
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.02, Math.PI + 0.25, Math.PI + 1.35);
      ctx.stroke();
      ctx.restore();
    }

    // Specular reflection on center crystal
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.09, -r * 0.1, r * 0.095, r * 0.055, -0.6, 0, TAU);
    ctx.fill();

    ctx.restore(); // end wobble tilt
    ctx.restore();
  }

  private drawParticlesLayer(
    ctx: CanvasRenderingContext2D,
    particles: readonly Particle[],
    vp: ArenaViewport,
    trailsOnly: boolean,
  ): void {
    if (particles.length === 0) return;
    const { centerX, centerY, scale: s } = vp;

    ctx.save();
    for (const p of particles) {
      const isTrail = p.kind === 'trail';
      if (isTrail !== trailsOnly) continue;

      const px = centerX + p.x * s;
      const py = centerY + p.y * s;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const size = Math.max(1.2, p.size * s);

      if (p.kind === 'trail') {
        ctx.globalAlpha = alpha * 0.72;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, size * alpha, 0, TAU);
        ctx.fill();
        continue;
      }

      if (p.kind === 'splash') {
        ctx.globalAlpha = alpha * 0.88;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, size * (0.55 + alpha * 0.55), 0, TAU);
        ctx.fill();
        continue;
      }

      if (p.kind === 'ring') {
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.6, s * 0.065 * alpha);
        ctx.beginPath();
        ctx.arc(px, py, size + (1 - alpha) * s * 0.95, 0, TAU);
        ctx.stroke();
        continue;
      }

      if (p.kind === 'explosion') {
        ctx.globalAlpha = alpha * 0.88;
        const expGrad = ctx.createRadialGradient(px, py, 0, px, py, size);
        expGrad.addColorStop(0, '#FFFFFF');
        expGrad.addColorStop(0.45, p.color);
        expGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = expGrad;
        ctx.beginPath();
        ctx.arc(px, py, size, 0, TAU);
        ctx.fill();
        continue;
      }

      if (p.kind === 'spark') {
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.4, size * 0.5);
        ctx.lineCap = 'round';
        const tailX = px - p.vx * s * 0.048;
        const tailY = py - p.vy * s * 0.048;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(px, py);
        ctx.stroke();
        continue;
      }

      if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-size, -size * 0.45);
        ctx.lineTo(size, 0);
        ctx.lineTo(-size * 0.35, size * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        continue;
      }

      // Confetti
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(-size * 0.75, -size * 0.42, size * 1.5, size * 0.84);
      ctx.restore();
    }
    ctx.restore();
  }
}
