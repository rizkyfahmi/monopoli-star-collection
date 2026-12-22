import type { GameState, Player, Tile } from './types';
import { CRUMBLE_DELAY, FALL_SECONDS, GRID_COLS, GRID_ROWS } from './config';
import { drawStickman } from './drawStickman';
import type { SafeInsets } from './viewport';

const TAU = Math.PI * 2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Angka acak 0..1 yang selalu sama untuk benih yang sama. */
const hash = (value: number): number => {
  const x = Math.sin(value * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

const roundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void => {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
};

/** Warna petak makin gelap seiring makin rusak. */
const FACE_COLORS: ReadonlyArray<readonly [string, string]> = [
  ['#b5773f', '#92592b'],
  ['#a66a37', '#824c24'],
  ['#955a2e', '#6f3e1d'],
  ['#854526', '#5c2c16'],
];
/** Jumlah garis retak per tingkat: normal, agak, setengah, banget. */
const CRACK_COUNT = [0, 2, 5, 9] as const;

export interface FrameOptions {
  width: number;
  height: number;
  time: number;
  insets: SafeInsets;
  reducedMotion: boolean;
}

interface Board {
  x: number;
  y: number;
  tile: number;
}

export class ArenaRenderer {
  draw(ctx: CanvasRenderingContext2D, state: GameState, frame: FrameOptions): void {
    this.drawBackground(ctx, frame);

    const { insets, width, height } = frame;
    const areaW = width - insets.left - insets.right;
    const areaH = height - insets.top - insets.bottom;
    const tile = Math.max(8, Math.floor(Math.min(areaW / GRID_COLS, areaH / GRID_ROWS) * 0.97));
    const board: Board = {
      tile,
      x: Math.round(insets.left + (areaW - tile * GRID_COLS) / 2),
      y: Math.round(insets.top + (areaH - tile * GRID_ROWS) / 2),
    };

    ctx.save();
    if (!frame.reducedMotion && state.shake > 0.05) {
      ctx.translate(
        Math.sin(frame.time * 83) * state.shake,
        Math.cos(frame.time * 97) * state.shake,
      );
    }
    this.drawPit(ctx, board);
    for (const item of state.tiles) this.drawTile(ctx, item, board, frame);
    this.drawContacts(ctx, state, board);
    // Pemain yang jatuh digambar lebih dulu agar berada di bawah yang masih hidup.
    for (const player of state.players) {
      if (!player.alive) this.drawFallingPlayer(ctx, player, board);
    }
    const alive = state.players.filter((p) => p.alive).sort((a, b) => a.y - b.y);
    for (const player of alive) this.drawPlayer(ctx, state, player, board, frame);
    for (const p of state.particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(board.x + p.x * tile, board.y + p.y * tile, p.size * tile, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawBackground(ctx: CanvasRenderingContext2D, { width, height }: FrameOptions): void {
    const gradient = ctx.createRadialGradient(
      width / 2, height / 2, 0,
      width / 2, height / 2, Math.hypot(width, height) / 2,
    );
    // Di luar arena adalah jurang gelap: karakter yang melangkah keluar akan jatuh.
    gradient.addColorStop(0, '#1a0e08');
    gradient.addColorStop(0.6, '#0e0704');
    gradient.addColorStop(1, '#040201');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    // Kerikil samar sebagai tekstur tanah.
    for (let i = 0; i < 90; i += 1) {
      ctx.fillStyle = i % 2 ? 'rgba(255,214,170,0.03)' : 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.ellipse(hash(i) * width, hash(i + 40) * height, 2 + hash(i + 7) * 5, 1.5 + hash(i + 9) * 3, hash(i) * 3, 0, TAU);
      ctx.fill();
    }
  }

  /** Bingkai arena dan jurang gelap yang terlihat lewat lubang. */
  private drawPit(ctx: CanvasRenderingContext2D, { x, y, tile }: Board): void {
    const pad = tile * 0.14;
    const w = tile * GRID_COLS;
    const h = tile * GRID_ROWS;
    roundedRect(ctx, x - pad, y - pad + tile * 0.14, w + pad * 2, h + pad * 2, tile * 0.2);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fill();
    roundedRect(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, tile * 0.2);
    ctx.fillStyle = '#4a2c19';
    ctx.fill();
    ctx.fillStyle = '#100805';
    ctx.fillRect(x, y, w, h);
  }

  private drawTile(
    ctx: CanvasRenderingContext2D,
    item: Tile,
    board: Board,
    frame: FrameOptions,
  ): void {
    const gap = Math.max(1, board.tile * 0.03);
    const size = board.tile - gap * 2;
    const x = board.x + item.col * board.tile + gap;
    const y = board.y + item.row * board.tile + gap;

    if (item.state === 'hole') {
      this.drawFallingPieces(ctx, item, x, y, size);
      return;
    }

    let dx = 0;
    if (item.state === 'crumbling' && !frame.reducedMotion) {
      const urgency = 1 - item.timer / CRUMBLE_DELAY;
      dx = Math.sin(frame.time * 70) * board.tile * 0.035 * (0.4 + urgency);
    }
    this.drawSlab(ctx, x + dx, y, size, item.crack);
    this.drawCracks(ctx, item, x + dx, y, size);

    if (item.hitAge < 0.18) {
      ctx.fillStyle = `rgba(255,230,190,${0.3 * (1 - item.hitAge / 0.18)})`;
      roundedRect(ctx, x + dx, y, size, size, size * 0.1);
      ctx.fill();
    }
  }

  private drawSlab(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    crack: number,
  ): void {
    const [top, bottom] = FACE_COLORS[crack];
    const face = ctx.createLinearGradient(x, y, x, y + size);
    face.addColorStop(0, top);
    face.addColorStop(1, bottom);
    roundedRect(ctx, x, y, size, size, size * 0.1);
    ctx.fillStyle = face;
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,18,6,0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    roundedRect(ctx, x + size * 0.07, y + size * 0.07, size * 0.86, size * 0.86, size * 0.07);
    ctx.strokeStyle = 'rgba(255,222,180,0.16)';
    ctx.lineWidth = Math.max(1, size * 0.025);
    ctx.stroke();
  }

  /** Retakan bertambah: garis tingkat sebelumnya tetap ada di tingkat berikutnya. */
  private drawCracks(
    ctx: CanvasRenderingContext2D,
    item: Tile,
    x: number,
    y: number,
    size: number,
  ): void {
    const count = CRACK_COUNT[item.crack];
    if (count === 0) return;
    const cx = x + size * (0.4 + hash(item.seed) * 0.2);
    const cy = y + size * (0.4 + hash(item.seed + 1) * 0.2);
    ctx.save();
    roundedRect(ctx, x, y, size, size, size * 0.1);
    ctx.clip();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < count; i += 1) {
      const angle = hash(item.seed + 2) * TAU + i * 2.4;
      const length = size * (item.crack === 1 ? 0.34 : item.crack === 2 ? 0.48 : 0.64);
      const points: Array<[number, number]> = [[cx, cy]];
      for (let step = 1; step <= 3; step += 1) {
        const wobble = (hash(item.seed + i * 7 + step) - 0.5) * 0.9;
        const reach = (length * step) / 3;
        points.push([cx + Math.cos(angle + wobble) * reach, cy + Math.sin(angle + wobble) * reach]);
      }
      const trace = (offset: number, color: string, width: number): void => {
        ctx.beginPath();
        points.forEach(([px, py], n) => (n ? ctx.lineTo(px + offset, py + offset) : ctx.moveTo(px, py)));
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      };
      const width = Math.max(1, size * (item.crack === 3 ? 0.052 : 0.035));
      trace(width * 0.6, 'rgba(255,214,165,0.28)', width * 0.6);
      trace(0, '#2a1206', width);
    }
    if (item.crack === 3) {
      // Serpihan yang sudah lepas, penanda "sebentar lagi runtuh".
      ctx.fillStyle = '#2a1206';
      for (let i = 0; i < 3; i += 1) {
        const px = x + size * (0.15 + hash(item.seed + 30 + i) * 0.7);
        const py = y + size * (0.15 + hash(item.seed + 40 + i) * 0.7);
        ctx.beginPath();
        ctx.moveTo(px, py - size * 0.09);
        ctx.lineTo(px + size * 0.08, py + size * 0.05);
        ctx.lineTo(px - size * 0.07, py + size * 0.04);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Petak runtuh: pecah jadi empat lalu mengecil ke jurang. */
  private drawFallingPieces(
    ctx: CanvasRenderingContext2D,
    item: Tile,
    x: number,
    y: number,
    size: number,
  ): void {
    const progress = clamp(item.timer / FALL_SECONDS, 0, 1);
    if (progress >= 1) return;
    const half = size / 2;
    ctx.save();
    ctx.globalAlpha = 1 - progress * progress;
    for (let i = 0; i < 4; i += 1) {
      const dx = i % 2 === 0 ? -1 : 1;
      const dy = i < 2 ? -1 : 1;
      ctx.save();
      ctx.translate(
        x + half + (dx * half) / 2 + dx * progress * size * 0.14,
        y + half + (dy * half) / 2 + dy * progress * size * 0.14 + progress * size * 0.18,
      );
      ctx.rotate(dx * dy * progress * 1.3);
      ctx.scale(1 - progress * 0.7, 1 - progress * 0.7);
      this.drawSlab(ctx, -half / 2, -half / 2, half, 3);
      ctx.restore();
    }
    ctx.restore();
  }

  /** Garis tipis pada petak yang sedang dipijak, agar terlihat berapa petak kena. */
  private drawContacts(ctx: CanvasRenderingContext2D, state: GameState, board: Board): void {
    ctx.lineWidth = Math.max(1.5, board.tile * 0.04);
    for (const player of state.players) {
      if (!player.alive) continue;
      ctx.strokeStyle = `${player.color}99`;
      for (const index of player.contacts.keys()) {
        const item = state.tiles[index];
        if (item.state === 'hole') continue;
        roundedRect(
          ctx,
          board.x + item.col * board.tile + board.tile * 0.08,
          board.y + item.row * board.tile + board.tile * 0.08,
          board.tile * 0.84,
          board.tile * 0.84,
          board.tile * 0.1,
        );
        ctx.stroke();
      }
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    player: Player,
    board: Board,
    frame: FrameOptions,
  ): void {
    const x = board.x + player.x * board.tile;
    const y = board.y + player.y * board.tile;
    const r = 0.37 * board.tile;
    const motion = clamp((Math.hypot(player.vx, player.vy) - 0.08) / 1.1, 0, 1);

    ctx.fillStyle = 'rgba(20,8,2,0.38)';
    ctx.beginPath();
    ctx.arc(x + r * 0.12, y + r * 0.18, r, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(player.facing);
    const breath = frame.reducedMotion
      ? 1
      : 1 + Math.sin(frame.time * 2.2 + player.x + player.y) * 0.018 * (1 - motion);
    ctx.scale(breath, breath);
    drawStickman(ctx, player, r, Math.sin(player.walkPhase), 0, motion);
    ctx.restore();

    const labelSize = Math.max(8, r * 0.5);
    const labelY = y - r * 1.55;
    ctx.font = `700 ${labelSize}px "Space Grotesk", system-ui, sans-serif`;
    const labelW = ctx.measureText(player.shortName).width + labelSize;
    roundedRect(ctx, x - labelW / 2, labelY - labelSize * 0.8, labelW, labelSize * 1.6, labelSize * 0.8);
    ctx.fillStyle = 'rgba(30,14,6,0.8)';
    ctx.fill();
    ctx.fillStyle = player.outline;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(player.shortName, x, labelY + 0.5);

    if (state.result?.winnerId === player.id) {
      ctx.strokeStyle = `rgba(255,224,153,${0.65 + Math.sin(frame.time * 5.5) * 0.35})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.5, 0, TAU);
      ctx.stroke();
    }
  }

  private drawFallingPlayer(ctx: CanvasRenderingContext2D, player: Player, board: Board): void {
    const progress = clamp(player.fallAge / FALL_SECONDS, 0, 1);
    if (progress >= 1) return;
    const scale = 1 - progress * 0.82;
    ctx.save();
    ctx.globalAlpha = 1 - progress * progress;
    ctx.translate(
      board.x + player.x * board.tile,
      board.y + player.y * board.tile + progress * progress * board.tile * 0.4,
    );
    ctx.rotate(player.facing + progress * 4.2);
    ctx.scale(scale, scale);
    drawStickman(ctx, player, 0.37 * board.tile, Math.sin(progress * 26) * 0.6, 0.95, 1);
    ctx.restore();
  }
}

