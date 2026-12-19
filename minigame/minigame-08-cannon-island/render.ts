import type { Cannon, GameState, Monster, Particle } from './types';
import { ARENA_H, ARENA_W, BULLET_RADIUS, CANNON_RADIUS } from './config';
import { drawStickman } from './drawStickman';
import type { SafeInsets } from './viewport';

const TAU = Math.PI * 2;

export interface FrameOptions {
  width: number;
  height: number;
  time: number;
  insets: SafeInsets;
  reducedMotion: boolean;
}

/** Menggambar Cannon Island ke canvas 2D. Tidak mengubah state permainan. */
export class CannonRenderer {
  draw(ctx: CanvasRenderingContext2D, state: GameState, options: FrameOptions): void {
    const { width, height, insets, time, reducedMotion } = options;
    this.drawSea(ctx, width, height, time, reducedMotion);

    const availW = Math.max(120, width - insets.left - insets.right);
    const availH = Math.max(120, height - insets.top - insets.bottom);
    const scale = Math.min(availW / ARENA_W, availH / ARENA_H);
    const cx = insets.left + availW / 2;
    const cy = insets.top + availH / 2;
    const shake = reducedMotion ? 0 : state.shake;

    ctx.save();
    ctx.translate(cx - (ARENA_W * scale) / 2 + (Math.random() - 0.5) * shake, cy - (ARENA_H * scale) / 2 + (Math.random() - 0.5) * shake);
    ctx.scale(scale, scale);

    this.drawIsland(ctx, time);
    for (const monster of state.monsters) this.drawMonster(ctx, monster);
    for (const cannon of state.cannons) this.drawCannon(ctx, cannon, state);
    this.drawBullets(ctx, state);
    this.drawParticles(ctx, state.particles);
    for (const cannon of state.cannons) this.drawStatus(ctx, cannon);
    ctx.restore();

    if (state.phase === 'FINISHED') {
      ctx.fillStyle = 'rgba(4,16,40,0.45)';
      ctx.fillRect(0, 0, width, height);
    }
  }

  private drawSea(ctx: CanvasRenderingContext2D, w: number, h: number, time: number, still: boolean): void {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1da1f2');
    grad.addColorStop(0.55, '#0d6ce8');
    grad.addColorStop(1, '#0649b8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 22; i += 1) {
      const x = ((i * 137) % 1000) / 1000 * w;
      const y = ((i * 251) % 1000) / 1000 * h;
      const drift = still ? 0 : Math.sin(time * 0.9 + i) * 6;
      ctx.beginPath();
      ctx.moveTo(x + drift, y);
      ctx.quadraticCurveTo(x + drift + 10, y - 5, x + drift + 22, y);
      ctx.quadraticCurveTo(x + drift + 34, y + 5, x + drift + 46, y);
      ctx.stroke();
    }
  }

  private drawIsland(ctx: CanvasRenderingContext2D, time: number): void {
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;
    // Busa ombak.
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, ARENA_W * 0.485 + Math.sin(time * 1.4) * 4, ARENA_H * 0.5 + Math.sin(time * 1.4) * 3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#69c927';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, ARENA_W * 0.465, ARENA_H * 0.485, 0, 0, TAU);
    ctx.fill();
    const sand = ctx.createLinearGradient(0, 0, 0, ARENA_H);
    sand.addColorStop(0, '#fef08a');
    sand.addColorStop(0.65, '#f8d467');
    sand.addColorStop(1, '#e8b948');
    ctx.fillStyle = sand;
    ctx.beginPath();
    ctx.ellipse(cx, cy, ARENA_W * 0.445, ARENA_H * 0.46, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,130,40,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = 'rgba(190,140,50,0.35)';
    for (let i = 0; i < 26; i += 1) {
      const a = i * 2.39;
      const d = Math.sqrt(((i * 37) % 100) / 100) * 0.85;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * d * ARENA_W * 0.42, cy + Math.sin(a) * d * ARENA_H * 0.43, 5, 2.5, a, 0, TAU);
      ctx.fill();
    }
    this.drawPalm(ctx, ARENA_W * 0.5, ARENA_H * 0.1, 0.9);
    this.drawPalm(ctx, ARENA_W * 0.5, ARENA_H * 0.92, 0.8);
    this.drawPalm(ctx, ARENA_W * 0.09, ARENA_H * 0.52, 0.8);
    this.drawPalm(ctx, ARENA_W * 0.91, ARENA_H * 0.5, 0.85);
    this.drawRock(ctx, ARENA_W * 0.5, ARENA_H * 0.5);
  }

  private drawPalm(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 26, 10, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#8d5228';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, TAU);
    ctx.fill();
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * TAU;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = i % 2 ? '#2f9e2f' : '#3fbf3f';
      ctx.beginPath();
      ctx.ellipse(18, 0, 22, 7, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#5c3114';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private drawRock(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 6, 22, 11, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.ellipse(x, y, 20, 13, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.ellipse(x - 5, y - 4, 9, 5, 0, 0, TAU);
    ctx.fill();
  }

  private drawCannon(ctx: CanvasRenderingContext2D, cannon: Cannon, state: GameState): void {
    ctx.save();
    ctx.translate(cannon.x, cannon.y);
    if (cannon.eliminated) {
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, CANNON_RADIUS * 0.9, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✕', 0, 1);
      ctx.restore();
      return;
    }
    const flash = cannon.hitAge < 0.25 ? 1 - cannon.hitAge / 0.25 : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(2, 6, CANNON_RADIUS * 1.1, CANNON_RADIUS * 0.8, 0, 0, TAU);
    ctx.fill();

    // Alas meriam.
    ctx.fillStyle = cannon.deepColor;
    ctx.beginPath();
    ctx.arc(0, 0, CANNON_RADIUS, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = flash > 0 ? `rgba(255,80,80,${0.4 + flash * 0.6})` : cannon.outline;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Laras.
    ctx.save();
    ctx.rotate(cannon.angle);
    const back = cannon.recoil * 6;
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(2 - back, -8, 34, 16, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = cannon.color;
    ctx.fillRect(28 - back, -9, 6, 18);
    ctx.restore();

    // Penembak (stickman yang sama dengan minigame lain).
    ctx.save();
    ctx.rotate(cannon.angle);
    drawStickman(ctx, cannon, 12, 0, 0, 0);
    ctx.restore();

    if (state.phase === 'FINISHED' && state.result?.winnerId === cannon.id) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, CANNON_RADIUS + 10, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawStatus(ctx: CanvasRenderingContext2D, cannon: Cannon): void {
    const top = cannon.y > ARENA_H / 2 ? cannon.y + CANNON_RADIUS + 16 : cannon.y - CANNON_RADIUS - 16;
    // Nyawa.
    for (let i = 0; i < cannon.maxHp; i += 1) {
      const x = cannon.x + (i - (cannon.maxHp - 1) / 2) * 20;
      ctx.fillStyle = i < cannon.hp ? '#ef4444' : '#1e293b';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.6;
      this.heart(ctx, x, top - 9, 7);
      ctx.fill();
      ctx.stroke();
    }
    // Skor.
    const by = top + (cannon.y > ARENA_H / 2 ? 18 : -32);
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.strokeStyle = cannon.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(cannon.x - 30, by - 12, 60, 24, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '800 15px "Bricolage Grotesque", "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${cannon.shortName}  ${cannon.score}`, cannon.x, by + 1);
  }

  private heart(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.9);
    ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.7, y - s * 1.3, x, y - s * 0.4);
    ctx.bezierCurveTo(x + s * 0.7, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s * 0.9);
    ctx.closePath();
  }

  private drawMonster(ctx: CanvasRenderingContext2D, monster: Monster): void {
    const r = monster.radius;
    const pink = monster.variant === 'pink';
    const body = pink ? '#f472b6' : '#a78bfa';
    const dark = pink ? '#be185d' : '#6d28d9';
    const hurt = monster.hitAge < 0.12;
    const bob = Math.sin(monster.walkPhase) * 1.6;
    ctx.save();
    ctx.translate(monster.x, monster.y + bob);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.95 - bob, r * 0.95, r * 0.35, 0, 0, TAU);
    ctx.fill();
    // Kaki berjalan.
    ctx.fillStyle = dark;
    for (const side of [-1, 1]) {
      const lift = Math.sin(monster.walkPhase + (side > 0 ? Math.PI : 0)) * 3;
      ctx.beginPath();
      ctx.ellipse(side * r * 0.42, r * 0.8 - lift * 0.4, r * 0.28, r * 0.22, 0, 0, TAU);
      ctx.fill();
    }
    // Tanduk.
    ctx.fillStyle = '#fef3c7';
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.45, -r * 0.7);
      ctx.lineTo(side * r * 0.95, -r * 1.45);
      ctx.lineTo(side * r * 0.1, -r * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = hurt ? '#ffffff' : body;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.92, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // Mata dan gigi.
    ctx.fillStyle = '#fff';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 0.38, -r * 0.12, r * 0.24, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#0f172a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 0.38, -r * 0.08, r * 0.11, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, r * 0.3);
    ctx.lineTo(-r * 0.2, r * 0.62);
    ctx.lineTo(0, r * 0.3);
    ctx.lineTo(r * 0.2, r * 0.62);
    ctx.lineTo(r * 0.42, r * 0.3);
    ctx.closePath();
    ctx.fill();
    // Bilah darah.
    if (monster.hp < monster.maxHp) {
      ctx.fillStyle = 'rgba(15,23,42,0.8)';
      ctx.fillRect(-r, -r * 1.75, r * 2, 5);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(-r + 1, -r * 1.75 + 1, (r * 2 - 2) * (monster.hp / monster.maxHp), 3);
    }
    ctx.restore();
  }

  private drawBullets(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const bullet of state.bullets) {
      const tail = ctx.createLinearGradient(
        bullet.x - Math.cos(bullet.angle) * 26, bullet.y - Math.sin(bullet.angle) * 26, bullet.x, bullet.y,
      );
      tail.addColorStop(0, 'rgba(255,255,255,0)');
      tail.addColorStop(1, bullet.color);
      ctx.strokeStyle = tail;
      ctx.lineWidth = BULLET_RADIUS * 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bullet.x - Math.cos(bullet.angle) * 26, bullet.y - Math.sin(bullet.angle) * 26);
      ctx.lineTo(bullet.x, bullet.y);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = bullet.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bullet.x, bullet.y, BULLET_RADIUS, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

