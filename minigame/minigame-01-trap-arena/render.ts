import { LayerCache } from '../layerCache';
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

interface AmbientEmber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  warm: boolean;
  wobble: number;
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

const COLLAPSE_TIME = 0.75;
const FALL_TIME = 0.9;
const BLAST_TIME = 0.9;

const drawBomb = (ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number): void => {
  ctx.save();
  ctx.fillStyle = 'rgba(20,8,6,0.85)';
  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.06, size * 0.28, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#FFD27A';
  ctx.lineWidth = Math.max(1, size * 0.07);
  ctx.beginPath();
  ctx.moveTo(cx + size * 0.14, cy - size * 0.18);
  ctx.quadraticCurveTo(cx + size * 0.26, cy - size * 0.42, cx + size * 0.4, cy - size * 0.3);
  ctx.stroke();
  ctx.restore();
};

/** Retakan hitam dari tengah ke tepi yang memanjang menjelang runtuh. */
const drawFractures = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seed: number,
  progress: number,
): void => {
  const cx = x + size / 2;
  const cy = y + size / 2;
  ctx.save();
  ctx.strokeStyle = 'rgba(8,4,3,0.92)';
  ctx.lineWidth = Math.max(1.5, size * (0.02 + progress * 0.025));
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * TAU + 0.4 + hash(seed + i) * 0.5;
    const reach = size * 0.5 * Math.min(1, 0.3 + progress);
    const bend = (hash(seed + i * 5) - 0.5) * size * 0.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(
      cx + Math.cos(angle) * reach * 0.5 - Math.sin(angle) * bend,
      cy + Math.sin(angle) * reach * 0.5 + Math.cos(angle) * bend,
    );
    ctx.lineTo(cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach);
    ctx.stroke();
  }
  ctx.restore();
};

const drawSkull = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  glowing: boolean,
): void => {
  ctx.save();
  ctx.translate(cx, cy);
  if (glowing) {
    ctx.shadowColor = 'rgba(255,138,61,0.7)';
    ctx.shadowBlur = size * 0.6;
  }
  ctx.fillStyle = 'rgba(23,13,10,0.48)';
  ctx.strokeStyle = glowing ? 'rgba(255,200,120,0.78)' : 'rgba(255,196,128,0.34)';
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

  ctx.fillStyle = glowing ? 'rgba(255,177,61,0.75)' : 'rgba(12,7,6,0.72)';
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

const drawCracks = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  seed: number,
  color: string,
  width: number,
  glow: boolean,
): void => {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  if (glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = size * 0.12;
  }
  const crackCount = 2 + Math.floor(hash(seed * 1.7) * 2);
  for (let c = 0; c < crackCount; c += 1) {
    const startX = x + size * (0.15 + hash(seed + c * 8.3) * 0.7);
    const startY = y + size * (0.12 + hash(seed + c * 11.7) * 0.2);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    let px = startX;
    let py = startY;
    const segments = 3 + Math.floor(hash(seed + c * 2.1) * 3);
    for (let s = 0; s < segments; s += 1) {
      const nx = startX + (hash(seed + c * 19 + s * 4.7) - 0.5) * size * 0.48;
      const ny = startY + (s + 1) * (size * 0.09) + hash(seed + c * 5 + s) * size * 0.05;
      const midX = (px + nx) / 2 + (hash(seed + s * 3.1) - 0.5) * size * 0.1;
      const midY = (py + ny) / 2;
      ctx.quadraticCurveTo(midX, midY, nx, ny);
      px = nx;
      py = ny;
    }
    ctx.stroke();
  }
  ctx.restore();
};

const spawnEmber = (width: number, height: number): AmbientEmber => {
  const maxLife = 3.2 + Math.random() * 4.8;
  return {
    x: Math.random() * width,
    y: height + Math.random() * 30,
    vx: (Math.random() - 0.5) * 17,
    vy: -13 - Math.random() * 28,
    size: 0.9 + Math.random() * 2.6,
    life: maxLife,
    maxLife,
    warm: Math.random() > 0.28,
    wobble: Math.random() * TAU,
  };
};

/**
 * Pure canvas layer. It never mutates the game state; it only reads a snapshot
 * and paints it. Ambient embers live here because they are presentation, not
 * gameplay.
 */
export class TrapArenaRenderer {
  private embers: AmbientEmber[] = [];
  private lastWidth = 0;
  private lastHeight = 0;
  private boardCanvas: HTMLCanvasElement | null = null;
  private boardContext: CanvasRenderingContext2D | null = null;
  private boardKey = '';
  private boardSignature = '';

  draw(ctx: CanvasRenderingContext2D, state: GameState, frame: RendererFrame): void {
    const { width, height, dt, time, reducedMotion } = frame;
    const geometry = this.computeGeometry(frame, state.gridSize);

    this.updateEmbers(width, height, dt, reducedMotion);
    this.drawLava(ctx, width, height, time, geometry, reducedMotion);

    const shakeAmount = reducedMotion ? 0 : state.shake;
    const shakeX = Math.sin(time * 71.3) * shakeAmount;
    const shakeY = Math.cos(time * 53.7) * shakeAmount * 0.7;

    ctx.save();
    ctx.translate(shakeX, shakeY);
    this.drawBoardCached(ctx, state, geometry, frame);
    this.drawDynamicTiles(ctx, state, geometry, time);
    this.drawPlayers(ctx, state, geometry, time);
    this.drawParticles(ctx, state, geometry);
    ctx.restore();

    this.drawForeground(ctx, width, height, time, reducedMotion);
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
        this.drawTile(boardContext, tile, x, y, size, frame.time);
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
  ): void {
    const gap = Math.max(1.5, geometry.tileSize * 0.03);
    this.drawLavaPits(ctx, state, geometry, time);
    for (const tile of state.tiles) {
      const isAnimatingIn = tile.state === 'SAFE' && tile.appearProgress < 1;
      if (tile.state === 'SAFE' && !isAnimatingIn) continue;
      const x = geometry.boardX + tile.col * geometry.tileSize + gap;
      const y = geometry.boardY + tile.row * geometry.tileSize + gap;
      const size = geometry.tileSize - gap * 2;
      if (tile.state === 'BROKEN') {
        if (tile.collapseAge < COLLAPSE_TIME) this.drawFallingSlab(ctx, tile, x, y, size);
        continue;
      }
      this.drawTile(ctx, tile, x, y, size, time);
    }
  }

  private computeGeometry(frame: RendererFrame, gridSize: number): BoardGeometry {
    const { width, height, topInset, bottomInset, leftInset, rightInset } = frame;
    const compact = width < 640;
    const sidePadding = compact ? 12 : 22;
    const topPadding = Math.max(8, compact ? 10 : 14);
    const bottomPadding = Math.max(8, compact ? 10 : 14);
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

  private updateEmbers(width: number, height: number, dt: number, reducedMotion: boolean): void {
    if (width !== this.lastWidth || height !== this.lastHeight) {
      this.embers = [];
      this.lastWidth = width;
      this.lastHeight = height;
    }

    const targetCount = reducedMotion ? 16 : clamp(Math.round((width * height) / 19000), 28, 76);
    const spawnRate = reducedMotion ? 4 : 13;
    if (this.embers.length < targetCount && Math.random() < dt * spawnRate) {
      this.embers.push(spawnEmber(width, height));
    }

    for (const ember of this.embers) {
      ember.life -= dt;
      ember.wobble += dt * 2.2;
      ember.x += (ember.vx + Math.sin(ember.wobble) * 8) * dt;
      ember.y += ember.vy * dt;
      ember.vy *= 1 - dt * 0.06;
      if (ember.life <= 0) {
        ember.life = 0;
      }
    }

    this.embers = this.embers.filter((ember) => ember.life > 0);
    if (this.embers.length < targetCount && Math.random() < dt * spawnRate * 0.5) {
      this.embers.push(spawnEmber(width, height));
    }
  }

  private readonly lavaBase = new LayerCache();
  private readonly lavaGlow = new LayerCache();
  private readonly foregroundLayer = new LayerCache();

  private paintLavaBase(g: CanvasRenderingContext2D, width: number, height: number): void {
    const base = g.createLinearGradient(0, 0, 0, height);
    base.addColorStop(0, '#100607');
    base.addColorStop(0.45, '#1d0908');
    base.addColorStop(0.78, '#2b0d08');
    base.addColorStop(1, '#150607');
    g.fillStyle = base;
    g.fillRect(0, 0, width, height);
  }

  /** Cahaya lahar pada intensitas puncak. Denyutnya dibuat dengan globalAlpha, bukan menggambar ulang gradien. */
  private paintLavaGlow(g: CanvasRenderingContext2D, width: number, height: number, geometry: BoardGeometry): void {
    const bottomGlow = g.createRadialGradient(width * 0.5, height * 1.04, 0, width * 0.5, height * 1.04, Math.max(width, height) * 0.72);
    bottomGlow.addColorStop(0, 'rgba(255,112,38,0.6)');
    bottomGlow.addColorStop(0.4, 'rgba(180,44,12,0.22)');
    bottomGlow.addColorStop(1, 'rgba(20,5,5,0)');
    g.fillStyle = bottomGlow;
    g.fillRect(0, 0, width, height);

    const leftGlow = g.createRadialGradient(width * 0.04, height * 0.48, 0, width * 0.04, height * 0.48, width * 0.48);
    leftGlow.addColorStop(0, 'rgba(255,137,46,0.24)');
    leftGlow.addColorStop(1, 'rgba(20,5,5,0)');
    g.fillStyle = leftGlow;
    g.fillRect(0, 0, width * 0.52, height);

    const rightGlow = g.createRadialGradient(width * 0.96, height * 0.62, 0, width * 0.96, height * 0.62, width * 0.46);
    rightGlow.addColorStop(0, 'rgba(220,65,18,0.24)');
    rightGlow.addColorStop(1, 'rgba(20,5,5,0)');
    g.fillStyle = rightGlow;
    g.fillRect(width * 0.5, 0, width * 0.5, height);

    const cx = geometry.boardX + geometry.boardSize / 2;
    const cy = geometry.boardY + geometry.boardSize + 12;
    const boardGlow = g.createRadialGradient(cx, cy, 0, cx, cy, geometry.boardSize * 0.66);
    boardGlow.addColorStop(0, 'rgba(255,104,34,0.38)');
    boardGlow.addColorStop(0.55, 'rgba(180,43,12,0.11)');
    boardGlow.addColorStop(1, 'rgba(20,5,5,0)');
    g.fillStyle = boardGlow;
    g.fillRect(cx - geometry.boardSize * 0.7, cy - geometry.boardSize * 0.7, geometry.boardSize * 1.4, geometry.boardSize * 1.4);
  }

  private drawLava(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    geometry: BoardGeometry,
    reducedMotion: boolean,
  ): void {
    const pulse = reducedMotion ? 0.5 : 0.5 + Math.sin(time * 1.4) * 0.18;
    const glowKey = `${Math.round(geometry.boardX)},${Math.round(geometry.boardY)},${Math.round(geometry.boardSize)}`;
    const ok =
      this.lavaBase.draw(ctx, width, height, 'base', (g) => this.paintLavaBase(g, width, height)) &&
      this.lavaGlow.draw(ctx, width, height, glowKey, (g) => this.paintLavaGlow(g, width, height, geometry), 0.55 + pulse * 0.45);
    if (!ok) {
      this.paintLavaBase(ctx, width, height);
      this.paintLavaGlow(ctx, width, height, geometry);
    }

    // Slow lava veins in the moat around the arena.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i += 1) {
      const baseY = height * (0.18 + i * 0.12);
      ctx.beginPath();
      for (let x = -20; x <= width + 20; x += 18) {
        const y =
          baseY +
          Math.sin(x * 0.012 + time * (0.24 + i * 0.018) + i * 1.7) * (12 + i * 2.4) +
          Math.cos(x * 0.024 - time * 0.17) * 4;
        if (x === -20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,151,65,0.18)' : 'rgba(255,93,33,0.1)';
      ctx.lineWidth = i % 3 === 0 ? 1.8 : 1.1;
      ctx.stroke();
    }
    ctx.restore();

    // Embers.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const ember of this.embers) {
      const alpha = clamp(ember.life / ember.maxLife, 0, 1);
      const alphaCurve = Math.sin(alpha * Math.PI) * 0.82;
      const radius = ember.size;
      const color = ember.warm ? '255,168,74' : '255,111,46';
      ctx.fillStyle = `rgba(${color},${alphaCurve * 0.16})`;
      ctx.beginPath();
      ctx.arc(ember.x, ember.y, radius * 5.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(${color},${alphaCurve * 0.55})`;
      ctx.beginPath();
      ctx.arc(ember.x, ember.y, radius * 1.8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(255,233,188,${alphaCurve})`;
      ctx.beginPath();
      ctx.arc(ember.x, ember.y, radius * 0.7, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBoardBase(
    ctx: CanvasRenderingContext2D,
    geometry: BoardGeometry,
    gridSize: number,
  ): void {
    const { boardX, boardY, boardSize, tileSize } = geometry;
    const pad = clamp(tileSize * 0.11, 7, 14);
    const outerRadius = clamp(tileSize * 0.18, 9, 18);

    ctx.save();
    roundedRectPath(
      ctx,
      boardX - pad,
      boardY - pad,
      boardSize + pad * 2,
      boardSize + pad * 2,
      outerRadius,
    );
    const frame = ctx.createLinearGradient(0, boardY - pad, 0, boardY + boardSize + pad);
    frame.addColorStop(0, '#4b332b');
    frame.addColorStop(0.18, '#2a1a17');
    frame.addColorStop(0.82, '#211311');
    frame.addColorStop(1, '#100908');
    ctx.fillStyle = frame;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundedRectPath(
      ctx,
      boardX - pad,
      boardY - pad,
      boardSize + pad * 2,
      boardSize + pad * 2,
      outerRadius,
    );
    ctx.strokeStyle = 'rgba(255,214,170,0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    roundedRectPath(
      ctx,
      boardX - pad + 3,
      boardY - pad + 3,
      boardSize + pad * 2 - 6,
      boardSize + pad * 2 - 6,
      outerRadius - 2,
    );
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Corner rivets give the slab a constructed, physical feel.
    for (const [rx, ry] of [
      [boardX - pad * 0.45, boardY - pad * 0.45],
      [boardX + boardSize + pad * 0.45, boardY - pad * 0.45],
      [boardX - pad * 0.45, boardY + boardSize + pad * 0.45],
      [boardX + boardSize + pad * 0.45, boardY + boardSize + pad * 0.45],
    ] as const) {
      const rivet = ctx.createRadialGradient(rx, ry, 0, rx, ry, pad * 0.3);
      rivet.addColorStop(0, 'rgba(255,215,170,0.48)');
      rivet.addColorStop(0.5, 'rgba(117,82,63,0.55)');
      rivet.addColorStop(1, 'rgba(17,9,8,0.25)');
      ctx.fillStyle = rivet;
      ctx.beginPath();
      ctx.arc(rx, ry, pad * 0.28, 0, TAU);
      ctx.fill();
    }

    roundedRectPath(ctx, boardX, boardY, boardSize, boardSize, clamp(tileSize * 0.05, 3, 8));
    const grout = ctx.createLinearGradient(0, boardY, 0, boardY + boardSize);
    grout.addColorStop(0, '#150c0a');
    grout.addColorStop(1, '#251410');
    ctx.fillStyle = grout;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,193,128,0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Small hazard ticks on the outer frame, aligned to the grid.
    ctx.globalAlpha = 0.45;
    for (let i = 0; i < gridSize; i += 1) {
      const x = boardX + (i + 0.5) * tileSize;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,177,61,0.55)' : 'rgba(0,0,0,0.35)';
      ctx.fillRect(x - tileSize * 0.06, boardY - pad * 0.76, tileSize * 0.12, 2);
      ctx.fillRect(x - tileSize * 0.06, boardY + boardSize + pad * 0.7, tileSize * 0.12, 2);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private drawTile(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    x: number,
    y: number,
    size: number,
    time: number,
  ): void {
    const radius = Math.max(2, size * 0.07);

    if (tile.state === 'EXPLODING') {
      const flash = 0.8 + Math.sin(time * 55 + tile.visualSeed) * 0.18;
      roundedRectPath(ctx, x, y, size, size, radius);
      ctx.fillStyle = `rgba(255,229,162,${flash})`;
      ctx.fill();
      const core = ctx.createRadialGradient(
        x + size / 2,
        y + size / 2,
        0,
        x + size / 2,
        y + size / 2,
        size * 0.72,
      );
      core.addColorStop(0, `rgba(255,255,245,${flash})`);
      core.addColorStop(0.35, 'rgba(255,209,92,0.95)');
      core.addColorStop(0.72, 'rgba(255,107,44,0.7)');
      core.addColorStop(1, 'rgba(255,73,26,0)');
      ctx.fillStyle = core;
      ctx.fillRect(x - size * 0.3, y - size * 0.3, size * 1.6, size * 1.6);
      return;
    }

    const warning = tile.state === 'WARNING';
    const crumbling = warning && tile.hazard === 'collapse';
    const progress = warning
      ? 1 - clamp(tile.timer / Math.max(tile.warningDuration, 0.01), 0, 1)
      : 0;
    const appear = tile.appearProgress < 1 ? easeOutBack(tile.appearProgress) : 1;
    const shade = 0.9 + hash(tile.visualSeed * 1.9) * 0.18;
    const topR = Math.round(96 * shade);
    const topG = Math.round(76 * shade);
    const topB = Math.round(65 * shade);
    const bottomR = Math.round(53 * shade);
    const bottomG = Math.round(41 * shade);
    const bottomB = Math.round(37 * shade);

    ctx.save();
    const centerX = x + size / 2;
    const centerY = y + size / 2;
    ctx.translate(centerX, centerY);
    ctx.scale(appear, appear);
    ctx.translate(-centerX, -centerY);

    if (crumbling) {
      // Ubin goyang makin kuat menjelang runtuh.
      ctx.translate(Math.sin(time * 47 + tile.visualSeed) * size * 0.022 * progress, 0);
    }

    if (warning && !crumbling) {
      const pulse = 0.5 + Math.sin(time * 17 + tile.visualSeed) * 0.5;
      ctx.shadowColor = `rgba(255,82,36,${0.4 + pulse * 0.3})`;
      ctx.shadowBlur = size * 0.24;
    }

    roundedRectPath(ctx, x, y, size, size, radius);
    const stone = ctx.createLinearGradient(x, y, x, y + size);
    if (crumbling) {
      stone.addColorStop(0, '#a9783f');
      stone.addColorStop(0.55, '#76502b');
      stone.addColorStop(1, '#45301c');
    } else if (warning) {
      stone.addColorStop(0, `rgb(${Math.round(142 + 18 * Math.sin(time * 14))},72,48)`);
      stone.addColorStop(0.55, '#79301f');
      stone.addColorStop(1, '#441a14');
    } else {
      stone.addColorStop(0, `rgb(${topR},${topG},${topB})`);
      stone.addColorStop(0.58, `rgb(${Math.round(topR * 0.77)},${Math.round(topG * 0.77)},${Math.round(topB * 0.77)})`);
      stone.addColorStop(1, `rgb(${bottomR},${bottomG},${bottomB})`);
    }
    ctx.fillStyle = stone;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Chipped bevel built from contrasting strokes.
    ctx.lineWidth = Math.max(1, size * 0.035);
    ctx.strokeStyle = warning ? 'rgba(255,213,176,0.36)' : 'rgba(255,232,202,0.16)';
    ctx.beginPath();
    ctx.moveTo(x + radius, y + 1);
    ctx.lineTo(x + size - radius, y + 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 1, y + radius);
    ctx.lineTo(x + 1, y + size - radius);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.moveTo(x + radius, y + size - 1);
    ctx.lineTo(x + size - radius, y + size - 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + size - 1, y + radius);
    ctx.lineTo(x + size - 1, y + size - radius);
    ctx.stroke();

    ctx.strokeStyle = warning ? 'rgba(255,104,65,0.55)' : 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1;
    roundedRectPath(ctx, x + size * 0.1, y + size * 0.1, size * 0.8, size * 0.8, radius * 0.65);
    ctx.stroke();

    // Speckles and cracks make every slab feel carved rather than flat.
    ctx.fillStyle = 'rgba(255,225,190,0.07)';
    for (let i = 0; i < 3; i += 1) {
      const px = x + size * (0.18 + hash(tile.visualSeed + i * 2.3) * 0.64);
      const py = y + size * (0.18 + hash(tile.visualSeed + i * 7.1) * 0.64);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.7, size * 0.012), 0, TAU);
      ctx.fill();
    }

    drawCracks(
      ctx,
      x,
      y,
      size,
      tile.visualSeed,
      warning ? 'rgba(255,211,154,0.85)' : 'rgba(23,13,10,0.4)',
      warning ? Math.max(1, size * 0.018) : Math.max(0.7, size * 0.01),
      warning,
    );

    if (tile.cursed) {
      if (warning) {
        const pulse = 0.55 + Math.sin(time * 19) * 0.45;
        ctx.fillStyle = `rgba(255,78,38,${0.18 + pulse * 0.16})`;
        roundedRectPath(ctx, x + size * 0.04, y + size * 0.04, size * 0.92, size * 0.92, radius);
        ctx.fill();
      }
      drawSkull(ctx, x + size / 2, y + size / 2, size * 0.56, warning);
    }

    if (crumbling) {
      drawFractures(ctx, x, y, size, tile.visualSeed, progress);
      ctx.strokeStyle = 'rgba(255,214,102,0.95)';
      ctx.lineWidth = Math.max(1.5, size * 0.035);
      ctx.setLineDash([size * 0.11, size * 0.08]);
      roundedRectPath(ctx, x + 1.5, y + 1.5, size - 3, size - 3, radius);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (warning) {
      if (!tile.cursed) drawBomb(ctx, x + size / 2, y + size / 2, size * 0.56);
      const blink = 0.55 + Math.sin(time * 20 + tile.visualSeed) * 0.35;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ringRadius = size * (0.12 + progress * 0.56);
      ctx.strokeStyle = `rgba(255,240,220,${(1 - progress) * blink})`;
      ctx.lineWidth = Math.max(1.5, size * 0.03);
      ctx.beginPath();
      ctx.arc(x + size / 2, y + size / 2, ringRadius, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,77,36,${(1 - progress) * 0.6})`;
      ctx.lineWidth = Math.max(1, size * 0.02);
      ctx.beginPath();
      ctx.arc(x + size / 2, y + size / 2, ringRadius * 0.72, 0, TAU);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = `rgba(255,96,48,${0.35 + blink * 0.6})`;
      ctx.lineWidth = Math.max(1.5, size * 0.035);
      roundedRectPath(ctx, x + 1.5, y + 1.5, size - 3, size - 3, radius);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Lava oranye penuh mengisi lubang. Lubang bersebelahan menyatu tanpa sekat,
   * dan bayangan tipis di tepi lantai membuat permukaannya tampak lebih rendah.
   */
  private drawLavaPits(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    geometry: BoardGeometry,
    time: number,
  ): void {
    const { boardX, boardY, tileSize } = geometry;
    const n = state.gridSize;
    const gap = Math.max(1.5, tileSize * 0.03);
    const broken = (col: number, row: number): boolean =>
      col >= 0 && row >= 0 && col < n && row < n && state.tiles[row * n + col].state === 'BROKEN';

    // Bentuk gabungan semua lubang.
    const pits = new Path2D();
    let any = false;
    for (const tile of state.tiles) {
      if (tile.state !== 'BROKEN') continue;
      any = true;
      const { col, row } = tile;
      const x = boardX + col * tileSize;
      const y = boardY + row * tileSize;
      const size = tileSize - gap * 2;
      pits.rect(x + gap, y + gap, size, size);
      // Tutup celah nat menuju lubang tetangga.
      if (broken(col + 1, row)) pits.rect(x + tileSize - gap, y + gap, gap * 2, size);
      if (broken(col, row + 1)) pits.rect(x + gap, y + tileSize - gap, size, gap * 2);
      if (broken(col + 1, row) && broken(col, row + 1) && broken(col + 1, row + 1)) {
        pits.rect(x + tileSize - gap, y + tileSize - gap, gap * 2, gap * 2);
      }
    }
    if (!any) return;

    ctx.save();
    ctx.clip(pits);
    ctx.fillStyle = '#ff7a0f';
    ctx.fillRect(boardX, boardY, geometry.boardSize, geometry.boardSize);

    // Gumpalan terang bergerak pelan, posisinya mengikuti papan agar menyambung.
    for (let i = 0; i < n * n * 2; i += 1) {
      const bx = boardX + (hash(i * 3.7) * n + Math.sin(time * 0.5 + i) * 0.18) * tileSize;
      const by = boardY + (hash(i * 9.1) * n + Math.cos(time * 0.4 + i * 1.7) * 0.18) * tileSize;
      const br = tileSize * (0.14 + hash(i * 5.3) * 0.2);
      const glow = ctx.createRadialGradient(bx, by, 0, bx, by, br);
      glow.addColorStop(0, i % 3 === 0 ? 'rgba(255,214,70,0.85)' : 'rgba(255,162,28,0.8)');
      glow.addColorStop(1, 'rgba(255,122,15,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(bx - br, by - br, br * 2, br * 2);
    }

    // Bayangan lantai di atas permukaan lava (kesan jurang, tanpa dinding).
    const depth = tileSize * 0.24;
    const shadow = (x0: number, y0: number, x1: number, y1: number, alpha: number,
      rx: number, ry: number, rw: number, rh: number): void => {
      const fade = ctx.createLinearGradient(x0, y0, x1, y1);
      fade.addColorStop(0, `rgba(60,12,0,${alpha})`);
      fade.addColorStop(1, 'rgba(60,12,0,0)');
      ctx.fillStyle = fade;
      ctx.fillRect(rx, ry, rw, rh);
    };
    for (const tile of state.tiles) {
      if (tile.state !== 'BROKEN') continue;
      const { col, row } = tile;
      const x = boardX + col * tileSize;
      const y = boardY + row * tileSize;
      if (!broken(col, row - 1)) {
        shadow(0, y, 0, y + depth, 0.85, x, y, tileSize, depth);
      }
      if (!broken(col - 1, row)) {
        shadow(x, 0, x + depth, 0, 0.6, x, y, depth, tileSize);
      }
      if (!broken(col + 1, row)) {
        shadow(x + tileSize, 0, x + tileSize - depth * 0.6, 0, 0.35, x + tileSize - depth, y, depth, tileSize);
      }
      if (!broken(col, row + 1)) {
        shadow(0, y + tileSize, 0, y + tileSize - depth * 0.6, 0.35, x, y + tileSize - depth, tileSize, depth);
      }
    }
    ctx.restore();
  }

  /** Ubin pecah jadi empat bongkah kotak yang berputar, mengecil, lalu lenyap. */
  private drawFallingSlab(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    x: number,
    y: number,
    size: number,
  ): void {
    const half = size / 2;
    const cx = x + half;
    const cy = y + half;
    const shade = 0.9 + hash(tile.visualSeed * 1.9) * 0.18;

    for (let i = 0; i < 4; i += 1) {
      const delay = hash(tile.visualSeed + i * 4.1) * 0.14;
      const t = clamp((tile.collapseAge - delay) / (COLLAPSE_TIME - delay), 0, 1);
      const fall = t * t;
      const scale = 1 - fall * 0.82;
      const pieceX = x + (i % 2) * half + half / 2;
      const pieceY = y + Math.floor(i / 2) * half + half / 2;

      ctx.save();
      ctx.globalAlpha = 1 - clamp((t - 0.65) / 0.35, 0, 1);
      ctx.translate(pieceX + (cx - pieceX) * fall * 0.7, pieceY + (cy - pieceY) * fall * 0.7);
      ctx.rotate((hash(tile.visualSeed + i) - 0.5) * 2.4 * fall);
      ctx.scale(scale, scale);
      const side = half - fall * size * 0.04;
      // Sisi tebal bongkah memberi kesan jatuh ke bawah.
      ctx.fillStyle = '#24140f';
      ctx.fillRect(-side / 2, -side / 2 + size * 0.07 * Math.min(1, t * 3), side, side);
      ctx.fillStyle = `rgb(${Math.round(92 * shade)},${Math.round(72 * shade)},${Math.round(62 * shade)})`;
      ctx.fillRect(-side / 2, -side / 2, side, side);
      ctx.strokeStyle = 'rgba(10,5,4,0.7)';
      ctx.lineWidth = Math.max(1, size * 0.015);
      ctx.strokeRect(-side / 2, -side / 2, side, side);
      ctx.fillStyle = `rgba(0,0,0,${fall * 0.75})`;
      ctx.fillRect(-side / 2, -side / 2, side, side);
      ctx.restore();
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
    const stride = Math.sin(player.walkPhase);

    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.arc(px + radius * 0.14, py + radius * 0.2, radius, 0, TAU);
    ctx.fill();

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
    this.drawStickman(ctx, player, radius, stride, 0, motion);
    ctx.restore();

    ctx.save();
    const label = player.shortName;
    ctx.font = `700 ${Math.max(8, Math.round(tileSize * 0.11))}px "Space Grotesk", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelWidth = ctx.measureText(label).width + tileSize * 0.12;
    const labelHeight = Math.max(12, tileSize * 0.16);
    const labelY = py - radius * 1.55;
    roundedRectPath(ctx, px - labelWidth / 2, labelY - labelHeight / 2, labelWidth, labelHeight, labelHeight / 2);
    ctx.fillStyle = 'rgba(14,8,7,0.78)';
    ctx.fill();
    ctx.fillStyle = player.color;
    ctx.fillText(label, px, labelY + 0.5);
    ctx.restore();
  }

  /**
   * Stickman dilihat dari atas, menghadap +x. Ayunan `stride` (-1..1) menggerakkan
   * kaki dan tangan berlawanan; `spread` (0..1) dipakai saat jatuh meronta.
   */
  private drawStickman(
    ctx: CanvasRenderingContext2D,
    player: Player,
    r: number,
    stride: number,
    spread: number,
    motion: number,
  ): void {
    // Gemuk: kaki dan tangan pendek-tebal, badan bulat, kepala besar.
    const legWidth = r * 0.42;
    const armWidth = r * 0.38;
    const limbs: Array<{ width: number; points: number[] }> = [];
    for (const side of [-1, 1]) {
      const step = stride * side;
      // Campur pose sikap siap (lurus, rapat, simetris) dengan pose berjalan.
      const pose = (attention: number[], walking: number[]): number[] =>
        attention.map((value, i) => r * (value + (walking[i] - value) * motion));
      limbs.push({
        width: legWidth,
        points: pose(
          [-0.1, side * 0.22, 0, side * 0.22, 0.1, side * 0.22],
          [
            -0.15, side * 0.3,
            step * 0.55 - spread * 0.6 - 0.1, side * (0.46 + spread * 0.3),
            step * 1.05 - spread * 1.05 - 0.05, side * (0.48 + spread * 0.45),
          ],
        ),
      });
      limbs.push({
        width: armWidth,
        points: pose(
          [-0.14, side * 0.66, -0.1, side * 1.02, 0.3, side * 1.02],
          [
            -0.05, side * 0.55,
            -step * 0.3 + spread * 0.3, side * (0.98 + spread * 0.02),
            -step * 0.7 + spread * 0.75 + 0.12, side * (1.02 + spread * 0.04),
          ],
        ),
      });
    }

    const edge = Math.max(2.5, r * 0.14);
    const outline = 'rgba(14,8,7,0.85)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const { width, points } of limbs) {
      const [ax, ay, bx, by, cx, cy] = points;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx, cy);
      ctx.strokeStyle = outline;
      ctx.lineWidth = width + edge;
      ctx.stroke();
      ctx.strokeStyle = player.color;
      ctx.lineWidth = width;
      ctx.stroke();
    }

    const blob = (x: number, rx: number, ry: number, fill: string): void => {
      ctx.fillStyle = fill;
      ctx.strokeStyle = outline;
      ctx.lineWidth = edge / 2;
      ctx.beginPath();
      ctx.ellipse(x, 0, rx, ry, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    };
    blob(-r * 0.14, r * 0.66, r * 0.82, player.deepColor); // badan
    blob(r * 0.08, r * 0.66, r * 0.66, player.color); // kepala

    // Kilap ubun-ubun dan dua mata supaya arah hadap jelas.
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.08, -r * 0.24, r * 0.22, r * 0.15, -0.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(r * 0.45, side * r * 0.23, r * 0.09, r * 0.14, side * -0.35, 0, TAU);
      ctx.fill();
    }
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
    const darkness = clamp(t * 0.85, 0, 0.8);
    ctx.filter = `brightness(${1 - darkness})`;
    this.drawStickman(ctx, player, player.radius * tileSize, Math.sin(player.deathAge * 22) * 0.5, clamp(t * 4, 0, 1), 1);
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
    // kepala terpental ke belakang
    ctx.fillStyle = player.color;
    ctx.beginPath();
    ctx.arc(-Math.cos(player.facing) * out * r * 2.2, -Math.sin(player.facing) * out * r * 2.2, r * 0.66 * (1 - t * 0.3), 0, TAU);
    ctx.fill();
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
    vignette.addColorStop(0.72, 'rgba(6,3,4,0.14)');
    vignette.addColorStop(1, 'rgba(4,2,3,0.6)');
    g.fillStyle = vignette;
    g.fillRect(0, 0, width, height);
  }

  private drawForeground(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    time: number,
    reducedMotion: boolean,
  ): void {
    const drawn = this.foregroundLayer.draw(ctx, width, height, 'vignette', (g) => this.paintVignette(g, width, height));
    if (!drawn) this.paintVignette(ctx, width, height);

    if (!reducedMotion) {
      const glow = ctx.createLinearGradient(0, height * 0.82, 0, height);
      glow.addColorStop(0, 'rgba(255,110,38,0)');
      glow.addColorStop(1, `rgba(255,94,30,${0.05 + Math.sin(time * 1.6) * 0.018})`);
      ctx.fillStyle = glow;
      ctx.fillRect(0, height * 0.82, width, height * 0.18);
    }
  }
}


