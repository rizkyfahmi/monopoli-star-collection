import type { GameState, Particle, Player, Swimmer, WakeBit, Zone } from './types';
import { ARENA_RADIUS, FISH_RADIUS, IDLE_RIPPLE_COUNT, IDLE_RIPPLE_PERIOD, PLAYER_RADIUS, WORLD_H, WORLD_W } from './config';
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

/** Angka acak yang tetap untuk seed yang sama, supaya tekstur tidak berkedip. */
const rnd = (seed: number): number => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const mix = (a: number[], b: number[], t: number): string =>
  `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;

/** Menggambar Fish Frenzy ke canvas 2D. Tidak mengubah state permainan. */
export class FishRenderer {
  private grass: HTMLCanvasElement | null = null;
  private grassKey = '';

  draw(ctx: CanvasRenderingContext2D, state: GameState, options: FrameOptions): void {
    const { width, height, insets, time, reducedMotion } = options;
    this.drawGrass(ctx, width, height);

    const availW = Math.max(120, width - insets.left - insets.right);
    const availH = Math.max(120, height - insets.top - insets.bottom);
    const scale = Math.min(availW / WORLD_W, availH / WORLD_H);
    const cx = insets.left + availW / 2;
    const cy = insets.top + availH / 2;
    const t = reducedMotion ? 0 : time;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    this.drawBank(ctx);
    this.drawPondFloor(ctx);
    this.drawWater(ctx, t);
    this.drawLilies(ctx, t);
    this.drawWake(ctx, state.wake);
    for (const player of state.players) this.drawIdleRipples(ctx, player, PLAYER_RADIUS);
    for (const fish of state.fish) this.drawIdleRipples(ctx, fish, FISH_RADIUS);
    for (const zone of state.zones) {
      const owner = state.players.find((p) => p.id === zone.playerId);
      if (owner) this.drawPen(ctx, zone, owner, t);
    }
    for (const fish of state.fish) if (fish.status === 'deposited') this.drawSwimmer(ctx, fish, FISH_RADIUS, t);
    for (const fish of state.fish) if (fish.status === 'free') this.drawSwimmer(ctx, fish, FISH_RADIUS, t);
    for (const player of state.players) this.drawSwimmer(ctx, player, PLAYER_RADIUS, t);
    for (const fish of state.fish) if (fish.status === 'carried') this.drawSwimmer(ctx, fish, FISH_RADIUS, t);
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
  private drawWater(ctx: CanvasRenderingContext2D, time: number): void {
    const R = ARENA_RADIUS;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.clip();

    const tint = ctx.createRadialGradient(-50, -70, 10, 0, 0, R);
    tint.addColorStop(0, 'rgba(120,210,235,0.38)');
    tint.addColorStop(0.7, 'rgba(40,140,175,0.30)');
    tint.addColorStop(1, 'rgba(25,100,140,0.42)');
    ctx.fillStyle = tint;
    ctx.fillRect(-R, -R, R * 2, R * 2);

    // Jaring cahaya di dasar kolam: dua lapis garis sinus yang bergerak.
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (let layer = 0; layer < 2; layer += 1) {
      ctx.strokeStyle = layer === 0 ? 'rgba(210,250,255,0.20)' : 'rgba(255,255,255,0.12)';
      for (let row = -9; row <= 9; row += 1) {
        ctx.beginPath();
        for (let x = -R; x <= R; x += 14) {
          const y = row * 30 + Math.sin(x * 0.03 + time * (0.8 + layer * 0.5) + row * 1.3) * 9 + Math.cos(x * 0.05 - time * 0.6 + layer) * 5;
          if (x === -R) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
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

    // Pantulan langit di sisi atas kiri + tepi air lebih terang (dangkal).
    const sky = ctx.createLinearGradient(-R, -R, R * 0.4, R * 0.4);
    sky.addColorStop(0, 'rgba(255,255,255,0.18)');
    sky.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = sky;
    ctx.fillRect(-R, -R, R * 2, R * 2);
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

  /* ---------- Efek air: jejak saat bergerak dan gelombang saat diam ---------- */

  /**
   * Jejak saat bergerak. Semua elemen sudah dibuat engine dengan arah KEBALIKAN gerak perenang
   * (bergerak ke kanan -> riak & percikan ke kiri, diagonal -> arah berlawanan), jadi di sini
   * cukup digambar apa adanya: riak berbentuk busur yang membuka ke belakang dan percikan kecil.
   */
  private drawWake(ctx: CanvasRenderingContext2D, wake: WakeBit[]): void {
    ctx.lineCap = 'round';
    for (const bit of wake) {
      const k = bit.age / bit.life;
      if (bit.kind === 'ring') {
        const radius = bit.size * (1 + k * 1.9);
        ctx.strokeStyle = `rgba(240,252,255,${(1 - k) ** 1.3 * 0.62})`;
        ctx.lineWidth = 2.1 * (1 - k) + 0.6;
        ctx.beginPath();
        ctx.arc(bit.x, bit.y, radius, bit.angle - 1.5, bit.angle + 1.5);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(232,248,255,${(1 - k) * 0.9})`;
        ctx.beginPath();
        ctx.arc(bit.x, bit.y, bit.size * (1 - k * 0.4), 0, TAU);
        ctx.fill();
      }
    }
  }

  /**
   * Gelombang saat diam: lingkaran-lingkaran yang mengembang dari tubuh lalu memudar, bergiliran
   * dengan jarak fase tetap. Posisi tiap lingkaran dihitung dari jam diam `fx.idle`, jadi mulus,
   * berulang tanpa putus, dan tidak membuat objek baru tiap frame.
   */
  private drawIdleRipples(ctx: CanvasRenderingContext2D, body: Swimmer, r: number): void {
    const fx = body.fx;
    if (!body.inWater || fx.idleFade <= 0.01) return;
    for (let i = 0; i < IDLE_RIPPLE_COUNT; i += 1) {
      const t = fx.idle - (i * IDLE_RIPPLE_PERIOD) / IDLE_RIPPLE_COUNT;
      if (t < 0) continue;
      const phase = (t % IDLE_RIPPLE_PERIOD) / IDLE_RIPPLE_PERIOD;
      const spread = 1 - (1 - phase) * (1 - phase);
      const radius = r * (1.1 + 2.4 * spread);
      const alpha = (1 - phase) ** 1.6 * 0.62 * fx.idleFade;
      ctx.fillStyle = `rgba(190,235,250,${alpha * 0.14})`;
      ctx.strokeStyle = `rgba(245,253,255,${alpha})`;
      ctx.lineWidth = 2.3 * (1 - phase) + 0.6;
      ctx.beginPath();
      ctx.arc(body.x, body.y, radius, 0, TAU);
      ctx.fill();
      ctx.stroke();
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
  /* ---------- Perenang: pemain DAN ikan memakai sprite & efek air yang sama ---------- */

  private drawSwimmer(ctx: CanvasRenderingContext2D, body: Swimmer, radius: number, time: number): void {
    const r = radius * 1.05;
    const speed = Math.hypot(body.vx, body.vy);
    ctx.save();
    ctx.translate(body.x, body.y);
    if (!body.inWater) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 3, r * 1.1, r * 0.9, 0, 0, TAU);
      ctx.fill();
    } else {
      // Bayangan samar di dasar kolam.
      ctx.fillStyle = 'rgba(0,30,50,0.22)';
      ctx.beginPath();
      ctx.ellipse(3, r * 0.9, r * 1.15, r * 0.7, 0, 0, TAU);
      ctx.fill();
    }
    ctx.save();
    ctx.rotate(body.facing);
    drawStickman(ctx, body, r, Math.sin(body.walkPhase), 0, Math.min(1, speed / 60));
    ctx.restore();

    if (body.inWater) {
      // Badan terendam: air membiaskan warna di sekeliling tubuh (melingkar, tidak berat sebelah).
      const sub = ctx.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 1.75);
      sub.addColorStop(0, 'rgba(60,165,205,0.0)');
      sub.addColorStop(0.6, 'rgba(60,165,205,0.30)');
      sub.addColorStop(1, 'rgba(25,110,150,0.0)');
      ctx.fillStyle = sub;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.75, 0, TAU);
      ctx.fill();

      // Garis air melingkar di pinggang; ombaknya makin kuat saat melaju.
      const amp = 0.6 + Math.min(2.2, speed / 60);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const steps = 22;
      for (let i = 0; i <= steps; i += 1) {
        const a = (i / steps) * TAU;
        const rr = r * 1.45 + Math.sin(time * 7 + i * 1.9 + body.walkPhase) * amp;
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Menerobos air: air terdorong membentuk busur di DEPAN arah gerak.
      if (speed > 24) {
        const dir = Math.atan2(body.vy, body.vx);
        const strength = Math.min(1, speed / 130);
        ctx.strokeStyle = `rgba(255,255,255,${0.75 * strength})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.58, dir - 0.95, dir + 0.95);
        ctx.stroke();
        ctx.strokeStyle = `rgba(215,244,255,${0.4 * strength})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.95, dir - 0.7, dir + 0.7);
        ctx.stroke();
      }
    }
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


