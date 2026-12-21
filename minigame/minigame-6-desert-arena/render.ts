import type { GameState, Fighter, Bomb, Explosion, Particle, Shockwave } from './types';
import {
  ARENA_CX,
  ARENA_CY,
  ARENA_RADIUS,
  FENCE_SIDES,
  FIGHTER_RADIUS,
  BOMB_RADIUS,
  BOMB_COLOR,
  BOMB_DARK,
  BOMB_LIGHT,
} from './config';

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context not available');
    this.ctx = ctx;
  }

  resize(w: number, h: number): void {
    this.dpr = Math.min(window.devicePixelRatio ?? 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  worldToScreen(worldW: number, worldH: number): { sx: number; sy: number; scale: number } {
    const scale = Math.min(this.width / worldW, this.height / worldH);
    const sx = (this.width - worldW * scale) / 2;
    const sy = (this.height - worldH * scale) / 2;
    return { sx, sy, scale };
  }

  toScreenX(wx: number, scale: number, sx: number): number {
    return wx * scale + sx;
  }

  toScreenY(wy: number, scale: number, sy: number): number {
    return wy * scale + sy;
  }

  drawArena(ctx: CanvasRenderingContext2D, scale: number, sx: number, sy: number): void {
    // Desert sand base
    ctx.beginPath();
    ctx.arc(ARENA_CX * scale + sx, ARENA_CY * scale + sy, ARENA_RADIUS * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#E7D3B0';
    ctx.fill();

    // Outer desert ring
    ctx.beginPath();
    ctx.arc(ARENA_CX * scale + sx, ARENA_CY * scale + sy, (ARENA_RADIUS + 0.35) * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#C9B89E';
    ctx.fill();

    // Inner grass/patch ring
    ctx.beginPath();
    ctx.arc(ARENA_CX * scale + sx, ARENA_CY * scale + sy, (ARENA_RADIUS - 0.18) * scale, 0, Math.PI * 2);
    ctx.fillStyle = '#D9C9B2';
    ctx.fill();

    // Fence posts around the circular arena
    const postCount = FENCE_SIDES;
    const postRadius = 0.09 * scale;
    const postHeight = 0.5 * scale;
    for (let i = 0; i < postCount; i++) {
      const angle = (i / postCount) * Math.PI * 2;
      const px = ARENA_CX + Math.cos(angle) * (ARENA_RADIUS - 0.28);
      const py = ARENA_CY + Math.sin(angle) * (ARENA_RADIUS - 0.28);
      ctx.beginPath();
      ctx.arc(px * scale + sx, py * scale + sy, postRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#8B6F5E';
      ctx.fill();
      // Post top cap
      ctx.beginPath();
      ctx.moveTo((px - postRadius * 0.6) * scale + sx, (py - postHeight) * scale + sy);
      ctx.lineTo((px + postRadius * 0.6) * scale + sx, (py - postHeight) * scale + sy);
      ctx.lineTo(px * scale + sx, (py - postHeight + 0.12) * scale + sy);
      ctx.closePath();
      ctx.fillStyle = '#6B5448';
      ctx.fill();
    }
  }


  private drawFighter(ctx: CanvasRenderingContext2D, f: Fighter, scale: number, sx: number, sy: number): void {
    if (!f.alive) {
      const cx = f.x * scale + sx;
      const cy = f.y * scale + sy;
      const r = FIGHTER_RADIUS * scale;
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#9CA3AF';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = '#6B7280';
      ctx.fill();
      ctx.restore();
      return;
    }

    const cx = f.x * scale + sx;
    const cy = f.y * scale + sy;
    const r = FIGHTER_RADIUS * scale;

    // Shadow beneath
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.35, r * 0.85, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fill();

    // Bobbing breath
    const bob = Math.sin(f.bobPhase) * 0.03 * scale;

    // Outer body glow (outline)
    ctx.beginPath();
    ctx.arc(cx, cy + bob, r + 4 * scale, 0, Math.PI * 2);
    ctx.fillStyle = f.outline;
    ctx.fill();

    // Main body
    ctx.beginPath();
    ctx.arc(cx, cy + bob, r, 0, Math.PI * 2);
    ctx.fillStyle = f.color;
    ctx.fill();

    // Dark shade for dimension
    ctx.beginPath();
    ctx.arc(cx - r * 0.28, cy + bob - r * 0.22, r * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = f.darkColor;
    ctx.globalAlpha = 0.75;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Highlight
    ctx.beginPath();
    ctx.arc(cx + r * 0.22, cy + bob - r * 0.28, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = f.lightColor;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Targeting reticle when selected as throw target
    if (f.targeted) {
      ctx.beginPath();
      ctx.arc(cx, cy + bob, r + 10 * scale, 0, Math.PI * 2);
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 3 * scale;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + bob, r + 10 * scale, 0, Math.PI / 3);
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 3 * scale;
      ctx.stroke();
    }

    // Hit flash
    if (f.hitFlash > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy + bob, r * 1.15, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${f.hitFlash})`;
      ctx.lineWidth = 4 * scale;
      ctx.stroke();
    }

    // Name label above (small)
    ctx.fillStyle = '#1F2937';
    ctx.font = `bold ${10 * scale}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(f.shortName, cx, cy + bob - r - 8 * scale);
  }

  private drawBomb(ctx: CanvasRenderingContext2D, b: Bomb, scale: number, sx: number, sy: number): void {
    const cx = b.curX * scale + sx;
    const cy = b.curY * scale + sy;
    const r = BOMB_RADIUS * scale;

    // Shadow
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.4, r * 0.75, r * 0.25, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fill();

    // Fuse spark animation
    const pulse = Math.sin(Date.now() / 120) * 0.3 + 0.7;

    // Bomb body
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = BOMB_COLOR;
    ctx.fill();

    // Dark stripe
    ctx.beginPath();
    ctx.arc(cx - r * 0.22, cy - r * 0.18, r * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = BOMB_DARK;
    ctx.globalAlpha = 0.8;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Highlight
    ctx.beginPath();
    ctx.arc(cx + r * 0.2, cy - r * 0.22, r * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = BOMB_LIGHT;
    ctx.globalAlpha = 0.9;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Fuse
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.25, cy - r * 0.25);
    ctx.lineTo(cx + r * 0.55, cy - r * 0.7);
    ctx.lineWidth = 3 * scale;
    ctx.strokeStyle = '#92400E';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx + r * 0.55, cy - r * 0.7, r * 0.25 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = '#FBBF24';
    ctx.fill();

    // Timer ring around bomb (when held or flying)
    if (b.timeLeft > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6 * scale, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
      ctx.lineWidth = 2 * scale;
      ctx.stroke();
      const pct = b.timeLeft / Math.max(b.fuseDuration, 0.01);
      ctx.beginPath();
      ctx.arc(cx, cy, r + 6 * scale, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.strokeStyle = pct > 0.5 ? '#22C55E' : pct > 0.25 ? '#F59E0B' : '#EF4444';
      ctx.lineWidth = 3 * scale;
      ctx.stroke();
    }
  }

  private drawThrowArc(ctx: CanvasRenderingContext2D, b: Bomb, scale: number, sx: number, sy: number): void {
    if (!b.flying) return;
    ctx.beginPath();
    const segments = 20;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const arcHeight = Math.sin(t * Math.PI) * 0.9;
      const x = lerp(b.flightStart.x, b.flightEnd.x, t) * scale + sx;
      const y = (lerp(b.flightStart.y, b.flightEnd.y, t) - arcHeight) * scale + sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 2 * scale;
    ctx.setLineDash([6 * scale, 4 * scale]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawExplosion(ctx: CanvasRenderingContext2D, e: Explosion, scale: number, sx: number, sy: number): void {
    if (!e) return;
    const cx = e.x * scale + sx;
    const cy = e.y * scale + sy;
    const r = e.radius * scale;
    const alpha = clamp(e.life / e.maxLife, 0, 1);

    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.3, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(251, 191, 36, ${0.35 * alpha})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    grad.addColorStop(0, `rgba(255, 216, 20, ${0.9 * alpha})`);
    grad.addColorStop(0.5, `rgba(239, 68, 68, ${0.6 * alpha})`);
    grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 216, 20, ${0.8 * alpha})`;
    ctx.lineWidth = 4 * scale;
    ctx.stroke();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[], scale: number, sx: number, sy: number): void {
    for (const p of particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const cx = p.x * scale + sx;
      const cy = p.y * scale + sy;
      const size = p.size * scale;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(cx, cy);
      ctx.rotate(p.rotation);
      if (p.kind === 'ember') {
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(size * 0.4, size * 0.4);
        ctx.lineTo(0, 0);
        ctx.lineTo(-size * 0.4, size * 0.4);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      } else if (p.kind === 'star') {
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2 - Math.PI / 2;
          const x1 = Math.cos(ang) * size;
          const y1 = Math.sin(ang) * size;
          const ang2 = ((i + 0.5) / 5) * Math.PI * 2 - Math.PI / 2;
          const x2 = Math.cos(ang2) * size * 0.4;
          const y2 = Math.sin(ang2) * size * 0.4;
          if (i === 0) ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x1, y1);
        }
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
      } else if (p.kind === 'smoke') {
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.6, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D, waves: Shockwave[], scale: number, sx: number, sy: number): void {
    for (const w of waves) {
      const alpha = 1 - clamp(w.life / w.maxLife, 0, 1);
      const cx = w.x * scale + sx;
      const cy = w.y * scale + sy;
      const r = w.radius * scale;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.6 * alpha})`;
      ctx.lineWidth = w.lineWidth * scale;
      ctx.stroke();
    }
  }

  render(state: GameState): void {
    const { ctx } = this;
    const { sx, sy, scale } = this.worldToScreen(16, 9);

    ctx.clearRect(0, 0, this.width, this.height);

    // Sky gradient background
    const sky = ctx.createLinearGradient(0, 0, 0, this.height);
    sky.addColorStop(0, '#FEF3C7');
    sky.addColorStop(1, '#FDE68A');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.width, this.height);

    // Arena
    this.drawArena(ctx, scale, sx, sy);

    // Throw arc
    if (state.bomb && state.bomb.flying) {
      this.drawThrowArc(ctx, state.bomb, scale, sx, sy);
    }

    // Fighters
    const fighters = [...state.fighters].sort((a, b) => (a.alive && !b.alive) ? 1 : (!a.alive && b.alive) ? -1 : 0);
    for (const f of fighters) {
      this.drawFighter(ctx, f, scale, sx, sy);
    }

    // Bomb
    if (state.bomb) {
      this.drawBomb(ctx, state.bomb, scale, sx, sy);
    }

    // Explosion
    if (state.explosion) {
      this.drawExplosion(ctx, state.explosion, scale, sx, sy);
    }

    // Particles
    this.drawParticles(ctx, state.particles, scale, sx, sy);

    // Shockwaves
    this.drawShockwaves(ctx, state.shockwaves, scale, sx, sy);
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
