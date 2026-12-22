import armadaMapUrl from '../../src/assets/armada-map.jpg';
import shipBlueUrl from '../../src/assets/armada-ship-blue.png';
import shipGreenUrl from '../../src/assets/armada-ship-green.png';
import shipRedUrl from '../../src/assets/armada-ship-red.png';
import shipYellowUrl from '../../src/assets/armada-ship-yellow.png';
import { WORLD_HEIGHT, WORLD_WIDTH } from './map';
import type {
  ArmadaGameState,
  Cannonball,
  GameMap,
  Particle,
  PlayerId,
  Ship,
} from './types';

const SHIP_SPRITE_URLS: Record<PlayerId, string> = {
  p1: shipGreenUrl,
  p2: shipYellowUrl,
  p3: shipBlueUrl,
  p4: shipRedUrl,
};

export interface ViewportTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  visibleMinX: number;
  visibleMinY: number;
  visibleMaxX: number;
  visibleMaxY: number;
}

/**
 * Computes responsive full-bleed transform:
 * - Landscape & tablet screens (aspect >= 1.1): uses cover scaling so the HD map fills 100% of the screen with zero side/top bars.
 * - Tall portrait screens (aspect < 1.1): fills width seamlessly with ocean gradient extension so all 4 corner islands stay reachable.
 */
export function computeMapTransform(
  viewportWidth: number,
  viewportHeight: number,
): ViewportTransform {
  const aspect = viewportWidth / Math.max(1, viewportHeight);
  const scale =
    aspect >= 1.1
      ? Math.max(viewportWidth / WORLD_WIDTH, viewportHeight / WORLD_HEIGHT)
      : Math.min(viewportWidth / WORLD_WIDTH, viewportHeight / WORLD_HEIGHT);
  const offsetX = (viewportWidth - WORLD_WIDTH * scale) * 0.5;
  const offsetY = (viewportHeight - WORLD_HEIGHT * scale) * 0.5;

  return {
    scale,
    offsetX,
    offsetY,
    visibleMinX: Math.max(0, -offsetX / scale),
    visibleMinY: Math.max(0, -offsetY / scale),
    visibleMaxX: Math.min(WORLD_WIDTH, (viewportWidth - offsetX) / scale),
    visibleMaxY: Math.min(WORLD_HEIGHT, (viewportHeight - offsetY) / scale),
  };
}

export class ArmadaRenderer {
  private reducedMotion = false;
  private mapImg: HTMLImageElement | null = null;
  private mapReady = false;
  private shipImgs: Partial<Record<PlayerId, { img: HTMLImageElement; ready: boolean }>> = {};

  constructor() {
    if (typeof window !== 'undefined') {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.mapReady = true;
      };
      img.src = armadaMapUrl;
      this.mapImg = img;

      const ids: PlayerId[] = ['p1', 'p2', 'p3', 'p4'];
      for (const id of ids) {
        const sImg = new Image();
        sImg.decoding = 'async';
        const entry = { img: sImg, ready: false };
        sImg.onload = () => {
          entry.ready = true;
        };
        sImg.src = SHIP_SPRITE_URLS[id];
        this.shipImgs[id] = entry;
      }
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    viewportWidth: number,
    viewportHeight: number,
    _map: GameMap,
    state: ArmadaGameState,
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Fill outer background with seamless tropical sea gradient (visible only on tall portrait)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, viewportHeight);
    bgGrad.addColorStop(0, '#0284C7');
    bgGrad.addColorStop(0.5, '#0369A1');
    bgGrad.addColorStop(1, '#0284C7');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewportWidth, viewportHeight);

    const { scale, offsetX, offsetY } = computeMapTransform(viewportWidth, viewportHeight);

    // Camera shake on heavy hits
    let shakeX = 0;
    let shakeY = 0;
    if (!this.reducedMotion && state.shakeTime > 0) {
      const decay = Math.min(1, state.shakeTime * 4);
      const amp = state.shakeIntensity * decay;
      shakeX = (Math.random() - 0.5) * 2 * amp;
      shakeY = (Math.random() - 0.5) * 2 * amp;
    }

    ctx.translate(offsetX + shakeX * scale, offsetY + shakeY * scale);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.rect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    ctx.clip();

    const t = this.reducedMotion ? 0 : state.elapsed;

    // 1. HD Map Background (1:1 exact illustration)
    if (this.mapImg && this.mapReady) {
      ctx.drawImage(this.mapImg, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    } else {
      ctx.fillStyle = '#0284C7';
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    }

    // 2. Subtle animated ocean shimmer
    if (!this.reducedMotion) {
      this.drawWaterGlints(ctx, t);
    }

    // 3. Water-level particles (ship wakes & splash rings)
    for (const p of state.particles) {
      if (p.kind === 'wake' || p.kind === 'splash') {
        this.drawParticle(ctx, p);
      }
    }

    // 4. Pirate ships (sinking ships behind alive ships)
    const sortedShips = [...state.ships].sort((a, b) => Number(a.alive) - Number(b.alive));
    for (const ship of sortedShips) {
      this.drawShip(ctx, ship, t);
    }

    // 5. Cannonballs
    for (const ball of state.cannonballs) {
      this.drawCannonball(ctx, ball);
    }

    // 6. Air particles (smoke, fire, wood splinters, sinking bubbles)
    for (const p of state.particles) {
      if (p.kind !== 'wake' && p.kind !== 'splash') {
        this.drawParticle(ctx, p);
      }
    }

    // 7. Ship HUD overlays (marker triangle & health bar above alive ships)
    for (const ship of state.ships) {
      if (ship.alive) {
        this.drawShipOverlay(ctx, ship);
      }
    }

    // 8. Floating texts ("Tenggelam!")
    for (const ft of state.floatingTexts) {
      const alpha = Math.min(1, ft.life / Math.max(0.01, ft.maxLife * 0.45));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '900 26px "Fredoka", "Bricolage Grotesque", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#1E1B4B';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawWaterGlints(ctx: CanvasRenderingContext2D, t: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.22)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 18; i += 1) {
      const seed = i * 131.7;
      const x = ((seed * 19 + t * 18) % (WORLD_WIDTH - 120)) + 60;
      const y = ((seed * 37) % (WORLD_HEIGHT - 120)) + 60;
      const len = 18 + (i % 3) * 8;
      const alpha = 0.25 + 0.35 * Math.sin(t * 2.2 + i);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.beginPath();
      ctx.moveTo(x - len * 0.5, y);
      ctx.quadraticCurveTo(x, y - 3.5, x + len * 0.5, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawShip(ctx: CanvasRenderingContext2D, ship: Ship, t: number): void {
    if (!ship.alive && ship.sinkProgress >= 1) return;

    ctx.save();
    ctx.translate(ship.x, ship.y);

    if (ship.sinking) {
      const k = 1 - ship.sinkProgress;
      ctx.globalAlpha = Math.max(0, k);
      ctx.scale(0.55 + k * 0.45, 0.55 + k * 0.45);
      ctx.rotate(ship.angle + ship.sinkProgress * 0.65);
    } else {
      const bob = Math.sin(t * 3.5 + ship.x * 0.02) * 0.03;
      ctx.rotate(ship.angle + bob);
    }

    if (ship.recoil > 0) {
      ctx.translate(-ship.recoil * 6, 0);
    }

    // White sea foam ring around hull
    ctx.fillStyle = 'rgba(240, 249, 255, 0.5)';
    ctx.beginPath();
    ctx.ellipse(-2, 0, 50, 29, 0, 0, Math.PI * 2);
    ctx.fill();

    // Water drop shadow
    ctx.fillStyle = 'rgba(3, 30, 56, 0.34)';
    ctx.beginPath();
    ctx.ellipse(-2, 6, 44, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    const sprite = this.shipImgs[ship.id];
    if (sprite && sprite.ready && sprite.img.naturalWidth > 0) {
      const drawW = 116;
      const drawH = drawW * (sprite.img.naturalHeight / sprite.img.naturalWidth);
      ctx.save();
      // Asset sprites face left (-X); rotate 180 deg so bow cannon points along ship.angle (+X)
      ctx.rotate(Math.PI);
      if (ship.hitFlash > 0.15) {
        ctx.filter = 'brightness(1.85) saturate(0.45)';
      }
      ctx.drawImage(sprite.img, -drawW * 0.52, -drawH * 0.5, drawW, drawH);
      ctx.restore();
      ctx.restore();
      return;
    }

    // Fallback procedural hull before sprite finishes decoding
    ctx.fillStyle = ship.color;
    ctx.strokeStyle = '#2C1002';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 34, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawShipOverlay(ctx: CanvasRenderingContext2D, ship: Ship): void {
    const barW = 58;
    const barH = 10;
    const bx = ship.x - barW * 0.5;
    const by = ship.y - 52;

    ctx.save();
    // Colored downward triangle marker
    ctx.fillStyle = ship.color;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ship.x, by - 5);
    ctx.lineTo(ship.x - 9, by - 18);
    ctx.lineTo(ship.x + 9, by - 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Health bar background
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(bx - 2, by - 2, barW + 4, barH + 4, 5);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, barH, 3);
    ctx.fill();

    const ratio = Math.max(0, ship.hp / ship.maxHp);
    if (ratio > 0) {
      ctx.fillStyle = ship.color;
      ctx.beginPath();
      ctx.roundRect(bx, by, barW * ratio, barH, 3);
      ctx.fill();
    }

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.8;
    for (let i = 1; i < ship.maxHp; i += 1) {
      const tx = bx + (barW * i) / ship.maxHp;
      ctx.beginPath();
      ctx.moveTo(tx, by);
      ctx.lineTo(tx, by + barH);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCannonball(ctx: CanvasRenderingContext2D, ball: Cannonball): void {
    ctx.save();
    ctx.fillStyle = 'rgba(3, 30, 56, 0.35)';
    ctx.beginPath();
    ctx.arc(ball.x + 3, ball.y + 8, ball.radius * 0.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.arc(ball.x - 2.5, ball.y - 2.5, ball.radius * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
    const progress = 1 - p.life / Math.max(0.001, p.maxLife);
    const alpha = Math.max(0, 1 - progress);
    const r = p.size + (p.maxSize - p.size) * progress;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (p.kind === 'splash' || p.kind === 'wake') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.kind === 'splash' ? 3.5 * (1 - progress * 0.5) : 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.kind === 'wood') {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#2C1002';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-p.size, -2.5, p.size * 2, 5);
      ctx.strokeRect(-p.size, -2.5, p.size * 2, 5);
    } else if (p.kind === 'bubble') {
      ctx.fillStyle = 'rgba(224, 247, 255, 0.55)';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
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
