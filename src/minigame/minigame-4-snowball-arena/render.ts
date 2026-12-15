import type { GameState, Particle, Player, ThrownBall } from './types';
import { ARENA_RADIUS, WORLD_SIZE, arenaRadiusAt, ballRadiusFor, getRollingBallPos } from './engine';

export interface RenderOptions {
  width: number;
  height: number;
  dt: number;
  time: number; // seconds
  topInset: number;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
  reducedMotion: boolean;
  dpr: number;
}

const TAU = Math.PI * 2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const makeRng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const roundedRectPath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void => {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
};

export class SnowballArenaRenderer {
  draw(ctx: CanvasRenderingContext2D, state: GameState, opts: RenderOptions): void {
    const { width, height } = opts;
    ctx.save();
    ctx.clearRect(0, 0, width, height);

    const { scale, ox, oy } = this.getCamera(state, opts);
    const cx = ox + (WORLD_SIZE / 2) * scale;
    const cy = oy + (WORLD_SIZE / 2) * scale;

    // Background (water/ice).
    this.drawBackground(ctx, cx, cy, scale, opts);

    // Shake
    const shake = state.shake;
    const sx = shake > 0.05 ? (Math.random() - 0.5) * shake * 1.5 : 0;
    const sy = shake > 0.05 ? (Math.random() - 0.5) * shake * 1.5 : 0;
    ctx.translate(sx, sy);

    this.drawArena(ctx, cx, cy, scale, opts);
    this.drawParticles(ctx, state.particles, ox, oy, scale, 'splash');
    this.drawParticles(ctx, state.particles, ox, oy, scale, 'ring');

    // Fallen players first, then stunned, so an active player can visibly step on them.
    const rank = (p: (typeof state.players)[number]): number =>
      p.falling ? 0 : p.stunTimer > 0 ? 1 : 2;
    const ordered = [...state.players].sort((a, b) => {
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return a.y - b.y;
    });

    // Draw players (yang sedang terbang digambar paling atas, di bawah).
    for (const p of ordered) {
      if (p.flying) continue;
      this.drawPlayer(ctx, state, p, ox, oy, scale, opts.time);
    }

    // Thrown balls fly above the floor.
    for (const ball of state.thrownBalls) {
      this.drawThrownBall(ctx, ball, ox, oy, scale);
    }

    // Rolling snowballs are drawn after players so they sit ON TOP of a fallen
    // character (3D overlap like the reference).
    for (const p of ordered) {
      if (!p.alive || p.falling || p.stunTimer > 0 || p.snowballSize <= 0.02) continue;
      this.drawRollingBall(ctx, p, ox, oy, scale);
    }

    // Pemain yang terpental terbang di atas semuanya.
    for (const p of ordered) {
      if (p.flying) this.drawPlayer(ctx, state, p, ox, oy, scale, opts.time);
    }

    // Snow particles on top.
    this.drawParticles(ctx, state.particles, ox, oy, scale, 'snow');
    this.drawParticles(ctx, state.particles, ox, oy, scale, 'spark');
    this.drawParticles(ctx, state.particles, ox, oy, scale, 'star');

    if (!opts.reducedMotion) this.drawSnowfall(ctx, width, height, opts.time);

    ctx.restore();
  }

  private getCamera(_state: GameState, opts: RenderOptions) {
    const { width, height, topInset, bottomInset, leftInset, rightInset } = opts;
    const availW = Math.max(120, width - leftInset - rightInset);
    const availH = Math.max(120, height - topInset - bottomInset);
    // Fit the whole island plus a ring of water around it.
    const fitSize = ARENA_RADIUS * 2 + 4.6;
    const scale = Math.min(availW / fitSize, availH / fitSize);
    const worldPx = WORLD_SIZE * scale;
    const ox = leftInset + (availW - worldPx) / 2;
    const oy = topInset + (availH - worldPx) / 2;
    return { scale, ox, oy };
  }

  // ---------------------------------------------------------------------------
  // Peta: dataran puncak gunung yang rata & luas. Di bawah tebing terlihat lereng
  // berbatu, lereng salju, hutan di lembah jauh, dan awan yang melayang.
  // ---------------------------------------------------------------------------

  private layers = new Map<string, { key: string; canvas: HTMLCanvasElement }>();
  private sparkles: Array<{ x: number; y: number; phase: number; size: number }> | null = null;
  private flakes: Array<{ x: number; y: number; speed: number; drift: number; size: number }> | null = null;
  private clouds: Array<{ x: number; y: number; w: number; speed: number; phase: number; alpha: number; puffs: number[] }> | null = null;

  private getLayer(
    name: string,
    opts: RenderOptions,
    cx: number,
    cy: number,
    scale: number,
    paint: (c: CanvasRenderingContext2D) => void,
  ): HTMLCanvasElement | null {
    const key = [opts.width, opts.height, opts.dpr, cx.toFixed(1), cy.toFixed(1), scale.toFixed(2)].join('|');
    const cached = this.layers.get(name);
    if (cached && cached.key === key) return cached.canvas;
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(opts.width * opts.dpr));
    canvas.height = Math.max(1, Math.round(opts.height * opts.dpr));
    const c = canvas.getContext('2d');
    if (!c) return null;
    c.setTransform(opts.dpr, 0, 0, opts.dpr, 0, 0);
    paint(c);
    this.layers.set(name, { key, canvas });
    return canvas;
  }

  private drawBackground(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, opts: RenderOptions): void {
    const { width, height, time } = opts;
    const sky = this.getLayer('sky', opts, cx, cy, scale, (c) => this.paintSky(c, width, height, cx, cy, scale));
    if (sky) ctx.drawImage(sky, 0, 0, width, height);
    else this.paintSky(ctx, width, height, cx, cy, scale);

    // Awan melayang (di bawah puncak).
    if (!this.clouds) {
      const rng = makeRng(4242);
      this.clouds = [];
      for (let i = 0; i < 18; i += 1) {
        const puffs: number[] = [];
        for (let k = 0; k < 7; k += 1) puffs.push(rng(), rng(), 0.55 + rng() * 0.6);
        this.clouds.push({
          x: rng(),
          y: rng(),
          w: 1.8 + rng() * 2.6,
          speed: 0.15 + rng() * 0.3,
          phase: rng() * TAU,
          alpha: 0.2 + rng() * 0.25,
          puffs,
        });
      }
    }
    for (const cl of this.clouds) {
      const wPx = cl.w * scale;
      const span = width + wPx * 4;
      const baseX = ((cl.x * span + time * cl.speed * scale * 0.22) % span) - wPx * 2;
      const baseY = cl.y * height + Math.sin(time * 0.12 + cl.phase) * scale * 0.18;
      for (let k = 0; k < cl.puffs.length; k += 3) {
        const px = baseX + (cl.puffs[k] - 0.5) * wPx;
        const py = baseY + (cl.puffs[k + 1] - 0.5) * wPx * 0.22;
        const rad = wPx * 0.3 * cl.puffs[k + 2];
        const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
        g.addColorStop(0, `rgba(255,255,255,${cl.alpha.toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(px, py, rad * 1.5, rad * 0.8, 0, 0, TAU);
        ctx.fill();
      }
    }

    // Lereng gunung di bawah dataran (menyatu dengan awan di kejauhan).
    const slope = this.getLayer('slope', opts, cx, cy, scale, (c) => this.paintSlope(c, width, height, cx, cy, scale));
    if (slope) ctx.drawImage(slope, 0, 0, width, height);
    else this.paintSlope(ctx, width, height, cx, cy, scale);
  }

  /** Warna facet (low-poly): terang di sisi kiri atas, gelap di sisi kanan bawah. */
  private facetTones(b: number): { snow: string; mid: string; rock: string } {
    const mix = (lit: number[], dark: number[]): string =>
      `rgb(${lit.map((v, i) => Math.round(dark[i] + (v - dark[i]) * b)).join(',')})`;
    return {
      snow: mix([253, 254, 255], [168, 187, 216]),
      mid: mix([196, 190, 188], [96, 108, 140]),
      rock: mix([140, 128, 120], [46, 52, 74]),
    };
  }

  private paintFacet(
    ctx: CanvasRenderingContext2D,
    pts: Array<[number, number]>,
    from: [number, number],
    to: [number, number],
    b: number,
  ): void {
    const tone = this.facetTones(clamp(b, 0, 1));
    const g = ctx.createLinearGradient(from[0], from[1], to[0], to[1]);
    g.addColorStop(0, tone.snow);
    g.addColorStop(0.3, tone.snow);
    g.addColorStop(0.48, tone.mid);
    g.addColorStop(1, tone.rock);
    ctx.fillStyle = g;
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,30,55,0.06)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  private drawPeak(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, rng: () => number): void {
    const lightAngle = Math.atan2(-1, -1);
    const n = 11;
    const base: Array<[number, number]> = [];
    const angs: number[] = [];
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * TAU + (rng() - 0.5) * 0.4;
      const r = rad * (0.55 + rng() * 0.65);
      angs.push(a);
      base.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    const sx = x - rad * 0.12;
    const sy = y - rad * 0.14;
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const a1 = angs[i];
      let a2 = angs[j];
      if (a2 < a1) a2 += TAU;
      const mid = (a1 + a2) / 2;
      const b = 0.5 + 0.5 * Math.cos(mid - lightAngle);
      const mx = (base[i][0] + base[j][0]) / 2;
      const my = (base[i][1] + base[j][1]) / 2;
      const kx = sx + (mx - sx) * (0.5 + (rng() - 0.5) * 0.25) + (rng() - 0.5) * rad * 0.12;
      const ky = sy + (my - sy) * (0.5 + (rng() - 0.5) * 0.25) + (rng() - 0.5) * rad * 0.12;
      const jit = (rng() - 0.5) * 0.3;
      this.paintFacet(ctx, [[sx, sy], base[i], [kx, ky]], [sx, sy], [mx, my], b + jit);
      this.paintFacet(ctx, [[sx, sy], [kx, ky], base[j]], [sx, sy], [mx, my], b - jit);
      this.paintFacet(ctx, [base[i], base[j], [kx, ky]], [sx, sy], [mx, my], b - 0.12);
    }
  }

  private paintSky(ctx: CanvasRenderingContext2D, width: number, height: number, cx: number, cy: number, scale: number): void {
    const rng = makeRng(31337);
    const R = ARENA_RADIUS * scale;

    // Langit/laut awan jauh di bawah.
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#6FA5E0');
    sky.addColorStop(0.55, '#A9CDEE');
    sky.addColorStop(1, '#DCEAF7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    const sun = ctx.createRadialGradient(width * 0.12, height * 0.05, 0, width * 0.12, height * 0.05, Math.max(width, height) * 0.8);
    sun.addColorStop(0, 'rgba(255,238,200,0.35)');
    sun.addColorStop(1, 'rgba(255,238,200,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, width, height);

    // Hamparan awan jauh di bawah.
    for (let i = 0; i < 50; i += 1) {
      this.softPuff(ctx, rng() * width, rng() * height, scale * (0.5 + rng() * 1.1), 0.22 + rng() * 0.28);
    }

    // Puncak-puncak gunung lain yang menembus awan.
    const peaks: Array<{ x: number; y: number; rad: number }> = [];
    for (let tries = 0; tries < 800 && peaks.length < 7; tries += 1) {
      const rad = scale * (1.3 + rng() * 1.9);
      const x = (rng() * 1.1 - 0.05) * width;
      const y = (rng() * 1.1 - 0.05) * height;
      if (Math.hypot(x - cx, y - cy) < R * 1.45 + rad * 0.6) continue;
      if (peaks.some((p) => Math.hypot(p.x - x, p.y - y) < (p.rad + rad) * 0.85)) continue;
      peaks.push({ x, y, rad });
    }
    peaks.sort((a, b) => a.rad - b.rad);
    const maxRad = peaks.length ? peaks[peaks.length - 1].rad : 1;
    for (const p of peaks) {
      ctx.globalAlpha = 0.8 + 0.2 * (p.rad / maxRad);
      this.drawPeak(ctx, p.x, p.y, p.rad, rng);
      ctx.globalAlpha = 1;
      // Awan menutupi kaki gunung.
      for (let k = 0; k < 14; k += 1) {
        const a = rng() * TAU;
        const px = p.x + Math.cos(a) * p.rad * (0.6 + rng() * 0.5);
        const py = p.y + Math.sin(a) * p.rad * (0.6 + rng() * 0.5);
        this.softPuff(ctx, px, py, p.rad * (0.25 + rng() * 0.3), 0.3 + rng() * 0.3);
      }
    }

    // Vignette halus agar fokus ke puncak.
    const v = ctx.createRadialGradient(cx, cy, R * 1.2, cx, cy, Math.hypot(width, height) * 0.62);
    v.addColorStop(0, 'rgba(15,35,75,0)');
    v.addColorStop(1, 'rgba(15,35,75,0.28)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, width, height);
  }

  private softPuff(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, alpha: number): void {
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(3)})`);
    g.addColorStop(0.6, `rgba(255,255,255,${(alpha * 0.45).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rad * 1.5, rad * 0.85, 0, 0, TAU);
    ctx.fill();
  }

  /** Lereng bergaya low-poly yang turun dari tebing dataran, memudar ke dalam awan. */
  private paintSlope(ctx: CanvasRenderingContext2D, width: number, height: number, cx: number, cy: number, scale: number): void {
    const rng = makeRng(9001);
    const lightAngle = Math.atan2(-1, -1);
    const n = 56;
    const angs: number[] = [];
    const outer: number[] = [];
    for (let i = 0; i < n; i += 1) {
      angs.push((i / n) * TAU);
      outer.push(3.2 + rng() * 2.4);
    }
    const P = (a: number, r: number): [number, number] => [cx + Math.cos(a) * r * scale, cy + Math.sin(a) * r * scale];
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const a1 = angs[i];
      const a2 = i === n - 1 ? TAU : angs[j];
      const mid = (a1 + a2) / 2;
      const b = 0.5 + 0.5 * Math.cos(mid - lightAngle);
      const in1 = arenaRadiusAt(a1) - 0.3;
      const in2 = arenaRadiusAt(a2) - 0.3;
      const out1 = arenaRadiusAt(a1) + outer[i];
      const out2 = arenaRadiusAt(a2) + outer[j];
      const pi1 = P(a1, in1);
      const pi2 = P(a2, in2);
      const po1 = P(a1, out1);
      const po2 = P(a2, out2);
      const mi: [number, number] = [(pi1[0] + pi2[0]) / 2, (pi1[1] + pi2[1]) / 2];
      const mo: [number, number] = [(po1[0] + po2[0]) / 2, (po1[1] + po2[1]) / 2];
      // Dua segitiga per facet supaya terlihat bersudut.
      const wob = (rng() - 0.5) * 0.14;
      this.paintFacet(ctx, [pi1, po1, po2], mi, mo, b + wob);
      this.paintFacet(ctx, [pi1, po2, pi2], mi, mo, b - wob);
    }

    // Memudar ke awan di kejauhan.
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const R = ARENA_RADIUS * scale;
    const fade = ctx.createRadialGradient(cx, cy, R * 1.3, cx, cy, R * 1.95);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Kabut tebal di kaki lereng supaya batas lereng menyatu dengan awan.
    for (let i = 0; i < 46; i += 1) {
      const a = (i / 46) * TAU + (rng() - 0.5) * 0.1;
      const rr = (arenaRadiusAt(a) + 3.0 + rng() * 1.6) * scale;
      this.softPuff(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, scale * (0.7 + rng() * 0.8), 0.35 + rng() * 0.25);
    }
  }

  private traceArena(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, offset: number): void {
    const steps = 480;
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const a = (i / steps) * TAU;
      const rr = Math.max(0.5, arenaRadiusAt(a) + offset) * scale;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  /** Garis tepi salju yang bergerigi, supaya batas salju dan batu tidak mulus. */
  private traceSnowEdge(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, offset: number, amp: number): void {
    const steps = 600;
    ctx.beginPath();
    for (let i = 0; i <= steps; i += 1) {
      const a = (i / steps) * TAU;
      const wobble = Math.sin(a * 29 + 0.7) * 0.5 + Math.sin(a * 47 + 2.1) * 0.35 + Math.sin(a * 73 + 4.3) * 0.15;
      const rr = Math.max(0.5, arenaRadiusAt(a) + offset + wobble * amp) * scale;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  private drawArena(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, opts: RenderOptions): void {
    const { time } = opts;
    const layer = this.getLayer('plateau', opts, cx, cy, scale, (c) => this.paintPlateau(c, cx, cy, scale));
    if (layer) {
      ctx.drawImage(layer, 0, 0, opts.width, opts.height);
    } else {
      this.paintPlateau(ctx, cx, cy, scale);
    }

    // Kilau salju yang berkedip.
    if (!this.sparkles) {
      const rng = makeRng(77);
      this.sparkles = [];
      for (let i = 0; i < 30; i += 1) {
        const a = rng() * TAU;
        const rr = Math.sqrt(rng()) * 4.2;
        this.sparkles.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr, phase: rng() * TAU, size: 0.035 + rng() * 0.04 });
      }
    }
    ctx.fillStyle = '#FFFFFF';
    for (const sp of this.sparkles) {
      const tw = Math.max(0, Math.sin(time * 1.7 + sp.phase));
      if (tw < 0.55) continue;
      const px = cx + sp.x * scale;
      const py = cy + sp.y * scale;
      const s = sp.size * scale * tw;
      ctx.globalAlpha = 0.35 + tw * 0.5;
      ctx.beginPath();
      ctx.moveTo(px, py - s * 1.6);
      ctx.lineTo(px + s * 0.28, py - s * 0.28);
      ctx.lineTo(px + s * 1.6, py);
      ctx.lineTo(px + s * 0.28, py + s * 0.28);
      ctx.lineTo(px, py + s * 1.6);
      ctx.lineTo(px - s * 0.28, py + s * 0.28);
      ctx.lineTo(px - s * 1.6, py);
      ctx.lineTo(px - s * 0.28, py - s * 0.28);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private paintPlateau(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number): void {
    const rng = makeRng(20240);
    const cliffH = scale * 0.78;

    // Bayangan tebing yang jatuh di lereng bawah.
    ctx.save();
    ctx.shadowColor = 'rgba(8,14,30,0.65)';
    ctx.shadowBlur = scale * 0.8;
    ctx.shadowOffsetY = scale * 0.25;
    ctx.fillStyle = 'rgba(15,20,35,0.55)';
    this.traceArena(ctx, cx, cy + cliffH, scale, 0.05);
    ctx.fill();
    ctx.restore();

    // Dinding tebing batu: tumpukan bentuk yang bergeser ke bawah, makin gelap.
    const steps = 24;
    for (let i = steps; i >= 1; i -= 1) {
      const t = i / steps;
      const k = Math.pow(t, 0.9);
      const r = Math.round(152 + (46 - 152) * k);
      const gr = Math.round(145 + (48 - 145) * k);
      const b = Math.round(138 + (62 - 138) * k);
      ctx.fillStyle = `rgb(${r},${gr},${b})`;
      this.traceArena(ctx, cx, cy + cliffH * t, scale, 0);
      ctx.fill();
    }
    // Lapisan batuan (strata).
    ctx.lineWidth = Math.max(1, scale * 0.014);
    for (const [t, col] of [
      [0.22, 'rgba(0,0,0,0.14)'],
      [0.4, 'rgba(255,255,255,0.08)'],
      [0.58, 'rgba(0,0,0,0.16)'],
      [0.76, 'rgba(255,255,255,0.06)'],
    ] as Array<[number, string]>) {
      ctx.strokeStyle = col;
      this.traceArena(ctx, cx, cy + cliffH * t, scale, 0);
      ctx.stroke();
    }
    // Retakan vertikal pada dinding tebing.
    ctx.lineCap = 'round';
    for (let i = 0; i < 320; i += 1) {
      const a = rng() * TAU;
      if (Math.sin(a) < -0.15) continue;
      const rr = arenaRadiusAt(a) * scale;
      const x = cx + Math.cos(a) * rr;
      const y0 = cy + Math.sin(a) * rr;
      const len = cliffH * (0.25 + rng() * 0.75);
      ctx.strokeStyle = rng() < 0.65 ? 'rgba(20,20,30,0.3)' : 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 0.8 + rng() * 2.2;
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x + (rng() - 0.5) * scale * 0.04, y0 + len);
      ctx.stroke();
    }
    // Kabut tipis di dasar tebing.
    ctx.strokeStyle = 'rgba(225,235,248,0.4)';
    ctx.lineWidth = Math.max(2, scale * 0.12);
    this.traceArena(ctx, cx, cy + cliffH, scale, 0);
    ctx.stroke();

    // Bibir dataran berbatu.
    const rock = ctx.createLinearGradient(cx - scale * 5, cy - scale * 5, cx + scale * 5, cy + scale * 5);
    rock.addColorStop(0, '#9A958F');
    rock.addColorStop(1, '#5E5B5E');
    ctx.fillStyle = rock;
    this.traceArena(ctx, cx, cy, scale, 0);
    ctx.fill();

    // Permukaan salju yang rata.
    const snow = ctx.createRadialGradient(cx - scale * 1.4, cy - scale * 1.8, scale * 0.3, cx, cy, scale * 6);
    snow.addColorStop(0, '#FFFFFF');
    snow.addColorStop(0.6, '#F3F8FB');
    snow.addColorStop(1, '#DCE8F0');
    ctx.fillStyle = snow;
    this.traceSnowEdge(ctx, cx, cy, scale, -0.22, 0.12);
    ctx.fill();

    ctx.save();
    this.traceSnowEdge(ctx, cx, cy, scale, -0.22, 0.12);
    ctx.clip();

    // Batu yang menyembul di dekat tepi.
    for (let i = 0; i < 18; i += 1) {
      const a = rng() * TAU;
      const rr = (arenaRadiusAt(a) - 0.35 - rng() * 0.7) * scale;
      const w = scale * (0.2 + rng() * 0.45);
      const rot = rng() * Math.PI;
      ctx.fillStyle = 'rgba(105,102,104,0.24)';
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, w, w * 0.55, rot, 0, TAU);
      ctx.fill();
    }

    // Gundukan salju (cahaya dari kiri atas).
    for (let i = 0; i < 34; i += 1) {
      const a = rng() * TAU;
      const rr = Math.sqrt(rng()) * scale * 4.8;
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr;
      const w = scale * (0.5 + rng() * 1.2);
      const h = w * (0.3 + rng() * 0.3);
      const rot = rng() * Math.PI;
      ctx.fillStyle = 'rgba(150,190,212,0.15)';
      ctx.beginPath();
      ctx.ellipse(px + w * 0.1, py + h * 0.45, w, h, rot, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.beginPath();
      ctx.ellipse(px - w * 0.06, py - h * 0.2, w * 0.92, h * 0.8, rot, 0, TAU);
      ctx.fill();
    }

    // Bercak es beku.
    for (let i = 0; i < 5; i += 1) {
      const a = rng() * TAU;
      const rr = Math.sqrt(rng()) * scale * 3.4;
      const w = scale * (0.35 + rng() * 0.5);
      ctx.fillStyle = 'rgba(165,212,234,0.26)';
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, w, w * 0.6, rng() * Math.PI, 0, TAU);
      ctx.fill();
    }

    // Riak tiupan angin.
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(170,200,220,0.28)';
    ctx.lineWidth = Math.max(1, scale * 0.012);
    for (let i = 0; i < 54; i += 1) {
      const a = rng() * TAU;
      const rr = Math.sqrt(rng()) * scale * 5.0;
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr;
      const len = scale * (0.25 + rng() * 0.45);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(px + len * 0.5, py - len * 0.18, px + len, py + len * 0.04);
      ctx.stroke();
    }

    // Butiran salju halus.
    const grain = Math.max(0.7, scale * 0.009);
    for (let i = 0; i < 2400; i += 1) {
      const a = rng() * TAU;
      const rr = Math.sqrt(rng()) * scale * 5.3;
      ctx.fillStyle = rng() < 0.55 ? 'rgba(255,255,255,0.85)' : 'rgba(170,200,220,0.35)';
      const sz = grain * (0.6 + rng() * 1.3);
      ctx.fillRect(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, sz, sz);
    }

    // Bayangan lembut mendekati tepi.
    ctx.strokeStyle = 'rgba(110,130,150,0.07)';
    for (let k = 0; k < 6; k += 1) {
      ctx.lineWidth = scale * (0.14 + k * 0.1);
      this.traceSnowEdge(ctx, cx, cy, scale, -0.22, 0.12);
      ctx.stroke();
    }
    ctx.restore();

    // Gumpalan salju di bibir dataran.
    for (let i = 0; i < 90; i += 1) {
      const a = (i / 90) * TAU + (rng() - 0.5) * 0.05;
      const rr = (arenaRadiusAt(a) - 0.2 + (rng() - 0.5) * 0.12) * scale;
      const blob = (0.1 + rng() * 0.12) * scale;
      const px = cx + Math.cos(a) * rr;
      const py = cy + Math.sin(a) * rr;
      ctx.fillStyle = 'rgba(95,105,125,0.3)';
      ctx.beginPath();
      ctx.ellipse(px + blob * 0.1, py + blob * 0.3, blob * 1.05, blob * 0.8, a, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#F8FCFF';
      ctx.beginPath();
      ctx.ellipse(px, py, blob, blob * 0.8, a, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.ellipse(px - blob * 0.15, py - blob * 0.2, blob * 0.6, blob * 0.38, a - 0.3, 0, TAU);
      ctx.fill();
    }

    // Batu-batu di sepanjang tepi tebing.
    for (let i = 0; i < 70; i += 1) {
      const a = rng() * TAU;
      const rr = (arenaRadiusAt(a) - 0.12 + (rng() - 0.5) * 0.2) * scale;
      this.drawRock(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, (0.06 + rng() * rng() * 0.16) * scale, rng);
    }

    // Garis tepi dataran.
    ctx.strokeStyle = 'rgba(35,32,40,0.55)';
    ctx.lineWidth = Math.max(1.2, scale * 0.016);
    this.traceArena(ctx, cx, cy, scale, 0.02);
    ctx.stroke();
  }

  private drawRock(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rng: () => number): void {
    const pts: Array<[number, number]> = [];
    const n = 8;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * TAU;
      const rr = size * (0.75 + rng() * 0.35);
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.78]);
    }
    const trace = (dx: number, dy: number, k: number): void => {
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        const X = x + dx + px * k;
        const Y = y + dy + py * k;
        if (i === 0) ctx.moveTo(X, Y);
        else ctx.lineTo(X, Y);
      });
      ctx.closePath();
    };
    ctx.fillStyle = 'rgba(15,15,28,0.32)';
    ctx.beginPath();
    ctx.ellipse(x + size * 0.15, y + size * 0.5, size * 1.15, size * 0.6, 0, 0, TAU);
    ctx.fill();
    const g = ctx.createLinearGradient(x - size, y - size, x + size, y + size);
    g.addColorStop(0, '#9AA0A6');
    g.addColorStop(1, '#4A4D55');
    ctx.fillStyle = g;
    trace(0, 0, 1);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,32,40,0.55)';
    ctx.lineWidth = Math.max(1, size * 0.08);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.93)';
    trace(-size * 0.12, -size * 0.2, 0.68);
    ctx.fill();
  }

  private drawSnowfall(ctx: CanvasRenderingContext2D, width: number, height: number, time: number): void {
    if (!this.flakes) {
      const rng = makeRng(913);
      this.flakes = [];
      for (let i = 0; i < 38; i += 1) {
        this.flakes.push({ x: rng(), y: rng(), speed: 0.012 + rng() * 0.03, drift: (rng() - 0.5) * 0.02, size: 0.8 + rng() * 1.7 });
      }
    }
    ctx.fillStyle = '#FFFFFF';
    for (const f of this.flakes) {
      const fx = (((f.x + time * f.drift + Math.sin(time * 0.7 + f.y * 9) * 0.01) % 1) + 1) % 1;
      const fy = (f.y + time * f.speed) % 1;
      ctx.globalAlpha = 0.28 + f.size * 0.1;
      ctx.beginPath();
      ctx.arc(fx * width, fy * height, f.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawRollingBall(ctx: CanvasRenderingContext2D, player: Player, ox: number, oy: number, scale: number): void {
    const pos = getRollingBallPos(player);
    const r = ballRadiusFor(player.snowballSize) * scale;
    const x = ox + pos.x * scale;
    const y = oy + pos.y * scale;

    // Shadow
    ctx.fillStyle = 'rgba(20,50,80,0.18)';
    ctx.beginPath();
    ctx.ellipse(x + r * 0.15, y + r * 0.25, r * 0.95, r * 0.55, 0, 0, TAU);
    ctx.fill();

    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.7, '#E7F4FF');
    g.addColorStop(1, '#B9D9EE');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = 'rgba(140,180,210,0.55)';
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.stroke();

    // Highlight
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.28, y - r * 0.3, r * 0.28, r * 0.2, -0.5, 0, TAU);
    ctx.fill();
  }

  private drawThrownBall(ctx: CanvasRenderingContext2D, ball: ThrownBall, ox: number, oy: number, scale: number): void {
    const r = ball.radius * scale;
    const x = ox + ball.x * scale;
    const y = oy + ball.y * scale;

    // Motion blur puff
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 0.1) {
      const nx = ball.vx / speed;
      const ny = ball.vy / speed;
      ctx.strokeStyle = 'rgba(220,242,255,0.35)';
      ctx.lineWidth = r * 0.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - nx * r * 1.4, y - ny * r * 1.4);
      ctx.lineTo(x, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(20,50,80,0.15)';
    ctx.beginPath();
    ctx.ellipse(x + r * 0.12, y + r * 0.2, r * 0.9, r * 0.5, 0, 0, TAU);
    ctx.fill();

    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.7, '#EAF6FF');
    g.addColorStop(1, '#B7D8ED');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(130,175,205,0.6)';
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.stroke();
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    player: Player,
    ox: number,
    oy: number,
    scale: number,
    time: number,
  ): void {
    const x = ox + player.x * scale;
    const y = oy + player.y * scale;
    const r = player.radius * scale;

    if (player.flying) {
      this.drawFlyingPlayer(ctx, player, x, y, r, time);
      return;
    }
    if (player.falling) {
      this.drawFallingPlayer(ctx, player, x, y, r, time);
      return;
    }

    const isWinner = state.roundEnding && state.winnerId === player.id;
    const speed = Math.hypot(player.vx, player.vy);
    const motion = clamp((speed - 0.08) / 1.1, 0, 1);
    const stride = Math.sin(player.walkPhase);

    // Shadow
    ctx.fillStyle = 'rgba(10,30,50,0.22)';
    ctx.beginPath();
    ctx.arc(x + r * 0.14, y + r * 0.2, r, 0, TAU);
    ctx.fill();

    if (isWinner) {
      const pulse = 0.65 + Math.sin(time * 5.5) * 0.35;
      ctx.strokeStyle = `rgba(255,224,153,${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.5, 0, TAU);
      ctx.stroke();
      this.drawCrown(ctx, x, y - r * 2.6, r * 0.9);
    }

    ctx.save();
    ctx.translate(x, y);

    if (player.stunTimer > 0) {
      // Supine (fallen on back) pose.
      ctx.rotate(player.facing + Math.PI / 2);
      const wobble = Math.sin(time * 3) * 0.03;
      ctx.rotate(wobble);
      this.drawSupineStickman(ctx, player, r, time);
      ctx.restore();
      this.drawStunEffect(ctx, x, y - r * 1.7, r, time);
      this.drawNameTag(ctx, player, x, y - r * 2.1, scale);
      return;
    }

    ctx.rotate(player.facing);
    const breath = 1 + Math.sin(time * 2.2 + player.x + player.y) * 0.018 * (1 - motion);
    ctx.scale(breath, breath);
    this.drawStickman(ctx, player, r, stride, 0, motion);
    ctx.restore();

    this.drawNameTag(ctx, player, x, y - r * 1.55, scale);
  }

  private drawNameTag(ctx: CanvasRenderingContext2D, player: Player, x: number, y: number, scale: number): void {
    const label = player.shortName;
    ctx.font = `700 ${Math.max(8, Math.round(scale * 0.11))}px "Space Grotesk", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelWidth = ctx.measureText(label).width + scale * 0.12;
    const labelHeight = Math.max(12, scale * 0.16);
    roundedRectPath(ctx, x - labelWidth / 2, y - labelHeight / 2, labelWidth, labelHeight, labelHeight / 2);
    ctx.fillStyle = 'rgba(14,8,7,0.78)';
    ctx.fill();
    ctx.fillStyle = player.color;
    ctx.fillText(label, x, y + 0.5);
  }

  /**
   * Stickman top-down, facing +x. Reused style from minigame 1.
   */
  private drawStickman(
    ctx: CanvasRenderingContext2D,
    player: Player,
    r: number,
    stride: number,
    spread: number,
    motion: number,
  ): void {
    const legWidth = r * 0.42;
    const armWidth = r * 0.38;
    const pushing = player.snowballSize > 0.06 && motion > 0.15 && player.stunTimer <= 0;
    const hitRecoil = player.hitFlash > 0 ? clamp(player.hitFlash / 0.2, 0, 1) : 0;
    const limbs: Array<{ width: number; points: number[] }> = [];
    for (const side of [-1, 1]) {
      const step = stride * side;
      const pose = (attention: number[], walking: number[]): number[] =>
        attention.map((value, i) => r * (value + (walking[i] - value) * motion));
      limbs.push({
        width: legWidth,
        points: pose(
          [-0.1, side * 0.22, 0, side * 0.22, 0.1, side * 0.22],
          [
            -0.15, side * 0.3,
            step * 0.55 - spread * 0.6 - 0.1, side * (0.46 + spread * 0.3),
            step * 1.05 - spread * 1.05 - 0.05, side * (0.48 + spread * 0.45),
          ],
        ),
      });

      // Arms: when pushing a snowball, both hands reach forward to the ball.
      if (pushing) {
        const push = 0.55 + player.snowballSize * 0.25;
        limbs.push({
          width: armWidth,
          points: [
            r * 0.02, r * side * 0.42,
            r * (0.55 + push * 0.25), r * side * (0.38 - side * 0.02),
            r * (0.95 + push * 0.35), r * side * 0.22,
          ],
        });
      } else {
        // Recoil arms when hit/knocked.
        const recoil = hitRecoil * r * 0.35;
        limbs.push({
          width: armWidth,
          points: pose(
            [-0.14, side * 0.66, -0.1 - hitRecoil * 0.12, side * 1.02, 0.3 - hitRecoil * 0.35, side * 1.02],
            [
              -0.05 - hitRecoil * 0.18, side * 0.55,
              -step * 0.3 + spread * 0.3 - recoil / r, side * (0.98 + spread * 0.02),
              -step * 0.7 + spread * 0.75 + 0.12 - recoil / r, side * (1.02 + spread * 0.04),
            ],
          ),
        });
      }
    }

    const edge = Math.max(2.5, r * 0.14);
    const outline = 'rgba(14,8,7,0.85)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const { width, points } of limbs) {
      const [ax, ay, bx, by, cx2, cy2] = points;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx2, cy2);
      ctx.strokeStyle = outline;
      ctx.lineWidth = width + edge;
      ctx.stroke();
      ctx.strokeStyle = player.color;
      ctx.lineWidth = width;
      ctx.stroke();
    }

    const blob = (bx: number, rx: number, ry: number, fill: string): void => {
      ctx.fillStyle = fill;
      ctx.strokeStyle = outline;
      ctx.lineWidth = edge / 2;
      ctx.beginPath();
      ctx.ellipse(bx, 0, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    };
    // Slight backward lean when hit.
    const lean = hitRecoil * r * 0.12;
    blob(-r * 0.14 - lean, r * 0.66, r * 0.82, player.deepColor); // body
    blob(r * 0.08 - lean, r * 0.66, r * 0.66, player.color); // head

    // Highlight + eyes
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.08 - lean, -r * 0.24, r * 0.22, r * 0.15, -0.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(r * 0.45 - lean, side * r * 0.23, r * 0.09, r * 0.14, side * -0.35, 0, TAU);
      ctx.fill();
    }
  }

  /** Supine (lying on back) pose for stunned player. */
  private drawSupineStickman(ctx: CanvasRenderingContext2D, player: Player, r: number, time: number): void {
    const edge = Math.max(2.5, r * 0.14);
    const outline = 'rgba(14,8,7,0.85)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Limbs splayed out (supine) - calmer.
    const twitch = Math.sin(time * 4) * r * 0.03;
    const limbs: Array<{ width: number; points: number[] }> = [
      // legs
      { width: r * 0.42, points: [-r * 0.2, -r * 0.35, -r * 0.65, -r * 0.85, -r * 0.95, -r * 1.05 + twitch] },
      { width: r * 0.42, points: [-r * 0.2, r * 0.35, -r * 0.65, r * 0.85, -r * 0.95, r * 1.05 - twitch] },
      // arms
      { width: r * 0.38, points: [r * 0.05, -r * 0.7, r * 0.15, -r * 1.05, r * 0.35, -r * 1.2] },
      { width: r * 0.38, points: [r * 0.05, r * 0.7, r * 0.15, r * 1.05, r * 0.35, r * 1.2] },
    ];

    for (const { width, points } of limbs) {
      const [ax, ay, bx, by, cx2, cy2] = points;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx2, cy2);
      ctx.strokeStyle = outline;
      ctx.lineWidth = width + edge;
      ctx.stroke();
      ctx.strokeStyle = player.color;
      ctx.lineWidth = width;
      ctx.stroke();
    }

    // Body
    ctx.fillStyle = player.deepColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = edge / 2;
    ctx.beginPath();
    ctx.ellipse(-r * 0.05, 0, r * 0.72, r * 0.85, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.fillStyle = player.color;
    ctx.beginPath();
    ctx.ellipse(r * 0.45, 0, r * 0.62, r * 0.62, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Dizzy eyes (simple X)
    ctx.strokeStyle = '#1F2937';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    for (const side of [-1, 1]) {
      const ex = r * 0.58;
      const ey = side * r * 0.2;
      ctx.beginPath();
      ctx.moveTo(ex - r * 0.09, ey - r * 0.09);
      ctx.lineTo(ex + r * 0.09, ey + r * 0.09);
      ctx.moveTo(ex + r * 0.09, ey - r * 0.09);
      ctx.lineTo(ex - r * 0.09, ey + r * 0.09);
      ctx.stroke();
    }
  }

  private drawStunEffect(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number): void {
    // Efek pusing sederhana (lebih bersih).
    const count = 3;
    for (let i = 0; i < count; i += 1) {
      const a = time * 3.2 + (i / count) * TAU;
      const rx = r * 0.9;
      const ry = r * 0.32;
      const px = x + Math.cos(a) * rx;
      const py = y + Math.sin(a) * ry;
      this.drawStar(ctx, px, py, r * 0.22, time * 2 + i);
    }
  }

  private drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = '#FDE68A';
    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * TAU - Math.PI / 2;
      const rr = i % 2 === 0 ? r : r * 0.45;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawBird(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, time: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#60A5FA';
    ctx.lineWidth = Math.max(1.5, size * 0.18);
    ctx.lineCap = 'round';
    const flap = Math.sin(time * 10) * size * 0.5;
    ctx.beginPath();
    ctx.moveTo(-size, -flap * 0.3);
    ctx.quadraticCurveTo(-size * 0.35, -size * 0.6 - flap, 0, 0);
    ctx.quadraticCurveTo(size * 0.35, -size * 0.6 - flap, size, -flap * 0.3);
    ctx.stroke();
    ctx.restore();
  }

  /** Terpental keluar pulau: melayang di udara sejauh knockback, berputar, bayangan jatuh di air. */
  private drawFlyingPlayer(ctx: CanvasRenderingContext2D, player: Player, x: number, y: number, r: number, time: number): void {
    const u = clamp(player.flyDuration > 0 ? player.flyElapsed / player.flyDuration : 1, 0, 1);
    const peak = 0.35 + clamp(player.fallPower / 10, 0, 1) * 0.55; // tinggi lengkung (unit arena)
    const h = 4 * u * (1 - u) * peak;
    const unitPx = r / player.radius;
    const lift = h * unitPx * 0.9;
    const grow = 1 + h * 0.7;

    // Bayangan jatuh di lereng jauh di bawah (mengecil & memudar saat tinggi).
    ctx.fillStyle = `rgba(10,16,32,${(0.3 * (1 - h * 0.7)).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.1, r * (1 - h * 0.35), r * (0.8 - h * 0.25), 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y - lift);
    ctx.rotate(player.facing + u * 5.5);
    ctx.scale(grow, grow);
    this.drawStickman(ctx, player, r, Math.sin(time * 18) * 0.5, 1, 1);
    ctx.restore();
  }

  private drawFallingPlayer(ctx: CanvasRenderingContext2D, player: Player, x: number, y: number, r: number, time: number): void {
    const t = clamp(player.fallProgress, 0, 1);
    if (t >= 1) return;
    // Jatuh dari tebing gunung: meronta, berputar, meluncur ke bawah dan lenyap di balik kabut.
    const dirToCenter = Math.atan2(WORLD_SIZE / 2 - player.y, WORLD_SIZE / 2 - player.x);
    const pull = t * t * r * 0.35;
    const px = x + Math.cos(dirToCenter) * pull;
    const py = y + Math.sin(dirToCenter) * pull + t * t * r * 2.4;
    const scale = 1 - t * t * 0.75;

    ctx.save();
    ctx.globalAlpha = 1 - clamp((t - 0.6) / 0.4, 0, 1);
    ctx.translate(px, py);
    ctx.rotate(player.facing + 5.5 + t * 5);
    ctx.scale(scale, scale);
    this.drawStickman(ctx, player, r, Math.sin(time * 20) * 0.4, clamp(t * 3, 0, 1), 1);
    // Tertelan kabut: makin pucat.
    ctx.fillStyle = `rgba(205,218,235,${(t * 0.7).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.25, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.save();
    ctx.fillStyle = '#FCD34D';
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x - size, y + size * 0.5);
    ctx.lineTo(x - size * 0.9, y - size * 0.2);
    ctx.lineTo(x - size * 0.45, y + size * 0.15);
    ctx.lineTo(x, y - size * 0.7);
    ctx.lineTo(x + size * 0.45, y + size * 0.15);
    ctx.lineTo(x + size * 0.9, y - size * 0.2);
    ctx.lineTo(x + size, y + size * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    particles: Particle[],
    ox: number,
    oy: number,
    scale: number,
    kind: Particle['kind'],
  ): void {
    for (const p of particles) {
      if (p.kind !== kind) continue;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const x = ox + p.x * scale;
      const y = oy + p.y * scale;
      ctx.save();
      ctx.globalAlpha = alpha * 0.9;

      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, p.size * scale, 0, TAU);
        ctx.stroke();
      } else if (p.kind === 'star') {
        if (p.text === '🐦') {
          this.drawBird(ctx, x, y, p.size * scale * 0.5, p.rotation);
        } else {
          this.drawStar(ctx, x, y, p.size * scale * 0.5, p.rotation);
        }
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, y, p.size * scale, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}


