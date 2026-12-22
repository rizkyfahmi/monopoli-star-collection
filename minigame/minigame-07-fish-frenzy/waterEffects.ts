import type { Player } from './types';
import { PLAYER_RADIUS } from './config';

const TAU = Math.PI * 2;
const MAX_RIPPLES = 110;
const MAX_PARTICLES = 150;
const IDLE_RIPPLE_INTERVAL = 0.65;
const IDLE_RIPPLE_LIFE = 1.75;

/** Kurva halus 0..1 agar riak muncul/memudar tanpa lompatan. */
const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

export interface WaterRipple {
  x: number;
  y: number;
  age: number;
  life: number;
  size: number;
}

export interface WaterParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  kind: 'foam' | 'bubble' | 'droplet';
}

interface SwimmerFxState {
  travel: number;
  idle: number;
  prevHeading: number | null;
  foamCooldown: number;
  bubbleTimer: number;
}

/**
 * Efek air gaya GTA SA khusus karakter pemain:
 * - wake berbentuk V di belakang badan saat bergerak,
 * - riak lingkaran yang mengembang halus, termasuk riak besar saat karakter diam,
 * - busa + gelembung saat manuver/belokan tajam,
 * - percikan saat masuk/keluar air.
 * Ikan tidak memakai efek air. Efek renderer-side ini hidup terpisah dari `GameState`
 * (kecuali riak/partikel transisi yang dikelola engine) dan tidak mengubah simulasi.
 */
export function spawnRipple(ripples: WaterRipple[], x: number, y: number, size: number, life = 0.9): void {
  ripples.push({ x, y, age: 0, life, size });
  if (ripples.length > MAX_RIPPLES) ripples.splice(0, ripples.length - MAX_RIPPLES);
}

export function updateRipples(ripples: WaterRipple[], dt: number): void {
  let keep = 0;
  for (const ripple of ripples) {
    ripple.age += dt;
    if (ripple.age < ripple.life) ripples[keep++] = ripple;
  }
  ripples.length = keep;
}

/**
 * Riak lingkaran yang melebar dan memudar dengan halus. Tiap riak punya dua cincin
 * konsentris yang muncul dan menghilang bertahap (tanpa loncatan ukuran/opasitas).
 */
export function drawRipples(ctx: CanvasRenderingContext2D, ripples: readonly WaterRipple[]): void {
  ctx.save();
  ctx.lineCap = 'round';
  for (const r of ripples) {
    const k = Math.min(1, Math.max(0, r.age / r.life));
    for (let ring = 0; ring < 2; ring += 1) {
      const delay = ring * 0.16;
      const local = (k - delay) / (1 - delay);
      if (local <= 0) continue;
      const eased = 1 - (1 - local) ** 2.2;
      const fadeIn = smoothstep(0, 0.14, local);
      const fadeOut = (1 - local) ** 1.4;
      const alpha = fadeIn * fadeOut * (ring === 0 ? 0.62 : 0.42);
      if (alpha <= 0.01) continue;
      const size = r.size * (0.55 + eased * 2.3);
      ctx.strokeStyle = `rgba(240,252,255,${alpha})`;
      ctx.lineWidth = 2.4 * (1 - local) + 0.55;
      ctx.beginPath();
      ctx.arc(r.x, r.y, size, 0, TAU);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Jejak air berbentuk V di belakang satu perenang. */
function drawSwimmerWake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vx: number,
  vy: number,
  radius: number,
  strengthBase: number,
): void {
  const speed = Math.hypot(vx, vy);
  if (speed < 16) return;
  const dirX = vx / speed;
  const dirY = vy / speed;
  const px = -dirY;
  const py = dirX;
  const strength = Math.min(1, speed / strengthBase);
  const len = radius * (2.7 + strength * 2.3);
  const offsetY = radius * 0.3;

  ctx.save();
  ctx.lineCap = 'round';

  // Dua lengan V utama + garis luar tipis (wake putih memudar ke belakang).
  for (let side = -1; side <= 1; side += 2) {
    const inner = radius * 0.55;
    const spread = radius * (1.05 + strength * 0.75);
    const grad = ctx.createLinearGradient(x, y, x - dirX * len, y - dirY * len);
    grad.addColorStop(0, `rgba(245,253,255,${0.78 * strength})`);
    grad.addColorStop(0.3, `rgba(220,244,255,${0.38 * strength})`);
    grad.addColorStop(1, 'rgba(245,253,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(1.4, radius * 0.13);
    ctx.beginPath();
    ctx.moveTo(x + px * side * inner, y + py * side * inner + offsetY);
    ctx.quadraticCurveTo(
      x - dirX * len * 0.45 + px * side * (radius + spread * 0.45),
      y - dirY * len * 0.45 + py * side * (radius + spread * 0.45) + offsetY,
      x - dirX * len + px * side * (radius + spread),
      y - dirY * len + py * side * (radius + spread) + offsetY,
    );
    ctx.stroke();

    // Garis luar V tipis.
    ctx.strokeStyle = `rgba(235,250,255,${0.3 * strength})`;
    ctx.lineWidth = Math.max(0.8, radius * 0.06);
    ctx.beginPath();
    ctx.moveTo(x + px * side * inner * 1.5, y + py * side * inner * 1.5 + offsetY);
    ctx.lineTo(
      x - dirX * len * 0.85 + px * side * (radius + spread * 1.25),
      y - dirY * len * 0.85 + py * side * (radius + spread * 1.25) + offsetY,
    );
    ctx.stroke();
  }

  // Turbulensi tengah di belakang badan.
  ctx.strokeStyle = `rgba(230,248,255,${0.36 * strength})`;
  ctx.lineWidth = Math.max(1, radius * 0.09);
  ctx.beginPath();
  ctx.moveTo(x - dirX * radius * 0.8, y - dirY * radius * 0.8 + offsetY);
  ctx.lineTo(x - dirX * len * 0.55, y - dirY * len * 0.55 + offsetY);
  ctx.stroke();

  // Busa di sekitar pivot / belakang badan.
  ctx.fillStyle = `rgba(255,255,255,${0.28 * strength})`;
  for (let i = 0; i < 4; i += 1) {
    const back = radius * (0.6 + i * 0.6);
    const side = i % 2 === 0 ? -1 : 1;
    const spread = (i * 1.8 + 1.2) * 0.45;
    ctx.beginPath();
    ctx.ellipse(
      x - dirX * back + px * side * spread,
      y - dirY * back + py * side * spread + offsetY,
      Math.max(1.2, radius * (0.16 + i * 0.05)),
      Math.max(0.8, radius * (0.09 + i * 0.03)),
      Math.atan2(dirY, dirX),
      0,
      TAU,
    );
    ctx.fill();
  }
  ctx.restore();
}

/** Jejak air pemain (kompatibilitas ekspor lama). */
export function drawWake(ctx: CanvasRenderingContext2D, player: Player): void {
  if (!player.inWater) return;
  drawSwimmerWake(ctx, player.x, player.y, player.vx, player.vy, PLAYER_RADIUS, 150);
}

function spawnFoam(particles: WaterParticle[], x: number, y: number, heading: number, count: number, radius: number): void {
  const base = heading + Math.PI;
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const angle = base + side * (0.5 + Math.random() * 1.0);
    const speed = radius * (0.8 + Math.random() * 1.4);
    const kind: WaterParticle['kind'] = i % 3 === 0 ? 'bubble' : i % 3 === 1 ? 'foam' : 'droplet';
    const life = 0.28 + Math.random() * 0.35;
    particles.push({
      x: x + Math.cos(angle) * radius * 0.4,
      y: y + Math.sin(angle) * radius * 0.4 + radius * 0.25,
      vx: Math.cos(angle) * speed + (side * radius * 0.4),
      vy: Math.sin(angle) * speed * 0.6 - radius * 0.35,
      age: 0,
      life,
      size: Math.max(1, radius * (0.09 + Math.random() * 0.09)),
      kind,
    });
  }
  if (particles.length > MAX_PARTICLES) particles.splice(0, particles.length - MAX_PARTICLES);
}

function drawWaterParticles(ctx: CanvasRenderingContext2D, particles: readonly WaterParticle[]): void {
  ctx.save();
  for (const p of particles) {
    const k = p.age / p.life;
    const alpha = Math.max(0, 1 - k);
    if (p.kind === 'bubble') {
      ctx.strokeStyle = `rgba(240,252,255,${alpha * 0.8})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 + k * 0.7), 0, TAU);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.kind === 'foam' ? `rgba(255,255,255,${alpha * 0.62})` : `rgba(220,246,255,${alpha * 0.8})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 - k * 0.35), 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Pengelola efek air sisi penggambar. Satu instance per `FishRenderer`.
 */
export class WaterEffects {
  readonly ripples: WaterRipple[] = [];
  readonly particles: WaterParticle[] = [];
  private lastTime = 0;
  private readonly states = new Map<string, SwimmerFxState>();
  private wasInWater = new Map<string, boolean>();
  private splashBursts: Array<{ x: number; y: number; age: number; life: number; size: number }> = [];

  private stateFor(key: string): SwimmerFxState {
    let state = this.states.get(key);
    if (!state) {
      state = { travel: 0, idle: 0, prevHeading: null, foamCooldown: 0, bubbleTimer: 1 };
      this.states.set(key, state);
    }
    return state;
  }

  update(players: readonly Player[], time: number, enabled: boolean): void {
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    updateRipples(this.ripples, dt);
    let keep = 0;
    for (const p of this.particles) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-2.8 * dt);
      p.vy *= Math.exp(-2.8 * dt);
      this.particles[keep++] = p;
    }
    this.particles.length = keep;
    let keepSplash = 0;
    for (const s of this.splashBursts) {
      s.age += dt;
      if (s.age < s.life) this.splashBursts[keepSplash++] = s;
    }
    this.splashBursts.length = keepSplash;
    if (!enabled || dt === 0) return;

    for (const player of players) {
      const key = `p:${player.id}`;
      const prevInWater = this.wasInWater.get(key) ?? player.inWater;
      if (prevInWater !== player.inWater) {
        this.splashBursts.push({
          x: player.x,
          y: player.y + PLAYER_RADIUS * 0.2,
          age: 0,
          life: 0.55,
          size: PLAYER_RADIUS * 0.9,
        });
        spawnRipple(this.ripples, player.x, player.y + PLAYER_RADIUS * 0.4, PLAYER_RADIUS * 0.9, 1.0);
        spawnRipple(this.ripples, player.x, player.y + PLAYER_RADIUS * 0.4, PLAYER_RADIUS * 0.5, 0.8);
        spawnFoam(this.particles, player.x, player.y, player.facing, 8, PLAYER_RADIUS);
      }
      this.wasInWater.set(key, player.inWater);
      this.updateSwimmer(
        key,
        player.x,
        player.y,
        player.vx,
        player.vy,
        player.facing,
        PLAYER_RADIUS,
        player.inWater,
        dt,
        36,
        0,
      );
    }
  }

  private updateSwimmer(
    key: string,
    x: number,
    y: number,
    vx: number,
    vy: number,
    facing: number,
    radius: number,
    inWater: boolean,
    dt: number,
    moveThreshold: number,
    burst: number,
  ): void {
    const state = this.stateFor(key);
    state.foamCooldown = Math.max(0, state.foamCooldown - dt);
    if (!inWater) {
      state.travel = 0;
      state.idle = 0;
      state.prevHeading = null;
      return;
    }
    const speed = Math.hypot(vx, vy);
    const heading = speed > 8 ? Math.atan2(vy, vx) : facing;

    // Deteksi manuver/belokan tajam -> busa + gelembung.
    if (state.prevHeading !== null && speed > moveThreshold) {
      let delta = heading - state.prevHeading;
      if (delta > Math.PI) delta -= TAU;
      if (delta < -Math.PI) delta += TAU;
      if ((Math.abs(delta) > 0.13 || burst > 0.5) && state.foamCooldown <= 0) {
        state.foamCooldown = burst > 0.5 ? 0.12 : 0.17;
        spawnFoam(this.particles, x - Math.cos(heading) * radius * 0.6, y - Math.sin(heading) * radius * 0.6, heading, burst > 0.5 ? 7 : 4, radius);
        spawnRipple(this.ripples, x, y + radius * 0.3, radius * 0.45, 0.55);
      }
    }
    state.prevHeading = heading;

    // Riak berkala saat bergerak (mengembang seiring waktu).
    const traveled = state.travel + speed * dt;
    if (speed > moveThreshold && traveled > radius * 1.25) {
      state.travel = 0;
      const tx = x - Math.cos(heading) * radius * 1.6;
      const ty = y - Math.sin(heading) * radius * 1.6 + radius * 0.35;
      spawnRipple(this.ripples, tx, ty, radius * 0.5, 0.9);
    } else {
      state.travel = traveled;
    }

    // Riak lingkaran besar dan halus saat diam di air; beberapa riak tumpang tindih agar mengalir.
    if (speed <= moveThreshold) {
      state.idle += dt;
      if (state.idle >= IDLE_RIPPLE_INTERVAL) {
        state.idle = 0;
        spawnRipple(this.ripples, x, y + radius * 0.25, radius * 1.15, IDLE_RIPPLE_LIFE);
      }
    } else {
      state.idle = 0;
    }

    // Gelembung kecil di ekor saat berenang / burst.
    state.bubbleTimer -= dt;
    if (speed > moveThreshold && state.bubbleTimer <= 0) {
      state.bubbleTimer = burst > 0.5 ? 0.05 : 0.17 + Math.random() * 0.12;
      const back = radius * (1.2 + Math.random() * 1.4);
      const side = (Math.random() - 0.5) * radius * 1.1;
      const angle = heading + Math.PI;
      const nx = -Math.sin(heading);
      const ny = Math.cos(heading);
      const life = 0.3 + Math.random() * 0.35;
      this.particles.push({
        x: x + Math.cos(angle) * back + nx * side,
        y: y + Math.sin(angle) * back + ny * side + radius * 0.25,
        vx: Math.cos(angle) * radius * 0.5 + nx * side * 1.2,
        vy: -radius * (0.25 + Math.random() * 0.35),
        age: 0,
        life,
        size: Math.max(1, radius * (0.06 + Math.random() * 0.06)),
        kind: Math.random() > 0.45 ? 'bubble' : 'foam',
      });
      if (this.particles.length > MAX_PARTICLES) this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
  }

  draw(ctx: CanvasRenderingContext2D, players: readonly Player[]): void {
    drawRipples(ctx, this.ripples);
    for (const s of this.splashBursts) {
      const k = s.age / s.life;
      const alpha = (1 - k) * 0.75;
      ctx.fillStyle = `rgba(235,250,255,${alpha})`;
      for (let i = 0; i < 7; i += 1) {
        const a = (i / 7) * TAU + k * 0.4;
        const dist = s.size * (0.4 + k * 1.6) + (i % 2) * 2;
        const r = (1.8 - k * 1.2) * (1 + (i % 3) * 0.25);
        if (r <= 0) continue;
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(a) * dist, s.y + Math.sin(a) * dist * 0.55 - k * 6, r, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = `rgba(245,253,255,${alpha * 0.8})`;
      ctx.lineWidth = 1.5 * (1 - k) + 0.4;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.size * (0.5 + k * 1.5), s.size * (0.28 + k * 0.9), 0, 0, TAU);
      ctx.stroke();
    }
    for (const player of players) drawWake(ctx, player);
    drawWaterParticles(ctx, this.particles);
  }
}

