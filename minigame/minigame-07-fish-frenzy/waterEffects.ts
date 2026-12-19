import type { Player } from './types';
import { PLAYER_RADIUS } from './config';

const TAU = Math.PI * 2;

/**
 * Efek air di sekitar pemain-ikan. Sepenuhnya terpisah dari animasi badan ikan (`drawFish.ts`) dan dari
 * mesin permainan: riak ini hidup di sisi penggambar saja (tidak masuk `GameState`), jadi `engine.ts` dan
 * `config.ts` (kecepatan, gerak) tidak tersentuh.
 */
export interface WaterRipple {
  x: number;
  y: number;
  age: number;
  life: number;
  size: number;
}

const MAX_RIPPLES = 80;

/** Menambah satu riak. Daftar dijaga agar tidak membengkak. */
export function spawnRipple(ripples: WaterRipple[], x: number, y: number, size: number, life = 0.9): void {
  ripples.push({ x, y, age: 0, life, size });
  if (ripples.length > MAX_RIPPLES) ripples.splice(0, ripples.length - MAX_RIPPLES);
}

/** Memajukan umur riak dan membuang yang sudah habis. Mengubah `ripples` di tempat. */
export function updateRipples(ripples: WaterRipple[], dt: number): void {
  let keep = 0;
  for (const ripple of ripples) {
    ripple.age += dt;
    if (ripple.age < ripple.life) ripples[keep++] = ripple;
  }
  ripples.length = keep;
}

/** Gelombang elips yang melebar dan memudar. */
export function drawRipples(ctx: CanvasRenderingContext2D, ripples: readonly WaterRipple[]): void {
  for (const r of ripples) {
    const k = r.age / r.life;
    for (let ring = 0; ring < 2; ring += 1) {
      const kk = Math.max(0, k - ring * 0.18);
      if (kk <= 0) continue;
      const size = r.size * (0.6 + kk * 2.2);
      ctx.strokeStyle = `rgba(240,252,255,${(1 - kk) * 0.55})`;
      ctx.lineWidth = 2 * (1 - kk) + 0.5;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, size, size * 0.45, 0, 0, TAU);
      ctx.stroke();
    }
  }
}

/** Jejak air berbentuk V di belakang pemain yang berenang. */
export function drawWake(ctx: CanvasRenderingContext2D, player: Player): void {
  if (!player.inWater) return;
  const speed = Math.hypot(player.vx, player.vy);
  if (speed < 25) return;
  const dirX = player.vx / speed;
  const dirY = player.vy / speed;
  const px = -dirY;
  const py = dirX;
  const strength = Math.min(1, speed / 200);
  ctx.lineCap = 'round';
  for (let side = -1; side <= 1; side += 2) {
    const grad = ctx.createLinearGradient(player.x, player.y, player.x - dirX * 70, player.y - dirY * 70);
    grad.addColorStop(0, `rgba(245,253,255,${0.7 * strength})`);
    grad.addColorStop(1, 'rgba(245,253,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(player.x + px * side * PLAYER_RADIUS * 0.6, player.y + py * side * PLAYER_RADIUS * 0.6 + PLAYER_RADIUS * 0.4);
    ctx.lineTo(
      player.x - dirX * 70 + px * side * (PLAYER_RADIUS + 22),
      player.y - dirY * 70 + py * side * (PLAYER_RADIUS + 22) + PLAYER_RADIUS * 0.4,
    );
    ctx.stroke();
  }
}

/**
 * Pengelola riak sisi penggambar: memunculkan riak dari ekor ikan saat berenang dan riak pelan saat diam,
 * lalu memperbarui dan menggambarnya. Satu instance per `FishRenderer`.
 */
export class WaterEffects {
  readonly ripples: WaterRipple[] = [];
  private lastTime = 0;
  private travel = new Map<string, number>();
  private idle = new Map<string, number>();

  /** Panggil sekali per frame sebelum `draw`. `enabled` false (gerak dikurangi) menghentikan riak baru. */
  update(players: readonly Player[], time: number, enabled: boolean): void {
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    updateRipples(this.ripples, dt);
    if (!enabled || dt === 0) return;
    for (const player of players) {
      if (!player.inWater) {
        this.travel.set(player.id, 0);
        continue;
      }
      const speed = Math.hypot(player.vx, player.vy);
      // Riak dari ekor: satu tiap jarak tempuh tertentu.
      const traveled = (this.travel.get(player.id) ?? 0) + speed * dt;
      if (speed > 40 && traveled > PLAYER_RADIUS * 1.4) {
        this.travel.set(player.id, 0);
        const tx = player.x - Math.cos(player.facing) * PLAYER_RADIUS * 1.6;
        const ty = player.y - Math.sin(player.facing) * PLAYER_RADIUS * 1.6 + PLAYER_RADIUS * 0.4;
        spawnRipple(this.ripples, tx, ty, PLAYER_RADIUS * 0.55, 0.85);
      } else {
        this.travel.set(player.id, traveled);
      }
      // Riak pelan saat diam di air.
      const quiet = (this.idle.get(player.id) ?? 0) + dt;
      if (speed <= 40 && quiet > 0.9) {
        this.idle.set(player.id, 0);
        spawnRipple(this.ripples, player.x, player.y + PLAYER_RADIUS * 0.4, PLAYER_RADIUS * 0.7, 1.2);
      } else {
        this.idle.set(player.id, speed > 40 ? 0 : quiet);
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, players: readonly Player[]): void {
    drawRipples(ctx, this.ripples);
    for (const player of players) drawWake(ctx, player);
  }
}
