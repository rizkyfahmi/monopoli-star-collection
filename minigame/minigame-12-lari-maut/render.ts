import type { GameState, Hazard, Monster, Obstacle, Particle, Player } from './types';
import { MONSTER_REACH, PIXELS_PER_METER, PLAYER_RADIUS, TRACK_BOTTOM, TRACK_TOP, WORLD_H } from './config';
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

/** Skala dunia -> layar dan lebar dunia yang terlihat (dipakai engine untuk membuat peta). */
export const viewMetrics = (
  width: number,
  height: number,
  insets: SafeInsets,
): { scale: number; viewW: number; offsetX: number; offsetY: number } => {
  const availW = Math.max(120, width - insets.left - insets.right);
  const availH = Math.max(120, height - insets.top - insets.bottom);
  const scale = availH / WORLD_H;
  return { scale, viewW: availW / scale, offsetX: insets.left, offsetY: insets.top };
};

const rnd = (seed: number): number => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** Menggambar Lari Maut ke canvas 2D. Tidak mengubah state permainan. */
export class RunRenderer {
  draw(ctx: CanvasRenderingContext2D, state: GameState, options: FrameOptions): void {
    const { width, height, insets, time, reducedMotion } = options;
    const { scale, viewW, offsetX, offsetY } = viewMetrics(width, height, insets);
    const shake = reducedMotion ? 0 : state.shake;

    ctx.fillStyle = '#10130c';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(offsetX + (Math.random() - 0.5) * shake, offsetY + (Math.random() - 0.5) * shake);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, viewW, WORLD_H);
    ctx.clip();
    ctx.translate(-state.cameraX, 0);

    const left = state.cameraX - 80;
    const right = state.cameraX + viewW + 80;
    this.drawGround(ctx, left, right);
    this.drawDistanceMarks(ctx, left, right);
    for (const hazard of state.hazards) if (hazard.x + hazard.w > left && hazard.x - hazard.w < right) this.drawHazard(ctx, hazard, time);
    for (const player of state.players) if (!player.alive) this.drawPlayer(ctx, player, time);
    for (const obstacle of state.obstacles) if (obstacle.x + obstacle.w > left && obstacle.x - obstacle.w < right) this.drawObstacle(ctx, obstacle);
    for (const player of state.players) if (player.alive) this.drawPlayer(ctx, player, time);
    this.drawParticles(ctx, state.particles);
    this.drawMonster(ctx, state.monster, state.cameraX, time);
    ctx.restore();

    // Vinyet bahaya di sisi kiri (raksasa mendekat).
    const alert = ctx.createLinearGradient(offsetX, 0, offsetX + 160 * scale, 0);
    alert.addColorStop(0, 'rgba(127,29,29,0.45)');
    alert.addColorStop(1, 'rgba(127,29,29,0)');
    ctx.fillStyle = alert;
    ctx.fillRect(offsetX, 0, 160 * scale, height);

    if (state.phase === 'FINISHED') {
      ctx.fillStyle = 'rgba(6,6,10,0.4)';
      ctx.fillRect(0, 0, width, height);
    }
  }

  private drawGround(ctx: CanvasRenderingContext2D, left: number, right: number): void {
    // Hutan di atas dan bawah jalur.
    const top = ctx.createLinearGradient(0, 0, 0, TRACK_TOP);
    top.addColorStop(0, '#1d3a14');
    top.addColorStop(1, '#2f5a1e');
    ctx.fillStyle = top;
    ctx.fillRect(left, 0, right - left, TRACK_TOP);
    const bottom = ctx.createLinearGradient(0, TRACK_BOTTOM, 0, WORLD_H);
    bottom.addColorStop(0, '#2f5a1e');
    bottom.addColorStop(1, '#1d3a14');
    ctx.fillStyle = bottom;
    ctx.fillRect(left, TRACK_BOTTOM, right - left, WORLD_H - TRACK_BOTTOM);

    // Jalur tanah.
    const dirt = ctx.createLinearGradient(0, TRACK_TOP, 0, TRACK_BOTTOM);
    dirt.addColorStop(0, '#7a5a37');
    dirt.addColorStop(0.5, '#8d6a42');
    dirt.addColorStop(1, '#745432');
    ctx.fillStyle = dirt;
    ctx.fillRect(left, TRACK_TOP, right - left, TRACK_BOTTOM - TRACK_TOP);

    const tile = 60;
    const start = Math.floor(left / tile) * tile;
    for (let x = start; x < right; x += tile) {
      const seed = Math.round(x / tile);
      // Kerikil dan bekas roda.
      for (let i = 0; i < 4; i += 1) {
        const px = x + rnd(seed * 7 + i) * tile;
        const py = TRACK_TOP + 8 + rnd(seed * 13 + i * 3) * (TRACK_BOTTOM - TRACK_TOP - 16);
        ctx.fillStyle = i % 2 ? 'rgba(60,38,18,0.35)' : 'rgba(190,160,120,0.3)';
        ctx.beginPath();
        ctx.ellipse(px, py, 3 + rnd(seed + i) * 4, 2 + rnd(seed * 2 + i) * 2, 0, 0, TAU);
        ctx.fill();
      }
      // Semak dan pohon di pinggir.
      const bushY = rnd(seed * 3) > 0.5 ? 14 : WORLD_H - 14;
      ctx.fillStyle = rnd(seed) > 0.5 ? '#2e6b22' : '#255a1b';
      ctx.beginPath();
      ctx.arc(x + rnd(seed * 5) * tile, bushY + (rnd(seed * 9) - 0.5) * 8, 10 + rnd(seed * 11) * 8, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,24,10,0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(left, TRACK_TOP);
    ctx.lineTo(right, TRACK_TOP);
    ctx.moveTo(left, TRACK_BOTTOM);
    ctx.lineTo(right, TRACK_BOTTOM);
    ctx.stroke();
  }

  /** Garis dan tulisan jarak tiap 10 m ("10 m" adalah ujung area start tempat gerbang pertama berdiri). */
  private drawDistanceMarks(ctx: CanvasRenderingContext2D, left: number, right: number): void {
    const mark = 10 * PIXELS_PER_METER;
    for (let x = Math.ceil(left / mark) * mark; x < right; x += mark) {
      if (x < mark) continue;
      ctx.fillStyle = 'rgba(255,243,196,0.16)';
      ctx.fillRect(x - 1.8, TRACK_TOP, 3.6, TRACK_BOTTOM - TRACK_TOP);
      ctx.fillStyle = 'rgba(255,243,196,0.4)';
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(x / PIXELS_PER_METER)} m`, x + 8, TRACK_TOP + 18);
    }
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, o: Obstacle): void {
    const x = o.x - o.w / 2;
    const y = o.y - o.h / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x + 4, y + 6, o.w, o.h);
    if (o.kind === 'crate') {
      ctx.fillStyle = '#b07a3c';
      ctx.fillRect(x, y, o.w, o.h);
      ctx.strokeStyle = '#5a3a18';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 1, y + 1, o.w - 2, o.h - 2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + o.w, y + o.h);
      ctx.moveTo(x + o.w, y);
      ctx.lineTo(x, y + o.h);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,230,170,0.2)';
      ctx.fillRect(x + 3, y + 3, o.w - 6, 4);
    } else if (o.kind === 'rock') {
      const grad = ctx.createRadialGradient(o.x - o.w * 0.2, o.y - o.h * 0.25, 2, o.x, o.y, o.w * 0.6);
      grad.addColorStop(0, '#c4c9cf');
      grad.addColorStop(1, '#6b7280');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(o.x, o.y, o.w / 2, o.h / 2, o.seed * 2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#374151';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      // Balok kayu tegak: tampak atas dengan serat.
      const grad = ctx.createLinearGradient(x, 0, x + o.w, 0);
      grad.addColorStop(0, '#7a4a22');
      grad.addColorStop(0.5, '#a56a35');
      grad.addColorStop(1, '#6a3f1c');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, o.w, o.h, 8);
      ctx.fill();
      ctx.strokeStyle = '#3e2410';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(60,30,10,0.35)';
      ctx.lineWidth = 1;
      for (let gy = y + 14; gy < y + o.h - 10; gy += 22) {
        ctx.beginPath();
        ctx.moveTo(x + 4, gy);
        ctx.lineTo(x + o.w - 4, gy + 3);
        ctx.stroke();
      }
    }
  }

  private drawHazard(ctx: CanvasRenderingContext2D, h: Hazard, time: number): void {
    const x = h.x - h.w / 2;
    const y = h.y - h.h / 2;
    ctx.fillStyle = '#1a0f08';
    ctx.beginPath();
    ctx.roundRect(x, y, h.w, h.h, 10);
    ctx.fill();
    ctx.strokeStyle = '#4a2e14';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Duri besi yang menyembul.
    const cols = Math.max(2, Math.floor(h.w / 18));
    const rows = Math.max(2, Math.floor(h.h / 18));
    const pop = h.hitAge >= 0 ? 1 : 0.8 + Math.sin(time * 3 + h.seed * 6) * 0.05;
    for (let c = 0; c < cols; c += 1) {
      for (let r = 0; r < rows; r += 1) {
        const sx = x + (c + 0.5) * (h.w / cols);
        const sy = y + (r + 0.5) * (h.h / rows);
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 7 * pop);
        ctx.lineTo(sx + 5, sy + 5);
        ctx.lineTo(sx - 5, sy + 5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#64748b';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 7 * pop);
        ctx.lineTo(sx + 5, sy + 5);
        ctx.lineTo(sx, sy + 5);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (h.hitAge >= 0 && h.hitAge < 0.4) {
      ctx.fillStyle = `rgba(239,68,68,${0.45 * (1 - h.hitAge / 0.4)})`;
      ctx.fillRect(x, y, h.w, h.h);
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, player: Player, time: number): void {
    const r = PLAYER_RADIUS * 1.05;
    ctx.save();
    ctx.translate(player.x, player.y);
    if (!player.alive) {
      const age = player.deathAge;
      if (player.cause === 'hazard') {
        ctx.globalAlpha = Math.max(0, 1 - age * 1.4);
        ctx.scale(Math.max(0.2, 1 - age * 0.8), Math.max(0.2, 1 - age * 0.8));
      } else {
        ctx.globalAlpha = Math.max(0, 1 - age * 1.1);
        ctx.scale(1 + age * 0.4, Math.max(0.15, 1 - age * 1.8));
      }
      if (ctx.globalAlpha <= 0) {
        ctx.restore();
        return;
      }
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 4, r * 1.1, r * 0.8, 0, 0, TAU);
      ctx.fill();
    }
    ctx.rotate(player.facing);
    const speed = Math.hypot(player.vx, player.vy);
    drawStickman(ctx, player, r, Math.sin(player.walkPhase), 0, Math.min(1, speed / 60));
    ctx.restore();
    void time;
  }

  /** Raksasa pengejar: tubuh besar di tepi kiri dengan tangan yang menggapai ke kanan. */
  private drawMonster(ctx: CanvasRenderingContext2D, m: Monster, cameraX: number, time: number): void {
    const x = m.x;
    // stepPhase dihitung dalam "langkah" (1 langkah = 64 px tanah yang bergeser di bawah kaki).
    const phase = m.stepPhase;
    const sway = Math.sin(phase * Math.PI) * 6;
    const bob = Math.sin(phase * TAU) * 1.4;
    const roar = m.roar > 0 ? 1 + m.roar * 0.12 : 1;
    ctx.save();
    ctx.translate(x, m.y + bob);
    ctx.rotate(Math.sin(phase * Math.PI) * 0.02);
    ctx.scale(roar, roar);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(8, 10, 74, 62, 0, 0, TAU);
    ctx.fill();
    // Dua telapak kaki melangkah bergantian. Saat menapak, telapak bergeser ke belakang persis
    // secepat tanah bergulir di bawahnya (jarak langkah 64 px), jadi kaki tidak terlihat meluncur.
    for (const side of [-1, 1] as const) {
      const cycle = ((((phase + (side === 1 ? 1 : 0)) % 2) + 2) % 2) / 2;
      let footX: number;
      let lift = 0;
      if (cycle < 0.5) {
        footX = 32 * (1 - 4 * cycle);
      } else {
        const u = (cycle - 0.5) * 2;
        footX = -32 + 64 * (u * u * (3 - 2 * u));
        lift = Math.sin(Math.PI * u);
      }
      const fx = 8 + footX;
      const fy = side * 50;
      ctx.fillStyle = `rgba(0,0,0,${0.3 * (1 - 0.5 * lift)})`;
      ctx.beginPath();
      ctx.ellipse(fx + 2, fy + 5, 21, 13, 0, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.translate(fx, fy - lift * 4);
      ctx.scale(1 + lift * 0.14, 1 + lift * 0.14);
      ctx.fillStyle = '#2f5a2a';
      ctx.strokeStyle = '#1b3517';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 13, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e8e2c0';
      for (let c = -1; c <= 1; c += 1) {
        ctx.beginPath();
        ctx.moveTo(15, c * 6 - 2);
        ctx.lineTo(25, c * 6.5);
        ctx.lineTo(15, c * 6 + 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    // Lengan.
    for (const side of [-1, 1]) {
      const reach = MONSTER_REACH - 20 + Math.sin(phase * Math.PI + side) * 8;
      ctx.strokeStyle = '#3f6b3a';
      ctx.lineWidth = 26;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, side * 40);
      ctx.quadraticCurveTo(reach * 0.5, side * (46 + sway * side), reach + 20, side * (28 + sway * 0.5));
      ctx.stroke();
      ctx.fillStyle = '#4f8648';
      ctx.beginPath();
      ctx.arc(reach + 24, side * (28 + sway * 0.5), 18, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#e8e2c0';
      for (let c = 0; c < 3; c += 1) {
        ctx.beginPath();
        ctx.moveTo(reach + 38, side * (28 + sway * 0.5) + (c - 1) * 9);
        ctx.lineTo(reach + 50, side * (28 + sway * 0.5) + (c - 1) * 9);
        ctx.lineTo(reach + 38, side * (28 + sway * 0.5) + (c - 1) * 9 + 5);
        ctx.fill();
      }
    }
    // Badan dan kepala.
    const body = ctx.createRadialGradient(-10, -14, 6, 0, 0, 74);
    body.addColorStop(0, '#5e9a52');
    body.addColorStop(1, '#2f5a2a');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, 62, 56, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#1b3517';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#6aaa5c';
    ctx.beginPath();
    ctx.arc(26, 0, 28, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // Tanduk, mata merah menyala, mulut.
    ctx.fillStyle = '#f1e9c8';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(18, side * 18);
      ctx.lineTo(44, side * 34);
      ctx.lineTo(30, side * 10);
      ctx.fill();
    }
    ctx.fillStyle = '#ef4444';
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 10 + Math.sin(time * 6) * 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(40, side * 9, 4.5, 0, TAU);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#2a0b0b';
    ctx.beginPath();
    ctx.ellipse(46, 0, 5 + (m.roar > 0 ? 6 : 1), 7 + (m.roar > 0 ? 8 : 2), 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    void cameraX;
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



