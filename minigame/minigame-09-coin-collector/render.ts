import {
  ARENA_H,
  ARENA_W,
  BOMB_FLASH_SECONDS,
  PLAYER_RADIUS,
  WARN_SECONDS,
} from './config';
import { drawStickman } from './drawStickman';
import type { GameState, Item, Particle, Player, Popup } from './types';

const TAU = Math.PI * 2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** Acak deterministik untuk tekstur latar. */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface FrameOptions {
  width: number;
  height: number;
  dt: number;
  time: number;
  /** Ruang yang disisakan untuk HUD dan analog; papan digambar di sisanya. */
  insets: Insets;
  reducedMotion: boolean;
}

export interface BoardRect {
  x: number;
  y: number;
  /** Ukuran satu petak dalam piksel. */
  tile: number;
}

/** Papan selalu diletakkan di tengah area yang tersisa, dengan ruang untuk dinding. */
export const computeBoard = (width: number, height: number, insets: Insets): BoardRect => {
  const areaW = Math.max(1, width - insets.left - insets.right);
  const areaH = Math.max(1, height - insets.top - insets.bottom);
  const tile = Math.max(8, Math.floor(Math.min(areaW / (ARENA_W + 0.7), areaH / (ARENA_H + 0.7))));
  return {
    tile,
    x: Math.round(insets.left + (areaW - tile * ARENA_W) / 2),
    y: Math.round(insets.top + (areaH - tile * ARENA_H) / 2),
  };
};

const roundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
};

/** Bintang berujung empat untuk kilau. */
const sparkle = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void => {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.quadraticCurveTo(x, y, x + size, y);
  ctx.quadraticCurveTo(x, y, x, y + size);
  ctx.quadraticCurveTo(x, y, x - size, y);
  ctx.quadraticCurveTo(x, y, x, y - size);
  ctx.closePath();
  ctx.fill();
};

const ITEM_COLORS = {
  coin: '#ffd36e',
  gold: '#f0abfc',
  bomb: '#ff5a4a',
} as const;

/** Lapisan statis yang digambar sekali lalu dipakai ulang tiap frame (jauh lebih ringan). */
interface Layer {
  canvas: HTMLCanvasElement;
  key: string;
}

export class CoinCollectorRenderer {
  /** Latar + papan digambar sekali ke satu lapisan, lalu cukup disalin tiap frame. */
  private staticLayer: Layer | null = null;

  draw(ctx: CanvasRenderingContext2D, state: GameState, frame: FrameOptions): void {
    const { width, height, time, insets, reducedMotion } = frame;
    const board = computeBoard(width, height, insets);
    const scale = ctx.getTransform().a || 1;

    const layerKey = `${width}x${height}@${scale}|${board.x},${board.y},${board.tile}|${state.players
      .map((player) => `${player.color}${player.spawnX}${player.spawnY}`)
      .join(',')}`;
    this.staticLayer = this.ensureLayer(this.staticLayer, layerKey, width, height, scale, (layer) => {
      this.paintBackground(layer, width, height);
      this.paintBoard(layer, board, state);
    });

    // Getaran layar menggeser seluruh lapisan; latar cukup gelap sehingga tepinya tidak mencolok.
    ctx.fillStyle = '#070614';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    if (!reducedMotion && state.shake > 0.05) {
      ctx.translate(Math.sin(time * 83) * state.shake, Math.cos(time * 97) * state.shake);
    }
    ctx.drawImage(this.staticLayer.canvas, 0, 0, width, height);
    this.drawEmblem(ctx, board, time);

    const items = [...state.items].sort((a, b) => a.y - b.y);
    for (const item of items) this.drawItem(ctx, item, board, time);

    const scores = state.players.map((player) => player.score);
    const top = Math.max(0, ...scores);
    const leaders = state.players.filter((player) => player.score === top);
    const leaderId = top > 0 && leaders.length === 1 ? leaders[0].id : null;

    const players = [...state.players].sort((a, b) => a.y - b.y);
    for (const player of players) {
      this.drawPlayer(ctx, player, board, time, player.id === leaderId);
    }

    for (const particle of state.particles) this.drawParticle(ctx, particle, board);
    for (const popup of state.popups) this.drawPopup(ctx, popup, board);
    ctx.restore();
  }

  /* ------------------------------------------------------------ Latar & papan */

  /** Membuat ulang lapisan hanya bila kuncinya berubah (ukuran layar, warna, dst.). */
  private ensureLayer(
    current: Layer | null,
    key: string,
    width: number,
    height: number,
    scale: number,
    paint: (ctx: CanvasRenderingContext2D) => void,
  ): Layer {
    if (current && current.key === key) return current;
    const canvas = current?.canvas ?? document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const layerCtx = canvas.getContext('2d');
    if (layerCtx) {
      layerCtx.setTransform(scale, 0, 0, scale, 0, 0);
      layerCtx.clearRect(0, 0, width, height);
      paint(layerCtx);
    }
    return { canvas, key };
  }

  private paintBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const gradient = ctx.createRadialGradient(
      width / 2, height / 2, 0,
      width / 2, height / 2, Math.hypot(width, height) / 2,
    );
    gradient.addColorStop(0, '#1b1740');
    gradient.addColorStop(0.65, '#0f0d26');
    gradient.addColorStop(1, '#070614');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    // Titik-titik samar sebagai tekstur latar.
    for (let i = 0; i < 70; i += 1) {
      ctx.fillStyle = `rgba(255,224,160,${0.03 + hash(i + 3) * 0.06})`;
      ctx.beginPath();
      ctx.arc(hash(i) * width, hash(i + 50) * height, 0.8 + hash(i + 9) * 1.6, 0, TAU);
      ctx.fill();
    }
  }

  private paintBoard(ctx: CanvasRenderingContext2D, board: BoardRect, state: GameState): void {
    const { x, y, tile } = board;
    const w = tile * ARENA_W;
    const h = tile * ARENA_H;
    const pad = tile * 0.3;

    // Dinding arena: bingkai tebal agar batasnya jelas.
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = tile * 0.55;
    ctx.shadowOffsetY = tile * 0.18;
    roundedRect(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, tile * 0.38);
    const wall = ctx.createLinearGradient(0, y - pad, 0, y + h + pad);
    wall.addColorStop(0, '#5b4a86');
    wall.addColorStop(0.5, '#33275a');
    wall.addColorStop(1, '#1d1538');
    ctx.fillStyle = wall;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundedRect(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, tile * 0.38);
    ctx.strokeStyle = 'rgba(255,214,120,0.55)';
    ctx.lineWidth = Math.max(1.5, tile * 0.04);
    ctx.stroke();
    // Paku emas di sepanjang dinding.
    ctx.fillStyle = 'rgba(255,211,110,0.7)';
    const studs = (px: number, py: number): void => {
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.5, tile * 0.04), 0, TAU);
      ctx.fill();
    };
    for (let i = 0; i <= ARENA_W; i += 1) {
      studs(x + i * tile, y - pad / 2);
      studs(x + i * tile, y + h + pad / 2);
    }
    for (let j = 0; j <= ARENA_H; j += 1) {
      studs(x - pad / 2, y + j * tile);
      studs(x + w + pad / 2, y + j * tile);
    }
    ctx.restore();

    // Lantai papan catur.
    ctx.save();
    roundedRect(ctx, x, y, w, h, tile * 0.16);
    ctx.clip();
    for (let row = 0; row < ARENA_H; row += 1) {
      for (let col = 0; col < ARENA_W; col += 1) {
        ctx.fillStyle = (col + row) % 2 ? '#22345a' : '#27406b';
        ctx.fillRect(x + col * tile, y + row * tile, tile + 0.5, tile + 0.5);
      }
    }

    // Area start tiap pemain diberi warna karakternya.
    for (const player of state.players) {
      const spawnX = player.spawnX < ARENA_W / 2 ? 0 : ARENA_W;
      const spawnY = player.spawnY < ARENA_H / 2 ? 0 : ARENA_H;
      const glow = ctx.createRadialGradient(
        x + spawnX * tile, y + spawnY * tile, 0,
        x + spawnX * tile, y + spawnY * tile, tile * 2.3,
      );
      glow.addColorStop(0, `${player.color}55`);
      glow.addColorStop(1, `${player.color}00`);
      ctx.fillStyle = glow;
      ctx.fillRect(x, y, w, h);
    }

    // Bayangan di dalam tepi lantai supaya terlihat "turun" dari dinding.
    roundedRect(ctx, x, y, w, h, tile * 0.16);
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.lineWidth = tile * 0.34;
    ctx.stroke();
    ctx.restore();
  }

  /** Lambang koin besar di tengah lantai; satu-satunya hiasan papan yang berdenyut. */
  private drawEmblem(ctx: CanvasRenderingContext2D, board: BoardRect, time: number): void {
    const { x, y, tile } = board;
    const pulse = 0.9 + Math.sin(time * 1.4) * 0.05;
    const cx = x + (tile * ARENA_W) / 2;
    const cy = y + (tile * ARENA_H) / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,211,110,0.13)';
    ctx.lineWidth = tile * 0.12;
    ctx.beginPath();
    ctx.arc(cx, cy, tile * 1.25 * pulse, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = tile * 0.05;
    ctx.beginPath();
    ctx.arc(cx, cy, tile * 0.85 * pulse, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------------------------------------ Objek */

  private drawItem(ctx: CanvasRenderingContext2D, item: Item, board: BoardRect, time: number): void {
    const { tile } = board;
    const px = board.x + item.x * tile;
    const py = board.y + item.y * tile;
    const r = item.radius * tile;

    const pop = easeOutBack(clamp(item.age / 0.32, 0, 1));
    const remain = item.life;
    const warning = remain <= WARN_SECONDS && item.age > 0.4;
    const urgency = warning ? 1 - remain / WARN_SECONDS : 0;
    // Menjelang hilang: berkedip makin cepat, lalu mengecil di detik terakhir.
    let alpha = 1;
    if (warning) {
      const blinkOn = Math.sin(time * (2.4 + urgency * 7) * TAU) > -0.25;
      alpha = blinkOn ? 1 : 0.25;
    }
    const shrink = remain < 0.35 ? clamp(remain / 0.35, 0, 1) : 1;
    const scale = Math.max(0, pop * shrink);
    if (scale <= 0.01) return;

    const bob = Math.sin(time * 3 + item.seed) * r * 0.1;
    const color = ITEM_COLORS[item.kind];

    // Bayangan di lantai.
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(px, py + r * 0.95, r * 0.9 * scale, r * 0.32 * scale, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Cincin sisa waktu.
    if (warning) {
      const ringRadius = r * 1.7;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(2, r * 0.2);
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.arc(px, py, ringRadius, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.globalAlpha = Math.max(0.55, alpha);
      ctx.beginPath();
      ctx.arc(px, py, ringRadius, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(remain / WARN_SECONDS, 0, 1));
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(px, py + bob);
    ctx.scale(scale, scale);
    if (item.kind === 'bomb') this.drawBomb(ctx, item, r, time);
    else if (item.kind === 'gold') this.drawGold(ctx, item, r, time);
    else this.drawCoin(ctx, item, r, time);
    ctx.restore();
  }

  private drawCoin(ctx: CanvasRenderingContext2D, item: Item, r: number, time: number): void {
    // Berputar seperti koin sungguhan.
    const flip = Math.abs(Math.cos(time * 2.8 + item.seed));
    ctx.scale(0.3 + 0.7 * flip, 1);
    const body = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    body.addColorStop(0, '#fff3c4');
    body.addColorStop(0.45, '#fbbf24');
    body.addColorStop(1, '#d97706');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.16);
    ctx.strokeStyle = '#92400e';
    ctx.stroke();
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.strokeStyle = 'rgba(146,64,14,0.55)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.4, r * 0.22, r * 0.1, -0.7, 0, TAU);
    ctx.fill();
  }

  /** Koin khusus: lebih besar, berwarna magenta, berhias bintang dan kilau berputar. */
  private drawGold(ctx: CanvasRenderingContext2D, item: Item, r: number, time: number): void {
    const pulse = 0.75 + Math.sin(time * 5 + item.seed) * 0.25;

    const aura = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.6);
    aura.addColorStop(0, `rgba(244,114,255,${0.5 * pulse})`);
    aura.addColorStop(1, 'rgba(244,114,255,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.6, 0, TAU);
    ctx.fill();

    // Sinar berputar di belakang koin.
    ctx.save();
    ctx.rotate(time * 0.9 + item.seed);
    ctx.fillStyle = 'rgba(253,230,255,0.38)';
    for (let i = 0; i < 8; i += 1) {
      ctx.rotate(TAU / 8);
      ctx.beginPath();
      ctx.moveTo(r * 0.8, -r * 0.1);
      ctx.lineTo(r * 1.75, 0);
      ctx.lineTo(r * 0.8, r * 0.1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    const flip = Math.abs(Math.cos(time * 2.2 + item.seed));
    ctx.scale(0.55 + 0.45 * flip, 1);
    const body = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    body.addColorStop(0, '#fdf4ff');
    body.addColorStop(0.4, '#e879f9');
    body.addColorStop(1, '#a21caf');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.lineWidth = Math.max(2, r * 0.16);
    ctx.strokeStyle = '#581c87';
    ctx.stroke();
    // Bintang lima di tengah.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const radius = i % 2 === 0 ? r * 0.62 : r * 0.26;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Kilau yang mengorbit.
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i += 1) {
      const angle = time * 2.1 + item.seed + (i * TAU) / 3;
      sparkle(ctx, Math.cos(angle) * r * 1.45, Math.sin(angle) * r * 1.45, r * (0.2 + 0.08 * Math.sin(time * 6 + i)));
    }
  }

  private drawBomb(ctx: CanvasRenderingContext2D, item: Item, r: number, time: number): void {
    const armed = item.age >= item.arm;

    // Aura bahaya berdenyut.
    const danger = 0.22 + (armed ? 0.16 * Math.sin(time * 7 + item.seed) : 0.05);
    const aura = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 2.3);
    aura.addColorStop(0, `rgba(255,70,60,${danger})`);
    aura.addColorStop(1, 'rgba(255,70,60,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.3, 0, TAU);
    ctx.fill();

    if (!armed) ctx.globalAlpha *= 0.55;

    const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    body.addColorStop(0, '#6b6385');
    body.addColorStop(0.55, '#26212f');
    body.addColorStop(1, '#0c0a12');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.strokeStyle = '#ef4444';
    ctx.stroke();

    // Tanda seru merah.
    ctx.fillStyle = '#fca5a5';
    roundedRect(ctx, -r * 0.09, -r * 0.48, r * 0.18, r * 0.58, r * 0.08);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, r * 0.36, r * 0.1, 0, TAU);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.2, r * 0.1, -0.7, 0, TAU);
    ctx.fill();

    // Sumbu dan percikan api.
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#a8a29e';
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(r * 0.35, -r * 0.85);
    ctx.quadraticCurveTo(r * 0.75, -r * 1.2, r * 0.5, -r * 1.5);
    ctx.stroke();
    const flicker = 0.7 + Math.sin(time * 30 + item.seed) * 0.3;
    ctx.fillStyle = '#fde047';
    sparkle(ctx, r * 0.5, -r * 1.5, r * 0.4 * flicker);
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.arc(r * 0.5, -r * 1.5, r * 0.15 * flicker, 0, TAU);
    ctx.fill();
  }

  /* ------------------------------------------------------------ Pemain */

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    player: Player,
    board: BoardRect,
    time: number,
    isLeader: boolean,
  ): void {
    const { tile } = board;
    const radius = PLAYER_RADIUS * tile;
    const speed = Math.hypot(player.vx, player.vy);
    const motion = clamp((speed - 0.08) / 1.1, 0, 1);
    const stride = Math.sin(player.walkPhase);
    const flash = clamp(player.hitFlash / BOMB_FLASH_SECONDS, 0, 1);
    const shake = flash > 0 ? Math.sin(time * 70) * radius * 0.08 * flash : 0;
    const px = board.x + player.x * tile + shake;
    const py = board.y + player.y * tile;
    const bump = 1 + 0.22 * Math.max(0, 1 - player.bumpAge / 0.25);

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.arc(px + radius * 0.14, py + radius * 0.2, radius, 0, TAU);
    ctx.fill();

    if (isLeader) {
      const pulse = 0.65 + Math.sin(time * 5.5) * 0.35;
      ctx.strokeStyle = `rgba(255,224,153,${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, radius * 1.5, 0, TAU);
      ctx.stroke();
    }

    ctx.translate(px, py);
    ctx.rotate(player.facing);
    const breath = 1 + Math.sin(time * 2.2 + player.x + player.y) * 0.018 * (1 - motion);
    ctx.scale(breath * bump, breath * bump);
    drawStickman(ctx, player, radius, stride, flash * 0.6, motion);
    ctx.restore();

    if (flash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(255,60,50,${0.5 * flash})`;
      ctx.beginPath();
      ctx.arc(px, py, radius * 1.35, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    if (isLeader) this.drawCrown(ctx, px, py - radius * 2.5, radius * 0.9);

    // Label nama.
    ctx.save();
    ctx.font = `700 ${Math.max(8, Math.round(tile * 0.17))}px "Space Grotesk", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelWidth = ctx.measureText(player.shortName).width + tile * 0.18;
    const labelHeight = Math.max(12, tile * 0.26);
    const labelY = py - radius * 1.55;
    roundedRect(ctx, px - labelWidth / 2, labelY - labelHeight / 2, labelWidth, labelHeight, labelHeight / 2);
    ctx.fillStyle = 'rgba(14,8,7,0.78)';
    ctx.fill();
    ctx.fillStyle = player.color;
    ctx.fillText(player.shortName, px, labelY + 0.5);
    ctx.restore();
  }

  private drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = Math.max(1, size * 0.08);
    ctx.beginPath();
    ctx.moveTo(-size * 0.6, size * 0.3);
    ctx.lineTo(-size * 0.7, -size * 0.35);
    ctx.lineTo(-size * 0.28, 0);
    ctx.lineTo(0, -size * 0.5);
    ctx.lineTo(size * 0.28, 0);
    ctx.lineTo(size * 0.7, -size * 0.35);
    ctx.lineTo(size * 0.6, size * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------------------------------------ Efek */

  private drawParticle(ctx: CanvasRenderingContext2D, particle: Particle, board: BoardRect): void {
    const { tile } = board;
    const t = clamp(particle.life / particle.maxLife, 0, 1);
    const px = board.x + particle.x * tile;
    const py = board.y + particle.y * tile;
    ctx.save();
    if (particle.kind === 'ring') {
      const progress = 1 - t;
      ctx.globalAlpha = t * 0.9;
      ctx.strokeStyle = particle.color;
      ctx.lineWidth = Math.max(1, tile * 0.07 * t);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1, particle.size * tile * (0.25 + progress * 0.75)), 0, TAU);
      ctx.stroke();
    } else {
      ctx.globalAlpha = t;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.8, particle.size * tile * (0.4 + t * 0.6)), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawPopup(ctx: CanvasRenderingContext2D, popup: Popup, board: BoardRect): void {
    const { tile } = board;
    const t = popup.age / popup.life;
    const px = board.x + popup.x * tile;
    const py = board.y + popup.y * tile - popup.age * tile * (popup.big ? 0.95 : 0.8);
    const scale = easeOutBack(clamp(popup.age / 0.18, 0, 1));
    ctx.save();
    ctx.globalAlpha = 1 - clamp((t - 0.6) / 0.4, 0, 1);
    ctx.translate(px, py);
    ctx.scale(scale, scale);
    ctx.font = `800 ${Math.round(tile * (popup.big ? 0.52 : 0.38))}px "Bricolage Grotesque", Impact, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, tile * 0.12);
    ctx.strokeStyle = 'rgba(10,6,20,0.85)';
    ctx.strokeText(popup.text, 0, 0);
    ctx.fillStyle = popup.color;
    ctx.fillText(popup.text, 0, 0);
    ctx.restore();
  }
}


