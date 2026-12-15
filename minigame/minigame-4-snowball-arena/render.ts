import type { GameState, Particle, Player, ThrownBall } from './types';
import { ARENA_RADIUS, ARENA_SCALE, WORLD_SIZE, arenaRadiusAt, ballRadiusFor, getRollingBallPos } from './engine';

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
    const fitSize = ARENA_RADIUS * 2 + 3.9;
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
  private clouds: Array<{ x: number; y: number; w: number; speed: number; phase: number; alpha: number; sprite: number; flip: boolean }> | null = null;
  private cloudSprites: HTMLCanvasElement[] | null = null;
  private rippleTiles: HTMLCanvasElement[] | null = null;
  private rippleScale = 0;
  private glints: Array<{ x: number; y: number; phase: number; speed: number; size: number }> | null = null;

  /**
   * Awan tipis yang realistis: ratusan gumpalan kecil berlapis (besar -> kecil) dengan
   * transparansi rendah, memipih horizontal, dasarnya sedikit kebiruan. Tepinya
   * bertekstur tapi tidak kabur, dan laut di bawahnya tetap terlihat.
   */
  private getCloudSprites(): HTMLCanvasElement[] {
    if (this.cloudSprites) return this.cloudSprites;
    const out: HTMLCanvasElement[] = [];
    if (typeof document === 'undefined') return out;
    for (let v = 0; v < 5; v += 1) {
      const rng = makeRng(555 + v * 97);
      const W = 640;
      const H = 240;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const c = canvas.getContext('2d');
      if (!c) continue;
      const tiers: Array<{ count: number; r: number; a: number; env: number }> = [
        { count: 9, r: 0.1, a: 0.26, env: 0.6 },
        { count: 28, r: 0.06, a: 0.22, env: 0.85 },
        { count: 90, r: 0.034, a: 0.18, env: 1 },
        { count: 200, r: 0.017, a: 0.14, env: 1.05 },
      ];
      for (const tier of tiers) {
        for (let k = 0; k < tier.count; k += 1) {
          const ang = rng() * TAU;
          const dist = Math.sqrt(rng());
          const x = W / 2 + Math.cos(ang) * dist * W * 0.36 * tier.env;
          const y = H * 0.52 + Math.sin(ang) * dist * H * 0.2 * tier.env;
          // Tepi atas lebih bergelombang daripada dasar (dasar awan cenderung rata).
          const yy = y > H * 0.58 ? H * 0.58 + (y - H * 0.58) * 0.45 : y;
          const r = W * tier.r * (0.6 + rng() * 0.8);
          const g = c.createRadialGradient(x, yy, 0, x, yy, r);
          g.addColorStop(0, `rgba(255,255,255,${tier.a.toFixed(3)})`);
          g.addColorStop(0.55, `rgba(255,255,255,${(tier.a * 0.6).toFixed(3)})`);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = g;
          c.beginPath();
          c.ellipse(x, yy, r * 1.35, r * 0.85, 0, 0, TAU);
          c.fill();
        }
      }
      // Bayangan kebiruan di bagian bawah awan, hanya pada piksel awan.
      c.globalCompositeOperation = 'source-atop';
      const shade = c.createLinearGradient(0, H * 0.3, 0, H * 0.72);
      shade.addColorStop(0, 'rgba(120,150,190,0)');
      shade.addColorStop(1, 'rgba(130,165,205,0.22)');
      c.fillStyle = shade;
      c.fillRect(0, 0, W, H);
      out.push(canvas);
    }
    this.cloudSprites = out;
    return out;
  }

  private drawCloudSprite(ctx: CanvasRenderingContext2D, idx: number, x: number, y: number, w: number, flip: boolean, alpha: number): void {
    const sprites = this.getCloudSprites();
    if (sprites.length === 0) return;
    const sp = sprites[idx % sprites.length];
    const h = w * (sp.height / sp.width);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(sp, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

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

    // 1) Laut (desain asli: air berlapis kedalaman, cahaya, gelombang) di dasar.
    const sea = this.getLayer('sea', opts, cx, cy, scale, (c) => this.paintSea(c, width, height, cx, cy, scale));
    if (sea) ctx.drawImage(sea, 0, 0, width, height);
    else this.paintSea(ctx, width, height, cx, cy, scale);
    this.drawSeaMotion(ctx, width, height, cx, cy, scale, time);

    // 2) Lapisan awan tipis yang diam, di antara gunung dan laut.
    const haze = this.getLayer('haze', opts, cx, cy, scale, (c) => this.paintHaze(c, width, height, scale));
    if (haze) ctx.drawImage(haze, 0, 0, width, height);
    else this.paintHaze(ctx, width, height, scale);

    // 3) Lereng gunung yang turun sampai ke garis pantai.
    const slope = this.getLayer('slope', opts, cx, cy, scale, (c) => this.paintSlope(c, width, height, cx, cy, scale));
    if (slope) ctx.drawImage(slope, 0, 0, width, height);
    else this.paintSlope(ctx, width, height, cx, cy, scale);

    // 4) Awan tipis yang melayang pelan di atas lereng bawah dan laut.
    if (!this.clouds) {
      const rng = makeRng(4242);
      this.clouds = [];
      for (let i = 0; i < 9; i += 1) {
        this.clouds.push({
          x: rng(),
          y: rng(),
          w: 5 + rng() * 5,
          speed: 0.2 + rng() * 0.35,
          phase: rng() * TAU,
          alpha: 0.5 + rng() * 0.25,
          sprite: Math.floor(rng() * 5),
          flip: rng() < 0.5,
        });
      }
    }
    for (const cl of this.clouds) {
      const wPx = cl.w * scale;
      const span = width + wPx * 2;
      const baseX = ((cl.x * span + time * cl.speed * scale * 0.22) % span) - wPx;
      const baseY = cl.y * height + Math.sin(time * 0.12 + cl.phase) * scale * 0.18;
      this.drawCloudSprite(ctx, cl.sprite, baseX, baseY, wPx, cl.flip, cl.alpha);
    }
  }

  /** Laut realistis: kedalaman bertingkat, bercak warna alami, ombak panjang, riak, dan buih. */
  private paintSea(ctx: CanvasRenderingContext2D, width: number, height: number, cx: number, cy: number, scale: number): void {
    const rng = makeRng(2468);
    const R = ARENA_RADIUS * scale;
    const gcy = cy + scale * 0.8;
    const inner = R * 1.0;
    const outer = Math.max(Math.hypot(width, height) * 0.62, R * 3.2);
    const stop = (d: number): number => clamp((d * R - inner) / (outer - inner), 0, 1);
    // Kedalaman air: dangkal toska bening di kaki gunung -> biru tua yang dalam di kejauhan.
    const g = ctx.createRadialGradient(cx, gcy, inner, cx, gcy, outer);
    g.addColorStop(0, '#6ED3D4');
    g.addColorStop(stop(1.4), '#3FB5CB');
    g.addColorStop(stop(1.8), '#1E8DB8');
    g.addColorStop(stop(2.5), '#0E639A');
    g.addColorStop(stop(3.3), '#0A4577');
    g.addColorStop(1, '#062B52');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    // Bercak warna alami: palung lebih gelap dan dangkalan lebih terang.
    for (let i = 0; i < 150; i += 1) {
      const x = rng() * width;
      const y = rng() * height;
      const rad = scale * (1.2 + rng() * 3.4);
      const dark = rng() < 0.55;
      const a = 0.05 + rng() * 0.07;
      const pg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      pg.addColorStop(0, dark ? `rgba(6,45,90,${a.toFixed(3)})` : `rgba(120,225,225,${a.toFixed(3)})`);
      pg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(x, y, rad * 1.5, rad * 0.9, -0.3 + (rng() - 0.5) * 0.4, 0, TAU);
      ctx.fill();
    }

    // Ombak panjang (swell): pita terang-gelap yang melengkung pelan searah angin.
    ctx.lineCap = 'round';
    const wind = -0.28;
    const nx = -Math.sin(wind);
    const ny = Math.cos(wind);
    const diag = Math.hypot(width, height);
    for (let i = 0; i < 26; i += 1) {
      const off = (rng() - 0.5) * diag;
      const amp = scale * (0.12 + rng() * 0.25);
      const freq = 0.004 + rng() * 0.004;
      const ph = rng() * TAU;
      for (const pass of [0, 1] as const) {
        ctx.strokeStyle = pass === 0 ? 'rgba(4,38,80,0.07)' : 'rgba(205,243,255,0.07)';
        ctx.lineWidth = scale * (pass === 0 ? 0.5 : 0.22) * (0.7 + rng() * 0.6);
        ctx.beginPath();
        for (let t = -diag / 2; t <= diag / 2; t += 20) {
          const w = Math.sin(t * freq + ph) * amp + (pass === 1 ? -scale * 0.18 : 0);
          const x = width / 2 + Math.cos(wind) * t + nx * (off + w);
          const y = height / 2 + Math.sin(wind) * t + ny * (off + w);
          if (t === -diag / 2) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    // Buih putih (whitecap) kecil, jarang, lebih banyak di laut lepas.
    for (let i = 0; i < 110; i += 1) {
      const x = rng() * width;
      const y = rng() * height;
      if (Math.hypot(x - cx, y - gcy) < R * 1.45) continue;
      const n = 3 + Math.floor(rng() * 5);
      for (let k = 0; k < n; k += 1) {
        const px = x + (rng() - 0.3) * scale * 0.5;
        const py = y + (rng() - 0.5) * scale * 0.12;
        const rad = scale * (0.02 + rng() * 0.05);
        ctx.fillStyle = `rgba(245,252,255,${(0.12 + rng() * 0.25).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rad * 2.2, rad, wind, 0, TAU);
        ctx.fill();
      }
    }

    // Vignette lembut agar fokus ke gunung.
    const v = ctx.createRadialGradient(cx, cy, Math.min(width, height) * 0.35, cx, cy, Math.hypot(width, height) * 0.62);
    v.addColorStop(0, 'rgba(0,12,32,0)');
    v.addColorStop(1, 'rgba(0,12,32,0.32)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, width, height);
  }

  /** Petak riak yang bisa disambung mulus (tile), dibuat sekali lalu digeser untuk animasi. */
  private getRippleTiles(scale: number): HTMLCanvasElement[] {
    if (this.rippleTiles && Math.abs(this.rippleScale - scale) / scale < 0.15) return this.rippleTiles;
    const out: HTMLCanvasElement[] = [];
    if (typeof document === 'undefined') return out;
    const S = 512;
    const u = clamp(scale / 40, 0.6, 2.2);
    for (let v = 0; v < 2; v += 1) {
      const rng = makeRng(8800 + v * 31);
      const canvas = document.createElement('canvas');
      canvas.width = S;
      canvas.height = S;
      const c = canvas.getContext('2d');
      if (!c) continue;
      c.lineCap = 'round';
      const count = v === 0 ? 520 : 260;
      const wind = -0.28 + (v === 0 ? 0 : 0.35);
      for (let i = 0; i < count; i += 1) {
        const x = rng() * S;
        const y = rng() * S;
        const ang = wind + (rng() - 0.5) * 0.7;
        const len = u * (v === 0 ? 7 + rng() * 22 : 16 + rng() * 40);
        const bend = (rng() - 0.5) * len * 0.5;
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);
        const px = -dy;
        const py = dx;
        for (const ox of [-S, 0, S]) {
          for (const oy of [-S, 0, S]) {
            const x0 = x + ox;
            const y0 = y + oy;
            if (x0 < -60 || x0 > S + 60 || y0 < -60 || y0 > S + 60) continue;
            // Bayangan lembah di bawah puncak ombak, lalu puncak yang terang.
            c.strokeStyle = `rgba(4,36,78,${(0.1 + rng() * 0.08).toFixed(3)})`;
            c.lineWidth = Math.max(1, u * (v === 0 ? 1.6 : 2.6));
            c.beginPath();
            c.moveTo(x0 + px * u * 2.2 - dx * len / 2, y0 + py * u * 2.2 - dy * len / 2);
            c.quadraticCurveTo(x0 + px * (bend + u * 2.2), y0 + py * (bend + u * 2.2), x0 + px * u * 2.2 + dx * len / 2, y0 + py * u * 2.2 + dy * len / 2);
            c.stroke();
            c.strokeStyle = `rgba(215,246,255,${(0.14 + rng() * 0.16).toFixed(3)})`;
            c.lineWidth = Math.max(0.8, u * (v === 0 ? 1.0 : 1.6));
            c.beginPath();
            c.moveTo(x0 - dx * len / 2, y0 - dy * len / 2);
            c.quadraticCurveTo(x0 + px * bend, y0 + py * bend, x0 + dx * len / 2, y0 + dy * len / 2);
            c.stroke();
          }
        }
      }
      out.push(canvas);
    }
    this.rippleTiles = out;
    this.rippleScale = scale;
    return out;
  }

  /** Riak yang bergeser pelan dan kilau matahari yang berkedip di permukaan laut. */
  private drawSeaMotion(ctx: CanvasRenderingContext2D, width: number, height: number, _cx: number, _cy: number, scale: number, time: number): void {
    const tiles = this.getRippleTiles(scale);
    const S = 512;
    const motion: Array<[number, number, number]> = [
      [9, 4, 0.6],
      [-6, 7, 0.45],
    ];
    tiles.forEach((tile, i) => {
      const pattern = ctx.createPattern(tile, 'repeat');
      if (!pattern) return;
      const [vx, vy, alpha] = motion[i % motion.length];
      const ox = (((time * vx) % S) + S) % S;
      const oy = (((time * vy) % S) + S) % S;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ox, oy);
      ctx.fillStyle = pattern;
      ctx.fillRect(-ox, -oy, width, height);
      ctx.restore();
    });

    // Kilau cahaya matahari: lebih banyak di sisi kiri atas (arah cahaya).
    if (!this.glints) {
      const rng = makeRng(1357);
      this.glints = [];
      for (let i = 0; i < 120; i += 1) {
        const bias = rng() < 0.65;
        this.glints.push({
          x: bias ? rng() * 0.6 : rng(),
          y: bias ? rng() * 0.6 : rng(),
          phase: rng() * TAU,
          speed: 0.8 + rng() * 1.6,
          size: 0.5 + rng() * 1.1,
        });
      }
    }
    ctx.save();
    for (const gl of this.glints) {
      const tw = Math.max(0, Math.sin(time * gl.speed + gl.phase));
      const a = Math.pow(tw, 3) * 0.8;
      if (a < 0.05) continue;
      const x = gl.x * width + Math.sin(time * 0.3 + gl.phase) * scale * 0.06;
      const y = gl.y * height;
      const w = scale * 0.13 * gl.size;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(x, y, w * 1.8, w * 0.28, -0.28, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = a * 0.4;
      ctx.beginPath();
      ctx.ellipse(x, y, w * 3.2, w * 0.55, -0.28, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Awan tipis tersebar jarang, supaya desain laut di bawahnya tetap kelihatan. */
  private paintHaze(ctx: CanvasRenderingContext2D, width: number, height: number, scale: number): void {
    const rng = makeRng(7070);
    const layers: Array<{ count: number; size: [number, number]; alpha: number }> = [
      { count: 30, size: [5.5, 9.5], alpha: 0.7 },
      { count: 16, size: [7.5, 12], alpha: 0.8 },
    ];
    for (const layer of layers) {
      for (let i = 0; i < layer.count; i += 1) {
        const w = scale * (layer.size[0] + rng() * (layer.size[1] - layer.size[0]));
        this.drawCloudSprite(ctx, Math.floor(rng() * 5), rng() * width, rng() * height, w, rng() < 0.5, layer.alpha * (0.75 + rng() * 0.25));
      }
    }
  }

  /**
   * Lereng gunung yang miring (diagonal) turun dari tepi dataran. Terlihat seperti
   * punggung gunung dari atas: salju di bibir, batu di tengah, lalu larut ke awan.
   * Sisi bawah dibuat lebih panjang supaya terasa miring, bukan tegak.
   */
  private paintSlope(ctx: CanvasRenderingContext2D, width: number, height: number, cx: number, cy: number, scale: number): void {
    const rng = makeRng(9001);
    const reach = 2.4;
    const rings = 110;
    const stops: Array<[number, number, number]> = [
      [236, 241, 247], // salju di bibir
      [196, 206, 220],
      [150, 152, 164], // batu keabu-abuan
      [112, 118, 138], // sisi teduh
      [92, 102, 124], // batu basah di garis pantai
    ];
    const colorAt = (t: number): string => {
      const f = clamp(t, 0, 1) * (stops.length - 1);
      const i = Math.min(stops.length - 2, Math.floor(f));
      const k = f - i;
      const a = stops[i];
      const b = stops[i + 1];
      return `rgb(${[0, 1, 2].map((q) => Math.round(a[q] + (b[q] - a[q]) * k)).join(',')})`;
    };

    // Cincin rapat tanpa transparansi: warna berubah halus, tanpa garis berlapis.
    for (let i = rings; i >= 0; i -= 1) {
      const t = i / rings;
      const ease = Math.pow(t, 1.15);
      ctx.fillStyle = colorAt(Math.min(1, ease * 1.25));
      this.traceArena(ctx, cx + scale * 0.25 * ease, cy + scale * 1.1 * ease, scale, 0.05 + reach * t);
      ctx.fill();
    }

    // Alur (gully) dan punggungan berbentuk baji yang melebar ke bawah, searah kemiringan.
    const shiftX = (e: number): number => scale * 0.25 * e;
    const shiftY = (e: number): number => scale * 1.1 * e;
    const slopePoint = (a: number, d: number): [number, number] => {
      // d = jarak dari tepi dataran (satuan dunia)
      const rr = arenaRadiusAt(a) + d;
      const e = Math.pow(clamp(d / reach, 0, 1), 1.15);
      return [cx + Math.cos(a) * rr * scale + shiftX(e), cy + Math.sin(a) * rr * scale + shiftY(e)];
    };
    for (let i = 0; i < 150; i += 1) {
      const a = rng() * TAU;
      const d = 0.3 + rng() * reach * 0.62;
      const [px, py] = slopePoint(a, d);
      const lit = 0.5 + 0.5 * Math.cos(a - Math.atan2(-1, -1));
      const len = scale * (0.35 + rng() * 0.9);
      const wid = len * (0.14 + rng() * 0.12);
      ctx.fillStyle = `rgba(34,48,84,${(0.06 + (1 - lit) * 0.09).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px, py, len, wid, a, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${(0.05 + lit * 0.09).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(px - wid * 0.6, py - wid * 0.7, len * 0.8, wid * 0.55, a, 0, TAU);
      ctx.fill();
    }

    // Cahaya dari kiri atas, sisi kanan bawah lebih teduh. Hanya mengenai piksel lereng.
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const shade = ctx.createLinearGradient(cx - scale * 7, cy - scale * 7, cx + scale * 7, cy + scale * 7);
    shade.addColorStop(0, 'rgba(255,255,255,0.18)');
    shade.addColorStop(0.5, 'rgba(255,255,255,0)');
    shade.addColorStop(1, 'rgba(20,34,72,0.38)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Perairan dangkal toska di kaki gunung (dilukis di BELAKANG lereng).
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.lineJoin = 'round';
    for (let k = 15; k >= 0; k -= 1) {
      const d = reach + 0.1 + k * 0.14;
      ctx.strokeStyle = `rgba(155,240,247,${(0.055 + (15 - k) * 0.004).toFixed(3)})`;
      ctx.lineWidth = scale * 0.7;
      ctx.beginPath();
      for (let q = 0; q <= 240; q += 1) {
        const [x, y] = slopePoint((q / 240) * TAU, d);
        if (q === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();

    // Buih ombak yang pecah di garis pantai.
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = Math.max(2, scale * 0.14);
    ctx.beginPath();
    for (let q = 0; q <= 240; q += 1) {
      const a = (q / 240) * TAU;
      const [x, y] = slopePoint(a, reach * (0.99 + Math.sin(a * 17) * 0.012));
      if (q === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    for (let i = 0; i < 220; i += 1) {
      const [x, y] = slopePoint(rng() * TAU, reach * (0.97 + rng() * 0.09));
      const rad = scale * (0.04 + rng() * 0.1);
      ctx.fillStyle = `rgba(255,255,255,${(0.35 + rng() * 0.4).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rad * 1.4, rad, rng() * Math.PI, 0, TAU);
      ctx.fill();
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
        const rr = Math.sqrt(rng()) * 4.2 * ARENA_SCALE;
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
    // Bayangan tipis tepat di bawah bibir supaya dataran terasa menonjol dari lereng.
    ctx.save();
    ctx.shadowColor = 'rgba(30,50,90,0.35)';
    ctx.shadowBlur = scale * 0.35;
    ctx.shadowOffsetY = scale * 0.12;
    ctx.fillStyle = '#C9D2DE';
    this.traceArena(ctx, cx, cy, scale, 0);
    ctx.fill();
    ctx.restore();

    // Bibir dataran berbatu.
    const rock = ctx.createLinearGradient(cx - scale * 5 * ARENA_SCALE, cy - scale * 5 * ARENA_SCALE, cx + scale * 5 * ARENA_SCALE, cy + scale * 5 * ARENA_SCALE);
    rock.addColorStop(0, '#D5DBE2');
    rock.addColorStop(1, '#A7B0BC');
    ctx.fillStyle = rock;
    this.traceArena(ctx, cx, cy, scale, 0);
    ctx.fill();

    // Permukaan salju yang rata.
    const snow = ctx.createRadialGradient(cx - scale * 1.4, cy - scale * 1.8, scale * 0.3, cx, cy, scale * 6 * ARENA_SCALE);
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
      const rr = Math.sqrt(rng()) * scale * 4.8 * ARENA_SCALE;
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
      const rr = Math.sqrt(rng()) * scale * 3.4 * ARENA_SCALE;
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
      const rr = Math.sqrt(rng()) * scale * 5.0 * ARENA_SCALE;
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
      const rr = Math.sqrt(rng()) * scale * 5.3 * ARENA_SCALE;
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
    ctx.strokeStyle = 'rgba(70,84,108,0.16)';
    ctx.lineWidth = Math.max(1, scale * 0.012);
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


