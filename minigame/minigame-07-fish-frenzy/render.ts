import { LayerCache } from '../layerCache';
import type { Fish, GameState, Particle, Player, Zone } from './types';
import { ARENA_RADIUS, FISH_RADIUS, PLAYER_RADIUS, WORLD_H, WORLD_W } from './config';
import { drawStickman } from './drawStickman';
import { WaterEffects, drawRipples as drawWaterRipples } from './waterEffects';
import type { SafeInsets } from './viewport';

const TAU = Math.PI * 2;

export interface FrameOptions {
  width: number;
  height: number;
  time: number;
  insets: SafeInsets;
  reducedMotion: boolean;
}

/** Angka acak yang tetap untuk seed yang sama, supaya tekstur tidak berkedip. */
const rnd = (seed: number): number => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const mix = (a: number[], b: number[], t: number): string =>
  `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;

/** Corak ikan mas: oranye, oranye-putih, atau emas. */
/** Frame animasi kibasan per siklus, dan tingkat lengkungan badan (batas atas amplitudo) tiap jenis gerak. */
const FISH_FRAMES = 14;
const SWIM_TIERS = [0.31, 0.47, Infinity];
const FLOP_TIERS = [1.3, 1.7, Infinity];
const SWIM_AMPS = [0.25, 0.4, 0.58];
const FLOP_AMPS = [1.1, 1.5, 2.0];

const FISH_PALETTES = [
  { top: '#c2410c', mid: '#f97316', belly: '#fed7aa', patch: '#fff7ed', patch2: '#b91c1c' },
  { top: '#d97706', mid: '#fbbf24', belly: '#fef3c7', patch: '#ffffff', patch2: '#ea580c' },
  { top: '#9a3412', mid: '#ea580c', belly: '#ffedd5', patch: '#ffffff', patch2: '#1f2937' },
];

/** Menggambar Fish Frenzy ke canvas 2D. Tidak mengubah state permainan. */
export class FishRenderer {
  private grass: HTMLCanvasElement | null = null;
  private grassKey = '';
  private readonly stillLayer = new LayerCache();
  /** Riak dan jejak air di sekitar karakter pemain; hidup di sisi penggambar saja. */
  private readonly water = new WaterEffects();

  draw(ctx: CanvasRenderingContext2D, state: GameState, options: FrameOptions): void {
    const { width, height, insets, time, reducedMotion } = options;

    const availW = Math.max(120, width - insets.left - insets.right);
    const availH = Math.max(120, height - insets.top - insets.bottom);
    const scale = Math.min(availW / WORLD_W, availH / WORLD_H);
    const cx = insets.left + availW / 2;
    const cy = insets.top + availH / 2;
    const t = reducedMotion ? 0 : time;

    // Rumput + tepian batu + dasar kolam tidak pernah berubah: satu lapisan cache, satu salinan per frame.
    const stillKey = `${cx.toFixed(1)},${cy.toFixed(1)},${scale.toFixed(4)}`;
    const stillOk = this.stillLayer.draw(ctx, width, height, stillKey, (g) => {
      this.drawGrass(g, width, height);
      g.save();
      g.translate(cx, cy);
      g.scale(scale, scale);
      this.drawBank(g);
      this.drawPondFloor(g);
      g.restore();
    });
    if (!stillOk) {
      this.drawGrass(ctx, width, height);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      this.drawBank(ctx);
      this.drawPondFloor(ctx);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    this.water.update(state.players, time, !reducedMotion);
    // Ikan yang masih bebas berenang di bawah permukaan air.
    for (const fish of state.fish) if (fish.status === 'free') this.drawFish(ctx, fish);
    this.drawWater(ctx, t);
    this.drawLilies(ctx, t);
    this.water.draw(ctx, state.players);
    for (const zone of state.zones) {
      const owner = state.players.find((p) => p.id === zone.playerId);
      if (owner) this.drawPen(ctx, zone, owner, t);
    }
    // Riak pemain dari engine digambar setelah kandang agar tetap terlihat di tepi keramba.
    drawWaterRipples(ctx, state.ripples);
    for (const fish of state.fish) if (fish.status === 'deposited') this.drawFish(ctx, fish);
    for (const player of state.players) this.drawPlayer(ctx, player, state, t, reducedMotion);
    for (const fish of state.fish) if (fish.status === 'carried') this.drawFish(ctx, fish);
    this.drawReeds(ctx, t);
    for (const player of state.players) this.drawScore(ctx, player, state.zones);
    this.drawParticles(ctx, state.particles);
    ctx.restore();

    if (state.phase === 'FINISHED') {
      ctx.fillStyle = 'rgba(6,14,4,0.42)';
      ctx.fillRect(0, 0, width, height);
    }
  }

  /* ---------- Latar rumput (digambar sekali, lalu disalin tiap frame) ---------- */

  private drawGrass(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const key = `${Math.round(w)}x${Math.round(h)}@${dpr}`;
    if (!this.grass || this.grassKey !== key) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const g = canvas.getContext('2d');
      if (g) {
        g.scale(dpr, dpr);
        this.paintGrass(g, w, h);
      }
      this.grass = canvas;
      this.grassKey = key;
    }
    ctx.drawImage(this.grass, 0, 0, w, h);
  }

  private paintGrass(g: CanvasRenderingContext2D, w: number, h: number): void {
    const base = g.createLinearGradient(0, 0, w, h);
    base.addColorStop(0, '#5a9c35');
    base.addColorStop(0.5, '#4d8c2c');
    base.addColorStop(1, '#448026');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    // Bercak terang dan gelap yang halus.
    for (let i = 0; i < 70; i += 1) {
      const x = rnd(i * 3.1) * w;
      const y = rnd(i * 5.7) * h;
      const r = 40 + rnd(i * 7.3) * 110;
      const light = rnd(i * 2.2) > 0.5;
      const patch = g.createRadialGradient(x, y, 0, x, y, r);
      patch.addColorStop(0, light ? 'rgba(130,190,70,0.20)' : 'rgba(20,60,10,0.22)');
      patch.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = patch;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Helai rumput.
    g.lineCap = 'round';
    const blades = Math.round((w * h) / 90);
    for (let i = 0; i < blades; i += 1) {
      const x = rnd(i * 1.7) * w;
      const y = rnd(i * 9.1 + 3) * h;
      const len = 5 + rnd(i * 4.3) * 9;
      const lean = (rnd(i * 6.1) - 0.5) * 6;
      const tone = rnd(i * 8.9);
      g.strokeStyle = tone < 0.35 ? 'rgba(25,70,15,0.55)' : tone < 0.75 ? 'rgba(88,150,45,0.5)' : 'rgba(150,205,90,0.45)';
      g.lineWidth = 1 + rnd(i * 2.9) * 0.9;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + lean * 0.4, y - len * 0.6, x + lean, y - len);
      g.stroke();
    }

    // Bunga kecil dan semanggi.
    for (let i = 0; i < 46; i += 1) {
      const x = rnd(i * 12.3 + 1) * w;
      const y = rnd(i * 4.1 + 8) * h;
      g.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.85)' : i % 3 === 1 ? 'rgba(253,224,71,0.85)' : 'rgba(244,114,182,0.7)';
      g.beginPath();
      g.arc(x, y, 1.6 + rnd(i) * 1.2, 0, TAU);
      g.fill();
    }

    // Bayangan pepohonan di sudut dan vinyet.
    for (const [px, py, pr] of [[0.02, 0.05, 0.28], [0.98, 0.95, 0.3], [0.97, 0.02, 0.2], [0.04, 0.97, 0.22]]) {
      const x = px * w;
      const y = py * h;
      const r = pr * Math.max(w, h);
      const shade = g.createRadialGradient(x, y, 0, x, y, r);
      shade.addColorStop(0, 'rgba(8,30,6,0.5)');
      shade.addColorStop(1, 'rgba(8,30,6,0)');
      g.fillStyle = shade;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const vignette = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,18,0,0.35)');
    g.fillStyle = vignette;
    g.fillRect(0, 0, w, h);
  }

  /* ---------- Kolam ---------- */

  private drawBank(ctx: CanvasRenderingContext2D): void {
    const R = ARENA_RADIUS;
    // Bayangan tepi.
    ctx.fillStyle = 'rgba(10,30,5,0.35)';
    ctx.beginPath();
    ctx.arc(0, 8, R + 26, 0, TAU);
    ctx.fill();
    // Tanah becek di sekeliling kolam.
    const mud = ctx.createRadialGradient(0, 0, R - 4, 0, 0, R + 28);
    mud.addColorStop(0, '#4a3822');
    mud.addColorStop(0.45, '#6f5636');
    mud.addColorStop(1, 'rgba(95,120,55,0)');
    ctx.fillStyle = mud;
    ctx.beginPath();
    ctx.arc(0, 0, R + 28, 0, TAU);
    ctx.fill();
    // Batu tepian berbagai ukuran.
    for (let i = 0; i < 70; i += 1) {
      const a = (i / 70) * TAU + rnd(i) * 0.05;
      const dist = R + 3 + rnd(i * 3) * 9;
      const rx = 7 + rnd(i * 5) * 8;
      const ry = rx * (0.65 + rnd(i * 7) * 0.2);
      const x = Math.cos(a) * dist;
      const y = Math.sin(a) * dist;
      const tone = 105 + Math.round(rnd(i * 11) * 70);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(1.5, 2.5, rx, ry, 0, 0, TAU);
      ctx.fill();
      const stone = ctx.createRadialGradient(-rx * 0.3, -ry * 0.4, 1, 0, 0, rx);
      stone.addColorStop(0, `rgb(${tone + 40},${tone + 36},${tone + 28})`);
      stone.addColorStop(1, `rgb(${tone - 40},${tone - 42},${tone - 48})`);
      ctx.fillStyle = stone;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawPondFloor(ctx: CanvasRenderingContext2D): void {
    const R = ARENA_RADIUS;
    // Dasar kolam: dangkal di tepi (pasir kehijauan), dalam di tengah.
    const floor = ctx.createRadialGradient(0, 0, 10, 0, 0, R);
    floor.addColorStop(0, '#1d5f6e');
    floor.addColorStop(0.6, '#2b7f82');
    floor.addColorStop(0.92, '#58a891');
    floor.addColorStop(1, '#8cbf93');
    ctx.fillStyle = floor;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.clip();
    // Kerikil dan batu di dasar.
    for (let i = 0; i < 60; i += 1) {
      const a = rnd(i * 2.3) * TAU;
      const d = Math.sqrt(rnd(i * 4.7)) * (R - 10);
      const s = 5 + rnd(i * 8.1) * 12;
      ctx.fillStyle = rnd(i * 3.3) > 0.5 ? 'rgba(20,60,60,0.35)' : 'rgba(170,200,170,0.22)';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d, s, s * 0.65, a, 0, TAU);
      ctx.fill();
    }
    // Lumut.
    for (let i = 0; i < 14; i += 1) {
      const a = rnd(i * 9.7) * TAU;
      const d = rnd(i * 6.1) * (R - 30);
      const m = ctx.createRadialGradient(Math.cos(a) * d, Math.sin(a) * d, 0, Math.cos(a) * d, Math.sin(a) * d, 34);
      m.addColorStop(0, 'rgba(40,110,50,0.35)');
      m.addColorStop(1, 'rgba(40,110,50,0)');
      ctx.fillStyle = m;
      ctx.fillRect(Math.cos(a) * d - 34, Math.sin(a) * d - 34, 68, 68);
    }
    ctx.restore();
  }

  /** Permukaan air: warna tipis di atas dasar, kilau cahaya (caustic) dan pantulan langit. */
  private readonly waterTintLayer = new LayerCache();

  /** Warna tipis permukaan air + pantulan langit: statis, jadi digambar sekali (sudah terpotong lingkaran kolam). */
  private paintWaterTint(g: CanvasRenderingContext2D): void {
    const R = ARENA_RADIUS;
    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    g.clip();
    const tint = g.createRadialGradient(-50, -70, 10, 0, 0, R);
    tint.addColorStop(0, 'rgba(120,210,235,0.38)');
    tint.addColorStop(0.7, 'rgba(40,140,175,0.30)');
    tint.addColorStop(1, 'rgba(25,100,140,0.42)');
    g.fillStyle = tint;
    g.fillRect(-R, -R, R * 2, R * 2);
    const sky = g.createLinearGradient(-R, -R, R * 0.4, R * 0.4);
    sky.addColorStop(0, 'rgba(255,255,255,0.18)');
    sky.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.fillStyle = sky;
    g.fillRect(-R, -R, R * 2, R * 2);
  }

  private drawWater(ctx: CanvasRenderingContext2D, time: number): void {
    const R = ARENA_RADIUS;
    if (!this.waterTintLayer.drawRegion(ctx, -R, -R, R * 2, R * 2, 'tint', (g) => this.paintWaterTint(g))) {
      ctx.save();
      this.paintWaterTint(ctx);
      ctx.restore();
    }

    // Jaring cahaya di dasar kolam: dua lapis garis sinus yang bergerak. Dipotong ke lingkaran kolam
    // secara matematis (titik di luar lingkaran dilewati), tanpa clip() yang mahal di tiap frame.
    const limit = (R - 5) * (R - 5);
    ctx.save();
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (let layer = 0; layer < 2; layer += 1) {
      ctx.strokeStyle = layer === 0 ? 'rgba(210,250,255,0.20)' : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      for (let row = -9; row <= 9; row += 1) {
        let pen = false;
        for (let x = -R; x <= R; x += 10) {
          const y = row * 30 + Math.sin(x * 0.03 + time * (0.8 + layer * 0.5) + row * 1.3) * 9 + Math.cos(x * 0.05 - time * 0.6 + layer) * 5;
          if (x * x + y * y > limit) {
            pen = false;
            continue;
          }
          if (pen) ctx.lineTo(x, y);
          else {
            ctx.moveTo(x, y);
            pen = true;
          }
        }
      }
      ctx.stroke();
    }

    // Kilau pantulan.
    for (let i = 0; i < 18; i += 1) {
      const x = (rnd(i * 5.5) - 0.5) * R * 1.8;
      const y = (rnd(i * 2.5) - 0.5) * R * 1.8;
      const twinkle = 0.5 + 0.5 * Math.sin(time * 2 + i * 1.7);
      ctx.fillStyle = `rgba(255,255,255,${0.25 * twinkle})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 7 + twinkle * 5, 1.8, 0.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(235,250,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, R - 1, 0, TAU);
    ctx.stroke();
  }

  private drawLilies(ctx: CanvasRenderingContext2D, time: number): void {
    const pads: Array<[number, number, number]> = [[-150, -60, 15], [-168, -30, 10], [140, 40, 14], [158, 70, 9], [20, 182, 12], [-60, -190, 11]];
    pads.forEach(([x, y, r], i) => {
      const bob = Math.sin(time * 1.2 + i) * 1.2;
      ctx.save();
      ctx.translate(x, y + bob);
      ctx.rotate(i);
      ctx.fillStyle = 'rgba(0,30,40,0.25)';
      ctx.beginPath();
      ctx.ellipse(2, 3, r, r * 0.9, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = i % 2 ? '#3f8f3a' : '#4aa043';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, 0.35, TAU - 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,70,20,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (i % 3 === 0) {
        ctx.fillStyle = '#fbcfe8';
        for (let p = 0; p < 6; p += 1) {
          ctx.save();
          ctx.rotate((p / 6) * TAU);
          ctx.beginPath();
          ctx.ellipse(0, -r * 0.35, r * 0.2, r * 0.38, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.18, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  private drawReeds(ctx: CanvasRenderingContext2D, time: number): void {
    // Alang-alang di tepian yang tidak tertutup kandang.
    for (const deg of [10, 82, 100, 178, 192, 262, 278, 350]) {
      const a = (deg * Math.PI) / 180;
      for (let k = 0; k < 5; k += 1) {
        const dist = ARENA_RADIUS + 6 + rnd(deg + k) * 12;
        const bx = Math.cos(a + (k - 2) * 0.025) * dist;
        const by = Math.sin(a + (k - 2) * 0.025) * dist;
        const sway = Math.sin(time * 1.3 + deg + k) * 3;
        const h = 28 + rnd(deg * 3 + k) * 20;
        ctx.strokeStyle = k % 2 ? '#3d7a2a' : '#2f6a22';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + sway * 0.4, by - h * 0.55, bx + sway + (k - 2) * 2, by - h);
        ctx.stroke();
        if (k === 2) {
          ctx.fillStyle = '#6b3f1d';
          ctx.beginPath();
          ctx.ellipse(bx + sway + (k - 2) * 2, by - h - 2, 2.6, 7, 0, 0, TAU);
          ctx.fill();
        }
      }
    }
  }

  /* ---------- Kandang dari papan kayu ---------- */

  private drawPen(ctx: CanvasRenderingContext2D, zone: Zone, owner: Player, time: number): void {
    const { x, y, half } = zone;
    const size = half * 2;
    const left = x - half;
    const top = y - half;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(left + 5, top + 9, size, size);

    // Papan lantai.
    const planks = 6;
    const ph = size / planks;
    for (let i = 0; i < planks; i += 1) {
      const seed = zone.playerId.charCodeAt(7) * 10 + i;
      const tone = rnd(seed) * 0.5;
      const py = top + i * ph;
      ctx.fillStyle = mix([150, 104, 60], [188, 138, 84], tone);
      ctx.fillRect(left, py, size, ph - 1.5);
      // Serat kayu.
      ctx.strokeStyle = 'rgba(70,42,18,0.28)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 4; g += 1) {
        const gy = py + 4 + g * ((ph - 8) / 3) + rnd(seed * 3 + g) * 2;
        ctx.beginPath();
        ctx.moveTo(left + 2, gy);
        ctx.bezierCurveTo(left + size * 0.3, gy + rnd(seed + g) * 3 - 1.5, left + size * 0.7, gy - rnd(seed * 2 + g) * 3, left + size - 2, gy + 1);
        ctx.stroke();
      }
      // Paku.
      ctx.fillStyle = 'rgba(40,25,12,0.7)';
      for (const nx of [left + 6, left + size - 6]) {
        ctx.beginPath();
        ctx.arc(nx, py + ph / 2, 1.6, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(30,18,8,0.55)';
      ctx.fillRect(left, py + ph - 1.5, size, 1.5);
    }
    // Basah di lantai (bekas ikan menggelepar).
    ctx.fillStyle = 'rgba(40,25,10,0.22)';
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.ellipse(x + (rnd(i + owner.score) - 0.5) * half, y + (rnd(i * 3) - 0.5) * half, 16, 10, i, 0, TAU);
      ctx.fill();
    }
    // Warna pemain di lantai (cat tipis).
    ctx.fillStyle = `${owner.color}26`;
    ctx.fillRect(left, top, size, size);

    // Pagar: dua papan tebal per sisi + tiang sudut.
    const rail = 8;
    ctx.fillStyle = '#6a4423';
    ctx.strokeStyle = '#2f1c0a';
    ctx.lineWidth = 1.5;
    for (const r of [
      [left - 4, top - 6, size + 8, rail],
      [left - 4, top + size - 2, size + 8, rail],
      [left - 7, top - 4, rail, size + 8],
      [left + size - 1, top - 4, rail, size + 8],
    ] as number[][]) {
      ctx.fillRect(r[0], r[1], r[2], r[3]);
      ctx.strokeRect(r[0], r[1], r[2], r[3]);
    }
    // Garis cat warna pemain di papan atas pagar.
    ctx.fillStyle = owner.color;
    ctx.fillRect(left - 2, top - 3, size + 4, 3);
    ctx.fillRect(left - 2, top + size + 1, size + 4, 3);
    // Tiang sudut.
    for (const [px, py] of [[left, top], [left + size, top], [left, top + size], [left + size, top + size]]) {
      ctx.fillStyle = '#4a2f15';
      ctx.beginPath();
      ctx.arc(px, py, 7.5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#2a1708';
      ctx.stroke();
      ctx.fillStyle = '#8a6137';
      ctx.beginPath();
      ctx.arc(px - 1.5, py - 1.5, 3.2, 0, TAU);
      ctx.fill();
    }
    // Bendera kain berkibar di tiang luar atas.
    const fx = x < 0 ? left : left + size;
    const fy = y < 0 ? top : top + size;
    const dirOut = x < 0 ? -1 : 1;
    ctx.strokeStyle = '#3b2610';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 26);
    ctx.stroke();
    ctx.fillStyle = owner.color;
    ctx.beginPath();
    ctx.moveTo(fx, fy - 26);
    for (let i = 0; i <= 6; i += 1) {
      ctx.lineTo(fx + dirOut * i * 3.6, fy - 26 + Math.sin(time * 5 + i * 0.9) * 2 + i * 0.4);
    }
    for (let i = 6; i >= 0; i -= 1) {
      ctx.lineTo(fx + dirOut * i * 3.6, fy - 15 + Math.sin(time * 5 + i * 0.9) * 2 + i * 0.4);
    }
    ctx.closePath();
    ctx.fill();
  }

  /* ---------- Ikan ---------- */

  /**
   * Ikan mas realistis: tulang punggung 12 ruas yang melenggok, badan berlapis (punggung gelap,
   * perut terang, bercak), sirip dada, ekor lebar tembus pandang. Saat di darat badan melengkung
   * kejang-kejang, melompat, dan terbalik memperlihatkan perut.
   */
  private drawFish(ctx: CanvasRenderingContext2D, fish: Fish): void {
    const flopping = fish.status === 'deposited';
    const carried = fish.status === 'carried';
    const underwater = fish.status === 'free';
    const palette = FISH_PALETTES[fish.id % FISH_PALETTES.length];
    const L = FISH_RADIUS * 3.7;
    const W = FISH_RADIUS * 0.62;
    const speed = Math.hypot(fish.vx, fish.vy);

    const flap = fish.flap;
    let bendAmp: number;
    let bendSpeed: number;
    let angle = fish.angle;
    let hop = 0;
    let flip = 1;
    if (flopping) {
      // Klepek-klepek: kepakan cepat, rotasi/getar tak beraturan, lompatan kecil di lantai kandang.
      const burst = Math.max(0, Math.sin(flap * 0.85 + fish.id * 1.9));
      const jitter = Math.sin(flap * 2.6 + fish.id * 0.7) * 0.35 + Math.sin(flap * 4.1 + fish.id * 1.3) * 0.18;
      bendAmp = 0.95 + burst * 1.1;
      bendSpeed = 2.4 + burst * 1.1;
      angle += Math.sin(flap * 0.9 + fish.id) * 1.8 + jitter + Math.sin(flap * 2.9 + fish.id * 0.4) * 0.35;
      hop = burst * burst * 10 + Math.max(0, Math.sin(flap * 1.7 + fish.id)) * 2.5;
      flip = Math.cos(flap * 1.15 + fish.id * 2.1 + Math.sin(flap * 0.6 + fish.id) * 0.6) > 0 ? 1 : -1;
    } else if (carried) {
      bendAmp = 0.8;
      bendSpeed = 1.6;
      hop = 4;
    } else {
      bendAmp = 0.22 + Math.min(0.4, speed / 300);
      bendSpeed = 0.55 + speed / 220;
    }

    const lift = Math.max(0, hop);
    ctx.save();
    ctx.translate(fish.x, fish.y);

    // Bayangan di dasar kolam / tanah.
    ctx.fillStyle = flopping || carried ? 'rgba(30,18,6,0.3)' : 'rgba(0,25,45,0.28)';
    ctx.beginPath();
    ctx.ellipse(1.5 + lift * 0.3, (underwater ? 5 : 3) + lift * 0.8, L * 0.45, W * 0.55, angle, 0, TAU);
    ctx.fill();

    ctx.translate(0, -lift);
    ctx.rotate(angle);
    ctx.scale(1, flip);
    ctx.globalAlpha = underwater ? 0.9 : 1;

    // Badan: sprite yang sudah dibuat sebelumnya (frame kibasan terdekat), bukan ~100 operasi gambar per ikan.
    const tier = flopping ? FLOP_TIERS.findIndex((t) => bendAmp <= t) : carried ? 0 : SWIM_TIERS.findIndex((t) => bendAmp <= t);
    const phase = (((flap * bendSpeed) % TAU) + TAU) % TAU;
    const frame = Math.floor((phase / TAU) * FISH_FRAMES) % FISH_FRAMES;
    const sprite = this.fishSprite(ctx, fish.id % FISH_PALETTES.length, flopping ? 'flop' : carried ? 'carry' : 'swim', Math.max(0, tier), frame);
    if (sprite) {
      ctx.drawImage(sprite.canvas, sprite.x, sprite.y, sprite.w, sprite.h);
    } else {
      this.paintFishBody(ctx, palette, bendAmp, flap * bendSpeed, flopping);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private fishSprites = new Map<string, { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number }>();
  private fishSpriteDensity = 0;

  /** Sprite badan ikan untuk (palet, jenis gerak, tingkat lengkungan, frame). Dibuat lazy lalu dipakai ulang. */
  private fishSprite(
    ctx: CanvasRenderingContext2D,
    paletteIndex: number,
    kind: 'swim' | 'carry' | 'flop',
    tier: number,
    frame: number,
  ): { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number } | null {
    if (typeof document === 'undefined') return null;
    // Kerapatan sprite mengikuti skala dunia x dpr saat ini, dibulatkan agar tidak berganti terus.
    const density = Math.min(3, Math.max(1, Math.ceil((ctx.getTransform().a || 1) * 2) / 2));
    if (density !== this.fishSpriteDensity) {
      this.fishSprites.clear();
      this.fishSpriteDensity = density;
    }
    const key = `${paletteIndex}|${kind}|${tier}|${frame}`;
    const cached = this.fishSprites.get(key);
    if (cached) return cached;

    const L = FISH_RADIUS * 3.7;
    const W = FISH_RADIUS * 0.62;
    const amp = kind === 'flop' ? FLOP_AMPS[tier] : kind === 'carry' ? 0.8 : SWIM_AMPS[tier];
    const halfH = kind === 'flop' ? W * 7 : W * 3.8;
    const x = -L * 1.02;
    const w = L * 1.58;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * density);
    canvas.height = Math.ceil(halfH * 2 * density);
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.scale(density, density);
    g.translate(-x, halfH);
    const phase = ((frame + 0.5) / FISH_FRAMES) * TAU;
    this.paintFishBody(g, FISH_PALETTES[paletteIndex], amp, phase, kind === 'flop');
    const entry = { canvas, x, y: -halfH, w, h: halfH * 2 };
    this.fishSprites.set(key, entry);
    return entry;
  }

  /**
   * Menggambar badan ikan (tanpa bayangan) pada posisi (0,0) menghadap +x. Dipakai untuk membuat
   * sprite animasi sekali saja; per frame ikan hanya disalin dengan drawImage.
   */
  private paintFishBody(
    ctx: CanvasRenderingContext2D,
    palette: (typeof FISH_PALETTES)[number],
    bendAmp: number,
    phase: number,
    flopping: boolean,
  ): void {
    const L = FISH_RADIUS * 3.7;
    const W = FISH_RADIUS * 0.62;
    // Tulang punggung.
    const N = 12;
    const spine: Array<{ x: number; y: number; w: number }> = [];
    for (let i = 0; i <= N; i += 1) {
      const t = i / N;
      const profile = Math.min(1, 0.45 + t * 5) * Math.sin(Math.PI * Math.min(0.98, 0.04 + t * 0.9)) ** 0.6 * (1 - t * 0.5);
      const bend = Math.sin(phase - t * 3.4) * bendAmp * (0.1 + t * t * 1.5) * W;
      spine.push({ x: (0.5 - t) * L, y: bend, w: Math.max(0.6, profile * W) });
    }
    const tail = spine[N];
    const prev = spine[N - 2];
    const tailAngle = Math.atan2(tail.y - prev.y, tail.x - prev.x);

    // Ekor lebar tembus pandang dengan jari-jari sirip.
    ctx.save();
    ctx.translate(tail.x, tail.y);
    ctx.rotate(tailAngle - Math.PI + Math.PI);
    const spreadT = W * 2.0;
    const fan = ctx.createLinearGradient(0, 0, -L * 0.42, 0);
    fan.addColorStop(0, 'rgba(234,88,12,0.9)');
    fan.addColorStop(1, 'rgba(253,186,116,0.35)');
    ctx.fillStyle = fan;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-L * 0.1, -spreadT * 0.5, -L * 0.34, -spreadT * 1.05, -L * 0.46, -spreadT * 0.95);
    ctx.quadraticCurveTo(-L * 0.36, 0, -L * 0.46, spreadT * 0.95);
    ctx.bezierCurveTo(-L * 0.34, spreadT * 1.05, -L * 0.1, spreadT * 0.5, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(154,52,18,0.45)';
    ctx.lineWidth = 0.8;
    for (let r = -3; r <= 3; r += 1) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-L * 0.42, r * spreadT * 0.3);
      ctx.stroke();
    }
    ctx.restore();

    // Sirip punggung.
    ctx.fillStyle = 'rgba(194,65,12,0.8)';
    ctx.beginPath();
    ctx.moveTo(spine[3].x, spine[3].y - spine[3].w * 0.8);
    for (let i = 4; i <= 8; i += 1) {
      ctx.lineTo(spine[i].x, spine[i].y - spine[i].w - W * 0.55 * Math.sin(((i - 3) / 5) * Math.PI));
    }
    ctx.lineTo(spine[8].x, spine[8].y - spine[8].w * 0.8);
    ctx.closePath();
    ctx.fill();

    // Sirip dada (mengepak).
    const paddle = Math.sin(phase * (flopping ? 2.2 : 1.7)) * 0.5;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(spine[3].x, spine[3].y + side * spine[3].w * 0.85);
      ctx.rotate(side * (0.6 + paddle * side));
      ctx.fillStyle = 'rgba(253,186,116,0.8)';
      ctx.strokeStyle = 'rgba(154,52,18,0.4)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.ellipse(-W * 0.55, 0, W * 0.85, W * 0.3, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Badan.
    ctx.beginPath();
    for (let i = 0; i <= N; i += 1) {
      const s = spine[i];
      if (i === 0) ctx.moveTo(s.x, s.y - s.w);
      else ctx.lineTo(s.x, s.y - s.w);
    }
    for (let i = N; i >= 0; i -= 1) {
      const s = spine[i];
      ctx.lineTo(s.x, s.y + s.w);
    }
    ctx.closePath();
    const body = ctx.createLinearGradient(0, -W, 0, W);
    body.addColorStop(0, palette.top);
    body.addColorStop(0.5, palette.mid);
    body.addColorStop(1, palette.belly);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Bercak kulit.
    ctx.fillStyle = palette.patch;
    const patches = [[0.22, 0.5], [0.5, 0.65], [0.72, 0.4]];
    patches.forEach(([pt, size], i) => {
      const s = spine[Math.round(pt * N)];
      ctx.globalAlpha = i === 1 ? 0.85 : 0.7;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y - W * 0.12, L * 0.09 * (size + 0.3), W * (0.45 + size * 0.25), 0.2, 0, TAU);
      ctx.fill();
    });
    ctx.fillStyle = palette.patch2;
    ctx.globalAlpha = 0.7;
    const sp = spine[Math.round(0.38 * N)];
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y + W * 0.1, L * 0.06, W * 0.32, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Sisik.
    ctx.strokeStyle = 'rgba(120,45,10,0.28)';
    ctx.lineWidth = 0.7;
    for (let i = 2; i < 9; i += 1) {
      const s = spine[i];
      for (let r = -1; r <= 1; r += 1) {
        ctx.beginPath();
        ctx.arc(s.x - 2, s.y + r * W * 0.5, W * 0.4, -1.1, 1.1);
        ctx.stroke();
      }
    }
    // Kilau punggung.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 1; i <= 8; i += 1) {
      const s = spine[i];
      if (i === 1) ctx.moveTo(s.x, s.y - s.w * 0.55);
      else ctx.lineTo(s.x, s.y - s.w * 0.55);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(110,40,8,0.55)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Kepala: insang dan mata.
    const head = spine[1];
    ctx.strokeStyle = 'rgba(120,45,10,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(spine[3].x + W * 0.2, spine[3].y, W * 0.85, 2.1, 4.2);
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(head.x, head.y - head.w * 0.35, W * 0.26, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#0b0f19';
    ctx.beginPath();
    ctx.arc(head.x + 0.5, head.y - head.w * 0.35, W * 0.16, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(head.x + 0.2, head.y - head.w * 0.35 - 0.8, W * 0.07, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }


  /* ---------- Karakter pemain (stickman dari minigame lain) ---------- */

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    player: Player,
    state: GameState,
    time: number,
    reducedMotion: boolean,
  ): void {
    const r = PLAYER_RADIUS * 1.05;
    const speed = Math.hypot(player.vx, player.vy);
    // 0 = diam (sikap siap), 1 = berjalan penuh; di antaranya transisi halus.
    const motion = Math.min(1, Math.max(0, (speed - 6) / 78));
    const stride = Math.sin(player.walkPhase);

    ctx.save();
    ctx.fillStyle = player.inWater ? 'rgba(0,30,50,0.24)' : 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.arc(player.x + r * 0.14, player.y + r * 0.22, r, 0, TAU);
    ctx.fill();

    if (state.phase === 'FINISHED' && state.result?.winnerId === player.id) {
      const pulse = 0.65 + Math.sin(time * 5.5) * 0.35;
      ctx.strokeStyle = `rgba(253,224,71,${pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, player.y, r * 1.9, 0, TAU);
      ctx.stroke();
    }

    ctx.translate(player.x, player.y);
    ctx.rotate(player.facing);
    // Napas sangat halus saat diam, seperti stickman di minigame lain.
    const breath = reducedMotion
      ? 1
      : 1 + Math.sin(time * 2.2 + player.x + player.y) * 0.018 * (1 - motion);
    ctx.scale(breath, breath);
    drawStickman(ctx, player, r, stride, 0, motion);
    ctx.restore();
  }

  /* ---------- Skor: papan nama kayu ---------- */

  private drawScore(ctx: CanvasRenderingContext2D, player: Player, zones: Zone[]): void {
    const zone = zones.find((z) => z.playerId === player.id);
    if (!zone) return;
    const px = zone.x;
    const py = zone.y + (zone.y < 0 ? -zone.half - 24 : zone.half + 24);
    const w = 70;
    const h = 28;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.roundRect(px - w / 2 + 2, py - h / 2 + 4, w, h, 6);
    ctx.fill();
    const wood = ctx.createLinearGradient(0, py - h / 2, 0, py + h / 2);
    wood.addColorStop(0, '#9a6a38');
    wood.addColorStop(1, '#6a4524');
    ctx.fillStyle = wood;
    ctx.strokeStyle = '#2f1c0a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px - w / 2, py - h / 2, w, h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = player.color;
    ctx.fillRect(px - w / 2 + 3, py - h / 2 + 3, 5, h - 6);
    ctx.fillStyle = '#fff8e7';
    ctx.font = '800 16px "Bricolage Grotesque", "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${player.shortName}  ${player.score}`, px + 3, py + 1);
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


