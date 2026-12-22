import { DECORATIVE_CRATE_PATCHES } from './config';
import type { PulauLabirinConfig } from './config';
import { drawGoldenKey, drawPirateAdventurer } from './character';
import type { MapMaskData } from './mapMask';
import type { Particle, PulauLabirinState, TreasureChest } from './types';

/**
 * Renderer Canvas 2D untuk Pulau Labirin Bajak Laut (Full-View responsif):
 * - Menampilkan aset gambar pulau-labirin-map.jpg secara penuh layar dan HD.
 * - Menyamarkan peti & kunci statis bawaan pada gambar dengan patch pasir lembut.
 * - Depth-sorting antar 2–4 pemain, 10 peti, dan efek partikel.
 * - Mode debug overlay collision mask (tekan M atau ketuk kompas 3×).
 */
export class PulauLabirinRenderer {
  private reducedMotion = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewportW: number,
    viewportH: number,
    mapImg: HTMLImageElement | null,
    mask: MapMaskData,
    config: PulauLabirinConfig,
    state: PulauLabirinState,
    debugMask: boolean,
  ): void {
    ctx.save();

    // Latar laut serasi dengan tepian pulau-labirin-map.jpg
    const bgGrad = ctx.createLinearGradient(0, 0, 0, viewportH);
    bgGrad.addColorStop(0, '#3C81A0');
    bgGrad.addColorStop(1, '#2D6B89');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewportW, viewportH);

    // Skala responsif memenuhi layar penuh secara proporsional
    const scaleX = viewportW / config.mapWidth;
    const scaleY = viewportH / config.mapHeight;
    const uniformScale = Math.min(scaleX, scaleY);
    const finalScaleX = Math.min(scaleX, uniformScale * 1.16);
    const finalScaleY = Math.min(scaleY, uniformScale * 1.16);
    const drawW = config.mapWidth * finalScaleX;
    const drawH = config.mapHeight * finalScaleY;
    const offsetX = (viewportW - drawW) * 0.5;
    const offsetY = (viewportH - drawH) * 0.5;

    let shakeX = 0;
    let shakeY = 0;
    if (!this.reducedMotion && state.shakeTime > 0) {
      const amp = state.shakeIntensity * Math.min(1, state.shakeTime * 3.5);
      shakeX = Math.round((Math.random() - 0.5) * 2 * amp);
      shakeY = Math.round((Math.random() - 0.5) * 2 * amp);
    }

    ctx.translate(offsetX + shakeX, offsetY + shakeY);
    ctx.scale(finalScaleX, finalScaleY);

    // 1. Background peta utama HD (pulau-labirin-map.jpg utuh)
    if (mapImg && mapImg.complete && mapImg.naturalWidth > 0) {
      ctx.drawImage(mapImg, 0, 0, config.mapWidth, config.mapHeight);
    } else {
      ctx.fillStyle = '#E0C99F';
      ctx.fillRect(0, 0, config.mapWidth, config.mapHeight);
    }

    // 2. Patch pasir lembut untuk menyamarkan peti & kunci statis bawaan gambar
    for (const patch of DECORATIVE_CRATE_PATCHES) {
      const grad = ctx.createRadialGradient(
        patch.x,
        patch.y,
        patch.rx * 0.25,
        patch.x,
        patch.y,
        patch.rx,
      );
      grad.addColorStop(0, '#DFC89D');
      grad.addColorStop(0.75, '#D7BE92');
      grad.addColorStop(1, 'rgba(215, 190, 146, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(patch.x, patch.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const t = this.reducedMotion ? 0 : state.elapsed;

    // 3. Partikel tanah (debu pasir & percikan air)
    for (const p of state.particles) {
      if (p.kind === 'dust' || p.kind === 'splash') this.drawParticle(ctx, p);
    }

    // 4. Kunci emas dinamis di tanah (2 kunci)
    for (const keyItem of state.keys) {
      if (!keyItem.collected) {
        drawGoldenKey(ctx, keyItem.x, keyItem.y, 1.28, t + keyItem.bobPhase * 0.25);
      }
    }

    // 5. Peti game + seluruh pemain diurutkan berdasarkan Y (depth-sorting)
    type DrawItem = { y: number; draw: () => void };
    const items: DrawItem[] = [];
    for (const chest of state.chests) {
      items.push({
        y: chest.y,
        draw: () => this.drawChest(ctx, chest),
      });
    }
    for (const player of state.players) {
      items.push({
        y: player.y,
        draw: () => drawPirateAdventurer(ctx, player, t),
      });
    }
    items.sort((a, b) => a.y - b.y);
    for (const item of items) item.draw();

    // 6. Partikel udara (api, asap, koin emas, kilau)
    for (const p of state.particles) {
      if (p.kind !== 'dust' && p.kind !== 'splash') this.drawParticle(ctx, p);
    }

    // 7. Teks notifikasi melayang ("Butuh kunci!", "Kunci didapat!", "DUAR! Peti Bom!")
    for (const n of state.notices) {
      const alpha = Math.min(1, n.life / Math.max(0.01, n.maxLife * 0.4));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 24px "Fredoka", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#1E1B4B';
      ctx.strokeText(n.text, n.x, n.y);
      ctx.fillStyle = n.color;
      ctx.fillText(n.text, n.x, n.y);
      ctx.restore();
    }

    // 8. Mode Debug: overlay collision mask di atas peta
    if (debugMask && mask.debugOverlay) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(mask.debugOverlay, 0, 0, config.mapWidth, config.mapHeight);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(config.startX, config.startY, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawChest(ctx: CanvasRenderingContext2D, chest: TreasureChest): void {
    ctx.save();
    ctx.translate(chest.x, chest.y);

    ctx.fillStyle = 'rgba(40, 20, 4, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 6, 20, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = chest.exploded ? '#44403C' : '#92400E';
    ctx.strokeStyle = '#2C1002';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-17, -12, 34, 20, 4.5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = chest.exploded ? '#78716C' : '#FACC15';
    ctx.fillRect(-17, -4, 34, 3.6);

    if (chest.opened) {
      ctx.fillStyle = chest.isTreasure ? '#FACC15' : '#1C1917';
      ctx.fillRect(-13, -11, 26, 7.5);

      const lift = chest.openProgress * 10;
      ctx.fillStyle = chest.exploded ? '#57534E' : '#B45309';
      ctx.beginPath();
      ctx.roundRect(-17, -17 - lift, 34, 9.5, 3.5);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.roundRect(-17, -19, 34, 10, 4.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#2C1002';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-4, -9, 8, 9, 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
    const alpha = Math.max(0, p.life / Math.max(0.01, p.maxLife));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
