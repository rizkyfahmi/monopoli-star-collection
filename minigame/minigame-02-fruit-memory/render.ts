import type {
  BoardGeometry,
  FruitKind,
  GameState,
  GridTile,
  Particle,
  Player,
} from './types';

export interface ArenaRenderOptions {
  width: number;
  height: number;
  dt: number;
  time: number;
  topInset: number;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
  reducedMotion: boolean;
}

const TAU = Math.PI * 2;
const DISPLAY_FONT = '"Bricolage Grotesque", system-ui, sans-serif';
const BODY_FONT = '"Space Grotesk", system-ui, sans-serif';
const FALL_SECONDS = 0.9;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hash = (value: number): number => {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const withAlpha = (hex: string, alpha: number): string => {
  let value = hex.replace('#', '');
  if (value.length === 3) {
    value = value
      .split('')
      .map((char) => char + char)
      .join('');
  }
  const integer = Number.parseInt(value, 16);
  if (!Number.isFinite(integer)) return hex;
  const r = (integer >> 16) & 255;
  const g = (integer >> 8) & 255;
  const b = integer & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const roundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};

const fillRounded = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fill: string | CanvasGradient,
): void => {
  roundedRect(ctx, x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
};

const strokeRounded = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  stroke: string,
  lineWidth: number,
): void => {
  roundedRect(ctx, x, y, width, height, radius);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
};

const starPath = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outer: number,
  inner: number,
  points: number,
  rotation: number,
): void => {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = rotation + (i / (points * 2)) * TAU;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
};

/* ------------------------------------------------------------------ */
/* Fruit illustrations                                                  */
/* ------------------------------------------------------------------ */

const fruitStroke = (size: number): number => Math.max(1, size * 0.032);

const drawFruitIcon = (
  ctx: CanvasRenderingContext2D,
  kind: FruitKind,
  cx: number,
  cy: number,
  size: number,
  rotation = 0,
): void => {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  const s = size;
  const stroke = fruitStroke(s);
  const ink = '#0b2e2a';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (kind) {
    case 'watermelon': {
      ctx.save();
      ctx.rotate(-0.18);
      const r = s * 0.46;
      ctx.beginPath();
      ctx.arc(0, s * 0.1, r, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#43b34f';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, s * 0.1, r * 0.8, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#ff5f6d';
      ctx.fill();
      ctx.fillStyle = '#2d7a39';
      ctx.beginPath();
      ctx.arc(0, s * 0.1, r, Math.PI * 1.04, Math.PI * 1.96);
      ctx.lineTo(r * 0.82, s * 0.1);
      ctx.arc(0, s * 0.1, r * 0.8, Math.PI * 1.96, Math.PI * 1.04, true);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#3b2418';
      for (let i = 0; i < 5; i += 1) {
        const angle = Math.PI * 1.15 + i * 0.18;
        const radius = r * 0.48;
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(angle) * radius,
          s * 0.1 + Math.sin(angle) * radius,
          s * 0.024,
          s * 0.042,
          angle,
          0,
          TAU,
        );
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = s * 0.03;
      ctx.beginPath();
      ctx.arc(0, s * 0.1, r * 0.62, Math.PI * 1.15, Math.PI * 1.5);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'strawberry': {
      ctx.beginPath();
      ctx.moveTo(0, s * 0.47);
      ctx.bezierCurveTo(-s * 0.2, s * 0.33, -s * 0.48, s * 0.1, -s * 0.42, -s * 0.12);
      ctx.bezierCurveTo(-s * 0.37, -s * 0.38, -s * 0.1, -s * 0.42, 0, -s * 0.25);
      ctx.bezierCurveTo(s * 0.1, -s * 0.42, s * 0.37, -s * 0.38, s * 0.42, -s * 0.12);
      ctx.bezierCurveTo(s * 0.48, s * 0.1, s * 0.2, s * 0.33, 0, s * 0.47);
      ctx.closePath();
      ctx.fillStyle = '#f83f54';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.fillStyle = '#ffe6b0';
      for (let i = 0; i < 7; i += 1) {
        const x = (hash(i + 2) - 0.5) * s * 0.58;
        const y = (hash(i + 11) - 0.32) * s * 0.5;
        ctx.beginPath();
        ctx.ellipse(x, y, s * 0.025, s * 0.04, 0, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#39a84b';
      for (let i = 0; i < 5; i += 1) {
        const angle = -Math.PI / 2 + (i - 2) * 0.46;
        ctx.save();
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.35, s * 0.075, s * 0.17, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = stroke * 0.75;
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, -s * 0.27, s * 0.055, 0, TAU);
      ctx.fillStyle = '#2d8a3e';
      ctx.fill();
      break;
    }
    case 'orange': {
      const r = s * 0.43;
      ctx.beginPath();
      ctx.arc(0, s * 0.05, r, 0, TAU);
      ctx.fillStyle = '#ff9f2e';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(201,99,0,0.45)';
      ctx.lineWidth = s * 0.018;
      for (let i = 0; i < 7; i += 1) {
        const angle = (i / 7) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * r * 0.22, s * 0.05 + Math.sin(angle) * r * 0.22);
        ctx.lineTo(Math.cos(angle) * r * 0.9, s * 0.05 + Math.sin(angle) * r * 0.9);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(s * 0.13, -s * 0.39, s * 0.17, s * 0.08, -0.45, 0, TAU);
      ctx.fillStyle = '#33a852';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke * 0.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-s * 0.16, -s * 0.08, s * 0.1, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fill();
      break;
    }
    case 'grape': {
      const grapes: ReadonlyArray<readonly [number, number, number]> = [
        [-0.26, -0.08, 0.18],
        [0.02, -0.1, 0.2],
        [0.29, -0.04, 0.17],
        [-0.14, 0.2, 0.19],
        [0.16, 0.21, 0.19],
        [0.01, 0.42, 0.16],
      ];
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      for (const [gx, gy, gr] of grapes) {
        ctx.beginPath();
        ctx.arc(gx * s, gy * s, gr * s, 0, TAU);
        ctx.fillStyle = '#8a5cf6';
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(s * 0.12, -s * 0.37, s * 0.18, s * 0.08, -0.5, 0, TAU);
      ctx.fillStyle = '#33a852';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.12, -s * 0.2);
      ctx.lineTo(-s * 0.16, -s * 0.38);
      ctx.strokeStyle = '#2f7f45';
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(-s * 0.34, -s * 0.13, s * 0.04, 0, TAU);
      ctx.fill();
      break;
    }
    case 'pineapple': {
      ctx.save();
      ctx.rotate(0.06);
      ctx.beginPath();
      ctx.ellipse(0, s * 0.1, s * 0.32, s * 0.42, 0, 0, TAU);
      ctx.fillStyle = '#ffc02f';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.save();
      roundedRect(ctx, -s * 0.33, -s * 0.32, s * 0.66, s * 0.84, s * 0.28);
      ctx.clip();
      ctx.strokeStyle = 'rgba(164,100,0,0.5)';
      ctx.lineWidth = s * 0.022;
      for (let i = -3; i <= 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-s * 0.45, i * s * 0.17 - s * 0.34);
        ctx.lineTo(s * 0.45, i * s * 0.17 + s * 0.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(s * 0.45, i * s * 0.17 - s * 0.34);
        ctx.lineTo(-s * 0.45, i * s * 0.17 + s * 0.5);
        ctx.stroke();
      }
      ctx.restore();
      for (let i = -2; i <= 2; i += 1) {
        ctx.save();
        ctx.rotate(i * 0.22);
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.23);
        ctx.quadraticCurveTo(-s * 0.09, -s * 0.47, s * 0.01, -s * 0.55);
        ctx.quadraticCurveTo(s * 0.1, -s * 0.4, 0, -s * 0.23);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? '#39ad52' : '#2c9344';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = stroke * 0.65;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      break;
    }
    case 'cherry': {
      ctx.strokeStyle = '#2f7f45';
      ctx.lineWidth = s * 0.05;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * s * 0.16, s * 0.22);
        ctx.quadraticCurveTo(side * s * 0.25, -s * 0.12, s * 0.02, -s * 0.38);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(s * 0.22, -s * 0.34, s * 0.19, s * 0.08, -0.45, 0, TAU);
      ctx.fillStyle = '#39ad52';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke * 0.8;
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(side * s * 0.2, s * 0.25, s * 0.23, 0, TAU);
        ctx.fillStyle = '#e9263d';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = stroke;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(side * s * 0.13, s * 0.17, s * 0.06, 0, TAU);
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.fill();
      }
      break;
    }
    case 'banana': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.43, s * 0.26);
      ctx.bezierCurveTo(-s * 0.5, -s * 0.2, -s * 0.1, -s * 0.46, s * 0.43, -s * 0.31);
      ctx.bezierCurveTo(s * 0.2, -s * 0.12, -s * 0.08, s * 0.06, -s * 0.26, s * 0.33);
      ctx.bezierCurveTo(-s * 0.33, s * 0.36, -s * 0.4, s * 0.34, -s * 0.43, s * 0.26);
      ctx.closePath();
      ctx.fillStyle = '#ffdb4d';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.37, -s * 0.31);
      ctx.lineTo(s * 0.46, -s * 0.33);
      ctx.strokeStyle = '#8a5a3b';
      ctx.lineWidth = s * 0.075;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.34, s * 0.22);
      ctx.quadraticCurveTo(-s * 0.18, -s * 0.08, s * 0.25, -s * 0.23);
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.lineWidth = s * 0.03;
      ctx.stroke();
      break;
    }
    case 'kiwi': {
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.43, 0, TAU);
      ctx.fillStyle = '#8a5a3b';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.36, 0, TAU);
      ctx.fillStyle = '#a6d94b';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.11, 0, TAU);
      ctx.fillStyle = '#fff3cf';
      ctx.fill();
      ctx.fillStyle = '#233d1b';
      for (let i = 0; i < 12; i += 1) {
        const angle = (i / 12) * TAU;
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(angle) * s * 0.23,
          Math.sin(angle) * s * 0.23,
          s * 0.018,
          s * 0.036,
          angle,
          0,
          TAU,
        );
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = s * 0.025;
      for (let i = 0; i < 7; i += 1) {
        const angle = (i / 7) * TAU + 0.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * s * 0.13, Math.sin(angle) * s * 0.13);
        ctx.lineTo(Math.cos(angle) * s * 0.33, Math.sin(angle) * s * 0.33);
        ctx.stroke();
      }
      break;
    }
    case 'mango': {
      ctx.save();
      ctx.rotate(-0.22);
      const body = ctx.createLinearGradient(-s * 0.4, -s * 0.2, s * 0.36, s * 0.3);
      body.addColorStop(0, '#ffd54a');
      body.addColorStop(0.55, '#ffb02e');
      body.addColorStop(1, '#f26a3d');
      ctx.beginPath();
      ctx.ellipse(0, s * 0.06, s * 0.38, s * 0.45, 0.2, 0, TAU);
      ctx.fillStyle = body;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s * 0.17, -s * 0.27, s * 0.16, s * 0.07, -0.55, 0, TAU);
      ctx.fillStyle = '#39ad52';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.1, -s * 0.2);
      ctx.lineTo(s * 0.05, -s * 0.37);
      ctx.strokeStyle = '#7b4a2b';
      ctx.lineWidth = s * 0.05;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-s * 0.13, -s * 0.05, s * 0.09, s * 0.15, -0.4, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'apple': {
      const r = s * 0.4;
      ctx.beginPath();
      ctx.arc(-r * 0.26, s * 0.04, r * 0.78, 0, TAU);
      ctx.arc(r * 0.26, s * 0.04, r * 0.78, 0, TAU);
      ctx.fillStyle = '#ef3e4c';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, s * 0.12, r * 0.82, 0, Math.PI);
      ctx.fillStyle = '#d92f3f';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.26);
      ctx.quadraticCurveTo(s * 0.03, -s * 0.42, s * 0.06, -s * 0.5);
      ctx.strokeStyle = '#6d4327';
      ctx.lineWidth = s * 0.055;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s * 0.21, -s * 0.37, s * 0.17, s * 0.075, -0.5, 0, TAU);
      ctx.fillStyle = '#39ad52';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke * 0.75;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-s * 0.2, -s * 0.04, s * 0.075, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.43)';
      ctx.fill();
      break;
    }
    default:
      break;
  }

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* Renderer                                                             */
/* ------------------------------------------------------------------ */

export class MemoryArenaRenderer {
  draw(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    opts: ArenaRenderOptions,
  ): BoardGeometry {
    const geometry = this.computeGeometry(ctx, state, opts);
    this.drawBackground(ctx, opts);
    this.drawTelevisions(ctx, state, geometry, opts);
    this.drawBoard(ctx, state, geometry, opts);
    this.drawPlayers(ctx, state, geometry, opts);
    this.drawFrontParticles(ctx, state, geometry);
    return geometry;
  }

  private computeGeometry(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    opts: ArenaRenderOptions,
  ): BoardGeometry {
    const { width, height } = opts;
    const top = opts.topInset + 4;
    const bottom = opts.bottomInset + 4;
    const usableHeight = Math.max(130, height - top - bottom);
    const usableWidth = Math.max(
      140,
      width - opts.leftInset - opts.rightInset - 12,
    );

    // Leaves room for the platform rim and its thickness under the tiles.
    const heightLimit = usableHeight * 0.93;
    const widthLimit = usableWidth * 0.985;
    const boardSize = clamp(
      Math.min(heightLimit, widthLimit),
      Math.min(150, usableWidth * 0.52),
      780,
    );
    const boardX = Math.round((width - boardSize) / 2);
    const boardY = Math.round(top + Math.max(0, (height - top - bottom - boardSize) / 2));
    const tileSize = boardSize / state.gridSize;

    ctx.setLineDash([]);
    return {
      boardX,
      boardY,
      boardSize,
      tileSize,
    };
  }

  /** Open sky: the arena and both televisions are floating in it. */
  private drawBackground(
    ctx: CanvasRenderingContext2D,
    opts: ArenaRenderOptions,
  ): void {
    const { width, height, time, reducedMotion } = opts;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#2675cf');
    sky.addColorStop(0.55, '#62b2ee');
    sky.addColorStop(1, '#c4eafc');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    const drift = reducedMotion ? 0 : time;
    for (let i = 0; i < 11; i += 1) {
      const scale = 18 + hash(i + 3) * 34;
      const span = width + scale * 8;
      const x =
        ((hash(i + 41) * span + drift * (5 + hash(i + 9) * 12)) % span) - scale * 4;
      const y = ((i + hash(i + 17) * 0.8) / 11) * height;
      ctx.beginPath();
      for (const [dx, dy, r] of [
        [-1.5, 0.25, 0.7],
        [-0.6, -0.15, 1],
        [0.55, -0.3, 1.15],
        [1.6, 0.2, 0.75],
        [0.2, 0.3, 1.05],
      ] as const) {
        ctx.moveTo(x + dx * scale + r * scale, y + dy * scale);
        ctx.arc(x + dx * scale, y + dy * scale, r * scale, 0, TAU);
      }
      ctx.fillStyle = `rgba(255,255,255,${0.24 + hash(i + 23) * 0.38})`;
      ctx.fill();
    }
  }

  /* ---------------------------------------------------------------- */
  /* Flying televisions                                                */
  /* ---------------------------------------------------------------- */

  private drawTelevisions(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    geometry: BoardGeometry,
    opts: ArenaRenderOptions,
  ): void {
    const { width, height } = opts;
    const { boardX, boardSize, tileSize } = geometry;
    const stickColumn = Math.max(0, opts.leftInset - 12);
    const pad = tileSize * 0.14;
    const free = boardX - pad - stickColumn;

    // Wide screens: TV sits between the sticks and the floor. Narrow screens:
    // it hovers in the gap between the upper and lower stick.
    const roomy = free >= 80;
    const screenHeight = roomy
      ? height * 0.62
      : Math.max(90, height - (stickColumn + 30) * 2);
    const tvWidth = clamp(
      roomy ? free / 1.25 : (boardX - pad - 6) / 1.22,
      40,
      screenHeight * 0.44,
    );
    const centerX = roomy
      ? stickColumn + free / 2
      : (boardX - pad) / 2 + tvWidth * 0.02;
    const centerY = geometry.boardY + boardSize / 2;
    const offset = width / 2 - centerX;

    for (const side of [-1, 1] as const) {
      const bob = opts.reducedMotion
        ? 0
        : Math.sin(opts.time * 1.9 + side) * tvWidth * 0.045;
      this.drawTelevision(
        ctx,
        state,
        opts,
        width / 2 + side * offset,
        centerY + bob,
        tvWidth,
        screenHeight,
        side,
      );
    }
  }

  /**
   * One TV seen from above. It is tilted toward the floor, so the outer edge
   * looks taller than the edge facing the players.
   */
  private drawTelevision(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    opts: ArenaRenderOptions,
    cx: number,
    cy: number,
    w: number,
    h: number,
    side: -1 | 1,
  ): void {
    const time = opts.reducedMotion ? 0 : opts.time;
    const ink = 'rgba(30,22,60,0.85)';
    const outerX = side * w * 0.36;
    const innerX = -side * w * 0.36;
    const outerH = h / 2;
    const innerH = h * 0.43;

    const quad = (inset: number, dx: number, dy: number): void => {
      const ox = outerX - side * inset;
      const ix = innerX + side * inset;
      ctx.beginPath();
      ctx.moveTo(ox + dx, -outerH + inset + dy);
      ctx.lineTo(ix + dx, -innerH + inset * 0.9 + dy);
      ctx.lineTo(ix + dx, innerH - inset * 0.9 + dy);
      ctx.lineTo(ox + dx, outerH - inset + dy);
      ctx.closePath();
    };

    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineJoin = 'round';

    // Soft shadow far below the set sells the altitude.
    quad(0, side * w * 0.12, w * 0.34);
    ctx.fillStyle = 'rgba(20,60,110,0.16)';
    ctx.fill();

    // Machinery strip on the back (outer) edge.
    const gearX = outerX + side * w * 0.03;
    const gearW = w * 0.18;
    const gearLeft = side === 1 ? gearX : gearX - gearW;
    fillRounded(ctx, gearLeft, -h * 0.3, gearW, h * 0.6, gearW * 0.3, '#f28a2e');
    strokeRounded(ctx, gearLeft, -h * 0.3, gearW, h * 0.6, gearW * 0.3, ink, 2);
    ctx.fillStyle = '#ffe45c';
    for (let i = 0; i < 7; i += 1) {
      const y = -h * 0.255 + i * h * 0.075;
      ctx.beginPath();
      ctx.moveTo(gearLeft + gearW * 0.22, y + h * 0.022);
      ctx.lineTo(gearLeft + gearW * 0.78, y);
      ctx.lineTo(gearLeft + gearW * 0.78, y + h * 0.028);
      ctx.lineTo(gearLeft + gearW * 0.22, y + h * 0.05);
      ctx.closePath();
      ctx.fill();
    }
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(gearX + side * gearW, dir * h * 0.09, Math.max(2, w * 0.045), 0, TAU);
      ctx.fillStyle = Math.sin(time * 5 + dir) > 0 ? '#fff6a8' : '#ffb13d';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Casing: thickness first, then the purple face.
    quad(0, side * w * 0.09, w * 0.07);
    ctx.fillStyle = '#4b2a93';
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.stroke();
    quad(0, 0, 0);
    ctx.fillStyle = '#8b5cf6';
    ctx.fill();
    ctx.stroke();

    // Screen.
    const showing =
      state.phase === 'ANNOUNCE' ||
      state.phase === 'CHOOSE' ||
      state.phase === 'REVEAL' ||
      state.phase === 'FINISHED';
    const border = w * 0.075;
    quad(border, 0, 0);
    const glass = ctx.createLinearGradient(-w * 0.36, -h / 2, w * 0.36, h / 2);
    glass.addColorStop(0, '#fffb8a');
    glass.addColorStop(1, '#ffd21f');
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.save();
    quad(border, 0, 0);
    ctx.clip();
    ctx.rotate((side * Math.PI) / 2);
    const size = Math.min(w * 0.68, h * 0.5);
    const target = state.targets[0];
    if (showing && target) {
      const appear =
        state.phase === 'ANNOUNCE'
          ? clamp((state.config.announceSeconds - state.phaseTimeLeft) / 0.22, 0, 1)
          : 1;
      const pop = appear * (1 + Math.sin(appear * Math.PI) * 0.22);
      // Squash across the screen depth to match the tilted glass.
      ctx.scale(1, 0.88);
      // Dark backing keeps yellow fruit readable on the yellow screen.
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.6, 0, TAU);
      ctx.fillStyle = 'rgba(75,42,147,0.82)';
      ctx.fill();
      drawFruitIcon(ctx, target.fruit, 0, 0, size * Math.max(0.05, pop));
    } else {
      ctx.fillStyle = 'rgba(75,42,147,0.75)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (state.phase === 'ROUND_INTRO') {
        ctx.font = `800 ${Math.min(w * 0.3, h * 0.13)}px ${DISPLAY_FONT}`;
        ctx.fillText(state.rematch ? 'SERI!' : `ROUND ${state.round}`, 0, 0);
      } else {
        ctx.font = `800 ${size * 0.9}px ${DISPLAY_FONT}`;
        ctx.fillText('?', 0, size * 0.04);
      }
    }
    ctx.restore();

    // Glass glare.
    ctx.save();
    quad(border, 0, 0);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(-w * 0.4, -h * 0.5);
    ctx.lineTo(w * 0.02, -h * 0.5);
    ctx.lineTo(-w * 0.4, -h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // A propeller on each corner keeps the set airborne. Hub colours match the
    // player sticks in the same corner of the screen.
    // With two players each TV takes one player's colour.
    const duo = state.players.length === 2 ? state.players[side === -1 ? 0 : 1] : undefined;
    const hubColors = duo
      ? [duo.color, duo.color]
      : side === -1 ? ['#EF4444', '#3B82F6'] : ['#EAB308', '#22C55E'];
    const radius = w * 0.24;
    [-1, 1].forEach((end, index) => {
      const color = hubColors[index] ?? '#EF4444';
      this.drawPropeller(
        ctx,
        outerX + side * w * 0.04,
        end * (outerH + radius * 0.3),
        radius,
        color,
        time * 17 * end + side,
      );
      this.drawPropeller(
        ctx,
        innerX,
        end * (innerH + radius * 0.45),
        radius * 0.82,
        color,
        -time * 19 * end,
      );
    });

    ctx.restore();
  }

  private drawPropeller(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    color: string,
    angle: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);

    // Motion-blur disc.
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(52,60,84,0.82)';
    for (let i = 0; i < 3; i += 1) {
      ctx.rotate(TAU / 3);
      ctx.beginPath();
      ctx.ellipse(radius * 0.52, 0, radius * 0.48, radius * 0.13, 0.12, 0, TAU);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.36, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,22,60,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-radius * 0.09, -radius * 0.09, radius * 0.1, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fill();
    ctx.restore();
  }

  /* ---------------------------------------------------------------- */
  /* Dark floor                                                        */
  /* ---------------------------------------------------------------- */

  private drawBoard(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    geometry: BoardGeometry,
    opts: ArenaRenderOptions,
  ): void {
    const { boardX, boardY, boardSize, tileSize } = geometry;
    const pad = tileSize * 0.12;

    // The platform has a real opening wherever a floor tile has dropped, so the
    // sky shows straight through.
    const platform = (dy: number, fill: string): void => {
      roundedRect(
        ctx,
        boardX - pad,
        boardY - pad + dy,
        boardSize + pad * 2,
        boardSize + pad * 2,
        tileSize * 0.2,
      );
      for (const tile of state.tiles) {
        // Lubang: petak yang runtuh, dan petak baru yang belum selesai naik.
        if (tile.state !== 'collapsed' && tile.rise >= 1) continue;
        ctx.rect(
          boardX + tile.col * tileSize,
          boardY + tile.row * tileSize + dy,
          tileSize,
          tileSize,
        );
      }
      ctx.fillStyle = fill;
      ctx.fill('evenodd');
    };
    platform(tileSize * 0.14, '#0c0a0e');
    platform(0, '#1d1a21');

    for (const tile of state.tiles) {
      this.drawTile(ctx, state, tile, geometry, opts);
    }
  }

  private drawTile(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    tile: GridTile,
    geometry: BoardGeometry,
    opts: ArenaRenderOptions,
  ): void {
    const { boardX, boardY, tileSize } = geometry;
    const gap = Math.max(2, tileSize * 0.045);
    const x = boardX + tile.col * tileSize + gap;
    const y = boardY + tile.row * tileSize + gap;
    const size = tileSize - gap * 2;

    if (tile.state === 'collapsed') {
      this.drawFallingSlab(ctx, state, tile, x, y, size);
      return;
    }

    // Lantai dibangun ulang: petak naik dari bawah ke atas sambil membesar dan menebal.
    if (tile.rise < 1) {
      if (tile.rise <= 0) return;
      const eased = 1 - Math.pow(1 - tile.rise, 3);
      const scale = 0.72 + 0.28 * eased;
      const cx = x + size / 2;
      const cy = y + size / 2 + (1 - eased) * tileSize * 1.15;
      ctx.save();
      ctx.globalAlpha = clamp(tile.rise * 2.4, 0, 1);
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      this.drawSlab(ctx, -size / 2, -size / 2, size, false);
      ctx.restore();
      return;
    }

    // Short, silent shake just before all decoys give way together.
    const shake =
      tile.state === 'collapsing' && !opts.reducedMotion
        ? Math.sin(state.revealElapsed * 70) *
          tileSize *
          0.018 *
          clamp(state.revealElapsed / Math.max(0.1, tile.collapseDelay), 0, 1)
        : 0;
    // Dari jeda pengumuman sampai waktu memilih habis, lantai selalu tertutup.
    const sealed = state.phase === 'ANNOUNCE' || state.phase === 'CHOOSE';
    const open = !sealed && tile.state !== 'hidden';
    this.drawSlab(ctx, x + shake, y, size, open);
    if (!open) return;

    const closing =
      tile.state === 'revealed' && tile.revealTimer < 0.24
        ? clamp(tile.revealTimer / 0.24, 0, 1)
        : 1;
    drawFruitIcon(
      ctx,
      tile.fruit,
      x + shake + size / 2,
      y + size / 2,
      size * 0.7 * Math.max(0.05, closing),
    );
  }

  private drawSlab(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    open: boolean,
  ): void {
    const radius = size * 0.1;
    const face = ctx.createLinearGradient(x, y, x, y + size);
    face.addColorStop(0, open ? '#77707f' : '#4a434f');
    face.addColorStop(1, open ? '#514b59' : '#2b2630');
    fillRounded(ctx, x, y, size, size, radius, face);
    strokeRounded(ctx, x, y, size, size, radius, 'rgba(0,0,0,0.5)', 1.5);
    strokeRounded(
      ctx,
      x + size * 0.06,
      y + size * 0.06,
      size * 0.88,
      size * 0.88,
      radius * 0.7,
      'rgba(255,255,255,0.09)',
      Math.max(1, size * 0.018),
    );
  }

  /** The dropped tile breaks into four pieces that shrink away into the sky. */
  private drawFallingSlab(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    tile: GridTile,
    x: number,
    y: number,
    size: number,
  ): void {
    if (state.phase !== 'REVEAL' && state.phase !== 'FINISHED') return;
    const progress = clamp(
      (state.revealElapsed - tile.collapseDelay) / FALL_SECONDS,
      0,
      1,
    );
    if (progress >= 1) return;
    const half = size / 2;
    ctx.save();
    ctx.globalAlpha = 1 - progress * progress;
    for (let i = 0; i < 4; i += 1) {
      const dx = i % 2 === 0 ? -1 : 1;
      const dy = i < 2 ? -1 : 1;
      ctx.save();
      ctx.translate(
        x + half + dx * (half / 2) * (1 + progress * 0.5),
        y + half + dy * (half / 2) * (1 + progress * 0.3) + progress * progress * size,
      );
      ctx.rotate(dx * dy * progress * (0.8 + hash(tile.visualSeed + i)));
      const scale = 1 - progress * 0.7;
      ctx.scale(scale, scale);
      this.drawSlab(ctx, -half / 2, -half / 2, half, false);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawPlayers(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    geometry: BoardGeometry,
    opts: ArenaRenderOptions,
  ): void {
    const visible = state.players
      .filter(
        (player) => player.alive || player.fallAge < FALL_SECONDS,
      )
      .sort((a, b) => a.y - b.y);

    for (const player of visible) {
      if (!player.alive) {
        this.drawFallingPlayer(ctx, player, geometry);
      } else {
        this.drawPlayer(ctx, state, player, geometry, opts);
      }
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    player: Player,
    geometry: BoardGeometry,
    opts: ArenaRenderOptions,
  ): void {
    const { boardX, boardY, tileSize } = geometry;
    const x = boardX + player.x * tileSize;
    const y = boardY + player.y * tileSize;
    const r = player.radius * tileSize;
    const speed = Math.hypot(player.vx, player.vy);
    const motion = clamp((speed - 0.08) / 1.1, 0, 1);
    const stride = Math.sin(player.walkPhase);
    const isWinner = state.phase === 'FINISHED' && state.winnerId === player.id;

    ctx.save();
    ctx.fillStyle = 'rgba(6,32,30,0.3)';
    ctx.beginPath();
    ctx.arc(x + r * 0.12, y + r * 0.18, r, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (isWinner) {
      const pulse = 0.65 + Math.sin(opts.time * 5.5) * 0.35;
      ctx.save();
      ctx.strokeStyle = `rgba(255,224,153,${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.5, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(player.facing);
    const breath = opts.reducedMotion
      ? 1
      : 1 + Math.sin(opts.time * 2.2 + player.x + player.y) * 0.018 * (1 - motion);
    ctx.scale(breath, breath);
    this.drawStickman(ctx, player, r, stride, 0, motion);
    ctx.restore();

    const labelSize = Math.max(8, r * 0.42);
    ctx.font = `700 ${labelSize}px ${BODY_FONT}`;
    const labelWidth = ctx.measureText(player.shortName).width + labelSize * 1.1;
    const labelHeight = Math.max(12, labelSize * 1.7);
    const labelY = y - r * 1.55;
    fillRounded(
      ctx,
      x - labelWidth / 2,
      labelY - labelHeight / 2,
      labelWidth,
      labelHeight,
      labelHeight / 2,
      'rgba(6,32,30,0.78)',
    );
    ctx.fillStyle = player.outline;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(player.shortName, x, labelY + 0.5);

    if (isWinner) {
      this.drawCrown(ctx, x, labelY - labelHeight * 1.05, labelSize * 1.05);
    }
  }

  private drawFallingPlayer(
    ctx: CanvasRenderingContext2D,
    player: Player,
    geometry: BoardGeometry,
  ): void {
    const progress = clamp(player.fallAge / FALL_SECONDS, 0, 1);
    if (progress >= 1) return;
    const { boardX, boardY, tileSize } = geometry;
    const x = boardX + player.x * tileSize;
    const y = boardY + player.y * tileSize + progress * progress * tileSize * 0.6;
    const scale = 1 - progress * 0.82;

    ctx.save();
    ctx.globalAlpha = 1 - progress * progress;
    ctx.translate(x, y);
    ctx.rotate(player.facing + progress * 4.2);
    ctx.scale(scale, scale);
    this.drawStickman(
      ctx,
      player,
      player.radius * tileSize,
      Math.sin(progress * 26) * 0.6,
      0.95,
      1,
    );
    ctx.restore();
  }

  /**
   * Top-down stickman from minigame 1. `stride` (-1..1) swings the legs and
   * arms, while `spread` is used for the flailing fall animation.
   */
  private drawStickman(
    ctx: CanvasRenderingContext2D,
    player: Player,
    r: number,
    stride: number,
    spread: number,
    motion: number,
  ): void {
    const legWidth = r * 0.42;
    const armWidth = r * 0.38;
    const limbs: Array<{ width: number; points: number[] }> = [];
    for (const side of [-1, 1]) {
      const step = stride * side;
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
    blob(-r * 0.14, r * 0.66, r * 0.82, player.deepColor);
    blob(r * 0.08, r * 0.66, r * 0.66, player.color);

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

  private drawCrown(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#ffd35c';
    ctx.strokeStyle = '#0b2e2a';
    ctx.lineWidth = Math.max(1, size * 0.08);
    ctx.beginPath();
    ctx.moveTo(-size * 0.56, size * 0.34);
    ctx.lineTo(-size * 0.62, -size * 0.34);
    ctx.lineTo(-size * 0.2, -size * 0.02);
    ctx.lineTo(0, -size * 0.52);
    ctx.lineTo(size * 0.2, -size * 0.02);
    ctx.lineTo(size * 0.62, -size * 0.34);
    ctx.lineTo(size * 0.56, size * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawFrontParticles(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    geometry: BoardGeometry,
  ): void {
    for (const particle of state.particles) {
      if (particle.kind === 'trail' || particle.kind === 'bubble') continue;
      this.drawParticle(ctx, particle, geometry);
    }
  }

  private drawParticle(
    ctx: CanvasRenderingContext2D,
    particle: Particle,
    geometry: BoardGeometry,
  ): void {
    const x = geometry.boardX + particle.x * geometry.tileSize;
    const y = geometry.boardY + particle.y * geometry.tileSize;
    const lifeRatio = clamp(particle.life / particle.maxLife, 0, 1);
    const size = particle.size * geometry.tileSize;

    ctx.save();
    ctx.globalAlpha = lifeRatio;

    if (particle.kind === 'trail' || particle.kind === 'bubble') {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1, size), 0, TAU);
      ctx.fillStyle = withAlpha(particle.color, 0.24);
      ctx.fill();
      ctx.strokeStyle = withAlpha('#fffdf4', 0.5);
      ctx.lineWidth = Math.max(0.7, size * 0.18);
      ctx.stroke();
    } else if (particle.kind === 'ring') {
      const progress = 1 - lifeRatio;
      ctx.beginPath();
      ctx.arc(x, y, size * (1 + progress * 6), 0, TAU);
      ctx.strokeStyle = withAlpha(particle.color, 0.75);
      ctx.lineWidth = Math.max(2, size * 0.5 * lifeRatio);
      ctx.stroke();
    } else if (particle.kind === 'spark') {
      ctx.translate(x, y);
      ctx.rotate(particle.rotation);
      starPath(ctx, 0, 0, size * 1.25, size * 0.38, 4, 0);
      ctx.fillStyle = particle.color;
      ctx.fill();
    } else if (particle.kind === 'confetti') {
      ctx.translate(x, y);
      ctx.rotate(particle.rotation);
      fillRounded(
        ctx,
        -size * 0.65,
        -size * 0.32,
        size * 1.3,
        size * 0.64,
        size * 0.2,
        particle.color,
      );
    } else if (particle.kind === 'score') {
      const progress = 1 - lifeRatio;
      const scale = 1 + Math.sin(clamp(progress * 2, 0, 1) * Math.PI) * 0.24;
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.font = `${Math.max(12, size * 1.05)}px ${DISPLAY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(6,32,30,0.85)';
      ctx.lineWidth = Math.max(3, size * 0.2);
      ctx.strokeText(particle.label ?? 'OUT!', 0, 0);
      ctx.fillStyle = particle.color;
      ctx.fillText(particle.label ?? 'OUT!', 0, 0);
    }

    ctx.restore();
  }

}

/** Convenience export for consumers that want to paint fruit outside the arena. */
export const paintFruit = drawFruitIcon;
