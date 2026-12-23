import { CASTLE_HP } from './config';
import type { CastlePos } from './config';
import type { GameState } from './types';
import { drawAimLine, drawBall, drawCannon, drawCastleTag, drawMonster, drawMonsterBar } from './actors';
import { CastleSprites, SPRITE_HALF } from './castleSprites';
import { buildEnvironment, computeLayout } from './env';
import type { Environment, Layout } from './env';
import { drawAirParticles, drawCloudShadows, drawGroundParticles, drawRiverShimmer } from './effects';

export interface FrameInfo {
  cssW: number;
  cssH: number;
  dpr: number;
  time: number;
  reducedMotion: boolean;
  /** Posisi tiap benteng di sudut layar (bergantung jumlah pemain) untuk latar. */
  castles: readonly CastlePos[];
}

/**
 * Menggambar seluruh adegan. Lingkungan statis (tanah, sungai, hutan) di-cache ke kanvas
 * resolusi layar dan dibangun ulang hanya saat ukuran layar berubah.
 */
export class BentengMeriamRenderer {
  private castleKey = '';
  private layout: Layout | null = null;
  private env: Environment | null = null;
  private sprites: CastleSprites | null = null;

  private ensure(info: FrameInfo): { layout: Layout; env: Environment; sprites: CastleSprites } {
    const next = computeLayout(info.cssW, info.cssH, info.dpr);
    const cur = this.layout;
    const key = info.castles.map((c) => `${c.x}:${c.y}`).join(',');
    const changed =
      key !== this.castleKey ||
      !cur ||
      !this.env ||
      !this.sprites ||
      cur.cssW !== next.cssW ||
      cur.cssH !== next.cssH ||
      cur.dpr !== next.dpr;
    if (changed) {
      this.layout = next;
      this.castleKey = key;
      this.env = buildEnvironment(next, info.castles);
      this.sprites = new CastleSprites(next.scale * next.dpr);
    }
    return { layout: this.layout as Layout, env: this.env as Environment, sprites: this.sprites as CastleSprites };
  }

  /** Ukuran piksel kanvas utama yang diharapkan (sesuai cache). */
  pixelSize(info: FrameInfo): { width: number; height: number; dpr: number } {
    const { layout } = this.ensure(info);
    return {
      width: Math.round(layout.cssW * layout.dpr),
      height: Math.round(layout.cssH * layout.dpr),
      dpr: layout.dpr,
    };
  }

  draw(ctx: CanvasRenderingContext2D, state: GameState, info: FrameInfo): void {
    const { layout, env, sprites } = this.ensure(info);
    const { dpr, scale, offX, offY, view } = layout;
    const time = info.time;
    const quake = info.reducedMotion ? 0 : state.quake;
    const shakeX = quake > 0 ? Math.sin(time * 71) * quake * 5 * dpr : 0;
    const shakeY = quake > 0 ? Math.cos(time * 63) * quake * 5 * dpr : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0d1a0e';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    ctx.setTransform(1, 0, 0, 1, shakeX, shakeY);
    ctx.drawImage(env.bg, 0, 0);

    const k = scale * dpr;
    ctx.setTransform(k, 0, 0, k, offX * dpr + shakeX, offY * dpr + shakeY);

    drawRiverShimmer(ctx, view, time);
    drawCloudShadows(ctx, view, time);
    drawGroundParticles(ctx, state.particles);

    // Garis bidik di bawah benteng.
    for (const castle of state.castles) {
      if (castle.alive && castle.holding && castle.hasAim) drawAimLine(ctx, castle, time);
    }

    // Benteng + meriam + prajurit.
    for (const castle of state.castles) {
      const sprite = sprites.get(castle.index, castle.hp);
      const sx = castle.shake > 0 ? Math.sin(time * 60 + castle.index) * castle.shake * 3 : 0;
      const sy = castle.shake > 0 ? Math.cos(time * 53 + castle.index) * castle.shake * 3 : 0;
      ctx.drawImage(sprite, castle.x - SPRITE_HALF + sx, castle.y - SPRITE_HALF + sy, SPRITE_HALF * 2, SPRITE_HALF * 2);
      if (castle.flash > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(0.55, castle.flash * 0.55);
        ctx.fillStyle = castle.alive ? '#ff3a1c' : '#ffb13d';
        ctx.fillRect(castle.x - 78 + sx, castle.y - 78 + sy, 156, 156);
        ctx.restore();
      }
      if (castle.alive) drawCannon(ctx, castle, time);
    }

    // Monster, diurutkan dari atas ke bawah agar tumpang tindihnya benar.
    const monsters = [...state.monsters].sort((a, b) => a.y - b.y);
    for (const m of monsters) drawMonster(ctx, m, time);

    for (const ball of state.balls) drawBall(ctx, ball);

    // Kanopi hutan di atas monster yang baru keluar dari balik pohon.
    ctx.setTransform(1, 0, 0, 1, shakeX, shakeY);
    ctx.drawImage(env.fg, 0, 0);
    ctx.setTransform(k, 0, 0, k, offX * dpr + shakeX, offY * dpr + shakeY);

    drawAirParticles(ctx, state.particles);

    for (const m of monsters) drawMonsterBar(ctx, m);
    for (const castle of state.castles) drawCastleTag(ctx, castle, CASTLE_HP);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(env.light, 0, 0);
  }
}


