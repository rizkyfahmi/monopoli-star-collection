import sumoMapUrl from '../../src/assets/pirate-sumo-map.jpg';
import { ARENA_CENTER_X, ARENA_CENTER_Y, WORLD_HEIGHT, WORLD_WIDTH } from './config';
import type { PirateSumoConfig } from './config';
import { drawPirateSumo } from './drawSumo';
import type { Particle, PirateSumoState, SumoFighter } from './types';

export class PirateSumoRenderer {
  private reducedMotion = false;
  private mapImg: HTMLImageElement | null = null;
  private mapReady = false;
  private bgCache: HTMLCanvasElement | null = null;
  private bgCacheW = 0;
  private bgCacheH = 0;
  private bgCacheScale = 0;
  private bgCacheOffsetX = 0;
  private bgCacheOffsetY = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const mapImg = new Image();
      mapImg.decoding = 'async';
      mapImg.onload = () => {
        this.mapReady = true;
        this.bgCacheW = 0; // Paksa rebuild cache saat gambar selesai dimuat
      };
      mapImg.src = sumoMapUrl;
      this.mapImg = mapImg;
    }
  }

  private ensureBgCache(
    viewportWidth: number,
    viewportHeight: number,
    scale: number,
    offsetX: number,
    offsetY: number,
  ): HTMLCanvasElement | null {
    if (!this.mapImg || !this.mapReady || typeof document === 'undefined') return null;
    const w = Math.max(1, Math.round(viewportWidth));
    const h = Math.max(1, Math.round(viewportHeight));
    if (
      this.bgCache &&
      this.bgCacheW === w &&
      this.bgCacheH === h &&
      this.bgCacheScale === scale &&
      this.bgCacheOffsetX === offsetX &&
      this.bgCacheOffsetY === offsetY
    ) {
      return this.bgCache;
    }
    const off = this.bgCache ?? document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    if (!octx) return null;
    octx.fillStyle = '#0369A1';
    octx.fillRect(0, 0, w, h);
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    const imgW = this.mapImg.naturalWidth || WORLD_WIDTH;
    const imgH = this.mapImg.naturalHeight || WORLD_HEIGHT;
    const worldW = WORLD_WIDTH * scale;
    const worldH = WORLD_HEIGHT * scale;
    // Pertahankan rasio aspek asli gambar (cover terpusat) agar ring lingkaran tidak gepeng/lonjong
    const coverScale = Math.max(worldW / imgW, worldH / imgH);
    const drawW = imgW * coverScale;
    const drawH = imgH * coverScale;
    const drawX = offsetX + (worldW - drawW) * 0.5;
    const drawY = offsetY + (worldH - drawH) * 0.5;
    octx.drawImage(this.mapImg, drawX, drawY, drawW, drawH);

    this.bgCache = off;
    this.bgCacheW = w;
    this.bgCacheH = h;
    this.bgCacheScale = scale;
    this.bgCacheOffsetX = offsetX;
    this.bgCacheOffsetY = offsetY;
    return off;
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewportWidth: number,
    viewportHeight: number,
    config: PirateSumoConfig,
    state: PirateSumoState,
  ): void {
    ctx.save();

    // Full-bleed cover di layar landscape/tablet/komputer; contain proporsional di portrait tinggi
    const aspect = viewportWidth / Math.max(1, viewportHeight);
    const scale =
      aspect >= 1.1
        ? Math.max(viewportWidth / WORLD_WIDTH, viewportHeight / WORLD_HEIGHT)
        : Math.min(viewportWidth / WORLD_WIDTH, viewportHeight / WORLD_HEIGHT);
    const offsetX = (viewportWidth - WORLD_WIDTH * scale) * 0.5;
    const offsetY = (viewportHeight - WORLD_HEIGHT * scale) * 0.5;

    let shakeX = 0;
    let shakeY = 0;
    if (!this.reducedMotion && state.shakeTime > 0) {
      const decay = Math.min(1, state.shakeTime * 4.5);
      const amp = state.shakeIntensity * decay;
      shakeX = (Math.random() - 0.5) * 2 * amp;
      shakeY = (Math.random() - 0.5) * 2 * amp;
    }

    // 1. Gambar latar map dari cache 1:1 (posisi dibulatkan ke integer agar tanpa sub-pixel resampling)
    const sx = Math.round(shakeX * scale);
    const sy = Math.round(shakeY * scale);
    const cachedBg = this.ensureBgCache(viewportWidth, viewportHeight, scale, offsetX, offsetY);
    if (cachedBg) {
      ctx.drawImage(cachedBg, sx, sy);
    } else {
      ctx.fillStyle = '#0369A1';
      ctx.fillRect(0, 0, viewportWidth, viewportHeight);
    }

    ctx.translate(offsetX + sx, offsetY + sy);
    ctx.scale(scale, scale);

    const t = this.reducedMotion ? 0 : state.elapsed;

    // 2. Indikator cincin batas bila variasi opsional arena menyusut diaktifkan
    if (config.enableShrinkingArena && state.currentArenaRadius < config.arenaRadius - 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.82)';
      ctx.lineWidth = 6;
      ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.arc(ARENA_CENTER_X, ARENA_CENTER_Y, state.currentArenaRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Partikel cipratan air di permukaan laut
    for (const p of state.particles) {
      if (p.kind === 'ring' || p.kind === 'splash') {
        this.drawParticle(ctx, p);
      }
    }

    // 4. Variasi opsional: rintangan tengah
    if (config.enableCenterObstacle) {
      this.drawCenterObstacle(ctx, config.centerObstacleRadius);
    }

    // 5. Variasi opsional: power-up dorongan ekstra
    for (const item of state.powerUps) {
      this.drawPowerUp(ctx, item.x, item.y, item.radius, item.pulse);
    }

    // 6. Garis panah petunjuk arah dorong saat menarik pad
    for (const f of state.fighters) {
      const aim = state.aims[f.id];
      if (f.alive && aim.active && aim.power > 0.05) {
        this.drawArenaAimArrow(ctx, f, aim.dirX, aim.dirY, aim.power);
      }
    }

    // 7. Sumo bajak laut prosedural HD (yang jatuh di bawah yang masih bertahan)
    const ordered = [...state.fighters].sort((a, b) => Number(a.alive) - Number(b.alive));
    for (const fighter of ordered) {
      drawPirateSumo(ctx, fighter, t);
    }

    // 8. Partikel debu & percikan benturan
    for (const p of state.particles) {
      if (p.kind !== 'ring' && p.kind !== 'splash') {
        this.drawParticle(ctx, p);
      }
    }

    ctx.restore();
  }

  private drawCenterObstacle(ctx: CanvasRenderingContext2D, radius: number): void {
    ctx.save();
    ctx.translate(ARENA_CENTER_X, ARENA_CENTER_Y);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.arc(3, 6, radius + 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#64748B';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.arc(-radius * 0.2, -radius * 0.2, radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawPowerUp(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    pulse: number,
  ): void {
    const s = 1 + Math.sin(pulse) * 0.12;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFBEB';
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡', 0, 1);
    ctx.restore();
  }

  private drawArenaAimArrow(
    ctx: CanvasRenderingContext2D,
    fighter: SumoFighter,
    dirX: number,
    dirY: number,
    power: number,
  ): void {
    const length = 42 + power * 85;
    const endX = fighter.x + dirX * length;
    const endY = fighter.y + dirY * length;
    const angle = Math.atan2(dirY, dirX);

    ctx.save();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(fighter.x, fighter.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.strokeStyle = fighter.color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(fighter.x, fighter.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.translate(endX, endY);
    ctx.rotate(angle);
    ctx.fillStyle = fighter.color;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -9);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
    const progress = 1 - p.life / Math.max(0.001, p.maxLife);
    const alpha = Math.max(0, 1 - progress);
    const r = p.size + (p.maxSize - p.size) * progress;

    ctx.save();
    ctx.globalAlpha = alpha;
    if (p.kind === 'ring') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 4 * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
