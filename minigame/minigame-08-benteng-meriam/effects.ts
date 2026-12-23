import { FOREST_CX, FOREST_CY, RIVER_W, riverRingPoint } from './scene';
import type { Particle } from './types';
import { makeCanvas } from './env';
import type { ViewRect } from './env';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

const softCache = new Map<string, HTMLCanvasElement>();

/** Bercak lembut berwarna (gradien radial) yang dipakai ulang untuk asap, kilat, dan awan. */
export const softSprite = (color: string): HTMLCanvasElement => {
  let sprite = softCache.get(color);
  if (!sprite) {
    sprite = makeCanvas(64, 64);
    const ctx = sprite.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, color);
      g.addColorStop(0.45, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      // gradien dengan alpha: gambar ulang warna solid ke dalam masker radial
      ctx.globalCompositeOperation = 'destination-in';
      const mask = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      mask.addColorStop(0, 'rgba(0,0,0,1)');
      mask.addColorStop(0.5, 'rgba(0,0,0,0.75)');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mask;
      ctx.fillRect(0, 0, 64, 64);
    }
    softCache.set(color, sprite);
  }
  return sprite;
};

const blob = (ctx: Ctx, color: string, x: number, y: number, r: number, alpha: number): void => {
  if (alpha <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.drawImage(softSprite(color), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
};

/** Kilau cahaya yang mengalir di permukaan sungai melingkar. */
export const drawRiverShimmer = (ctx: Ctx, _view: ViewRect, time: number): void => {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 48; i += 1) {
    const speed = 0.08 + (i % 5) * 0.025;
    const angle = (i * 0.6180339 * TAU + time * speed) % TAU;
    const nextAngle = angle + 0.055 + (i % 4) * 0.015;
    const off = (((i * 0.381966) % 1) - 0.5) * RIVER_W * 0.72;
    const p1 = riverRingPoint(angle);
    const p2 = riverRingPoint(nextAngle);
    const n1 = Math.hypot(p1.x - FOREST_CX, p1.y - FOREST_CY) || 1;
    const n2 = Math.hypot(p2.x - FOREST_CX, p2.y - FOREST_CY) || 1;
    const x1 = p1.x + ((p1.x - FOREST_CX) / n1) * off;
    const y1 = p1.y + ((p1.y - FOREST_CY) / n1) * off;
    const x2 = p2.x + ((p2.x - FOREST_CX) / n2) * off;
    const y2 = p2.y + ((p2.y - FOREST_CY) / n2) * off;
    const a = 0.1 + 0.16 * (0.5 + 0.5 * Math.sin(time * 2.1 + i * 1.7));
    ctx.strokeStyle = i % 3 === 0 ? `rgba(255,255,255,${a})` : `rgba(170,225,240,${a})`;
    ctx.lineWidth = 1.2 + (i % 3) * 0.45;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
};

/** Bayangan awan yang melintas pelan. */
export const drawCloudShadows = (ctx: Ctx, view: ViewRect, time: number): void => {
  const span = view.x1 - view.x0 + 900;
  for (let i = 0; i < 5; i += 1) {
    const x = view.x0 - 450 + ((i * 421 + time * (9 + i * 2)) % span);
    const y = 120 + i * 170 + Math.sin(time * 0.06 + i * 2) * 70;
    const size = 230 + (i % 3) * 90;
    ctx.globalAlpha = 0.1;
    ctx.drawImage(softSprite('#04100a'), x - size, y - size * 0.55, size * 2, size * 1.1);
  }
  ctx.globalAlpha = 1;
};

const lerpAlpha = (p: Particle): number => Math.max(0, p.life / p.maxLife);

/** Partikel yang menempel pada permukaan tanah/air (di bawah monster). */
export const drawGroundParticles = (ctx: Ctx, list: Particle[]): void => {
  for (const p of list) {
    if (p.kind !== 'ripple') continue;
    const k = lerpAlpha(p);
    ctx.globalAlpha = k * 0.7;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 1.8 * k + 0.4;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.size, p.size * 0.5, 0, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = k * 0.3;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.size * 0.6, p.size * 0.3, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
};

/** Partikel udara: asap, percikan, serpihan, kilat, teks poin. */
export const drawAirParticles = (ctx: Ctx, list: Particle[]): void => {
  // asap dan getah dulu
  for (const p of list) {
    const k = lerpAlpha(p);
    switch (p.kind) {
      case 'smoke':
        blob(ctx, p.color, p.x, p.y, p.size, Math.min(0.62, k * 0.75));
        break;
      case 'goo': {
        ctx.globalAlpha = Math.min(1, k * 1.6);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + k * 0.5), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      case 'debris': {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, k * 2);
        ctx.fillStyle = p.color2 ?? '#222';
        ctx.fillRect(-p.size / 2 + 1.4, -p.size / 3 + 1.8, p.size, p.size * 0.66);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        ctx.restore();
        ctx.globalAlpha = 1;
        break;
      }
      case 'shock': {
        ctx.globalAlpha = k * 0.75;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1 + 4 * k;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      }
      default:
        break;
    }
  }
  // elemen bercahaya (additive)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of list) {
    const k = lerpAlpha(p);
    if (p.kind === 'flash') {
      blob(ctx, p.color, p.x, p.y, p.size * (1.3 - k * 0.3), k);
    } else if (p.kind === 'spark') {
      ctx.globalAlpha = Math.min(1, k * 1.8);
      ctx.strokeStyle = k > 0.5 ? p.color : (p.color2 ?? p.color);
      ctx.lineWidth = Math.max(0.8, p.size * k);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (p.kind === 'ember') {
      blob(ctx, p.color, p.x, p.y, p.size * 2.6, k * 0.9);
    }
  }
  ctx.restore();

  for (const p of list) {
    if (p.kind !== 'text' || !p.text) continue;
    const k = lerpAlpha(p);
    const age = 1 - k;
    const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.6 : 1.2 - Math.min(0.2, (age - 0.12) * 0.4);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(pop, pop);
    ctx.globalAlpha = Math.min(1, k * 2.2);
    ctx.font = '800 36px "Bricolage Grotesque", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1a0d06';
    ctx.lineWidth = 8;
    ctx.strokeText(p.text, 0, 0);
    ctx.strokeStyle = p.color2 ?? '#000';
    ctx.lineWidth = 4;
    ctx.strokeText(p.text, 0, 0);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, 0, 0);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillText(p.text, -1, -2);
    ctx.restore();
  }
};


