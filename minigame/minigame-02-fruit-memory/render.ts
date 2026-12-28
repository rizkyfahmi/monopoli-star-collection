import crateUrl from './assets/crate.webp?inline';
import fruitsUrl from './assets/fruits.webp?inline';
import octopusUrl from './assets/octopus.webp?inline';
import seaUrl from './assets/sea.webp?inline';
import shipUrl from './assets/ship.webp?inline';
import { BOX_SIZE, DROP, REVEAL, SHIPS, WORLD, fruitTint } from './engine';
import type { MemoryArenaEngine } from './engine';
import type { FruitBox, FruitKind, Player, TeamId } from './types';

export interface ArenaRenderOptions {
  width: number;
  height: number;
  time: number;
  /** 0..1, posisi di antara dua langkah simulasi. */
  alpha: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
  reducedMotion: boolean;
}

const TAU = Math.PI * 2;
const load = (src: string): HTMLImageElement => {
  const image = new Image();
  image.src = src;
  return image;
};
const ART = { crate: load(crateUrl), fruits: load(fruitsUrl), octopus: load(octopusUrl), sea: load(seaUrl), ship: load(shipUrl) };
const ready = (image: HTMLImageElement): boolean => image.complete && image.naturalWidth > 0;
/** Urutan buah di atlas fruits.webp (256 px per sel). */
const ATLAS: readonly FruitKind[] = ['watermelon', 'orange', 'banana', 'kiwi', 'grape', 'mango', 'strawberry', 'pineapple', 'apple', 'cherry'];
const FONT = '800 1px "Bricolage Grotesque", system-ui, sans-serif';
const font = (px: number): string => FONT.replace('1px', `${Math.round(px)}px`);
const OCTO = { x: WORLD.width / 2, y: WORLD.height / 2 } as const;
const INK = '#24140b';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Acak deterministik untuk tekstur. */
const noise = (i: number): number => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

interface Sprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
}

/** Semua sprite digambar pada resolusi piksel perangkat (tanpa shadowBlur / filter). */
export class MemoryArenaRenderer {
  private sprites = new Map<string, Sprite>();
  private scale = 0;
  private sea: HTMLCanvasElement | null = null;
  private seaKey = '';
  /** Pemetaan dunia -> piksel canvas pada frame berjalan. */
  private unit = 1;
  private tint = 0;
  private angle = 0;
  private ox = 0;
  private oy = 0;

  draw(ctx: CanvasRenderingContext2D, engine: MemoryArenaEngine, o: ArenaRenderOptions): void {
    const state = engine.state;
    const dpr = ctx.getTransform().a || 1;
    this.unit = Math.floor(Math.min((o.width - o.left - o.right) / 25.6, o.height / 16.4) * dpr);
    this.ox = Math.round(((o.left + o.width - o.right) * dpr - this.unit * WORLD.width) / 2);
    this.oy = Math.round((o.height * dpr - this.unit * WORLD.height) / 2);
    if (this.unit !== this.scale) {
      this.scale = this.unit;
      this.sprites.clear();
    }
    this.tint = fruitTint(state.round);
    const time = o.reducedMotion ? 0 : o.time;
    const revealing = state.phase === 'REVEAL' || state.phase === 'FINISHED';
    const t = state.revealElapsed;

    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.drawSea(ctx, time);

    // Getaran kamera singkat saat kapal meledak terkena tentakel
    let shakeX = 0;
    let shakeY = 0;
    if (!o.reducedMotion && revealing) {
      for (const ship of state.ships) {
        if (ship.out || ship.sinkAt === null) continue;
        const bt = t - ship.sinkAt - 0.25;
        if (bt >= 0 && bt < 0.45) {
          const amp = (1 - bt / 0.45) * 0.26;
          shakeX += Math.sin(time * 79 + Number(ship.team.slice(-1))) * amp;
          shakeY += Math.cos(time * 91 + Number(ship.team.slice(-1))) * amp;
        }
      }
    }
    ctx.setTransform(
      this.unit,
      0,
      0,
      this.unit,
      this.ox + shakeX * this.unit,
      this.oy + shakeY * this.unit,
    );

    const activeBlasts: Array<{ cx: number; cy: number; bt: number; seed: number }> = [];

    for (const ship of state.ships) {
      if (ship.out) continue;
      const team = ship.team;
      const at = SHIPS[team];
      const seed = Number(team.slice(-1));
      const bt = revealing && ship.sinkAt !== null ? t - ship.sinkAt - 0.25 : -1;

      // Begitu tentakel menghantam (bt >= 0): kapal meledak berkeping-keping (bukan tenggelam utuh)
      if (bt >= 0) {
        activeBlasts.push({ cx: at.cx, cy: at.cy, bt, seed });
      }
      // Setelah kilatan awal ledakan (0.14 dtk), badan kapal utuh hancur total menjadi serpihan
      if (bt >= 0.14) continue;

      ctx.save();
      const sway = at.angle + Math.sin(time * 0.9 + seed * 1.7) * 0.01;
      const heave = Math.sin(time * 1.3 + seed) * 0.07;
      const impactJitterX = bt >= 0 ? Math.sin(bt * 140) * 0.18 : 0;
      const impactJitterY = bt >= 0 ? Math.cos(bt * 165) * 0.18 : 0;
      // Bayangan jatuh ke air (arah matahari tetap, tidak ikut berputar).
      ctx.save();
      ctx.translate(at.x + 0.35 + impactJitterX, at.y + 0.55 + heave + impactJitterY);
      ctx.rotate(sway);
      if (ready(ART.ship)) this.blit(ctx, this.shadow(), 2.9, 0);
      ctx.restore();
      ctx.translate(at.x + impactJitterX, at.y + heave + impactJitterY);
      ctx.rotate(sway);
      this.angle = sway;
      this.drawFoam(ctx, time, seed);
      // Gambar kapal: kolom box pertama (x=362 px) jatuh di u=1, sumbu tengah (y=512 px) di v=0.
      if (ready(ART.ship)) ctx.drawImage(ART.ship, -229 / 65.5, (-173 * 1.15) / 65.5, 920 / 65.5, (346 * 1.15) / 65.5);
      this.drawFlags(ctx, engine, team, time);
      this.drawDropZone(ctx, engine, team, time);
      this.drawDeckContents(ctx, engine, team, o, time);
      if (state.phase === 'REVEAL' && t >= REVEAL.breakAt) {
        const box = engine.droppedBox(team);
        if (box) this.drawBroken(ctx, box, box.x, box.y, t);
      }
      // Kilatan putih-oranye sesaat sebelum kapal pecah hancur
      if (bt >= 0) {
        ctx.fillStyle = `rgba(255, 245, 210, ${Math.min(0.85, (bt / 0.14) * 0.85)})`;
        ctx.beginPath();
        ctx.ellipse(2.9, 0, 5.2, 2.3, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      this.angle = 0;
    }

    this.drawMonster(ctx, engine, time);
    for (const blast of activeBlasts) {
      this.drawShipExplosion(ctx, blast.cx, blast.cy, blast.bt, blast.seed);
    }
    this.drawRequest(ctx, engine);
    ctx.restore();
  }

  private drawDeckContents(ctx: CanvasRenderingContext2D, engine: MemoryArenaEngine, team: TeamId, o: ArenaRenderOptions, time: number): void {
    const state = engine.state;
    const broken = state.phase === 'REVEAL' && state.revealElapsed >= REVEAL.breakAt;

    // Sorotan box yang akan terambil, sewarna pemainnya.
    if (state.phase === 'CHOOSE') {
      for (const p of state.players) {
        if (p.team !== team || p.carrying !== null) continue;
        const box = engine.pickTarget(p);
        if (!box) continue;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 0.12;
        ctx.strokeRect(box.x - 0.56, box.y - 0.56, 1.12, 1.12);
      }
    }
    // Box di dek, diurutkan dari atas ke bawah (urutan indeks sudah demikian per kolom).
    for (const box of state.boxes) {
      if (box.team !== team || box.carriedBy !== null) continue;
      if (box.dropped && broken) continue;
      let x = box.x;
      let y = box.y;
      if (box.glide < 1) {
        x = box.fromX + (box.x - box.fromX) * box.glide;
        y = box.fromY + (box.y - box.fromY) * box.glide - Math.sin(box.glide * Math.PI) * 0.7;
      }
      this.drawBox(ctx, box, x, y);
    }
    const sinking = (state.ships.find((s) => s.team === team)?.sinkAt ?? null) !== null;
    for (const p of state.players) {
      if (p.team !== team) continue;
      const x = sinking ? p.x : p.px + (p.x - p.px) * o.alpha;
      const y = sinking ? p.y : p.py + (p.y - p.py) * o.alpha;
      this.drawPlayer(ctx, p, x, y, time);
      if (p.carrying !== null) {
        const box = state.boxes[p.carrying];
        if (box) this.drawBox(ctx, box, x - Math.sin(this.angle) * 0.75, y - Math.cos(this.angle) * 0.75);
      }
    }
  }

  /* ---------- sprite ---------- */

  private sprite(key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): Sprite {
    let sprite = this.sprites.get(key);
    if (!sprite) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(w * this.scale * 1.5));
      canvas.height = Math.max(1, Math.ceil(h * this.scale * 1.5));
      const g = canvas.getContext('2d');
      if (g) {
        g.translate(canvas.width / 2, canvas.height / 2);
        g.scale(this.scale * 1.5, this.scale * 1.5);
        paint(g);
      }
      sprite = { canvas, w: canvas.width / (this.scale * 1.5), h: canvas.height / (this.scale * 1.5) };
      this.sprites.set(key, sprite);
    }
    return sprite;
  }

  private blit(ctx: CanvasRenderingContext2D, s: Sprite, x: number, y: number, size = 1, rotation = 0): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.drawImage(s.canvas, (-s.w * size) / 2, (-s.h * size) / 2, s.w * size, s.h * size);
    ctx.restore();
  }

  private text(g: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string): void {
    g.save();
    g.translate(x, y);
    g.scale(0.01, 0.01);
    g.font = font(size * 100);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = size * 18;
    g.strokeStyle = 'rgba(4,22,38,0.9)';
    g.strokeText(value, 0, 0);
    g.fillStyle = color;
    g.fillText(value, 0, 0);
    g.restore();
  }

  private drawSea(ctx: CanvasRenderingContext2D, time: number): void {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const key = `${w}x${h}-${ready(ART.sea)}`;
    if (key !== this.seaKey || !this.sea) {
      const canvas = this.sea ?? document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d');
      if (g) {
        const k = Math.max(w / (ART.sea.naturalWidth || 1), h / (ART.sea.naturalHeight || 1));
        g.fillStyle = '#1680b4';
        g.fillRect(0, 0, w, h);
        g.imageSmoothingQuality = 'high';
        if (ready(ART.sea)) g.drawImage(ART.sea, (w - ART.sea.naturalWidth * k) / 2, (h - ART.sea.naturalHeight * k) / 2, ART.sea.naturalWidth * k, ART.sea.naturalHeight * k);
      }
      this.sea = canvas;
      this.seaKey = key;
    }
    ctx.drawImage(this.sea, 0, 0);
    // Ombak berbuih yang bergerak: satu path.
    const k = h / 800;
    ctx.beginPath();
    for (let i = 0; i < 22; i += 1) {
      const x = ((noise(i + 7) * (w + 120 * k) + time * 16 * k) % (w + 120 * k)) - 60 * k;
      const y = noise(i + 31) * h + Math.sin(time * 1.5 + i) * 5 * k;
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 13 * k, y - 10 * k, x + 26 * k, y);
      ctx.quadraticCurveTo(x + 39 * k, y + 7 * k, x + 54 * k, y - 2 * k);
    }
    ctx.strokeStyle = 'rgba(225,248,255,0.4)';
    ctx.lineWidth = Math.max(1, 2.5 * k);
    ctx.stroke();
  }

  /** Lambung, papan bertekstur, paku, tali, dan pagar satu kapal (digambar sekali). */
  private shadow(): Sprite {
    return this.sprite('ship-shadow', 15.5, 7, (g) => {
      // Gambar digeser keluar kanvas, hanya bayangan buramnya yang tertinggal.
      g.shadowColor = 'rgba(2,30,46,0.6)';
      g.shadowBlur = this.scale * 0.8;
      g.shadowOffsetX = 4000;
      g.drawImage(ART.ship, -7 - 4000 / (this.scale * 1.5), -3.04, 14, 6.08);
    });
  }

  private drawFoam(ctx: CanvasRenderingContext2D, time: number, seed: number): void {
    ctx.fillStyle = '#eafcff';
    for (let i = 0; i < 90; i += 1) {
      const u = -3.3 + noise(i + seed * 97) * 12.6;
      const half = u < 5 ? 2.85 : 2.85 * Math.sqrt(Math.max(0, 1 - ((u - 5) / 4.8) ** 2));
      const k = (time * (0.25 + noise(i) * 0.3) + noise(i + 40)) % 1;
      ctx.globalAlpha = 0.55 * Math.sin(k * Math.PI);
      ctx.beginPath();
      ctx.ellipse(u - k * 0.5, (i % 2 ? 1 : -1) * (half + k * 0.55), 0.1 + noise(i + 7) * 0.2, 0.04 + k * 0.06, 0, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawFlags(ctx: CanvasRenderingContext2D, engine: MemoryArenaEngine, team: TeamId, time: number): void {
    const dir = 1;
    let i = 0;
    for (const p of engine.state.players) {
      if (p.team !== team) continue;
      const x = -2.2;
      const y = -0.2;
      const wave = Math.sin(time * 6) * 0.09;
      i += 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 0.95);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 0.95);
      ctx.quadraticCurveTo(x + dir * 0.4, y - 1.05 + wave, x + dir * 0.8, y - 0.78 + wave);
      ctx.quadraticCurveTo(x + dir * 0.4, y - 0.55 + wave, x, y - 0.5);
      ctx.closePath();
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.lineWidth = 0.05;
      ctx.stroke();
    }
  }

  private drawDropZone(ctx: CanvasRenderingContext2D, engine: MemoryArenaEngine, team: TeamId, time: number): void {
    const x = DROP.x;
    const y = DROP.y;
    const pulse = 0.5 + Math.sin(time * 4) * 0.5;
    const half = DROP.size / 2;
    const filled = engine.droppedBox(team) !== undefined;
    const choosing = engine.state.phase === 'CHOOSE';
    let standing = false;
    for (const p of engine.state.players) if (p.team === team && p.carrying !== null && engine.inDropZone(p)) standing = true;

    ctx.fillStyle = standing ? 'rgba(160,255,190,0.55)' : `rgba(180,238,255,${0.16 + pulse * 0.18})`;
    ctx.fillRect(x - half, y - half, DROP.size, DROP.size);
    const grow = choosing ? pulse * 0.1 : 0;
    ctx.strokeStyle = `rgba(160,235,255,${0.35 + pulse * 0.3})`;
    ctx.lineWidth = 0.07;
    ctx.strokeRect(x - half - 0.1 - grow, y - half - 0.1 - grow, DROP.size + 0.2 + grow * 2, DROP.size + 0.2 + grow * 2);
    // Siku sudut putih tegas.
    ctx.beginPath();
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.moveTo(x + sx * half, y + sy * (half - 0.4));
        ctx.lineTo(x + sx * half, y + sy * half);
        ctx.lineTo(x + sx * (half - 0.4), y + sy * half);
      }
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.11;
    ctx.stroke();
    // Kilau kaca.
    ctx.beginPath();
    ctx.moveTo(x - half + 0.15, y - half + 0.55);
    ctx.lineTo(x - half + 0.55, y - half + 0.15);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 0.08;
    ctx.stroke();
    if (filled) return;
    // Panah turun yang memantul.
    const ay = y - half - 0.55 + pulse * 0.22;
    ctx.beginPath();
    ctx.moveTo(x, ay - 0.45);
    ctx.lineTo(x, ay + 0.2);
    ctx.moveTo(x - 0.28, ay - 0.08);
    ctx.lineTo(x, ay + 0.22);
    ctx.lineTo(x + 0.28, ay - 0.08);
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.2;
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.1;
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  private fruit(kind: FruitKind): Sprite {
    const tint = this.tint;
    return this.sprite(`fruit-${kind}-${tint}-${ready(ART.fruits)}`, 0.9, 0.9, (g) => {
      if (ready(ART.fruits)) g.drawImage(ART.fruits, ATLAS.indexOf(kind) * 256, 0, 256, 256, -0.45, -0.45, 0.9, 0.9);
      if (tint > 0) {
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = `rgba(196,62,48,${tint})`;
        g.fillRect(-0.45, -0.45, 0.9, 0.9);
      }
    });
  }

  private drawBox(ctx: CanvasRenderingContext2D, box: FruitBox, x: number, y: number): void {
    const h = BOX_SIZE / 2;
    ctx.fillStyle = 'rgba(25,10,0,0.4)';
    ctx.beginPath();
    ctx.roundRect(x - h + 0.1, y - h + 0.15, BOX_SIZE, BOX_SIZE, 0.16);
    ctx.fill();
    if (ready(ART.crate)) ctx.drawImage(ART.crate, x - h, y - h, BOX_SIZE, BOX_SIZE);
    if (!box.peek) return;
    const inner = ctx.createRadialGradient(x, y, 0.05, x, y, h);
    inner.addColorStop(0, '#ffffff');
    inner.addColorStop(0.7, '#fff0cc');
    inner.addColorStop(1, '#a8763f');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.roundRect(x - h + 0.11, y - h + 0.11, BOX_SIZE - 0.22, BOX_SIZE - 0.22, 0.08);
    ctx.fill();
    ctx.save();
    ctx.shadowColor = 'rgba(60,25,0,0.75)';
    ctx.shadowBlur = this.unit * 0.12;
    this.blit(ctx, this.fruit(box.fruit), x, y, 1.12, -this.angle);
    ctx.strokeStyle = '#7fe3ff';
    ctx.lineWidth = 0.07;
    ctx.strokeRect(x - h + 0.04, y - h + 0.04, BOX_SIZE - 0.08, BOX_SIZE - 0.08);
    ctx.restore();
  }

  private drawBroken(ctx: CanvasRenderingContext2D, box: FruitBox, x: number, y: number, t: number): void {
    const k = clamp01((t - REVEAL.breakAt) / 0.4);
    ctx.fillStyle = '#8f5a2c';
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * TAU + 0.4;
      const d = 0.4 + k * 0.6;
      ctx.fillRect(x + Math.cos(a) * d - 0.11, y + Math.sin(a) * d - 0.05, 0.22, 0.11);
    }
    ctx.beginPath();
    ctx.arc(x, y, 0.72, 0, TAU);
    ctx.fillStyle = box.isTarget ? '#3fbf6a' : '#e5484d';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.07;
    ctx.stroke();
    this.blit(ctx, this.fruit(box.fruit), x, y, 1.2 + Math.sin(k * Math.PI) * 0.3, -this.angle);
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: Player, x: number, y: number, time: number): void {
    const stride = Math.hypot(p.vx, p.vy) > 0.2 ? Math.sin(p.walkPhase) : 0;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.25, 1.25);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(0.07, 0.11, 0.34, 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.rotate(p.facing);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(0, side * 0.12);
      ctx.lineTo(stride * side * 0.38, side * 0.18);
      ctx.moveTo(0, side * 0.25);
      ctx.lineTo(0.09 - stride * side * 0.22, side * 0.39);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.19;
    ctx.stroke();
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 0.12;
    ctx.stroke();
    const disc = (cx: number, cy: number, rx: number, ry: number, color: string): void => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.04;
      ctx.stroke();
    };
    disc(0, 0, 0.19, 0.31, p.color); // bahu
    for (const side of [-1, 1]) disc(0.12 + stride * side * 0.1, side * 0.3, 0.08, 0.08, '#f1bd8d');
    disc(0.03, 0, 0.2, 0.2, '#f1bd8d'); // kepala
    disc(-0.03, 0, 0.18, 0.2, p.deepColor); // bandana
    disc(-0.21, 0.07, 0.07, 0.05, p.deepColor);
    disc(0.01, -0.03, 0.06, 0.08, p.color);
    ctx.restore();
    const tag = this.sprite(`tag-${p.id}-${p.outline}`, 0.9, 0.5, (g) => this.text(g, p.shortName, 0, 0, 0.36, p.outline));
    const lift = 0.54 + Math.sin(time * 3) * 0.01;
    this.blit(ctx, tag, x + Math.sin(this.angle) * lift, y + Math.cos(this.angle) * lift, 1, -this.angle);
  }

  /** Ledakan dahsyat & kehancuran kapal menjadi serpihan papan kayu, bola api, asap, dan bara. */
  private drawShipExplosion(ctx: CanvasRenderingContext2D, cx: number, cy: number, bt: number, seed: number): void {
    if (bt < 0 || bt > 2.2) return;
    ctx.save();

    // 1. Gelombang kejut air & api meluas cepat
    if (bt < 0.75) {
      const p = bt / 0.75;
      const ease = 1 - (1 - p) * (1 - p);
      ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - p) * 0.9})`;
      ctx.lineWidth = 0.28 * (1 - p) + 0.05;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.8 + ease * 4.4, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = `rgba(224, 247, 255, ${(1 - p) * 0.75})`;
      ctx.lineWidth = 0.16 * (1 - p) + 0.03;
      ctx.beginPath();
      ctx.arc(cx, cy, 1.3 + ease * 5.2, 0, TAU);
      ctx.stroke();
    }

    // 2. Serpihan papan kayu & pecahan lambung kapal yang terpental & mengapung di air
    const debrisCount = 24;
    for (let i = 0; i < debrisCount; i += 1) {
      const s1 = noise(i * 13.7 + seed * 31);
      const s2 = noise(i * 29.3 + seed * 17);
      const s3 = noise(i * 47.1 + seed * 53);
      const angle = (i / debrisCount) * TAU + (s1 - 0.5) * 0.45;
      const speed = 2.4 + s2 * 4.6;
      const travelTime = Math.min(bt, 0.85);
      const dragDist = speed * (1 - Math.exp(-travelTime * 2.5)) / 2.5;
      const lift = bt < 0.75 ? Math.sin((bt / 0.75) * Math.PI) * (0.9 + s3 * 1.1) : 0;
      const drift = Math.max(0, bt - 0.75) * 0.28;
      const px = cx + Math.cos(angle) * (dragDist + drift);
      const py = cy + Math.sin(angle) * (dragDist + drift) - lift;
      const fade = bt > 1.35 ? clamp01(1 - (bt - 1.35) / 0.85) : 1;
      if (fade <= 0.01) continue;

      const plankLen = 0.55 + s1 * 0.85;
      const plankWid = 0.16 + s3 * 0.16;
      const rot = s2 * TAU + Math.min(bt, 0.8) * (s3 > 0.5 ? 7 : -7);

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(px, py);
      ctx.rotate(rot);
      // Warna papan kayu hangus / coklat tua / serpihan layar
      ctx.fillStyle = i % 5 === 0 ? '#3f2818' : i % 3 === 0 ? '#7c4a21' : '#a46430';
      ctx.strokeStyle = '#1c0f06';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.roundRect(-plankLen / 2, -plankWid / 2, plankLen, plankWid, 0.04);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 3. Awan asap gelap membumbung
    if (bt >= 0.08 && bt < 1.65) {
      const sp = clamp01((bt - 0.08) / 1.57);
      for (let i = 0; i < 10; i += 1) {
        const a = (i / 10) * TAU + noise(i + seed * 19) * 0.6;
        const dist = (0.4 + noise(i + seed * 7) * 1.9) * (0.35 + sp * 0.95);
        const r = (0.75 + noise(i + seed * 41) * 0.85) * (0.6 + sp * 0.9);
        const alpha = (1 - sp) * (1 - sp) * 0.68;
        ctx.fillStyle = i % 2 === 0 ? `rgba(38, 38, 42, ${alpha})` : `rgba(68, 64, 60, ${alpha})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist - sp * 0.9, r, 0, TAU);
        ctx.fill();
      }
    }

    // 4. Bola api ledakan berlapis (putih -> kuning -> oranye -> merah)
    if (bt < 0.72) {
      const fp = bt / 0.72;
      const boom = Math.sin(Math.min(1, fp * 1.45) * (Math.PI / 2));
      const fade = 1 - fp * fp;
      for (let i = 0; i < 9; i += 1) {
        const a = (i / 9) * TAU + seed;
        const d = (i === 0 ? 0 : 0.65 + noise(i * 11 + seed) * 1.25) * boom;
        const r = (i === 0 ? 2.3 : 1.05 + noise(i * 17 + seed) * 0.95) * boom * (1 - fp * 0.25);
        const fx = cx + Math.cos(a) * d;
        const fy = cy + Math.sin(a) * d;
        const fg = ctx.createRadialGradient(fx, fy, 0.05, fx, fy, Math.max(0.1, r));
        fg.addColorStop(0, `rgba(255, 251, 235, ${fade})`);
        fg.addColorStop(0.32, `rgba(250, 204, 21, ${fade * 0.95})`);
        fg.addColorStop(0.68, `rgba(249, 115, 22, ${fade * 0.85})`);
        fg.addColorStop(1, `rgba(185, 28, 28, 0)`);
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fx, fy, r, 0, TAU);
        ctx.fill();
      }
    }

    // 5. Percikan bara api berpencar
    if (bt < 0.95) {
      const ep = bt / 0.95;
      for (let i = 0; i < 18; i += 1) {
        const a = (i / 18) * TAU + noise(i * 23 + seed) * 0.3;
        const d = (1.1 + noise(i * 31 + seed) * 3.8) * Math.sqrt(ep);
        ctx.fillStyle = i % 2 === 0 ? `rgba(254, 240, 138, ${1 - ep})` : `rgba(251, 146, 60, ${1 - ep})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 0.12 * (1 - ep * 0.5), 0, TAU);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /* ---------- monster di tengah ---------- */

  private drawMonster(ctx: CanvasRenderingContext2D, engine: MemoryArenaEngine, time: number): void {
    const s = engine.state;
    const bob = Math.sin(time * 1.5) * 0.1;
    if (s.phase === 'REVEAL') {
      for (const ship of s.ships) {
        if (ship.sinkAt === null) continue;
        const t = s.revealElapsed - ship.sinkAt;
        if (t > REVEAL.sinkDuration) continue;
        const reach = clamp01(t / 0.25) * (1 - clamp01((t - 0.8) / 0.4));
        const at = SHIPS[ship.team];
        this.drawTentacle(ctx, OCTO.x + (at.cx - OCTO.x) * reach, OCTO.y + (at.cy - OCTO.y) * reach, reach);
      }
    }
    const w = 6.4;
    const breathe = Math.sin(time * 1.8) * 0.025;
    // Bayangan tubuh di bawah permukaan.
    const deep = ctx.createRadialGradient(OCTO.x, OCTO.y + 1.2, 0.3, OCTO.x, OCTO.y + 1.2, 3.6);
    deep.addColorStop(0, 'rgba(20,0,25,0.85)');
    deep.addColorStop(1, 'rgba(90,0,30,0)');
    ctx.fillStyle = deep;
    ctx.fillRect(OCTO.x - 3.6, OCTO.y - 2.4, 7.2, 7.2);
    this.drawRipples(ctx, time, false);
    // Aura merah berdenyut.
    const pulse = 0.3 + Math.sin(time * 3) * 0.12;
    const aura = ctx.createRadialGradient(OCTO.x, OCTO.y, 0.6, OCTO.x, OCTO.y, 3.6);
    aura.addColorStop(0, `rgba(255,30,20,${pulse})`);
    aura.addColorStop(1, 'rgba(255,30,20,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(OCTO.x - 3.6, OCTO.y - 3.6, 7.2, 7.2);
    if (ready(ART.octopus)) {
      const body = this.sprite('octopus', w, w, (g) => {
        g.drawImage(ART.octopus, -w / 2, -w / 2, w, w);
        // Makin ke bawah makin biru dan memudar: terendam air.
        const wet = g.createLinearGradient(0, w * 0.1, 0, w * 0.46);
        wet.addColorStop(0, 'rgba(20,140,180,0)');
        wet.addColorStop(1, 'rgba(20,140,180,0.85)');
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = wet;
        g.fillRect(-w / 2, -w / 2, w, w);
        const fade = g.createLinearGradient(0, w * 0.22, 0, w * 0.47);
        fade.addColorStop(0, 'rgba(0,0,0,0)');
        fade.addColorStop(1, 'rgba(0,0,0,0.8)');
        g.globalCompositeOperation = 'destination-out';
        g.fillStyle = fade;
        g.fillRect(-w / 2, -w / 2, w, w);
      });
      // Digambar per irisan supaya tentakel di bagian bawah meliuk.
      const rows = 36;
      const src = body.canvas.height / rows;
      for (let i = 0; i < rows; i += 1) {
        const k = i / rows;
        const wave = Math.max(0, k - 0.5) * Math.sin(time * 2.4 + k * 11) * 0.45;
        const wide = w * (1 - breathe);
        const tall = (w / rows) * (1 + breathe);
        ctx.drawImage(body.canvas, 0, i * src, body.canvas.width, src, OCTO.x - wide / 2 + wave, OCTO.y - w / 2 + bob + i * tall, wide, tall + 0.02);
      }
    }
    this.drawRipples(ctx, time, true);
  }

  private drawRipples(ctx: CanvasRenderingContext2D, time: number, front: boolean): void {
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const k = (time * 0.35 + i / 3) % 1;
      ctx.beginPath();
      ctx.ellipse(OCTO.x, OCTO.y + 1.55, 2.1 + k * 1.3, 0.65 + k * 0.5, 0, front ? 0.1 : Math.PI, front ? Math.PI - 0.1 : TAU);
      ctx.strokeStyle = `rgba(230,252,255,${0.6 * (1 - k)})`;
      ctx.lineWidth = 0.14 * (1 - k) + 0.03;
      ctx.stroke();
    }
  }

  private drawTentacle(ctx: CanvasRenderingContext2D, x: number, y: number, reach: number): void {
    const mx = (OCTO.x + x) / 2;
    const my = OCTO.y - 2.4 * reach;
    for (const [grow, color] of [[0.08, '#14020f'], [0, '#4f1550'], [-1, '#9c4a68']] as const) {
      ctx.fillStyle = color;
      for (let i = 0; i <= 40; i += 1) {
        if (grow < 0 && i % 4 !== 2) continue;
        const k = i / 40;
        const m = 1 - k;
        const radius = 0.55 - k * 0.42;
        ctx.beginPath();
        ctx.arc(m * m * OCTO.x + 2 * m * k * mx + k * k * x, m * m * (OCTO.y + 0.8) + 2 * m * k * my + k * k * y + (grow < 0 ? radius * 0.45 : 0), grow < 0 ? radius * 0.38 : radius + grow, 0, TAU);
        ctx.fill();
      }
    }
  }

  private drawRequest(ctx: CanvasRenderingContext2D, engine: MemoryArenaEngine): void {
    const s = engine.state;
    const x = OCTO.x;
    const y = OCTO.y - 4.7;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.25, 1.1, 0, 0, TAU);
    ctx.moveTo(x - 0.28, y + 1.02);
    ctx.lineTo(x, y + 1.55);
    ctx.lineTo(x + 0.28, y + 1.02);
    ctx.fillStyle = '#fff8e6';
    ctx.fill();
    const label = (value: string, ty: number, size: number): void => {
      const sprite = this.sprite(`label-${value}-${size}`, 4, size * 1.5, (g) => this.text(g, value, 0, 0, size, '#fff'));
      this.blit(ctx, sprite, x, ty);
    };
    const asking = s.phase === 'ANNOUNCE' || s.phase === 'CHOOSE' || s.phase === 'REVEAL' || s.phase === 'FINISHED';
    if (asking) this.blit(ctx, this.fruit(s.targetFruit), x, y, 2);
    else label(s.phase === 'ROUND_INTRO' ? (s.rematch ? 'SERI!' : `RONDE ${s.round}`) : '?', y, s.phase === 'ROUND_INTRO' ? 0.5 : 1.1);
    if (s.phase === 'MEMORIZE' || s.phase === 'CHOOSE') {
      label(`${s.phase === 'CHOOSE' ? 'ANTAR' : 'HAFALKAN'} ${Math.ceil(s.phaseTimeLeft)}`, OCTO.y + 3.4, 0.54);
    }
  }
}
