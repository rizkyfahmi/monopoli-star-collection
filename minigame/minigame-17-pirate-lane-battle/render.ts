import mapImgUrl from '../../src/assets/pirate-lane-map.jpg';
import { PLAYER_META } from './config';
import type { PirateLaneConfig } from './config';
import { drawProceduralUnit } from './proceduralAssets';
import type { PirateLaneState, PlayerId, ZoneTile } from './types';

const META_BY_ID = new Map(PLAYER_META.map((m) => [m.id, m]));

export interface AimPreview {
  playerId: PlayerId;
  targetZoneId: string;
}

/**
 * Renderer Canvas 2D untuk Pirate Lane Battle:
 * - Background: aset pirate-lane-map.jpg (2000×1125 HD penuh layar).
 * - Karakter pasukan Infanteri, Kavaleri, dan Pemanah digambar prosedural POV atas dengan animasi jalan & arah hadap.
 */
export class PirateLaneRenderer {
  private mapImg: HTMLImageElement | null = null;
  private mapReady = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.mapReady = true;
      };
      img.src = mapImgUrl;
      this.mapImg = img;
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    config: PirateLaneConfig,
    state: PirateLaneState,
    aimPreviews: readonly AimPreview[],
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Latar laut di luar bingkai peta
    const bgGrad = ctx.createLinearGradient(0, 0, 0, viewportH);
    bgGrad.addColorStop(0, '#0C4A6E');
    bgGrad.addColorStop(1, '#075985');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewportW, viewportH);

    // Full-view fit responsif
    const scaleX = viewportW / config.worldWidth;
    const scaleY = viewportH / config.worldHeight;
    const uniform = Math.min(scaleX, scaleY);
    const finalScaleX = Math.min(scaleX, uniform * 1.12);
    const finalScaleY = Math.min(scaleY, uniform * 1.12);
    const drawW = config.worldWidth * finalScaleX;
    const drawH = config.worldHeight * finalScaleY;
    const offsetX = (viewportW - drawW) * 0.5;
    const offsetY = (viewportH - drawH) * 0.5;

    ctx.translate(offsetX, offsetY);
    ctx.scale(finalScaleX, finalScaleY);

    // 1. Background gambar peta HD (pirate-lane-map.jpg)
    if (this.mapImg && this.mapReady) {
      ctx.drawImage(this.mapImg, 0, 0, config.worldWidth, config.worldHeight);
    } else {
      ctx.fillStyle = '#0284C7';
      ctx.fillRect(0, 0, config.worldWidth, config.worldHeight);
    }

    // 2. Overlay kepemilikan zona (Outer, Middle, Center)
    for (const zone of state.zones) {
      this.drawZoneOverlay(ctx, zone, state.elapsed);
    }

    // 3. Preview garis & sorotan target saat pemain menggeser radial pad
    for (const preview of aimPreviews) {
      const target = state.zones.find((z) => z.id === preview.targetZoneId);
      const fort = state.zones.find((z) => z.id === `fort-${preview.playerId}`);
      const meta = META_BY_ID.get(preview.playerId);
      if (!target || !meta) continue;

      ctx.save();
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      if (fort) {
        ctx.beginPath();
        ctx.moveTo(fort.cx, fort.cy);
        ctx.lineTo(target.cx, target.cy);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.fillStyle = meta.tintRgba;
      ctx.beginPath();
      ctx.roundRect(target.x + 6, target.y + 6, target.w - 12, target.h - 12, 12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 4. Bar HP di setiap benteng aktif
    for (const zone of state.zones) {
      if (!zone.fortressOf) continue;
      const p = state.players[zone.fortressOf];
      if (!p || !p.active) continue;
      this.drawFortressHp(ctx, zone, p.fortressHp, p.fortressMaxHp, p.fortressAlive);
    }

    // 5. Pasukan prosedural HD (diurutkan berdasarkan Y agar depth rapi)
    const sortedUnits = [...state.units].sort((a, b) => a.y - b.y);
    for (const unit of sortedUnits) {
      drawProceduralUnit(ctx, unit, state.elapsed, 1.15);
    }

    // 6. Efek percikan bentrokan & serangan benteng
    for (const ef of state.effects) {
      const progress = 1 - ef.life / Math.max(0.01, ef.maxLife);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.strokeStyle = ef.color;
      ctx.lineWidth = 5 * (1 - progress * 0.6);
      ctx.beginPath();
      ctx.arc(ef.x, ef.y, ef.radius * (0.4 + progress * 0.8), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawZoneOverlay(ctx: CanvasRenderingContext2D, zone: ZoneTile, t: number): void {
    const meta = zone.owner ? META_BY_ID.get(zone.owner) : null;
    ctx.save();

    if (meta) {
      // Pada outer ring yang sudah berwarna di gambar, beri tint tipis agar tetap jernih
      ctx.fillStyle = meta.tintRgba;
      ctx.globalAlpha = zone.ring === 'outer' ? 0.45 : 0.8;
      ctx.beginPath();
      ctx.roundRect(zone.x + 4, zone.y + 4, zone.w - 8, zone.h - 8, 10);
      ctx.fill();

      ctx.strokeStyle = meta.color;
      ctx.lineWidth = zone.ring === 'center' ? 4.5 : 2.5;
      ctx.globalAlpha = zone.ring === 'center' ? 0.88 + Math.sin(t * 4) * 0.12 : 0.7;
      ctx.stroke();
    } else if (zone.ring !== 'outer') {
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.25)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.strokeRect(zone.x + 5, zone.y + 5, zone.w - 10, zone.h - 10);
      ctx.setLineDash([]);
    }

    if (zone.ring === 'center') {
      ctx.globalAlpha = 0.95;
      ctx.font = '800 20px "Fredoka", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = meta ? `DIKUASAI (${meta.label})` : 'ZONA TENGAH';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#1E1B4B';
      ctx.strokeText(label, zone.cx, zone.y + zone.h - 20);
      ctx.fillStyle = meta ? '#FEF08A' : '#F8FAFC';
      ctx.fillText(label, zone.cx, zone.y + zone.h - 20);
    }

    ctx.restore();
  }

  private drawFortressHp(
    ctx: CanvasRenderingContext2D,
    zone: ZoneTile,
    hp: number,
    maxHp: number,
    alive: boolean,
  ): void {
    const meta = zone.fortressOf ? META_BY_ID.get(zone.fortressOf) : null;
    if (!meta) return;

    const barW = 104;
    const barH = 14;
    const bx = zone.cx - barW * 0.5;
    const by = zone.cy - 68;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.beginPath();
    ctx.roundRect(bx - 3, by - 3, barW + 6, barH + 6, 6);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, 4);
    ctx.fill();

    const ratio = alive ? Math.max(0, hp / Math.max(1, maxHp)) : 0;
    if (ratio > 0) {
      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.roundRect(bx, by, barW * ratio, barH, 4);
      ctx.fill();
    }

    ctx.font = '800 13px "Fredoka", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(alive ? `${Math.ceil(hp)}` : 'HANCUR', zone.cx, by + barH * 0.5 + 0.5);
    ctx.restore();
  }
}
