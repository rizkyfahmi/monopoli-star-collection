import { LayerCache } from '../layerCache';
import { fx } from '../renderQuality';
import { drawCaustics, drawFence, drawWhirlpool, paintSea } from './sea';
import type { BoardGeometry, GameState, Player, Tile } from './types';

interface RendererFrame {
  width: number;
  height: number;
  dt: number;
  time: number;
  topInset: number;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
  reducedMotion: boolean;
  dpr: number;
}

const TAU = Math.PI * 2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hash = (value: number): number => {
  const result = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return result - Math.floor(result);
};

const easeOutBack = (value: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(value - 1, 3) + c1 * Math.pow(value - 1, 2);
};

const roundedRectPath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void => {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
};

/** Skala gambar perahu (satuan petak): panjang sekitar 0,85 petak, seperti pada acuan. */
const BOAT_UNIT = 0.23;
const COLLAPSE_TIME = 0.75;
const FALL_TIME = 0.9;
const BLAST_TIME = 0.9;

const drawSkull = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  glowing: boolean,
): void => {
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 6; i += 1) {
    ctx.fillStyle = i % 2 ? 'rgba(52,84,88,0.9)' : 'rgba(98,128,124,0.9)';
    ctx.beginPath();
    ctx.ellipse((hash(i * 4.3) - 0.5) * size * 1.1, size * (0.26 + hash(i * 7.9) * 0.2), size * 0.1, size * 0.065, 0, 0, TAU);
    ctx.fill();
  }
  const bone = ctx.createRadialGradient(-size * 0.12, -size * 0.2, 0, 0, 0, size * 0.45);
  bone.addColorStop(0, '#e4ead9');
  bone.addColorStop(1, '#5f817c');
  ctx.fillStyle = bone;
  ctx.strokeStyle = glowing ? 'rgba(255,200,120,0.9)' : 'rgba(20,50,58,0.7)';
  ctx.lineWidth = Math.max(1, size * 0.055);

  ctx.beginPath();
  ctx.ellipse(0, -size * 0.055, size * 0.31, size * 0.28, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  const jawW = size * 0.2;
  const jawY = size * 0.16;
  roundedRectPath(ctx, -jawW, jawY, jawW * 2, size * 0.2, size * 0.055);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = glowing ? 'rgba(255,177,61,0.75)' : 'rgba(8,32,42,0.95)';
  ctx.beginPath();
  ctx.ellipse(-size * 0.12, -size * 0.085, size * 0.075, size * 0.088, -0.2, 0, TAU);
  ctx.ellipse(size * 0.12, -size * 0.085, size * 0.075, size * 0.088, 0.2, 0, TAU);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, size * 0.015);
  ctx.lineTo(-size * 0.045, size * 0.1);
  ctx.lineTo(size * 0.045, size * 0.1);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(12,7,6,0.6)';
  ctx.lineWidth = Math.max(0.8, size * 0.03);
  for (let i = -1; i <= 1; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * size * 0.075, jawY + size * 0.055);
    ctx.lineTo(i * size * 0.075, jawY + size * 0.16);
    ctx.stroke();
  }
  ctx.restore();
};

/**
 * Pure canvas layer. It never mutates the game state; it only reads a snapshot
 * and paints it. Ambient embers live here because they are presentation, not
 * gameplay.
 */
export class TrapArenaRenderer {
  private boardCanvas: HTMLCanvasElement | null = null;
  private boardContext: CanvasRenderingContext2D | null = null;
  private boardKey = '';
  private boardSignature = '';
  private tileGlassCanvas: HTMLCanvasElement | null = null;
  private tileGlassKey = '';
  private skullNormalCanvas: HTMLCanvasElement | null = null;
  private skullGlowCanvas: HTMLCanvasElement | null = null;
  private skullKey = '';
  private skullPad = 0;

  draw(ctx: CanvasRenderingContext2D, state: GameState, frame: RendererFrame): void {
    const { width, height, time, reducedMotion } = frame;
    const geometry = this.computeGeometry(frame, state.gridSize);

    const seaKey = `${width}x${height}@${frame.dpr.toFixed(2)}`;
    if (!this.sea || this.seaKey !== seaKey) {
      this.sea = paintSea(width, height, frame.dpr);
      this.seaKey = seaKey;
    }
    ctx.drawImage(this.sea, 0, 0, width, height);
    if (fx.level > 0) {
      drawCaustics(ctx, 0, 0, width, height, reducedMotion ? 0 : time, 0.085);
    }

    const shakeAmount = reducedMotion ? 0 : state.shake;
    const shakeX = Math.sin(time * 71.3) * shakeAmount;
    const shakeY = Math.cos(time * 53.7) * shakeAmount * 0.7;

    ctx.save();
    ctx.translate(shakeX, shakeY);
    this.drawBoardCached(ctx, state, geometry, frame);
    drawCaustics(ctx, geometry.boardX, geometry.boardY, geometry.boardSize, geometry.boardSize, reducedMotion ? 0 : -time, 0.14);
    drawFence(ctx, geometry.boardX, geometry.boardY, geometry.boardSize, state.gridSize, reducedMotion ? 0 : time, frame.dpr);
    this.drawDynamicTiles(ctx, state, geometry, time, frame.dpr);
    this.drawPlayers(ctx, state, geometry, time);
    this.drawParticles(ctx, state, geometry);
    ctx.restore();

    this.drawForeground(ctx, width, height);
  }

  private drawBoardCached(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    geometry: BoardGeometry,
    frame: RendererFrame,
  ): void {
    const pad = clamp(geometry.tileSize * 0.11, 7, 14);
    const logicalWidth = geometry.boardSize + pad * 2;
    const logicalHeight = geometry.boardSize + pad * 2;
    const pixelWidth = Math.max(1, Math.ceil(logicalWidth * frame.dpr));
    const pixelHeight = Math.max(1, Math.ceil(logicalHeight * frame.dpr));
    const key = [
      frame.dpr.toFixed(2),
      logicalWidth.toFixed(2),
      geometry.tileSize.toFixed(2),
      state.gridSize,
      state.round,
      state.tiles.map((tile) => tile.visualSeed.toFixed(2)).join('|'),
    ].join(':');

    let signature = '';
    for (const tile of state.tiles) {
      if (tile.state === 'SAFE') {
        signature += tile.appearProgress >= 1 ? 'S' : 's';
      } else {
        signature += 'x';
      }
      if (tile.cursed) signature += '!';
    }

    if (
      this.boardCanvas === null ||
      this.boardContext === null ||
      this.boardCanvas.width !== pixelWidth ||
      this.boardCanvas.height !== pixelHeight
    ) {
      const canvas = document.createElement('canvas');
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      const boardContext = canvas.getContext('2d');
      if (!boardContext) return;
      this.boardCanvas = canvas;
      this.boardContext = boardContext;
      this.boardKey = '';
    }

    if (this.boardKey !== key || this.boardSignature !== signature) {
      const boardContext = this.boardContext;
      boardContext.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
      boardContext.clearRect(0, 0, logicalWidth, logicalHeight);
      boardContext.save();
      boardContext.translate(-(geometry.boardX - pad), -(geometry.boardY - pad));
      this.drawBoardBase(boardContext, geometry, state.gridSize);

      const gap = Math.max(1.5, geometry.tileSize * 0.03);
      for (const tile of state.tiles) {
        if (tile.state !== 'SAFE' || tile.appearProgress < 1) continue;
        const x = geometry.boardX + tile.col * geometry.tileSize + gap;
        const y = geometry.boardY + tile.row * geometry.tileSize + gap;
        const size = geometry.tileSize - gap * 2;
        this.drawTile(boardContext, tile, x, y, size, frame.time, frame.dpr);
      }
      boardContext.restore();
      this.boardKey = key;
      this.boardSignature = signature;
    }

    if (this.boardCanvas) {
      ctx.drawImage(
        this.boardCanvas,
        geometry.boardX - pad,
        geometry.boardY - pad,
        logicalWidth,
        logicalHeight,
      );
    }
  }

  private drawDynamicTiles(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    geometry: BoardGeometry,
    time: number,
    dpr: number,
  ): void {
    const gap = Math.max(1.5, geometry.tileSize * 0.03);
    this.drawWhirlpools(ctx, state, geometry, time);
    for (const tile of state.tiles) {
      const isAnimatingIn = tile.state === 'SAFE' && tile.appearProgress < 1;
      if (tile.state === 'SAFE' && !isAnimatingIn) continue;
      const x = geometry.boardX + tile.col * geometry.tileSize + gap;
      const y = geometry.boardY + tile.row * geometry.tileSize + gap;
      const size = geometry.tileSize - gap * 2;
      if (tile.state === 'BROKEN') {
        continue;
      }
      this.drawTile(ctx, tile, x, y, size, time, dpr);
    }
  }

  private computeGeometry(frame: RendererFrame, gridSize: number): BoardGeometry {
    const { width, height, topInset, bottomInset, leftInset, rightInset } = frame;
    const compact = width < 640;
    const sidePadding = compact ? 20 : 30;
    const topPadding = compact ? 18 : 26;
    const bottomPadding = compact ? 18 : 26;
    const availableWidth = Math.max(120, width - leftInset - rightInset - sidePadding * 2);
    const availableHeight = Math.max(120, height - topInset - bottomInset - topPadding - bottomPadding);
    const boardSize = Math.max(
      140,
      Math.min(availableWidth, availableHeight, compact ? 620 : 760, 760),
    );
    const centerX = leftInset + (width - leftInset - rightInset) / 2;
    const boardX = centerX - boardSize / 2;
    const boardY = topInset + topPadding + Math.max(0, (availableHeight - boardSize) / 2);

    return {
      boardX,
      boardY,
      boardSize,
      tileSize: boardSize / gridSize,
    };
  }

  private sea: HTMLCanvasElement | null = null;
  private seaKey = '';
  private readonly foregroundLayer = new LayerCache();

  /** Dasar arena: hanya garis buih tipis, air di bawahnya tetap terlihat. */
  private drawBoardBase(ctx: CanvasRenderingContext2D, geometry: BoardGeometry, gridSize: number): void {
    const { boardX, boardY, boardSize, tileSize } = geometry;
    ctx.save();
    ctx.fillStyle = 'rgba(3,58,96,0.22)';
    ctx.fillRect(boardX, boardY, boardSize, boardSize);
    ctx.strokeStyle = 'rgba(205,245,255,0.45)';
    ctx.lineWidth = Math.max(1, tileSize * 0.018);
    for (let i = 0; i <= gridSize; i += 1) {
      for (const vertical of [true, false]) {
        ctx.beginPath();
        for (let d = 0; d <= boardSize; d += 6) {
          const wave = i * tileSize + Math.sin(d * 0.09 + i * 2) * 1.4;
          if (vertical) ctx.lineTo(boardX + wave, boardY + d);
          else ctx.lineTo(boardX + d, boardY + wave);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private getTileGlassSprite(size: number, dpr: number): HTMLCanvasElement | null {
    const key = `${size.toFixed(2)}@${dpr.toFixed(2)}`;
    if (this.tileGlassCanvas && this.tileGlassKey === key) return this.tileGlassCanvas;
    const pad = 2;
    const logical = size + pad * 2;
    const px = Math.max(2, Math.ceil(logical * dpr));
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const radius = Math.max(2, size * 0.07);
    roundedRectPath(g, pad, pad, size, size, radius);
    const glass = g.createLinearGradient(pad, pad, pad + size, pad + size);
    glass.addColorStop(0, 'rgba(150,228,255,0.3)');
    glass.addColorStop(0.5, 'rgba(150,228,255,0.12)');
    glass.addColorStop(1, 'rgba(150,228,255,0.2)');
    g.fillStyle = glass;
    g.fill();
    g.lineWidth = Math.max(1, size * 0.022);
    g.strokeStyle = 'rgba(225,250,255,0.5)';
    g.stroke();
    this.tileGlassCanvas = canvas;
    this.tileGlassKey = key;
    return canvas;
  }

  private getSkullSprite(size: number, glowing: boolean, dpr: number): HTMLCanvasElement | null {
    const key = `${size.toFixed(2)}@${dpr.toFixed(2)}`;
    if (this.skullKey !== key || !this.skullNormalCanvas || !this.skullGlowCanvas) {
      const pad = size * 0.85;
      const logical = size + pad * 2;
      const px = Math.max(4, Math.ceil(logical * dpr));
      const bake = (isGlow: boolean): HTMLCanvasElement | null => {
        const canvas = document.createElement('canvas');
        canvas.width = px;
        canvas.height = px;
        const g = canvas.getContext('2d');
        if (!g) return null;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const cx = logical / 2;
        const cy = logical / 2;
        if (isGlow) {
          const halo = g.createRadialGradient(cx, cy, size * 0.1, cx, cy, size * 0.72);
          halo.addColorStop(0, 'rgba(255,148,68,0.68)');
          halo.addColorStop(0.55, 'rgba(255,138,61,0.28)');
          halo.addColorStop(1, 'rgba(255,138,61,0)');
          g.fillStyle = halo;
          g.beginPath();
          g.arc(cx, cy, size * 0.72, 0, TAU);
          g.fill();
        }
        drawSkull(g, cx, cy, size, isGlow);
        return canvas;
      };
      this.skullNormalCanvas = bake(false);
      this.skullGlowCanvas = bake(true);
      this.skullKey = key;
      this.skullPad = pad;
    }
    return glowing ? this.skullGlowCanvas : this.skullNormalCanvas;
  }

  private drawTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    x: number,
    y: number,
    size: number,
    time: number,
    dpr: number,
  ): void {
    if (tile.state === 'EXPLODING') {
      drawWhirlpool(ctx, x + size / 2, y + size / 2, size * 0.58, time * 6 + tile.visualSeed, true);
      return;
    }

    const warning = tile.state === 'WARNING';
    const progress = warning
      ? 1 - clamp(tile.timer / Math.max(tile.warningDuration, 0.01), 0, 1)
      : 0;
    const appear = tile.appearProgress < 1 ? easeOutBack(tile.appearProgress) : 1;

    ctx.save();
    if (appear !== 1) {
      const centerX = x + size / 2;
      const centerY = y + size / 2;
      ctx.translate(centerX, centerY);
      ctx.scale(appear, appear);
      ctx.translate(-centerX, -centerY);
    }

    const glassSprite = this.getTileGlassSprite(size, dpr);
    if (glassSprite) {
      const logical = size + 4;
      ctx.drawImage(glassSprite, x - 2, y - 2, logical, logical);
    }

    if (tile.cursed) {
      const skullSize = size * 0.56;
      const skullSprite = this.getSkullSprite(skullSize, warning, dpr);
      if (skullSprite) {
        const logical = skullSize + this.skullPad * 2;
        ctx.drawImage(
          skullSprite,
          x + size / 2 - logical / 2,
          y + size / 2 - logical / 2,
          logical,
          logical,
        );
      }
    }

    if (warning) {
      // Empat tahap: kecil, agak besar, besar, lalu pusaran penuh.
      const stage = Math.min(2, Math.floor(progress * 3));
      const step = clamp((progress * 3 - stage) * 4, 0, 1);
      const sizes = [0, 0.2, 0.32, 0.45];
      const reach = sizes[stage] + (sizes[stage + 1] - sizes[stage]) * step;
      drawWhirlpool(ctx, x + size / 2, y + size / 2, size * reach, time * (3 + stage * 1.5) + tile.visualSeed, tile.cursed);
    }

    ctx.restore();
  }

  /** Petak runtuh berubah menjadi pusaran air. */
  private drawWhirlpools(ctx: CanvasRenderingContext2D, state: GameState, geometry: BoardGeometry, time: number): void {
    const { boardX, boardY, tileSize } = geometry;
    for (const tile of state.tiles) {
      if (tile.state !== 'BROKEN') continue;
      const grow = clamp(tile.collapseAge / COLLAPSE_TIME, 0, 1);
      drawWhirlpool(ctx, boardX + (tile.col + 0.5) * tileSize, boardY + (tile.row + 0.5) * tileSize,
        tileSize * (0.45 + 0.15 * grow), time * 2.2 + tile.visualSeed, tile.cursed);
    }
  }

  private drawPlayers(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    geometry: BoardGeometry,
    time: number,
  ): void {
    // Yang mati digambar dulu supaya pemain hidup selalu di atas.
    const ordered = [...state.players].sort(
      (a, b) => Number(a.alive) - Number(b.alive) || a.y - b.y,
    );

    for (const player of ordered) {
      const px = geometry.boardX + player.x * geometry.tileSize;
      const py = geometry.boardY + player.y * geometry.tileSize;

      if (player.alive) {
        this.drawPlayer(ctx, player, px, py, geometry.tileSize, time, state);
      } else if (player.cause === 'pit') {
        this.drawFallingPlayer(ctx, player, geometry);
      } else {
        this.drawBlastedPlayer(ctx, player, px, py, geometry.tileSize);
      }
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    player: Player,
    px: number,
    py: number,
    tileSize: number,
    time: number,
    state: GameState,
  ): void {
    const radius = player.radius * tileSize;
    const isWinner = state.roundEnding && state.winnerId === player.id;
    const speed = Math.hypot(player.vx, player.vy);
    // 0 = diam (sikap siap), 1 = berjalan penuh; di antaranya transisi halus.
    const motion = clamp((speed - 0.08) / 1.1, 0, 1);

    ctx.save();
    if (isWinner) {
      const pulse = 0.65 + Math.sin(time * 5.5) * 0.35;
      ctx.strokeStyle = `rgba(255,224,153,${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, radius * 1.5, 0, TAU);
      ctx.stroke();
      this.drawCrown(ctx, px, py - radius * 2.6, radius * 0.9);
    }

    ctx.translate(px, py);
    ctx.rotate(player.facing);
    // Napas sangat halus saat diam, supaya sikap siapnya tidak terlihat beku.
    const breath = 1 + Math.sin(time * 2.2 + player.x + player.y) * 0.018 * (1 - motion);
    ctx.scale(breath, breath);
    this.drawBoat(ctx, player, tileSize * BOAT_UNIT, motion, time);
    ctx.restore();

    // Lencana bulat di samping perahu.
    const badge = Math.max(8, tileSize * 0.13);
    const bx = px - tileSize * 0.3;
    const by = py + tileSize * 0.27;
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, badge, 0, TAU);
    ctx.fillStyle = player.color;
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.5, badge * 0.18);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(badge * 1.05)}px "Space Grotesk", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(player.shortName, bx, by + 0.5);
    ctx.restore();
  }

  /** Perahu dayung 3/4: lambung tebal berwarna, dek papan, tiang tegak dengan bendera. */
  private drawBoat(ctx: CanvasRenderingContext2D, player: Player, r: number, motion: number, time: number): void {
    const outline = 'rgba(45,24,10,0.9)';
    const line = Math.max(1, r * 0.09);
    const hull = (k: number, w: number, dx = 0, dy = 0): void => {
      ctx.beginPath();
      ctx.moveTo(dx + r * 1.9 * k, dy);
      ctx.bezierCurveTo(dx + r * 1.2 * k, dy - r * 0.8 * w, dx + r * 0.3 * k, dy - r * 1.02 * w, dx - r * 0.7 * k, dy - r * 0.9 * w);
      ctx.lineTo(dx - r * 1.6 * k, dy - r * 0.68 * w);
      ctx.lineTo(dx - r * 1.6 * k, dy + r * 0.68 * w);
      ctx.lineTo(dx - r * 0.7 * k, dy + r * 0.9 * w);
      ctx.bezierCurveTo(dx + r * 0.3 * k, dy + r * 1.02 * w, dx + r * 1.2 * k, dy + r * 0.8 * w, dx + r * 1.9 * k, dy);
      ctx.closePath();
    };
    const facing = ctx.getTransform();
    const angle = Math.atan2(facing.b, facing.a);
    const downX = Math.sin(angle);
    const downY = Math.cos(angle);
    const paint = (fill: string | CanvasGradient, stroke = true): void => {
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) ctx.stroke();
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Bayangan di air dan buih di buritan.
    hull(1.08, 1.12, downX * r * 0.75, downY * r * 0.75);
    paint('rgba(0,30,50,0.3)', false);
    ctx.strokeStyle = `rgba(240,253,255,${0.3 + motion * 0.55})`;
    ctx.lineWidth = line * 1.4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-r * 1.55, side * r * 0.7);
      ctx.quadraticCurveTo(-r * 2.1, side * r, -r * (2.1 + motion * 1.2), side * r * (1.15 + Math.sin(time * 9) * 0.12));
      ctx.stroke();
    }

    // Dinding lambung: tumpukan bentuk dari bawah ke atas memberi ketebalan.
    ctx.strokeStyle = outline;
    ctx.lineWidth = line;
    for (let i = 3; i >= 1; i -= 1) {
      const ratio = i / 3;
      const depth = ratio * r * 0.48;
      hull(1 - ratio * 0.072, 1 - ratio * 0.12, downX * depth, downY * depth);
      paint(player.color, i === 3);
      paint(`rgba(0,0,0,${0.18 + ratio * 0.24})`, false);
    }
    hull(1, 1);
    paint(player.color);
    hull(0.93, 0.88);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.stroke();

    ctx.strokeStyle = outline;
    hull(0.8, 0.68);
    const wood = ctx.createLinearGradient(0, -r, 0, r);
    wood.addColorStop(0, '#7a4a20');
    wood.addColorStop(0.45, '#d29a55');
    wood.addColorStop(1, '#9a642f');
    paint(wood);
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(70,38,14,0.55)';
    ctx.lineWidth = line * 0.6;
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.moveTo(-r * 1.6, i * r * 0.25);
      ctx.lineTo(r * 1.9, i * r * 0.25);
      ctx.stroke();
    }
    ctx.restore();
    for (const bx of [-0.9, 0.5]) {
      ctx.beginPath();
      ctx.rect(r * bx, -r * 0.66, r * 0.32, r * 1.32);
      paint('#e8bb78');
    }

    // Tiang dan bendera selalu tegak terhadap layar.
    ctx.save();
    ctx.rotate(-angle);
    const top = -r * 2.1;
    const wave = Math.sin(time * 5) * r * 0.1;
    ctx.fillStyle = '#8a5a2b';
    ctx.fillRect(-r * 0.09, top, r * 0.18, -top);
    ctx.strokeRect(-r * 0.09, top, r * 0.18, -top);
    ctx.beginPath();
    ctx.moveTo(r * 0.09, top);
    ctx.quadraticCurveTo(r * 0.6, top - r * 0.12 + wave, r * 1.15, top + r * 0.3 + wave);
    ctx.quadraticCurveTo(r * 0.6, top + r * 0.45 - wave, r * 0.09, top + r * 0.65);
    ctx.closePath();
    paint(player.color);
    ctx.restore();
  }

  /** Jatuh: tersedot ke tengah lubang, meronta, berputar, mengecil, menggelap. */
  private drawFallingPlayer(
    ctx: CanvasRenderingContext2D,
    player: Player,
    geometry: BoardGeometry,
  ): void {
    const t = player.deathAge / FALL_TIME;
    if (t >= 1) return;
    const { boardX, boardY, tileSize } = geometry;
    const target = player.fallTarget ?? player;
    const pull = 1 - Math.pow(1 - clamp(t / 0.45, 0, 1), 3);
    const x = boardX + (player.x + (target.x - player.x) * pull) * tileSize;
    const y = boardY + (player.y + (target.y - player.y) * pull) * tileSize;
    const scale = 1 - t * t * 0.88;

    ctx.save();
    ctx.globalAlpha = 1 - clamp((t - 0.7) / 0.3, 0, 1);
    ctx.translate(x, y);
    ctx.rotate(player.facing + t * t * 7);
    ctx.scale(scale, scale);
    this.drawBoat(ctx, player, tileSize * BOAT_UNIT, 0, player.deathAge);
    ctx.restore();
  }

  /** Meledak: kilatan, gelombang kejut, lalu kepala dan anggota badan terpental. */
  private drawBlastedPlayer(
    ctx: CanvasRenderingContext2D,
    player: Player,
    px: number,
    py: number,
    tileSize: number,
  ): void {
    const t = player.deathAge / BLAST_TIME;
    if (t >= 1) return;
    const r = player.radius * tileSize;
    const out = 1 - Math.pow(1 - t, 3);
    const fade = 1 - clamp((t - 0.6) / 0.4, 0, 1);

    ctx.save();
    ctx.translate(px, py);

    if (t < 0.3) {
      const flash = 1 - t / 0.3;
      ctx.fillStyle = `rgba(255,244,200,${flash * 0.9})`;
      ctx.beginPath();
      ctx.arc(0, 0, r * (1 + t * 5), 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = `rgba(255,150,60,${1 - t})`;
    ctx.lineWidth = Math.max(1, r * 0.3 * (1 - t));
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.6 + out * 3.4), 0, TAU);
    ctx.stroke();

    ctx.globalAlpha = fade;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * TAU + player.facing + 0.3;
      const reach = r * (0.3 + out * (2.2 + hash(i * 3.7) * 1.6));
      ctx.save();
      ctx.translate(Math.cos(angle) * reach, Math.sin(angle) * reach);
      ctx.rotate(angle + out * (i % 2 ? 9 : -9));
      // potongan menghitam seperti hangus
      ctx.strokeStyle = t > 0.35 ? '#2a1a16' : player.color;
      ctx.lineWidth = Math.max(3, r * 0.4);
      ctx.beginPath();
      ctx.moveTo(-r * 0.4, 0);
      ctx.lineTo(0, r * 0.12);
      ctx.lineTo(r * 0.4, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawCrown(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#FFD36E';
    ctx.strokeStyle = 'rgba(40,20,8,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-size * 0.55, size * 0.35);
    ctx.lineTo(-size * 0.62, -size * 0.35);
    ctx.lineTo(-size * 0.2, -size * 0.02);
    ctx.lineTo(0, -size * 0.52);
    ctx.lineTo(size * 0.2, -size * 0.02);
    ctx.lineTo(size * 0.62, -size * 0.35);
    ctx.lineTo(size * 0.55, size * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    geometry: BoardGeometry,
  ): void {
    ctx.save();
    for (const particle of state.particles) {
      const x = geometry.boardX + particle.x * geometry.tileSize;
      const y = geometry.boardY + particle.y * geometry.tileSize;
      const progress = 1 - particle.life / particle.maxLife;
      const alpha = clamp(particle.life / particle.maxLife, 0, 1);
      const size = particle.size * geometry.tileSize;

      if (particle.kind === 'trail') {
        ctx.fillStyle = particle.color;
        ctx.globalAlpha = alpha * 0.18;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, size), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
        continue;
      }

      if (particle.kind === 'smoke') {
        ctx.fillStyle = particle.color;
        ctx.globalAlpha = alpha * 0.2;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, size * (1 + progress * 2.2)), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
        continue;
      }

      if (particle.kind === 'shard') {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(particle.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = particle.color;
        ctx.fillRect(-size * 0.7, -size * 0.35, size * 1.4, size * 0.7);
        ctx.restore();
        ctx.globalAlpha = 1;
        continue;
      }

      if (particle.kind === 'spark') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = particle.color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(1, size * 0.65);
        ctx.lineCap = 'round';
        const length = Math.max(2, size * 3.2);
        const mag = Math.hypot(particle.vx, particle.vy) || 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - (particle.vx / mag) * length, y - (particle.vy / mag) * length);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        continue;
      }

      // Fire / ember: additive two-tone glow.
      ctx.globalCompositeOperation = 'lighter';
      const fade = alpha;
      ctx.globalAlpha = fade * 0.35;
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.4, size * (1 + progress * 1.5) * 2.1), 0, TAU);
      ctx.fill();
      ctx.globalAlpha = fade;
      ctx.fillStyle = particle.kind === 'ember' ? particle.color : '#FFE9AE';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.8, size * (1 - progress * 0.35)), 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  private paintVignette(g: CanvasRenderingContext2D, width: number, height: number): void {
    const vignette = g.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.24,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.74,
    );
    vignette.addColorStop(0, 'rgba(6,3,4,0)');
    vignette.addColorStop(1, 'rgba(0,20,35,0.3)');
    g.fillStyle = vignette;
    g.fillRect(0, 0, width, height);
  }

  private drawForeground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const drawn = this.foregroundLayer.draw(ctx, width, height, 'vignette', (g) => this.paintVignette(g, width, height));
    if (!drawn) this.paintVignette(ctx, width, height);
  }
}
