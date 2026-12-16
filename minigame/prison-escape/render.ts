import type {
  ArenaViewport,
  BustedDecal,
  CellZone,
  ExitGate,
  GameState,
  Guard,
  KeyItem,
  LaserBarrier,
  Particle,
  Player,
  WallRect,
} from './types';

export interface PrisonEscapeRenderOptions {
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

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hash = (seed: number): number => {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

interface CanopyTreeSpec {
  side: 'left' | 'right';
  distFactor: number;
  yRatio: number;
  radiusUnits: number;
  variant: 'rosette' | 'broad' | 'fern';
}

const EXTERIOR_TREES: readonly CanopyTreeSpec[] = [
  { side: 'left', distFactor: 0.56, yRatio: 0.14, radiusUnits: 1.75, variant: 'broad' },
  { side: 'left', distFactor: 0.42, yRatio: 0.43, radiusUnits: 1.95, variant: 'rosette' },
  { side: 'left', distFactor: 0.54, yRatio: 0.72, radiusUnits: 1.45, variant: 'fern' },
  { side: 'left', distFactor: 0.38, yRatio: 0.91, radiusUnits: 1.65, variant: 'broad' },
  { side: 'right', distFactor: 0.52, yRatio: 0.12, radiusUnits: 1.85, variant: 'broad' },
  { side: 'right', distFactor: 0.45, yRatio: 0.44, radiusUnits: 1.55, variant: 'fern' },
  { side: 'right', distFactor: 0.42, yRatio: 0.69, radiusUnits: 2.0, variant: 'rosette' },
  { side: 'right', distFactor: 0.52, yRatio: 0.92, radiusUnits: 1.6, variant: 'fern' },
];

interface MushroomClusterSpec {
  x: number;
  y: number;
  scale: number;
  flip?: boolean;
}

const MUSHROOM_CLUSTERS: readonly MushroomClusterSpec[] = [
  { x: 1.52, y: 4.62, scale: 1.05 },
  { x: 3.16, y: 8.55, scale: 0.92, flip: true },
  { x: 8.15, y: 1.45, scale: 0.85 },
  { x: 16.86, y: 5.45, scale: 0.98 },
  { x: 18.42, y: 10.48, scale: 0.95, flip: true },
  { x: 1.55, y: 12.95, scale: 0.88 },
];

interface CrystalClusterSpec {
  x: number;
  y: number;
  scale: number;
  hue: 'cyan' | 'indigo';
}

const CRYSTAL_CLUSTERS: readonly CrystalClusterSpec[] = [
  { x: 1.56, y: 9.42, scale: 1.0, hue: 'cyan' },
  { x: 3.22, y: 5.5, scale: 0.82, hue: 'cyan' },
  { x: 16.82, y: 8.42, scale: 0.86, hue: 'cyan' },
  { x: 11.92, y: 12.92, scale: 0.88, hue: 'indigo' },
];

interface WoodenBridgeSpec {
  x: number;
  y: number;
  w: number;
  h: number;
  horizontalPlanks: boolean;
}

/** Cosmetic walkable timber footbridges placed along major dirt trail crossings. */
const WOODEN_BRIDGES: readonly WoodenBridgeSpec[] = [
  { x: 12.14, y: 4.5, w: 1.44, h: 1.18, horizontalPlanks: false },
  { x: 6.42, y: 8.36, w: 1.44, h: 1.18, horizontalPlanks: false },
  { x: 14.32, y: 6.42, w: 1.28, h: 1.16, horizontalPlanks: true },
];

interface FireflySpec {
  x: number;
  y: number;
  speed: number;
  phase: number;
  driftR: number;
  size: number;
}

const FIREFLIES: readonly FireflySpec[] = Array.from({ length: 28 }, (_, idx) => ({
  x: 0.8 + hash(idx * 13 + 3) * 18.4,
  y: 0.8 + hash(idx * 29 + 7) * 12.4,
  speed: 1.4 + hash(idx * 41 + 11) * 1.8,
  phase: hash(idx * 53 + 19) * TAU,
  driftR: 0.16 + hash(idx * 67 + 23) * 0.28,
  size: 0.045 + hash(idx * 79 + 31) * 0.035,
}));

export class PrisonEscapeRenderer {
  private staticCanvas: HTMLCanvasElement | null = null;
  private cachedKey = '';

  draw(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    options: PrisonEscapeRenderOptions,
  ): void {
    const { width, height, time, reducedMotion } = options;
    if (width <= 0 || height <= 0) return;

    const vp = this.computeViewport(state, options);
    const transform = ctx.getTransform();
    const dpr = clamp(Math.hypot(transform.a, transform.b) || 1, 1, 2);

    this.ensureStaticBackground(state, vp, dpr);
    if (this.staticCanvas) {
      ctx.drawImage(this.staticCanvas, 0, 0, width, height);
    }

    this.drawExitKeyBeacons(ctx, state, vp, time, reducedMotion);
    this.drawExitLockedKeys(ctx, state.exits, vp, time, reducedMotion);
    this.drawBustedDecals(ctx, state.bustedDecals, vp);
    this.drawGuardFlashlights(ctx, state.guards, vp, time, reducedMotion);
    this.drawLaserBarriers(ctx, state.lasers, vp, time, reducedMotion);
    this.drawKeys(ctx, state.keys, vp, time, reducedMotion);
    this.drawEntities3Quarter(ctx, state.players, state.guards, vp, time, reducedMotion);
    this.drawOpenExitArchCaps(ctx, state.exits, vp);
    this.drawCentralStoneArchways(ctx, state, vp);
    this.drawThornyVinePerimeter(ctx, state, vp, time, reducedMotion);
    this.drawAmbientFireflies(ctx, vp, time, reducedMotion);
    this.drawParticles(ctx, state.particles, vp);
    this.drawNightVignette(ctx, width, height);
  }

  private computeViewport(
    state: GameState,
    options: PrisonEscapeRenderOptions,
  ): ArenaViewport {
    const availW = Math.max(120, options.width - options.leftInset - options.rightInset);
    const availH = Math.max(100, options.height - options.topInset - options.bottomInset);
    const scale = Math.min(availW / state.mapWidth, availH / state.mapHeight);
    const mapPixelW = state.mapWidth * scale;
    const mapPixelH = state.mapHeight * scale;
    const offsetX = options.leftInset + (availW - mapPixelW) * 0.5;
    const offsetY = options.topInset + (availH - mapPixelH) * 0.5;

    return {
      offsetX,
      offsetY,
      scale,
      mapPixelW,
      mapPixelH,
      width: options.width,
      height: options.height,
    };
  }

  private ensureStaticBackground(
    state: GameState,
    vp: ArenaViewport,
    dpr: number,
  ): void {
    if (typeof document === 'undefined') return;
    const pixelW = Math.max(1, Math.round(vp.width * dpr));
    const pixelH = Math.max(1, Math.round(vp.height * dpr));
    const key = `${pixelW}x${pixelH}:${vp.offsetX.toFixed(1)}:${vp.offsetY.toFixed(1)}:${vp.scale.toFixed(2)}`;
    if (this.staticCanvas && this.cachedKey === key) return;

    if (!this.staticCanvas) {
      this.staticCanvas = document.createElement('canvas');
    }
    this.staticCanvas.width = pixelW;
    this.staticCanvas.height = pixelH;
    this.cachedKey = key;

    const off = this.staticCanvas.getContext('2d');
    if (!off) return;

    off.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.renderStaticScene(off, state, vp);
  }

  private renderStaticScene(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
  ): void {
    const { width, height, offsetX, offsetY, scale, mapPixelW, mapPixelH } = vp;

    // 1. Deep Nocturnal Jungle Exterior Backdrop
    const outerGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.18,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.8,
    );
    outerGrad.addColorStop(0, '#16352B');
    outerGrad.addColorStop(0.58, '#0D241E');
    outerGrad.addColorStop(1, '#061311');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(0, 0, width, height);

    this.drawExteriorForestFloorAndRoots(ctx, vp);

    // Layered Jungle Canopy Trees & Tropical Ferns flanking the sanctuary
    const rightStart = offsetX + mapPixelW;
    for (let i = 0; i < EXTERIOR_TREES.length; i += 1) {
      const tree = EXTERIOR_TREES[i];
      const flankW = tree.side === 'left' ? offsetX : width - rightStart;
      if (flankW < scale * 0.45) continue;

      const tx =
        tree.side === 'left'
          ? offsetX - Math.max(scale * 0.7, flankW * tree.distFactor)
          : rightStart + Math.max(scale * 0.7, flankW * tree.distFactor);
      const ty = offsetY + mapPixelH * tree.yRatio;
      this.drawJungleCanopyTree(ctx, tx, ty, tree.radiusUnits * scale, i + 1, tree.variant);
    }

    // 2. Interior Ancient Forest Ruin Ground
    ctx.save();
    ctx.beginPath();
    ctx.rect(offsetX, offsetY, mapPixelW, mapPixelH);
    ctx.clip();

    // Rich organic mossy meadow turf gradient
    const floorGrad = ctx.createRadialGradient(
      offsetX + mapPixelW * 0.5,
      offsetY + mapPixelH * 0.5,
      scale * 1.2,
      offsetX + mapPixelW * 0.5,
      offsetY + mapPixelH * 0.5,
      Math.max(mapPixelW, mapPixelH) * 0.68,
    );
    floorGrad.addColorStop(0, '#3D6338');
    floorGrad.addColorStop(0.55, '#30512E');
    floorGrad.addColorStop(1, '#213B23');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(offsetX, offsetY, mapPixelW, mapPixelH);

    // Mottled moss patches & shaded forest soil dapple
    this.drawMossAndGrassTexture(ctx, state, vp);

    // Winding earthy dirt paths connecting all corridors, cells & exits
    this.drawWindingDirtPaths(ctx, vp);

    // Walkable rustic wooden plank footbridges across select trail crossings
    for (const bridge of WOODEN_BRIDGES) {
      this.drawWoodenFootbridge(ctx, bridge, vp);
    }

    // 3. Sunken Runic Stone Spawn Sanctuaries (Cells)
    for (const cell of state.cells) {
      this.drawCellFloor(ctx, cell, vp);
    }

    // 4. Exit Approaches (glowing colored chevrons & carved stone key-slot tablets)
    for (const exit of state.exits) {
      this.drawExitFloorDecals(ctx, exit, vp);
    }

    // Ground flora details tucked beside wall bases (ferns, rocks, spotted mushrooms & crystals)
    this.drawGroundFloraAndRocks(ctx, vp);

    // 5. Top & Bottom mossy temple ruin boundary walls
    this.drawPerimeterTopBottomWalls(ctx, state, vp);

    // 6. 4 Heavy Twin-Leaf Wooden Dungeon Exit Doors with Glowing Runic Arches
    for (const exit of state.exits) {
      this.drawExitArchGate(ctx, exit, vp);
    }

    // 7. Ancient Mossy Temple Masonry Walls & Central Flowering Hedge Walls
    for (let i = 0; i < state.walls.length; i += 1) {
      const wall = state.walls[i];
      if (this.isCentralHedgeWall(wall)) {
        this.drawFloweringHedgeWall(ctx, wall, vp, i + 1);
      } else {
        this.drawAncientStoneWall(ctx, wall, vp, i + 1);
      }
    }

    // 8. Gnarled Ancient Tree Roots draping organically over the 4 spawn cell walls
    for (let i = 0; i < state.cells.length; i += 1) {
      this.drawCellGnarledRoots(ctx, state.cells[i], vp, i + 1);
    }

    ctx.restore();
  }

  private isCentralHedgeWall(wall: WallRect): boolean {
    return wall.x >= 7.9 && wall.x <= 12.1 && wall.y >= 3.2 && wall.y <= 7.8;
  }

  private drawExteriorForestFloorAndRoots(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
  ): void {
    const { width, height, offsetX, offsetY, scale, mapPixelW, mapPixelH } = vp;
    const rightStart = offsetX + mapPixelW;

    // Buttress tree roots & dark bark trunks reaching toward the ruin borders
    ctx.save();
    const trunkPositions: ReadonlyArray<readonly [number, number, number]> = [
      [offsetX * 0.35, offsetY + mapPixelH * 0.56, 1],
      [rightStart + (width - rightStart) * 0.65, offsetY + mapPixelH * 0.5, -1],
      [offsetX + mapPixelW * 0.42, Math.max(-scale * 0.4, offsetY - scale * 0.55), 0],
      [offsetX + mapPixelW * 0.58, Math.max(-scale * 0.4, offsetY - scale * 0.55), 0],
    ];

    for (let i = 0; i < trunkPositions.length; i += 1) {
      const [tx, ty, dir] = trunkPositions[i];
      if (tx < -scale * 2 || tx > width + scale * 2) continue;
      ctx.fillStyle = '#2B1D14';
      ctx.strokeStyle = '#170F0A';
      ctx.lineWidth = Math.max(1, scale * 0.04);
      for (let r = -2; r <= 2; r += 1) {
        ctx.beginPath();
        ctx.moveTo(tx - scale * 0.32, ty);
        ctx.quadraticCurveTo(
          tx + r * scale * 0.36 + dir * scale * 0.25,
          ty + scale * 0.6,
          tx + r * scale * 0.62 + dir * scale * 0.45,
          ty + scale * 1.15,
        );
        ctx.lineTo(tx + r * scale * 0.44 + dir * scale * 0.35, ty + scale * 1.18);
        ctx.quadraticCurveTo(
          tx + r * scale * 0.22,
          ty + scale * 0.55,
          tx + scale * 0.32,
          ty,
        );
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Dappled mossy forest underbrush patches around perimeter
    for (let i = 0; i < 34; i += 1) {
      const onLeft = i % 2 === 0;
      const bandW = onLeft ? offsetX : width - rightStart;
      if (bandW < 10) continue;
      const bx = onLeft
        ? hash(i * 19 + 5) * offsetX
        : rightStart + hash(i * 19 + 5) * (width - rightStart);
      const by = hash(i * 31 + 11) * height;
      const br = scale * (0.28 + hash(i * 43 + 7) * 0.55);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(34, 78, 54, 0.45)' : 'rgba(20, 52, 39, 0.5)';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawJungleCanopyTree(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    seed: number,
    variant: 'rosette' | 'broad' | 'fern',
  ): void {
    ctx.save();
    ctx.translate(cx, cy);

    // Deep canopy drop shadow
    ctx.fillStyle = 'rgba(2, 9, 8, 0.52)';
    ctx.beginPath();
    ctx.ellipse(radius * 0.14, radius * 0.2, radius * 1.02, radius * 0.9, 0, 0, TAU);
    ctx.fill();

    if (variant === 'fern') {
      // Lush radiating tropical fern fronds
      const fronds = 9;
      for (let f = 0; f < fronds; f += 1) {
        const ang = (f / fronds) * TAU + seed * 0.35;
        const len = radius * (0.78 + hash(seed * 17 + f) * 0.26);
        ctx.save();
        ctx.rotate(ang);
        const grad = ctx.createLinearGradient(0, 0, len, 0);
        grad.addColorStop(0, '#1D4730');
        grad.addColorStop(0.6, '#336E3F');
        grad.addColorStop(1, '#55964B');
        ctx.fillStyle = grad;
        ctx.strokeStyle = '#10291D';
        ctx.lineWidth = Math.max(1, radius * 0.025);

        ctx.beginPath();
        ctx.moveTo(0, -radius * 0.06);
        ctx.quadraticCurveTo(len * 0.52, -radius * 0.28, len, 0);
        ctx.quadraticCurveTo(len * 0.52, radius * 0.28, 0, radius * 0.06);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Central leaf vein
        ctx.strokeStyle = 'rgba(163, 217, 119, 0.45)';
        ctx.lineWidth = Math.max(0.8, radius * 0.018);
        ctx.beginPath();
        ctx.moveTo(radius * 0.08, 0);
        ctx.lineTo(len * 0.88, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    if (variant === 'broad') {
      // Rounded multi-lobe ancient rainforest crown
      const lobes = 8;
      const palette = ['#163B2B', '#215238', '#2F6C43', '#46894E', '#62A858'];
      for (let layer = 0; layer < palette.length; layer += 1) {
        const rLayer = radius * (1 - layer * 0.16);
        ctx.fillStyle = palette[layer];
        ctx.strokeStyle = 'rgba(8, 22, 16, 0.45)';
        ctx.lineWidth = Math.max(1, radius * 0.025);
        for (let i = 0; i < lobes; i += 1) {
          const a = (i / lobes) * TAU + layer * 0.35 + seed;
          const dist = layer === palette.length - 1 ? rLayer * 0.25 : rLayer * 0.46;
          const lx = Math.cos(a) * dist - layer * radius * 0.025;
          const ly = Math.sin(a) * dist - layer * radius * 0.03;
          ctx.beginPath();
          ctx.arc(lx, ly, rLayer * 0.56, 0, TAU);
          ctx.fill();
          if (layer < 3) ctx.stroke();
        }
      }
      ctx.restore();
      return;
    }

    // Layered star-rosette forest conifer matching the sculpted trees in the reference image
    const layers: ReadonlyArray<readonly [number, string, string]> = [
      [1.0, '#163A28', '#0D2419'],
      [0.82, '#215034', '#143322'],
      [0.64, '#2E693E', '#1B4429'],
      [0.46, '#43864A', '#285730'],
      [0.28, '#62A856', '#3A6E38'],
    ];

    const spikes = 14;
    for (let l = 0; l < layers.length; l += 1) {
      const [scaleFactor, fillCol, strokeCol] = layers[l];
      const rOuter = radius * scaleFactor;
      const rInner = rOuter * 0.66;
      const rotOffset = l * 0.23 + seed * 0.4;

      ctx.fillStyle = fillCol;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(1, radius * 0.024);
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i += 1) {
        const a = (i / (spikes * 2)) * TAU + rotOffset;
        const r = i % 2 === 0 ? rOuter : rInner;
        const vx = Math.cos(a) * r - l * radius * 0.03;
        const vy = Math.sin(a) * r - l * radius * 0.035;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawMossAndGrassTexture(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
  ): void {
    const { offsetX, offsetY, scale } = vp;

    ctx.save();
    // Soft organic moss & dark loam patches
    for (let i = 0; i < 110; i += 1) {
      const wx = 0.6 + hash(i * 17 + 3) * (state.mapWidth - 1.2);
      const wy = 0.6 + hash(i * 29 + 9) * (state.mapHeight - 1.2);
      const rx = (0.35 + hash(i * 37 + 5) * 0.85) * scale;
      const ry = (0.25 + hash(i * 43 + 11) * 0.6) * scale;
      const light = hash(i * 53 + 2) > 0.48;
      ctx.fillStyle = light ? 'rgba(98, 154, 72, 0.16)' : 'rgba(20, 40, 22, 0.22)';
      ctx.beginPath();
      ctx.ellipse(offsetX + wx * scale, offsetY + wy * scale, rx, ry, hash(i) * Math.PI, 0, TAU);
      ctx.fill();
    }

    // Fine grass blade tufts scattered across the sanctuary turf
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, scale * 0.035);
    for (let i = 0; i < 190; i += 1) {
      const wx = 0.65 + hash(i * 23 + 13) * (state.mapWidth - 1.3);
      const wy = 0.65 + hash(i * 31 + 17) * (state.mapHeight - 1.3);
      const gx = offsetX + wx * scale;
      const gy = offsetY + wy * scale;
      const hBlade = scale * (0.11 + hash(i * 11 + 7) * 0.1);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(132, 190, 92, 0.36)' : 'rgba(46, 84, 42, 0.42)';
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - scale * 0.05, gy - hBlade);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + scale * 0.06, gy - hBlade * 0.88);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawWindingDirtPaths(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
  ): void {
    const { offsetX, offsetY, scale } = vp;
    const toX = (wx: number) => offsetX + wx * scale;
    const toY = (wy: number) => offsetY + wy * scale;

    const strokeTrailLayers = (
      tracePath: () => void,
      widthUnits: number,
    ): void => {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Outer damp mossy soil transition
      ctx.strokeStyle = 'rgba(54, 42, 26, 0.55)';
      ctx.lineWidth = widthUnits * 1.24 * scale;
      ctx.beginPath();
      tracePath();
      ctx.stroke();

      // Main warm brown packed earth
      ctx.strokeStyle = '#7A5B3E';
      ctx.lineWidth = widthUnits * scale;
      ctx.beginPath();
      tracePath();
      ctx.stroke();

      // Sun-worn sandy inner footpath
      ctx.strokeStyle = '#93704E';
      ctx.lineWidth = widthUnits * 0.62 * scale;
      ctx.beginPath();
      tracePath();
      ctx.stroke();
    };

    ctx.save();

    // 1. Central winding vertical boulevard
    strokeTrailLayers(() => {
      ctx.moveTo(toX(10.0), toY(1.35));
      ctx.bezierCurveTo(toX(9.55), toY(3.4), toX(10.48), toY(5.1), toX(10.0), toY(7.0));
      ctx.bezierCurveTo(toX(9.52), toY(8.9), toX(10.45), toY(10.6), toX(10.0), toY(12.65));
    }, 1.08);

    // 2. Main horizontal crossroad from left wooden gate to right wooden gate
    strokeTrailLayers(() => {
      ctx.moveTo(toX(0.95), toY(7.0));
      ctx.bezierCurveTo(toX(3.6), toY(6.72), toX(6.8), toY(7.26), toX(10.0), toY(7.0));
      ctx.bezierCurveTo(toX(13.2), toY(6.74), toX(16.4), toY(7.26), toX(19.05), toY(7.0));
    }, 1.02);

    // 3. Left & Right inner vertical corridors + 4 exit gate branches
    strokeTrailLayers(() => {
      // Upper-left loop & Yellow exit approach
      ctx.moveTo(toX(6.1), toY(1.4));
      ctx.quadraticCurveTo(toX(6.8), toY(2.4), toX(7.15), toY(3.05));
      ctx.lineTo(toX(7.15), toY(10.95));
      ctx.quadraticCurveTo(toX(6.8), toY(11.6), toX(6.1), toY(12.6));

      // Upper-right loop & Blue/Green exit approaches
      ctx.moveTo(toX(13.9), toY(1.4));
      ctx.quadraticCurveTo(toX(13.2), toY(2.4), toX(12.85), toY(3.05));
      ctx.lineTo(toX(12.85), toY(10.95));
      ctx.quadraticCurveTo(toX(13.2), toY(11.6), toX(13.9), toY(12.6));
    }, 0.92);

    // 4. Outer flanking trails & upper/lower cross-connectors
    strokeTrailLayers(() => {
      // Left outer loop
      ctx.moveTo(toX(7.15), toY(3.05));
      ctx.quadraticCurveTo(toX(4.4), toY(2.85), toX(2.65), toY(3.15));
      ctx.quadraticCurveTo(toX(2.65), toY(4.9), toX(1.38), toY(5.15));
      ctx.lineTo(toX(1.38), toY(8.85));
      ctx.quadraticCurveTo(toX(2.65), toY(9.1), toX(2.65), toY(10.85));
      ctx.quadraticCurveTo(toX(4.4), toY(11.15), toX(7.15), toY(10.95));

      // Right outer loop
      ctx.moveTo(toX(12.85), toY(3.05));
      ctx.quadraticCurveTo(toX(15.6), toY(2.85), toX(17.35), toY(3.15));
      ctx.quadraticCurveTo(toX(17.35), toY(4.9), toX(18.62), toY(5.15));
      ctx.lineTo(toX(18.62), toY(8.85));
      ctx.quadraticCurveTo(toX(17.35), toY(9.1), toX(17.35), toY(10.85));
      ctx.quadraticCurveTo(toX(15.6), toY(11.15), toX(12.85), toY(10.95));
    }, 0.84);

    // Embedded trail stepping pebbles for organic realism
    for (let i = 0; i < 65; i += 1) {
      const onVertical = i % 2 === 0;
      const wx = onVertical
        ? 9.6 + hash(i * 19 + 1) * 0.8
        : 1.4 + hash(i * 19 + 1) * 17.2;
      const wy = onVertical
        ? 1.6 + hash(i * 23 + 4) * 10.8
        : 6.68 + hash(i * 23 + 4) * 0.64;
      const pr = scale * (0.045 + hash(i * 37 + 9) * 0.055);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(182, 168, 145, 0.45)' : 'rgba(92, 70, 48, 0.5)';
      ctx.beginPath();
      ctx.ellipse(toX(wx), toY(wy), pr * 1.3, pr, hash(i) * 2, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawWoodenFootbridge(
    ctx: CanvasRenderingContext2D,
    bridge: WoodenBridgeSpec,
    vp: ArenaViewport,
  ): void {
    const x = vp.offsetX + bridge.x * vp.scale;
    const y = vp.offsetY + bridge.y * vp.scale;
    const w = bridge.w * vp.scale;
    const h = bridge.h * vp.scale;

    ctx.save();

    // Shaded mossy gully beneath the bridge planks
    ctx.fillStyle = 'rgba(14, 28, 19, 0.58)';
    ctx.beginPath();
    ctx.roundRect(x - vp.scale * 0.06, y - vp.scale * 0.04, w + vp.scale * 0.12, h + vp.scale * 0.12, vp.scale * 0.14);
    ctx.fill();

    const plankCount = 5;
    if (!bridge.horizontalPlanks) {
      // Horizontal planks stacked top-to-bottom or left-to-right across the path
      const railH = h * 0.13;
      const plankW = w / plankCount;
      for (let i = 0; i < plankCount; i += 1) {
        const px = x + i * plankW;
        const shade = i % 2 === 0 ? '#8C5C32' : '#7C4F28';
        ctx.fillStyle = shade;
        ctx.strokeStyle = '#3B2311';
        ctx.lineWidth = Math.max(1, vp.scale * 0.03);
        ctx.beginPath();
        ctx.roundRect(px + 0.5, y + railH * 0.5, plankW - 1, h - railH, vp.scale * 0.04);
        ctx.fill();
        ctx.stroke();

        // Subtle wood grain & iron nail dots
        ctx.fillStyle = '#2B180A';
        ctx.beginPath();
        ctx.arc(px + plankW * 0.5, y + railH * 1.3, Math.max(1, vp.scale * 0.028), 0, TAU);
        ctx.arc(px + plankW * 0.5, y + h - railH * 1.3, Math.max(1, vp.scale * 0.028), 0, TAU);
        ctx.fill();
      }

      // Top & bottom rounded log guardrails
      for (const ry of [y, y + h - railH]) {
        const railGrad = ctx.createLinearGradient(x, ry, x, ry + railH);
        railGrad.addColorStop(0, '#A67244');
        railGrad.addColorStop(0.55, '#6E4421');
        railGrad.addColorStop(1, '#472B13');
        ctx.fillStyle = railGrad;
        ctx.strokeStyle = '#2B180A';
        ctx.lineWidth = Math.max(1, vp.scale * 0.03);
        ctx.beginPath();
        ctx.roundRect(x - vp.scale * 0.05, ry, w + vp.scale * 0.1, railH, railH * 0.5);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      const railW = w * 0.13;
      const plankH = h / plankCount;
      for (let i = 0; i < plankCount; i += 1) {
        const py = y + i * plankH;
        ctx.fillStyle = i % 2 === 0 ? '#8C5C32' : '#7C4F28';
        ctx.strokeStyle = '#3B2311';
        ctx.lineWidth = Math.max(1, vp.scale * 0.03);
        ctx.beginPath();
        ctx.roundRect(x + railW * 0.5, py + 0.5, w - railW, plankH - 1, vp.scale * 0.04);
        ctx.fill();
        ctx.stroke();
      }
      for (const rx of [x, x + w - railW]) {
        const railGrad = ctx.createLinearGradient(rx, y, rx + railW, y);
        railGrad.addColorStop(0, '#A67244');
        railGrad.addColorStop(0.6, '#6E4421');
        railGrad.addColorStop(1, '#472B13');
        ctx.fillStyle = railGrad;
        ctx.strokeStyle = '#2B180A';
        ctx.lineWidth = Math.max(1, vp.scale * 0.03);
        ctx.beginPath();
        ctx.roundRect(rx, y - vp.scale * 0.05, railW, h + vp.scale * 0.1, railW * 0.5);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawGroundFloraAndRocks(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
  ): void {
    const { offsetX, offsetY, scale } = vp;

    // 1. Sculpted mossy boulder clusters nestled against the central hedge corners
    const rockSpots: ReadonlyArray<readonly [number, number, number]> = [
      [9.02, 5.55, 0.42],
      [10.98, 8.35, 0.4],
      [2.15, 2.58, 0.28],
      [17.85, 2.58, 0.28],
      [2.15, 11.42, 0.28],
      [17.85, 11.42, 0.28],
    ];
    for (let i = 0; i < rockSpots.length; i += 1) {
      const [wx, wy, rUnits] = rockSpots[i];
      this.drawMossyBoulder(ctx, offsetX + wx * scale, offsetY + wy * scale, rUnits * scale, i + 1);
    }

    // 2. Small fern rosettes tucked beside wall corners
    const fernSpots: ReadonlyArray<readonly [number, number, number]> = [
      [1.05, 3.5, 0.36],
      [18.95, 3.5, 0.36],
      [1.05, 10.5, 0.36],
      [18.95, 10.5, 0.36],
      [3.2, 1.05, 0.34],
      [16.8, 1.05, 0.34],
      [3.2, 12.95, 0.34],
      [16.8, 12.95, 0.34],
    ];
    for (let i = 0; i < fernSpots.length; i += 1) {
      const [wx, wy, rUnits] = fernSpots[i];
      this.drawJungleCanopyTree(
        ctx,
        offsetX + wx * scale,
        offsetY + wy * scale,
        rUnits * scale,
        i + 20,
        'fern',
      );
    }

    // 3. Red-capped spotted Amanita forest mushrooms
    for (const m of MUSHROOM_CLUSTERS) {
      this.drawSpottedMushroomCluster(
        ctx,
        offsetX + m.x * scale,
        offsetY + m.y * scale,
        scale * 0.28 * m.scale,
        Boolean(m.flip),
      );
    }

    // 4. Luminescent blue/indigo forest crystal clusters
    for (const c of CRYSTAL_CLUSTERS) {
      this.drawGlowingCrystals(
        ctx,
        offsetX + c.x * scale,
        offsetY + c.y * scale,
        scale * 0.26 * c.scale,
        c.hue,
      );
    }
  }

  private drawMossyBoulder(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    seed: number,
  ): void {
    ctx.save();
    ctx.translate(cx, cy);

    // Shadow
    ctx.fillStyle = 'rgba(8, 18, 12, 0.42)';
    ctx.beginPath();
    ctx.ellipse(r * 0.1, r * 0.2, r * 1.05, r * 0.78, 0, 0, TAU);
    ctx.fill();

    // Faceted stone body
    const rockGrad = ctx.createLinearGradient(-r, -r, r, r);
    rockGrad.addColorStop(0, '#96A39E');
    rockGrad.addColorStop(0.55, '#6B7773');
    rockGrad.addColorStop(1, '#444E4B');
    ctx.fillStyle = rockGrad;
    ctx.strokeStyle = '#232B29';
    ctx.lineWidth = Math.max(1, r * 0.08);

    ctx.beginPath();
    const pts = 7;
    for (let i = 0; i < pts; i += 1) {
      const a = (i / pts) * TAU + seed * 0.5;
      const rad = r * (0.76 + hash(seed * 13 + i) * 0.26);
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad * 0.84;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Facet highlight ridge
    ctx.strokeStyle = 'rgba(226, 236, 232, 0.35)';
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.18);
    ctx.lineTo(0, -r * 0.36);
    ctx.lineTo(r * 0.38, -r * 0.05);
    ctx.stroke();

    // Cushion of green moss on one side
    ctx.fillStyle = '#4F873B';
    ctx.beginPath();
    ctx.arc(-r * 0.28, r * 0.18, r * 0.34, 0, TAU);
    ctx.arc(-r * 0.05, r * 0.28, r * 0.24, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  private drawSpottedMushroomCluster(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    s: number,
    flip: boolean,
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    if (flip) ctx.scale(-1, 1);

    const caps: ReadonlyArray<readonly [number, number, number]> = [
      [-s * 0.36, -s * 0.1, s * 0.78],
      [s * 0.42, s * 0.22, s * 0.54],
    ];

    for (const [mx, my, mr] of caps) {
      // Ground shadow
      ctx.fillStyle = 'rgba(8, 16, 10, 0.4)';
      ctx.beginPath();
      ctx.ellipse(mx, my + mr * 0.55, mr * 0.75, mr * 0.35, 0, 0, TAU);
      ctx.fill();

      // Cream stem
      ctx.fillStyle = '#F3E8D2';
      ctx.strokeStyle = '#573B26';
      ctx.lineWidth = Math.max(0.9, mr * 0.1);
      ctx.beginPath();
      ctx.roundRect(mx - mr * 0.24, my, mr * 0.48, mr * 0.56, mr * 0.16);
      ctx.fill();
      ctx.stroke();

      // Rich red-orange mushroom cap
      const capGrad = ctx.createRadialGradient(mx - mr * 0.2, my - mr * 0.22, mr * 0.08, mx, my, mr * 0.85);
      capGrad.addColorStop(0, '#F97316');
      capGrad.addColorStop(0.45, '#DC2626');
      capGrad.addColorStop(1, '#7F1D1D');
      ctx.fillStyle = capGrad;
      ctx.beginPath();
      ctx.ellipse(mx, my - mr * 0.05, mr * 0.72, mr * 0.48, 0, Math.PI, TAU);
      ctx.quadraticCurveTo(mx, my + mr * 0.16, mx - mr * 0.72, my - mr * 0.05);
      ctx.fill();
      ctx.stroke();

      // Cream white spots
      ctx.fillStyle = '#FEF3C7';
      for (const [sx, sy, sr] of [
        [-0.28, -0.22, 0.13],
        [0.18, -0.26, 0.11],
        [0.02, -0.08, 0.09],
      ]) {
        ctx.beginPath();
        ctx.arc(mx + sx * mr, my + sy * mr, sr * mr, 0, TAU);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawGlowingCrystals(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    s: number,
    hue: 'cyan' | 'indigo',
  ): void {
    ctx.save();
    ctx.translate(cx, cy);

    const glowCol = hue === 'cyan' ? 'rgba(56, 189, 248, 0.35)' : 'rgba(129, 140, 248, 0.35)';
    const glow = ctx.createRadialGradient(0, 0, s * 0.1, 0, 0, s * 1.7);
    glow.addColorStop(0, glowCol);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, s * 1.7, 0, TAU);
    ctx.fill();

    const shards: ReadonlyArray<readonly [number, number, number]> = [
      [-0.35, -0.25, 0.85],
      [0.0, 0.0, 1.15],
      [0.36, 0.28, 0.78],
    ];
    for (const [ox, rot, len] of shards) {
      ctx.save();
      ctx.translate(ox * s, s * 0.25);
      ctx.rotate(rot);
      ctx.fillStyle = hue === 'cyan' ? '#38BDF8' : '#818CF8';
      ctx.strokeStyle = hue === 'cyan' ? '#E0F2FE' : '#E0E7FF';
      ctx.lineWidth = Math.max(0.8, s * 0.08);
      ctx.beginPath();
      ctx.moveTo(-s * 0.22, 0);
      ctx.lineTo(-s * 0.14, -s * len * 0.72);
      ctx.lineTo(0, -s * len);
      ctx.lineTo(s * 0.16, -s * len * 0.68);
      ctx.lineTo(s * 0.22, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawCellFloor(
    ctx: CanvasRenderingContext2D,
    cell: CellZone,
    vp: ArenaViewport,
  ): void {
    const x = vp.offsetX + cell.x * vp.scale;
    const y = vp.offsetY + cell.y * vp.scale;
    const w = cell.w * vp.scale;
    const h = cell.h * vp.scale;

    ctx.save();
    // Sunken dark emerald stone chamber floor
    const pitGrad = ctx.createRadialGradient(
      x + w * 0.5,
      y + h * 0.5,
      vp.scale * 0.15,
      x + w * 0.5,
      y + h * 0.5,
      Math.max(w, h) * 0.75,
    );
    pitGrad.addColorStop(0, '#102A28');
    pitGrad.addColorStop(1, '#071514');
    ctx.fillStyle = pitGrad;
    ctx.fillRect(x, y, w, h);

    // Subtle stone ring rim around spawn sanctuary
    const cx = vp.offsetX + cell.spawnX * vp.scale;
    const cy = vp.offsetY + cell.spawnY * vp.scale;
    const er = Math.min(w, h) * 0.39;

    ctx.strokeStyle = 'rgba(148, 163, 158, 0.28)';
    ctx.lineWidth = Math.max(2, vp.scale * 0.09);
    ctx.beginPath();
    ctx.arc(cx, cy, er * 1.12, 0, TAU);
    ctx.stroke();

    // Glowing colored runic ring & 4-point sanctuary cross
    ctx.fillStyle = `${cell.color}26`;
    ctx.strokeStyle = `${cell.color}D8`;
    ctx.lineWidth = Math.max(1.6, vp.scale * 0.065);
    ctx.beginPath();
    ctx.arc(cx, cy, er, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = `${cell.color}66`;
    ctx.lineWidth = Math.max(1.2, vp.scale * 0.045);
    ctx.beginPath();
    ctx.moveTo(cx - er, cy);
    ctx.lineTo(cx + er, cy);
    ctx.moveTo(cx, cy - er);
    ctx.lineTo(cx, cy + er);
    ctx.stroke();

    // Glossy 3D Eye/Orb Pedestal Emblem in the center of the cell (matching Map Reference!)
    const orbR = er * 0.56;
    const orbGrad = ctx.createRadialGradient(
      cx - orbR * 0.3,
      cy - orbR * 0.3,
      orbR * 0.08,
      cx,
      cy,
      orbR,
    );
    orbGrad.addColorStop(0, '#FFFFFF');
    orbGrad.addColorStop(0.28, cell.color);
    orbGrad.addColorStop(1, cell.deepColor);
    ctx.fillStyle = orbGrad;
    ctx.strokeStyle = '#091413';
    ctx.lineWidth = Math.max(1.4, vp.scale * 0.05);
    ctx.beginPath();
    ctx.arc(cx, cy, orbR, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Vertical mystical eye pupil slit + white glint
    ctx.fillStyle = '#091110';
    ctx.beginPath();
    ctx.ellipse(cx + orbR * 0.08, cy, orbR * 0.17, orbR * 0.52, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx - orbR * 0.14, cy - orbR * 0.2, orbR * 0.13, 0, TAU);
    ctx.fill();

    // Weathered timber & bronze threshold beam across the open cell doorway
    const stripW = vp.scale * 0.2;
    const sx = cell.doorSide === 'right' ? x + w - stripW : x;
    ctx.fillStyle = '#5C3D22';
    ctx.strokeStyle = '#29180B';
    ctx.lineWidth = Math.max(1, vp.scale * 0.03);
    ctx.fillRect(sx, y, stripW, h);
    ctx.strokeRect(sx, y, stripW, h);

    ctx.strokeStyle = 'rgba(234, 179, 8, 0.55)';
    ctx.lineWidth = Math.max(1.4, vp.scale * 0.05);
    const step = vp.scale * 0.28;
    for (let dy = step * 0.5; dy < h; dy += step) {
      ctx.beginPath();
      ctx.moveTo(sx + 1, y + dy);
      ctx.lineTo(sx + stripW - 1, y + dy);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawExitFloorDecals(
    ctx: CanvasRenderingContext2D,
    exit: ExitGate,
    vp: ArenaViewport,
  ): void {
    const cx = vp.offsetX + (exit.x + exit.w * 0.5) * vp.scale;
    const isTop = exit.side === 'top';
    const dir = isTop ? -1 : 1;
    const startY = vp.offsetY + (isTop ? 2.15 : 11.85) * vp.scale;

    ctx.save();
    // 2 luminous runic chevrons painted onto the sanctuary path pointing into the wooden gate
    const chevW = vp.scale * 0.62;
    const chevH = vp.scale * 0.34;
    ctx.strokeStyle = exit.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2.6, vp.scale * 0.16);

    for (let i = 0; i < 2; i += 1) {
      const cy = startY + dir * i * vp.scale * 0.56;
      ctx.globalAlpha = 0.38 + i * 0.2;
      ctx.beginPath();
      ctx.moveTo(cx - chevW, cy - dir * chevH);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + chevW, cy - dir * chevH);
      ctx.stroke();
    }

    // Flanking chiseled stone key-slot tablets on left & right of the gate approach
    const tileS = vp.scale * 0.74;
    const tileY = vp.offsetY + (isTop ? 1.14 : 12.14) * vp.scale;
    for (const side of [-1, 1]) {
      const tx = cx + side * vp.scale * 1.48 - tileS * 0.5;
      ctx.globalAlpha = 0.88;

      // Drop shadow
      ctx.fillStyle = 'rgba(8, 16, 12, 0.45)';
      ctx.beginPath();
      ctx.roundRect(tx + 2, tileY + 3, tileS, tileS, vp.scale * 0.1);
      ctx.fill();

      // Carved mossy stone slab
      const slabGrad = ctx.createLinearGradient(tx, tileY, tx, tileY + tileS);
      slabGrad.addColorStop(0, '#6B7A74');
      slabGrad.addColorStop(1, '#495651');
      ctx.fillStyle = slabGrad;
      ctx.strokeStyle = '#252E2B';
      ctx.lineWidth = Math.max(1.2, vp.scale * 0.04);
      ctx.beginPath();
      ctx.roundRect(tx, tileY, tileS, tileS, vp.scale * 0.1);
      ctx.fill();
      ctx.stroke();

      // Engraved key recess silhouette
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = '#1E2623';
      ctx.lineWidth = Math.max(1.5, vp.scale * 0.06);
      const kx = tx + tileS * 0.5;
      const ky = tileY + tileS * 0.5;
      ctx.beginPath();
      ctx.arc(kx - tileS * 0.13, ky + tileS * 0.1, tileS * 0.13, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(kx - tileS * 0.03, ky);
      ctx.lineTo(kx + tileS * 0.2, ky - tileS * 0.22);
      ctx.lineTo(kx + tileS * 0.27, ky - tileS * 0.14);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawPerimeterTopBottomWalls(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
  ): void {
    const barH = vp.scale * 0.44;
    const blockW = vp.scale * 0.95;
    const count = Math.ceil(vp.mapPixelW / blockW);

    for (const isTop of [true, false]) {
      const y = isTop ? vp.offsetY : vp.offsetY + vp.mapPixelH - barH;
      for (let i = 0; i < count; i += 1) {
        const bx = vp.offsetX + i * blockW;
        const bw = Math.min(blockW, vp.offsetX + vp.mapPixelW - bx);
        const shade = hash(i * 19 + (isTop ? 3 : 41));
        ctx.fillStyle = shade > 0.5 ? '#5E6B66' : '#515E59';
        ctx.strokeStyle = '#222B28';
        ctx.lineWidth = Math.max(1, vp.scale * 0.03);
        ctx.fillRect(bx, y, bw, barH);
        ctx.strokeRect(bx, y, bw, barH);

        // Draped moss patches along the perimeter stones
        if (shade > 0.35) {
          ctx.fillStyle = '#477A37';
          ctx.beginPath();
          ctx.ellipse(
            bx + bw * 0.5,
            isTop ? y + barH * 0.85 : y + barH * 0.2,
            bw * 0.36,
            barH * 0.24,
            0,
            0,
            TAU,
          );
          ctx.fill();
        }
      }
    }

    // Wooden-vine shrine recess behind the top-center Pause button
    const midX = vp.offsetX + state.mapWidth * 0.5 * vp.scale;
    ctx.fillStyle = '#1E150E';
    ctx.strokeStyle = '#5C3D22';
    ctx.lineWidth = Math.max(1.5, vp.scale * 0.05);
    ctx.beginPath();
    ctx.roundRect(midX - vp.scale * 0.95, vp.offsetY, vp.scale * 1.9, barH * 1.05, vp.scale * 0.12);
    ctx.fill();
    ctx.stroke();
  }

  private drawExitArchGate(
    ctx: CanvasRenderingContext2D,
    exit: ExitGate,
    vp: ArenaViewport,
  ): void {
    const x = vp.offsetX + exit.x * vp.scale;
    const w = exit.w * vp.scale;
    const isTop = exit.side === 'top';
    const h = vp.scale * 0.72;
    const y = isTop ? vp.offsetY : vp.offsetY + vp.mapPixelH - h;

    ctx.save();

    // Flanking carved stone gate pillars
    const pillarW = w * 0.18;
    for (const px of [x, x + w - pillarW]) {
      const pGrad = ctx.createLinearGradient(px, y, px + pillarW, y + h);
      pGrad.addColorStop(0, '#85938E');
      pGrad.addColorStop(1, '#4C5854');
      ctx.fillStyle = pGrad;
      ctx.strokeStyle = '#1F2725';
      ctx.lineWidth = Math.max(1.2, vp.scale * 0.035);
      ctx.beginPath();
      ctx.roundRect(px, y, pillarW, h, vp.scale * 0.08);
      ctx.fill();
      ctx.stroke();
    }

    // Heavy Arched Twin-Leaf Oak Dungeon Door
    const doorX = x + pillarW * 0.92;
    const doorW = w - pillarW * 1.84;
    const woodGrad = ctx.createLinearGradient(doorX, y, doorX + doorW, y);
    woodGrad.addColorStop(0, '#784921');
    woodGrad.addColorStop(0.5, '#9C6434');
    woodGrad.addColorStop(1, '#70431D');
    ctx.fillStyle = woodGrad;
    ctx.strokeStyle = '#2E1A0B';
    ctx.lineWidth = Math.max(1.5, vp.scale * 0.045);
    ctx.beginPath();
    ctx.roundRect(doorX, y + h * 0.06, doorW, h * 0.88, vp.scale * 0.12);
    ctx.fill();
    ctx.stroke();

    // Vertical oak plank seams + center double-door split
    ctx.strokeStyle = 'rgba(38, 20, 7, 0.65)';
    ctx.lineWidth = Math.max(1, vp.scale * 0.028);
    for (let p = 1; p <= 5; p += 1) {
      const sx = doorX + (p / 6) * doorW;
      ctx.beginPath();
      ctx.moveTo(sx, y + h * 0.08);
      ctx.lineTo(sx, y + h * 0.92);
      ctx.stroke();
    }
    ctx.lineWidth = Math.max(1.8, vp.scale * 0.05);
    ctx.beginPath();
    ctx.moveTo(doorX + doorW * 0.5, y + h * 0.06);
    ctx.lineTo(doorX + doorW * 0.5, y + h * 0.94);
    ctx.stroke();

    // Wrought-iron strap bands & twin ring knockers
    ctx.fillStyle = '#333C3E';
    ctx.fillRect(doorX + 1, y + h * 0.24, doorW - 2, h * 0.11);
    ctx.fillRect(doorX + 1, y + h * 0.68, doorW - 2, h * 0.11);

    ctx.strokeStyle = '#D97706';
    ctx.lineWidth = Math.max(1.3, vp.scale * 0.04);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(doorX + doorW * 0.5 + side * doorW * 0.14, y + h * 0.5, vp.scale * 0.085, 0, TAU);
      ctx.stroke();
    }

    // Glowing Color-Coded Runic Arch Crown
    this.strokeGlowingRunicArch(ctx, exit, x, y, w, h, vp, isTop);

    ctx.restore();
  }

  private strokeGlowingRunicArch(
    ctx: CanvasRenderingContext2D,
    exit: ExitGate,
    x: number,
    y: number,
    w: number,
    h: number,
    vp: ArenaViewport,
    isTop: boolean,
  ): void {
    ctx.save();
    ctx.shadowColor = exit.color;
    ctx.shadowBlur = vp.scale * 0.35;
    ctx.strokeStyle = exit.color;
    ctx.lineWidth = Math.max(3.2, vp.scale * 0.2);
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (isTop) {
      ctx.moveTo(x + w * 0.04, y + h * 0.88);
      ctx.quadraticCurveTo(x + w * 0.5, y + h * 0.06, x + w * 0.96, y + h * 0.88);
    } else {
      ctx.moveTo(x + w * 0.04, y + h * 0.12);
      ctx.quadraticCurveTo(x + w * 0.5, y + h * 0.94, x + w * 0.96, y + h * 0.12);
    }
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = exit.outline;
    ctx.lineWidth = Math.max(1.3, vp.scale * 0.065);
    ctx.stroke();
    ctx.restore();
  }

  private drawAncientStoneWall(
    ctx: CanvasRenderingContext2D,
    wall: WallRect,
    vp: ArenaViewport,
    seed: number,
  ): void {
    const x = vp.offsetX + wall.x * vp.scale;
    const y = vp.offsetY + wall.y * vp.scale;
    const w = wall.w * vp.scale;
    const h = wall.h * vp.scale;
    const depth = vp.scale * 0.15;

    ctx.save();

    // Soft ambient ground shadow
    ctx.fillStyle = 'rgba(6, 16, 12, 0.48)';
    ctx.beginPath();
    ctx.roundRect(x + depth * 0.4, y + depth * 0.88, w, h, vp.scale * 0.06);
    ctx.fill();

    // 3D dark chiseled stone front face
    ctx.fillStyle = '#3C4744';
    ctx.strokeStyle = '#1B2321';
    ctx.lineWidth = Math.max(1, vp.scale * 0.035);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, vp.scale * 0.06);
    ctx.fill();
    ctx.stroke();

    // Beveled stone top face divided into individual temple masonry blocks
    const capH = Math.max(3, h - depth * 0.62);
    const blockStep = vp.scale * 0.54;
    if (w >= h) {
      const blocks = Math.max(1, Math.round(w / blockStep));
      const bw = w / blocks;
      for (let i = 0; i < blocks; i += 1) {
        const bx = x + i * bw;
        const tone = hash(seed * 23 + i * 7);
        const capGrad = ctx.createLinearGradient(bx, y, bx, y + capH);
        capGrad.addColorStop(0, tone > 0.5 ? '#96A39D' : '#87958F');
        capGrad.addColorStop(1, tone > 0.5 ? '#66746F' : '#5B6863');
        ctx.fillStyle = capGrad;
        ctx.beginPath();
        ctx.roundRect(bx + 0.8, y + 0.8, Math.max(1, bw - 1.6), capH, vp.scale * 0.045);
        ctx.fill();

        // Chiseled top highlight
        ctx.strokeStyle = 'rgba(226, 238, 232, 0.38)';
        ctx.lineWidth = Math.max(0.8, vp.scale * 0.022);
        ctx.beginPath();
        ctx.moveTo(bx + 2, y + 1.5);
        ctx.lineTo(bx + bw - 2, y + 1.5);
        ctx.stroke();

        // Mortar seam
        if (i > 0) {
          ctx.strokeStyle = 'rgba(25, 33, 31, 0.65)';
          ctx.lineWidth = Math.max(1, vp.scale * 0.028);
          ctx.beginPath();
          ctx.moveTo(bx, y + 1);
          ctx.lineTo(bx, y + h - 1);
          ctx.stroke();
        }
      }
    } else {
      const blocks = Math.max(1, Math.round(capH / blockStep));
      const bh = capH / blocks;
      for (let i = 0; i < blocks; i += 1) {
        const by = y + i * bh;
        const tone = hash(seed * 31 + i * 11);
        const capGrad = ctx.createLinearGradient(x, by, x + w, by);
        capGrad.addColorStop(0, tone > 0.5 ? '#96A39D' : '#87958F');
        capGrad.addColorStop(1, '#5F6C67');
        ctx.fillStyle = capGrad;
        ctx.beginPath();
        ctx.roundRect(x + 0.8, by + 0.8, Math.max(1, w - 1.6), Math.max(1, bh - 1.2), vp.scale * 0.045);
        ctx.fill();

        if (i > 0) {
          ctx.strokeStyle = 'rgba(25, 33, 31, 0.65)';
          ctx.lineWidth = Math.max(1, vp.scale * 0.028);
          ctx.beginPath();
          ctx.moveTo(x + 1, by);
          ctx.lineTo(x + w - 1, by);
          ctx.stroke();
        }
      }
    }

    // Lush creeping moss cushions draped organically along stone edges
    const mossCount = Math.max(1, Math.floor((w + h) / (vp.scale * 0.95)));
    for (let m = 0; m < mossCount; m += 1) {
      const hVal = hash(seed * 41 + m * 13);
      if (hVal < 0.34) continue;
      const mx = x + w * (0.15 + hash(seed * 17 + m * 29) * 0.7);
      const my = y + capH * (0.2 + hash(seed * 53 + m * 7) * 0.65);
      const mr = vp.scale * (0.11 + hVal * 0.11);
      ctx.fillStyle = m % 2 === 0 ? '#4B8238' : '#65A346';
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, TAU);
      ctx.arc(mx + mr * 0.55, my + mr * 0.18, mr * 0.72, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawFloweringHedgeWall(
    ctx: CanvasRenderingContext2D,
    wall: WallRect,
    vp: ArenaViewport,
    seed: number,
  ): void {
    const x = vp.offsetX + wall.x * vp.scale;
    const y = vp.offsetY + wall.y * vp.scale;
    const w = wall.w * vp.scale;
    const h = wall.h * vp.scale;

    ctx.save();

    // Ground shadow
    ctx.fillStyle = 'rgba(6, 18, 11, 0.5)';
    ctx.beginPath();
    ctx.roundRect(x + vp.scale * 0.07, y + vp.scale * 0.13, w, h, vp.scale * 0.18);
    ctx.fill();

    // Deep leafy hedge base
    ctx.fillStyle = '#1E4620';
    ctx.strokeStyle = '#102812';
    ctx.lineWidth = Math.max(1.2, vp.scale * 0.035);
    ctx.beginPath();
    ctx.roundRect(x - vp.scale * 0.03, y, w + vp.scale * 0.06, h, vp.scale * 0.18);
    ctx.fill();
    ctx.stroke();

    // Layered scalloped foliage puffs along the vertical hedge
    const step = vp.scale * 0.32;
    const count = Math.max(3, Math.ceil(h / step));
    for (let i = 0; i <= count; i += 1) {
      const py = y + (i / count) * (h - vp.scale * 0.12) + vp.scale * 0.06;
      const jitter = (hash(seed * 19 + i * 7) - 0.5) * vp.scale * 0.08;
      const rPuff = w * (0.48 + hash(seed * 29 + i * 11) * 0.14);

      ctx.fillStyle = i % 2 === 0 ? '#356E2E' : '#2C5E27';
      ctx.beginPath();
      ctx.arc(x + w * 0.36 + jitter, py, rPuff, 0, TAU);
      ctx.arc(x + w * 0.64 - jitter, py, rPuff * 0.92, 0, TAU);
      ctx.fill();

      // Sunlit top leaf highlights
      ctx.fillStyle = '#589C43';
      ctx.beginPath();
      ctx.arc(x + w * 0.45 + jitter, py - vp.scale * 0.04, rPuff * 0.58, 0, TAU);
      ctx.fill();

      // Dainty pink & cream-white forest blossoms
      if (hash(seed * 37 + i * 13) > 0.38) {
        const fx = x + w * (0.26 + hash(seed * 43 + i * 5) * 0.48);
        const fy = py + (hash(seed * 61 + i * 3) - 0.5) * vp.scale * 0.14;
        ctx.fillStyle = i % 3 === 0 ? '#FEF3C7' : '#F472B6';
        ctx.beginPath();
        ctx.arc(fx, fy, Math.max(1.3, vp.scale * 0.055), 0, TAU);
        ctx.fill();
      }
    }

    // Small mossy stone pillar cap at end of hedge
    const capS = w;
    const capY = wall.y < 6 ? y + h - capS : y;
    ctx.fillStyle = '#7C8A85';
    ctx.strokeStyle = '#232C29';
    ctx.lineWidth = Math.max(1, vp.scale * 0.03);
    ctx.beginPath();
    ctx.roundRect(x, capY, capS, capS * 0.85, vp.scale * 0.06);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawCellGnarledRoots(
    ctx: CanvasRenderingContext2D,
    cell: CellZone,
    vp: ArenaViewport,
    seed: number,
  ): void {
    // Anchor root hub on the back outer stone corner of each spawn cell
    const isLeft = cell.doorSide === 'right';
    const isUpper = cell.y < 7;
    const hubX = vp.offsetX + (isLeft ? cell.x - 0.32 : cell.x + cell.w + 0.32) * vp.scale;
    const hubY = vp.offsetY + (isUpper ? cell.y - 0.24 : cell.y + cell.h + 0.24) * vp.scale;
    const dirX = isLeft ? 1 : -1;
    const dirY = isUpper ? 1 : -1;
    const s = vp.scale;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const tendrils: ReadonlyArray<readonly [number, number, number, number, number]> = [
      [1.45, 0.08, 0.72, -0.18, 0.13],
      [1.05, 0.55, 0.42, 0.28, 0.1],
      [0.14, 1.35, -0.15, 0.65, 0.13],
      [-0.45, 0.75, -0.25, 0.35, 0.09],
      [-0.55, -0.35, -0.28, -0.12, 0.11],
    ];

    for (let i = 0; i < tendrils.length; i += 1) {
      const [ex, ey, cxOff, cyOff, thick] = tendrils[i];
      const wobble = (hash(seed * 17 + i * 9) - 0.5) * 0.14;

      // Dark bark outline
      ctx.strokeStyle = '#29170B';
      ctx.lineWidth = Math.max(2, s * (thick + 0.05));
      ctx.beginPath();
      ctx.moveTo(hubX, hubY);
      ctx.quadraticCurveTo(
        hubX + dirX * (cxOff + wobble) * s,
        hubY + dirY * (cyOff - wobble) * s,
        hubX + dirX * ex * s,
        hubY + dirY * ey * s,
      );
      ctx.stroke();

      // Warm brown wood body
      ctx.strokeStyle = '#6B4426';
      ctx.lineWidth = Math.max(1.3, s * thick);
      ctx.stroke();

      // Ridge highlight
      ctx.strokeStyle = '#8F6039';
      ctx.lineWidth = Math.max(0.8, s * thick * 0.38);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Decorative overhead mossy stone archways bridging the top-center and bottom-center
   * boulevards so characters and monster guards pass naturally underneath them.
   */
  private drawCentralStoneArchways(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
  ): void {
    const cx = vp.offsetX + state.mapWidth * 0.5 * vp.scale;
    const spanW = vp.scale * 2.35;
    const archConfigs: ReadonlyArray<readonly [number, number]> = [
      [vp.offsetY + 1.25 * vp.scale, -1],
      [vp.offsetY + (state.mapHeight - 1.25) * vp.scale, 1],
    ];

    for (const [baseY, dir] of archConfigs) {
      ctx.save();
      const archRise = dir * -vp.scale * 0.72;

      // Overhead drop shadow
      ctx.strokeStyle = 'rgba(5, 14, 10, 0.42)';
      ctx.lineWidth = Math.max(4, vp.scale * 0.34);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - spanW * 0.5, baseY + vp.scale * 0.08);
      ctx.quadraticCurveTo(cx, baseY + archRise + vp.scale * 0.08, cx + spanW * 0.5, baseY + vp.scale * 0.08);
      ctx.stroke();

      // Main chiseled stone arch rib
      ctx.strokeStyle = '#6E7D77';
      ctx.lineWidth = Math.max(3.5, vp.scale * 0.3);
      ctx.beginPath();
      ctx.moveTo(cx - spanW * 0.5, baseY);
      ctx.quadraticCurveTo(cx, baseY + archRise, cx + spanW * 0.5, baseY);
      ctx.stroke();

      // Inner lighter stone keystone highlight
      ctx.strokeStyle = '#9BA9A3';
      ctx.lineWidth = Math.max(1.5, vp.scale * 0.13);
      ctx.stroke();

      // Wrapping jungle vine & moss tufts across the arch
      ctx.strokeStyle = '#3F7531';
      ctx.lineWidth = Math.max(1.4, vp.scale * 0.075);
      ctx.beginPath();
      ctx.moveTo(cx - spanW * 0.42, baseY - dir * vp.scale * 0.06);
      ctx.quadraticCurveTo(cx, baseY + archRise * 0.92, cx + spanW * 0.42, baseY - dir * vp.scale * 0.06);
      ctx.stroke();

      ctx.restore();
    }
  }

  /**
   * Renders the 2 key-lock stone pedestals flanking each exit gate and the open wooden gate state:
   * - Slot 1 (left stone tablet) lights up with a locked-in golden key when keysInserted >= 1
   * - Slot 2 (right stone tablet) lights up & swings the oak double doors wide open when keysInserted >= 2
   */
  private drawExitLockedKeys(
    ctx: CanvasRenderingContext2D,
    exits: readonly ExitGate[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const tileS = vp.scale * 0.74;

    for (const exit of exits) {
      if (exit.keysInserted <= 0) continue;

      const cx = vp.offsetX + (exit.x + exit.w * 0.5) * vp.scale;
      const isTop = exit.side === 'top';
      const tileY = vp.offsetY + (isTop ? 1.14 : 12.14) * vp.scale;

      // When 2/2 keys are inserted (exit.isOpen), swing the twin wooden doors wide open!
      if (exit.isOpen || exit.keysInserted >= exit.requiredKeys) {
        const gx = vp.offsetX + exit.x * vp.scale;
        const gw = exit.w * vp.scale;
        const gh = vp.scale * 0.72;
        const gy = isTop ? vp.offsetY : vp.offsetY + vp.mapPixelH - gh;

        ctx.save();
        // Dark open forest tunnel passage clearing the closed wooden doors
        ctx.fillStyle = '#050E0C';
        ctx.beginPath();
        ctx.roundRect(gx + gw * 0.16, gy - gh * 0.04, gw * 0.68, gh * 1.08, vp.scale * 0.12);
        ctx.fill();

        // Swung-open oak door leaves resting against the left & right stone pillars
        const leafW = gw * 0.13;
        const leafH = gh * 0.78;
        const leafY = isTop ? gy + gh * 0.24 : gy - gh * 0.02;
        for (const lx of [gx + gw * 0.14, gx + gw * 0.73]) {
          ctx.fillStyle = '#7C4D23';
          ctx.strokeStyle = '#2B1708';
          ctx.lineWidth = Math.max(1.2, vp.scale * 0.035);
          ctx.beginPath();
          ctx.roundRect(lx, leafY, leafW, leafH, vp.scale * 0.05);
          ctx.fill();
          ctx.stroke();
        }

        // Magical freedom light spilling through the open doorway
        const openGlow = ctx.createRadialGradient(
          gx + gw * 0.5,
          isTop ? gy + gh * 0.15 : gy + gh * 0.85,
          vp.scale * 0.06,
          gx + gw * 0.5,
          isTop ? gy + gh * 0.6 : gy + gh * 0.4,
          gw * 0.68,
        );
        openGlow.addColorStop(0, `${exit.outline}D8`);
        openGlow.addColorStop(0.45, `${exit.color}88`);
        openGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = openGlow;
        ctx.fillRect(gx - gw * 0.15, gy - gh * 0.25, gw * 1.3, gh * 1.5);

        // Animated outward escape chevrons guiding the player to steer OUT through the open gate
        const dir = isTop ? -1 : 1;
        const scroll = reducedMotion ? 0.35 : (time * 1.9) % 1;
        const chevW = gw * 0.22;
        const chevH = vp.scale * 0.16;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(1.8, vp.scale * 0.075);

        for (let i = 0; i < 2; i += 1) {
          const phase = (scroll + i * 0.5) % 1;
          const startY = isTop ? gy + gh * 1.35 : gy - gh * 0.35;
          const cy = startY + dir * phase * vp.scale * 0.95;
          const alpha = Math.sin(phase * Math.PI) * 0.92;
          ctx.strokeStyle = exit.outline;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.moveTo(cx - chevW, cy - dir * chevH);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx + chevW, cy - dir * chevH);
          ctx.stroke();
        }
        ctx.restore();
      }

      const slots: ReadonlyArray<readonly [number, number]> = [
        [1, -1],
        [2, 1],
      ];

      for (const [slotNum, side] of slots) {
        if (exit.keysInserted < slotNum) continue;

        const tx = cx + side * vp.scale * 1.48;
        const ty = tileY + tileS * 0.5;
        const s = vp.scale * 0.28;

        ctx.save();
        // Illuminated runic border around the stone tablet
        ctx.shadowColor = exit.color;
        ctx.shadowBlur = vp.scale * 0.22;
        ctx.strokeStyle = exit.color;
        ctx.fillStyle = `${exit.color}32`;
        ctx.lineWidth = Math.max(1.5, vp.scale * 0.06);
        ctx.beginPath();
        ctx.roundRect(tx - tileS * 0.5, tileY, tileS, tileS, vp.scale * 0.1);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Locked-in ornate golden key on the stone tablet
        ctx.translate(tx, ty);
        ctx.rotate(-0.65);
        this.drawOrnateGoldenKeyShape(ctx, s);

        ctx.restore();
      }
    }
  }

  private drawOpenExitArchCaps(
    ctx: CanvasRenderingContext2D,
    exits: readonly ExitGate[],
    vp: ArenaViewport,
  ): void {
    for (const exit of exits) {
      if (!exit.isOpen && exit.keysInserted < exit.requiredKeys) continue;

      const isTop = exit.side === 'top';
      const x = vp.offsetX + exit.x * vp.scale;
      const w = exit.w * vp.scale;
      const h = vp.scale * 0.72;
      const y = isTop ? vp.offsetY : vp.offsetY + vp.mapPixelH - h;

      this.strokeGlowingRunicArch(ctx, exit, x, y, w, h, vp, isTop);
    }
  }

  private drawExitKeyBeacons(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    for (const player of state.players) {
      const exit = state.exits.find((e) => e.ownerId === player.id);
      if (!exit || (!player.hasKey && !exit.isOpen)) continue;

      const cx = vp.offsetX + (exit.x + exit.w * 0.5) * vp.scale;
      const cy = vp.offsetY + (exit.y + exit.h * 0.5) * vp.scale;
      const pulse = reducedMotion
        ? 0.65
        : exit.isOpen
          ? 0.58 + Math.sin(time * 8) * 0.28
          : 0.45 + Math.sin(time * 6) * 0.25;

      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, vp.scale * 0.1, cx, cy, vp.scale * 1.55);
      grad.addColorStop(0, `${exit.color}90`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = pulse;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, vp.scale * 1.55, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawGuardFlashlights(
    ctx: CanvasRenderingContext2D,
    guards: readonly Guard[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    for (const guard of guards) {
      if (guard.visionPoly.length < 3) continue;

      const gx = vp.offsetX + guard.x * vp.scale;
      const gy = vp.offsetY + guard.y * vp.scale;
      const rPx = guard.visionRange * vp.scale;
      const isChase = guard.mode === 'CHASE';
      const pulse =
        isChase && !reducedMotion ? 0.88 + Math.sin(time * 14 + guard.id) * 0.12 : 1;

      const grad = ctx.createRadialGradient(gx, gy, vp.scale * 0.15, gx, gy, rPx);
      if (isChase) {
        if (guard.coneColor === 'gold') {
          grad.addColorStop(0, `rgba(254, 240, 138, ${0.62 * pulse})`);
          grad.addColorStop(0.5, `rgba(245, 158, 11, ${0.36 * pulse})`);
          grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
        } else {
          grad.addColorStop(0, `rgba(255, 76, 56, ${0.56 * pulse})`);
          grad.addColorStop(0.55, `rgba(239, 68, 68, ${0.32 * pulse})`);
          grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        }
      } else if (guard.coneColor === 'red') {
        grad.addColorStop(0, 'rgba(248, 113, 113, 0.4)');
        grad.addColorStop(0.55, 'rgba(220, 38, 38, 0.2)');
        grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
      } else if (guard.coneColor === 'gold') {
        grad.addColorStop(0, 'rgba(254, 240, 138, 0.48)');
        grad.addColorStop(0.58, 'rgba(250, 204, 21, 0.24)');
        grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
      } else {
        grad.addColorStop(0, 'rgba(253, 186, 116, 0.42)');
        grad.addColorStop(0.55, 'rgba(245, 158, 11, 0.22)');
        grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      }

      ctx.save();
      ctx.fillStyle = grad;
      ctx.beginPath();
      for (let i = 0; i < guard.visionPoly.length; i += 1) {
        const pt = guard.visionPoly[i];
        const px = vp.offsetX + pt.x * vp.scale;
        const py = vp.offsetY + pt.y * vp.scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private drawLaserBarriers(
    ctx: CanvasRenderingContext2D,
    lasers: readonly LaserBarrier[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    for (const laser of lasers) {
      const ax = vp.offsetX + laser.x1 * vp.scale;
      const ay = vp.offsetY + laser.y1 * vp.scale;
      const bx = vp.offsetX + laser.x2 * vp.scale;
      const by = vp.offsetY + laser.y2 * vp.scale;

      ctx.save();
      ctx.lineCap = 'round';

      if (laser.active) {
        const flicker = reducedMotion ? 1 : 0.9 + Math.sin(time * 28 + laser.id * 2.1) * 0.1;

        // Fiery ancient runic fire-beam outer bloom
        ctx.strokeStyle = `rgba(234, 88, 12, ${0.46 * flicker})`;
        ctx.lineWidth = vp.scale * 0.38;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Blazing amber-orange beam
        ctx.strokeStyle = `rgba(251, 146, 60, ${0.9 * flicker})`;
        ctx.lineWidth = vp.scale * 0.18;
        ctx.stroke();

        // White-gold hot energy core
        ctx.strokeStyle = '#FEF9C3';
        ctx.lineWidth = Math.max(1.6, vp.scale * 0.08);
        ctx.stroke();
      } else if (laser.warning) {
        const blink = reducedMotion ? 0.65 : 0.35 + Math.abs(Math.sin(time * 16)) * 0.6;
        ctx.strokeStyle = `rgba(251, 146, 60, ${blink})`;
        ctx.lineWidth = Math.max(1.3, vp.scale * 0.065);
        ctx.setLineDash([vp.scale * 0.14, vp.scale * 0.12]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Carved bronze & stone rune emitter sockets mounted on both wall ends
      const nodeR = Math.max(2.4, vp.scale * 0.13);
      for (const [nx, ny] of [
        [ax, ay],
        [bx, by],
      ]) {
        ctx.fillStyle = '#3E2F23';
        ctx.strokeStyle = '#A16207';
        ctx.lineWidth = Math.max(1, vp.scale * 0.035);
        ctx.beginPath();
        ctx.arc(nx, ny, nodeR, 0, TAU);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = laser.active
          ? '#FEF08A'
          : laser.warning
            ? '#FB923C'
            : '#57534E';
        ctx.beginPath();
        ctx.arc(nx, ny, nodeR * 0.45, 0, TAU);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawOrnateGoldenKeyShape(ctx: CanvasRenderingContext2D, s: number): void {
    const keyGrad = ctx.createLinearGradient(-s * 0.8, -s * 0.4, s * 0.9, s * 0.4);
    keyGrad.addColorStop(0, '#FEF08A');
    keyGrad.addColorStop(0.5, '#F59E0B');
    keyGrad.addColorStop(1, '#B45309');

    ctx.fillStyle = keyGrad;
    ctx.strokeStyle = '#5C2808';
    ctx.lineWidth = Math.max(1.2, s * 0.14);
    ctx.lineJoin = 'round';

    // Shaft + antique double ward teeth
    ctx.beginPath();
    ctx.roundRect(-s * 0.18, -s * 0.15, s * 1.12, s * 0.3, s * 0.08);
    ctx.fill();
    ctx.stroke();

    ctx.fillRect(s * 0.42, s * 0.11, s * 0.18, s * 0.28);
    ctx.strokeRect(s * 0.42, s * 0.11, s * 0.18, s * 0.28);
    ctx.fillRect(s * 0.7, s * 0.11, s * 0.18, s * 0.22);
    ctx.strokeRect(s * 0.7, s * 0.11, s * 0.18, s * 0.22);

    // Ornate circular bow
    ctx.beginPath();
    ctx.arc(-s * 0.44, 0, s * 0.46, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#24180B';
    ctx.beginPath();
    ctx.arc(-s * 0.45, 0, s * 0.17, 0, TAU);
    ctx.fill();

    // Specular gold gleam
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.arc(-s * 0.56, -s * 0.16, s * 0.1, 0, TAU);
    ctx.fill();
  }

  private drawKeys(
    ctx: CanvasRenderingContext2D,
    keys: readonly KeyItem[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    for (const key of keys) {
      const carried = key.carrierId !== null;
      const pop = clamp(key.spawnAge / 0.24, 0.2, 1);
      const bob =
        reducedMotion || carried ? 0 : Math.sin(time * 3.6 + key.bobPhase) * vp.scale * 0.05;
      const kx = vp.offsetX + key.x * vp.scale;
      const ky = vp.offsetY + key.y * vp.scale + bob;
      const s = vp.scale * (carried ? 0.3 : 0.36) * pop;

      ctx.save();
      ctx.translate(kx, ky);

      if (!carried) {
        const glowGrad = ctx.createRadialGradient(0, 0, s * 0.15, 0, 0, s * 1.8);
        glowGrad.addColorStop(0, 'rgba(251, 191, 36, 0.46)');
        glowGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(0, 0, s * 1.8, 0, TAU);
        ctx.fill();
      } else {
        ctx.rotate(-0.45);
      }

      // Key drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.ellipse(s * 0.06, s * 0.18, s * 0.95, s * 0.45, 0, 0, TAU);
      ctx.fill();

      this.drawOrnateGoldenKeyShape(ctx, s);

      ctx.restore();
    }
  }

  private drawBustedDecals(
    ctx: CanvasRenderingContext2D,
    decals: readonly BustedDecal[],
    vp: ArenaViewport,
  ): void {
    for (const d of decals) {
      const alpha = clamp(d.life / d.maxLife, 0, 1);
      const px = vp.offsetX + d.x * vp.scale;
      const py = vp.offsetY + d.y * vp.scale;
      const r = vp.scale * 0.38;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(d.facing);
      ctx.globalAlpha = alpha * 0.74;

      // Scorched forest ash imprint
      ctx.fillStyle = '#1E1A16';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      for (const ang of [-2.3, -0.8, 0.8, 2.3]) {
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(ang) * r * 1.1,
          Math.sin(ang) * r * 1.1,
          r * 0.42,
          r * 0.2,
          ang,
          0,
          TAU,
        );
        ctx.fill();
      }

      ctx.strokeStyle = '#574B3D';
      ctx.lineWidth = Math.max(1.1, r * 0.12);
      for (const sy of [-0.3, 0.3]) {
        const ex = r * 0.2;
        const ey = sy * r;
        const s = r * 0.15;
        ctx.beginPath();
        ctx.moveTo(ex - s, ey - s);
        ctx.lineTo(ex + s, ey + s);
        ctx.moveTo(ex + s, ey - s);
        ctx.lineTo(ex - s, ey + s);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  /**
   * Depth-sorted 3/4 perspective rendering for all 4 Explorer classes and 4 Monster Wardens
   * matching the FOREST MAZE: CHARACTER ASSETS reference sheet.
   */
  private drawEntities3Quarter(
    ctx: CanvasRenderingContext2D,
    players: readonly Player[],
    guards: readonly Guard[],
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    type SortableEntity =
      | { kind: 'player'; y: number; player: Player }
      | { kind: 'guard'; y: number; guard: Guard };

    const items: SortableEntity[] = [
      ...players.map((player) => ({ kind: 'player' as const, y: player.y, player })),
      ...guards.map((guard) => ({ kind: 'guard' as const, y: guard.y, guard })),
    ];
    items.sort((a, b) => a.y - b.y);

    for (const item of items) {
      if (item.kind === 'player') {
        this.drawExplorer3Quarter(ctx, item.player, vp, time, reducedMotion);
      } else {
        this.drawWarden3Quarter(ctx, item.guard, vp, time, reducedMotion);
      }
    }
  }

  private getCardinalFacing(angle: number): 'front' | 'back' | 'left' | 'right' {
    const s = Math.sin(angle);
    const c = Math.cos(angle);
    if (s >= 0.56) return 'front';
    if (s <= -0.56) return 'back';
    return c >= 0 ? 'right' : 'left';
  }

  private drawExplorer3Quarter(
    ctx: CanvasRenderingContext2D,
    player: Player,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const px = vp.offsetX + player.x * vp.scale;
    const py = vp.offsetY + player.y * vp.scale;
    const r = player.radius * vp.scale * 1.06;
    const speed = Math.hypot(player.vx, player.vy);
    const moving = speed > 0.14 && !reducedMotion;
    const stride = moving ? Math.sin(player.stepPhase * 1.25) : 0;
    const bob = moving ? Math.abs(Math.cos(player.stepPhase * 1.25)) * r * 0.14 : 0;
    const dir = this.getCardinalFacing(player.facing);
    const interacting = player.hasKey || player.actionTimer > 0;

    ctx.save();
    ctx.translate(px, py);

    // 1. Glowing Double Aura Ring on ground beneath boots (matching Asset Sheet!)
    const ringPulse = reducedMotion ? 0.85 : 0.78 + Math.sin(time * 5 + player.x) * 0.14;
    ctx.save();
    ctx.globalAlpha = ringPulse;
    ctx.strokeStyle = player.color;
    ctx.lineWidth = Math.max(1.6, r * 0.13);
    ctx.beginPath();
    ctx.ellipse(0, r * 0.34, r * 1.04, r * 0.48, 0, 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = player.outline;
    ctx.lineWidth = Math.max(1, r * 0.065);
    ctx.beginPath();
    ctx.ellipse(0, r * 0.34, r * 0.76, r * 0.34, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();

    // Soft contact shadow under boots
    ctx.fillStyle = 'rgba(4, 12, 8, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.35, r * 0.82, r * 0.36, 0, 0, TAU);
    ctx.fill();

    if (player.stunTimer > 0 && !reducedMotion) {
      ctx.globalAlpha = Math.floor(time * 16) % 2 === 0 ? 0.55 : 0.95;
    }

    ctx.save();
    ctx.translate(0, -bob);

    const outlineCol = '#181310';
    const lw = Math.max(1.3, r * 0.11);
    const cls = player.explorerClass;

    // Class palette mapping from HUMAN CHARACTERS sheet
    const jacketMain =
      cls === 'yellow-explorer'
        ? '#EAB308'
        : cls === 'blue-scout'
          ? '#2563EB'
          : cls === 'red-ranger'
            ? '#DC2626'
            : '#4D7C0F';
    const jacketDark =
      cls === 'yellow-explorer'
        ? '#A16207'
        : cls === 'blue-scout'
          ? '#1E40AF'
          : cls === 'red-ranger'
            ? '#991B1B'
            : '#365314';
    const hairCol =
      cls === 'yellow-explorer'
        ? '#6B4226'
        : cls === 'blue-scout'
          ? '#52301C'
          : cls === 'red-ranger'
            ? '#4A2B18'
            : '#3D2516';

    if (dir === 'left' || dir === 'right') {
      const sign = dir === 'right' ? 1 : -1;
      ctx.save();
      ctx.scale(sign, 1);

      // Expedition Backpack protruding on back (-X side)
      ctx.fillStyle = '#855832';
      ctx.strokeStyle = outlineCol;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.roundRect(-r * 0.78, -r * 0.72, r * 0.5, r * 0.76, r * 0.16);
      ctx.fill();
      ctx.stroke();

      // Top rolled bedroll on pack
      ctx.fillStyle = '#A87648';
      ctx.beginPath();
      ctx.roundRect(-r * 0.76, -r * 0.86, r * 0.44, r * 0.22, r * 0.1);
      ctx.fill();
      ctx.stroke();

      // Striding legs & boots
      for (const leg of [-1, 1]) {
        const lx = leg * stride * r * 0.28;
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(-r * 0.18 + lx, -r * 0.08, r * 0.34, r * 0.34, r * 0.08);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#4A2E1B';
        ctx.beginPath();
        ctx.roundRect(-r * 0.16 + lx, r * 0.16, r * 0.42, r * 0.22, r * 0.09);
        ctx.fill();
        ctx.stroke();
      }

      // 3/4 Profile Coat / Tunic Torso
      const torsoGrad = ctx.createLinearGradient(0, -r * 0.8, 0, r * 0.05);
      torsoGrad.addColorStop(0, jacketMain);
      torsoGrad.addColorStop(1, jacketDark);
      ctx.fillStyle = torsoGrad;
      ctx.beginPath();
      ctx.roundRect(-r * 0.38, -r * 0.78, r * 0.78, r * 0.76, r * 0.22);
      ctx.fill();
      ctx.stroke();

      // Utility belt
      ctx.fillStyle = '#3B2314';
      ctx.fillRect(-r * 0.36, -r * 0.2, r * 0.74, r * 0.13);

      // Head & Hair / Hood / Bandana / Ponytail
      if (cls === 'green-specialist') {
        // Bouncy back ponytail
        ctx.fillStyle = hairCol;
        ctx.beginPath();
        ctx.ellipse(-r * 0.68, -r * 1.25, r * 0.26, r * 0.18, -0.45, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }

      // Warm skin head profile
      ctx.fillStyle = '#FCD5B5';
      ctx.beginPath();
      ctx.arc(r * 0.04, -r * 1.25, r * 0.54, 0, TAU);
      ctx.fill();
      ctx.stroke();

      if (cls === 'blue-scout') {
        // Pointed blue scout hood wrapping head
        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(-r * 0.04, -r * 1.28, r * 0.58, Math.PI * 0.35, Math.PI * 1.78);
        ctx.lineTo(r * 0.15, -r * 0.82);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Hair crown
        ctx.fillStyle = hairCol;
        ctx.beginPath();
        ctx.arc(-r * 0.02, -r * 1.34, r * 0.55, Math.PI * 0.78, Math.PI * 2.02);
        ctx.fill();
        ctx.stroke();
      }

      if (cls === 'yellow-explorer') {
        // Aviator goggles on forehead
        ctx.fillStyle = '#92400E';
        ctx.fillRect(-r * 0.22, -r * 1.56, r * 0.68, r * 0.16);
        ctx.fillStyle = '#38BDF8';
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = Math.max(1, r * 0.08);
        ctx.beginPath();
        ctx.arc(r * 0.34, -r * 1.48, r * 0.17, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = outlineCol;
        ctx.lineWidth = lw;
      } else if (cls === 'red-ranger') {
        // Red bandana + fluttering knot tails
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-r * 0.48, -r * 1.52, r * 0.98, r * 0.2);
        ctx.strokeRect(-r * 0.48, -r * 1.52, r * 0.98, r * 0.2);
        ctx.beginPath();
        ctx.moveTo(-r * 0.48, -r * 1.42);
        ctx.lineTo(-r * 0.88, -r * 1.56);
        ctx.lineTo(-r * 0.76, -r * 1.28);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Expressive profile eye
      ctx.fillStyle = '#1E1B18';
      ctx.beginPath();
      ctx.ellipse(r * 0.32, -r * 1.22, r * 0.08, r * 0.13, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(r * 0.35, -r * 1.26, r * 0.035, 0, TAU);
      ctx.fill();

      // Forward arm + Signature Explorer Tool (Flashlight / Compass / Lantern)
      const armLift = interacting ? -0.35 : stride * 0.25;
      const handX = r * 0.48;
      const handY = -r * 0.46 + armLift * r * 0.35;
      ctx.fillStyle = jacketMain;
      ctx.beginPath();
      ctx.roundRect(r * 0.02, -r * 0.62, r * 0.48, r * 0.24, r * 0.1);
      ctx.fill();
      ctx.stroke();

      this.drawExplorerHeldTool(ctx, cls, handX, handY, r, true);

      ctx.restore();
    } else if (dir === 'back') {
      // WALKING UP / BACK VIEW (Prominent expedition rucksack & headgear back!)
      for (const side of [-1, 1]) {
        const ly = side * stride * r * 0.18;
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = outlineCol;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.roundRect(side * r * 0.24 - r * 0.15, -r * 0.08 + ly, r * 0.3, r * 0.32, r * 0.08);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#4A2E1B';
        ctx.beginPath();
        ctx.roundRect(side * r * 0.24 - r * 0.16, r * 0.16 + ly, r * 0.32, r * 0.2, r * 0.08);
        ctx.fill();
        ctx.stroke();
      }

      // Torso & swinging arms
      ctx.fillStyle = jacketMain;
      ctx.strokeStyle = outlineCol;
      ctx.lineWidth = lw;
      for (const side of [-1, 1]) {
        const ay = -side * stride * r * 0.18;
        ctx.beginPath();
        ctx.roundRect(side * r * 0.52 - r * 0.14, -r * 0.68 + ay, r * 0.28, r * 0.48, r * 0.12);
        ctx.fill();
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.roundRect(-r * 0.44, -r * 0.78, r * 0.88, r * 0.76, r * 0.2);
      ctx.fill();
      ctx.stroke();

      // Detailed Expedition Backpack centered on back!
      ctx.fillStyle = '#8C5C32';
      ctx.beginPath();
      ctx.roundRect(-r * 0.38, -r * 0.74, r * 0.76, r * 0.68, r * 0.15);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#A87648';
      ctx.beginPath();
      ctx.roundRect(-r * 0.34, -r * 0.74, r * 0.68, r * 0.28, r * 0.1);
      ctx.fill();
      ctx.stroke();

      // Back of head (Hood / Hair / Bandana Knot / Ponytail)
      ctx.fillStyle = cls === 'blue-scout' ? '#2563EB' : hairCol;
      ctx.beginPath();
      ctx.arc(0, -r * 1.26, r * 0.56, 0, TAU);
      ctx.fill();
      ctx.stroke();

      if (cls === 'red-ranger') {
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-r * 0.54, -r * 1.42, r * 1.08, r * 0.2);
        ctx.strokeRect(-r * 0.54, -r * 1.42, r * 1.08, r * 0.2);
        ctx.beginPath();
        ctx.arc(0, -r * 1.32, r * 0.14, 0, TAU);
        ctx.fill();
        ctx.stroke();
      } else if (cls === 'green-specialist') {
        ctx.fillStyle = hairCol;
        ctx.beginPath();
        ctx.ellipse(0, -r * 1.18, r * 0.2, r * 0.32, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // FRONT / WALKING DOWN / IDLE VIEW (Full character face, outfit & signature gear!)
      for (const side of [-1, 1]) {
        const ly = side * stride * r * 0.18;
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = outlineCol;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.roundRect(side * r * 0.24 - r * 0.15, -r * 0.08 + ly, r * 0.3, r * 0.32, r * 0.08);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#4A2E1B';
        ctx.beginPath();
        ctx.roundRect(side * r * 0.24 - r * 0.16, r * 0.16 + ly, r * 0.32, r * 0.2, r * 0.08);
        ctx.fill();
        ctx.stroke();
      }

      // Jacket Torso
      const torsoGrad = ctx.createLinearGradient(0, -r * 0.8, 0, 0);
      torsoGrad.addColorStop(0, jacketMain);
      torsoGrad.addColorStop(1, jacketDark);
      ctx.fillStyle = torsoGrad;
      ctx.strokeStyle = outlineCol;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.roundRect(-r * 0.45, -r * 0.78, r * 0.9, r * 0.76, r * 0.22);
      ctx.fill();
      ctx.stroke();

      // Inner shirt / collar + backpack shoulder straps + belt buckle
      ctx.fillStyle = cls === 'yellow-explorer' ? '#FEF3C7' : '#1E293B';
      ctx.fillRect(-r * 0.14, -r * 0.76, r * 0.28, r * 0.56);

      ctx.fillStyle = '#784D2A';
      ctx.fillRect(-r * 0.34, -r * 0.76, r * 0.11, r * 0.54);
      ctx.fillRect(r * 0.23, -r * 0.76, r * 0.11, r * 0.54);

      ctx.fillStyle = '#3B2314';
      ctx.fillRect(-r * 0.44, -r * 0.22, r * 0.88, r * 0.14);
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(-r * 0.1, -r * 0.22, r * 0.2, r * 0.14);

      // Left & Right Arms + Held Gear
      for (const side of [-1, 1]) {
        const ay = -side * stride * r * 0.16 - (interacting && side === 1 ? r * 0.16 : 0);
        ctx.fillStyle = jacketMain;
        ctx.beginPath();
        ctx.roundRect(side * r * 0.54 - r * 0.14, -r * 0.68 + ay, r * 0.28, r * 0.46, r * 0.12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FCD5B5';
        ctx.beginPath();
        ctx.arc(side * r * 0.54, -r * 0.2 + ay, r * 0.13, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }

      // Head & Face
      if (cls === 'blue-scout') {
        // Blue outer hood halo behind face
        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(0, -r * 1.26, r * 0.62, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }

      ctx.fillStyle = '#FCD5B5';
      ctx.beginPath();
      ctx.arc(0, -r * 1.24, r * 0.51, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Hair bangs across top of head
      ctx.fillStyle = hairCol;
      ctx.beginPath();
      ctx.arc(0, -r * 1.32, r * 0.52, Math.PI * 1.05, Math.PI * 1.95);
      ctx.quadraticCurveTo(0, -r * 1.36, -r * 0.5, -r * 1.32);
      ctx.fill();
      ctx.stroke();

      if (cls === 'yellow-explorer') {
        // Twin aviator goggle lenses on forehead
        ctx.fillStyle = '#78350F';
        ctx.fillRect(-r * 0.48, -r * 1.56, r * 0.96, r * 0.15);
        for (const side of [-1, 1]) {
          ctx.fillStyle = '#38BDF8';
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = Math.max(1, r * 0.08);
          ctx.beginPath();
          ctx.arc(side * r * 0.21, -r * 1.49, r * 0.16, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
        ctx.strokeStyle = outlineCol;
        ctx.lineWidth = lw;
      } else if (cls === 'red-ranger') {
        // Red Ranger headband with white emblem dash
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.roundRect(-r * 0.53, -r * 1.54, r * 1.06, r * 0.22, r * 0.08);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FEE2E2';
        ctx.fillRect(-r * 0.16, -r * 1.47, r * 0.32, r * 0.07);
      }

      // Expressive anime/cartoon eyes & determined smile
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#1C1917';
        ctx.beginPath();
        ctx.ellipse(side * r * 0.2, -r * 1.2, r * 0.085, r * 0.125, 0, 0, TAU);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(side * r * 0.2 + r * 0.025, -r * 1.24, r * 0.035, 0, TAU);
        ctx.fill();
      }

      // Signature front tool held in right hand
      this.drawExplorerHeldTool(ctx, cls, r * 0.58, -r * 0.18, r, false);
    }

    ctx.restore();

    // Crisp BOT tag above AI-controlled prisoners
    if (player.isBot) {
      ctx.fillStyle = 'rgba(12, 24, 18, 0.88)';
      ctx.strokeStyle = player.color;
      ctx.lineWidth = 1.2;
      const bw = r * 1.38;
      const bh = r * 0.58;
      ctx.beginPath();
      ctx.roundRect(-bw * 0.5, -r * 2.48, bw, bh, r * 0.18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `800 ${Math.max(7, Math.round(r * 0.42))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BOT', 0, -r * 2.18);
    }

    ctx.restore();
  }

  private drawExplorerHeldTool(
    ctx: CanvasRenderingContext2D,
    cls: Player['explorerClass'],
    hx: number,
    hy: number,
    r: number,
    profile: boolean,
  ): void {
    ctx.save();
    ctx.translate(hx, hy);

    if (cls === 'yellow-explorer' || cls === 'red-ranger') {
      // Handheld Flashlight + subtle warm mini-cone
      const coneGrad = ctx.createLinearGradient(0, 0, profile ? r * 1.15 : r * 0.65, r * 0.85);
      coneGrad.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
      coneGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      if (profile) {
        ctx.lineTo(r * 1.15, -r * 0.24);
        ctx.lineTo(r * 1.15, r * 0.44);
      } else {
        ctx.lineTo(r * 0.25, r * 0.92);
        ctx.lineTo(r * 0.85, r * 0.58);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = Math.max(0.9, r * 0.08);
      ctx.beginPath();
      ctx.roundRect(-r * 0.1, -r * 0.1, r * 0.34, r * 0.18, r * 0.05);
      ctx.fill();
      ctx.stroke();
    } else if (cls === 'blue-scout') {
      if (profile) {
        // Gleaming Golden Compass
        ctx.fillStyle = '#FBBF24';
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = Math.max(0.9, r * 0.08);
        ctx.beginPath();
        ctx.arc(r * 0.1, 0, r * 0.18, 0, TAU);
        ctx.fill();
        ctx.stroke();
      } else {
        // Unfolded Parchment Prison Map
        ctx.fillStyle = '#FEF3C7';
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = Math.max(0.9, r * 0.08);
        ctx.beginPath();
        ctx.roundRect(-r * 0.24, -r * 0.16, r * 0.38, r * 0.32, r * 0.05);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // Green Specialist: Glowing Warm Lantern
      const lanGlow = ctx.createRadialGradient(0, r * 0.14, 0, 0, r * 0.14, r * 0.55);
      lanGlow.addColorStop(0, 'rgba(253, 224, 71, 0.65)');
      lanGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = lanGlow;
      ctx.beginPath();
      ctx.arc(0, r * 0.14, r * 0.55, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#FEF08A';
      ctx.strokeStyle = '#422006';
      ctx.lineWidth = Math.max(0.9, r * 0.08);
      ctx.beginPath();
      ctx.roundRect(-r * 0.12, 0, r * 0.24, r * 0.28, r * 0.06);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Renders the 4 Distinct Monster Wardens in 3/4 Hand-Drawn Cartoon/Vector perspective
   * with directional views (Front/Idle, Back, Left/Right Profile) & Attack/Roar/Alert states:
   * 1. Horned Stalker (Purple/Dark Demon)
   * 2. Bramble Brute (Forest Leaf/Plant Golem)
   * 3. Spike Crawler (Brown Armored Quadruped Beast)
   * 4. Glow-Horn Beast (Golden/Yellow Minotaur)
   */
  private drawWarden3Quarter(
    ctx: CanvasRenderingContext2D,
    guard: Guard,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    const gx = vp.offsetX + guard.x * vp.scale;
    const gy = vp.offsetY + guard.y * vp.scale;
    const r = guard.radius * vp.scale * 1.22;
    const isChase = guard.mode === 'CHASE';
    const speed = Math.hypot(guard.vx, guard.vy);
    const moving = speed > 0.08 && !reducedMotion;
    const stride = moving ? Math.sin(guard.stepPhase * 1.15) : 0;
    const bob = moving ? Math.abs(Math.cos(guard.stepPhase * 1.15)) * r * 0.12 : 0;
    const dir = this.getCardinalFacing(guard.facing);

    ctx.save();
    ctx.translate(gx, gy);

    // Subtle predator aura ring & heavy ground shadow
    if (guard.kind === 'glow-horn-beast' || isChase) {
      const auraCol = guard.kind === 'glow-horn-beast' ? 'rgba(250, 204, 21, 0.34)' : 'rgba(239, 68, 68, 0.28)';
      const aura = ctx.createRadialGradient(0, -r * 0.3, r * 0.15, 0, -r * 0.3, r * 1.75);
      aura.addColorStop(0, auraCol);
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -r * 0.3, r * 1.75, 0, TAU);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(3, 10, 7, 0.56)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.32, r * 1.05, r * 0.44, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(0, -bob);

    if (guard.kind === 'horned-stalker') {
      this.drawHornedStalker3Q(ctx, r, dir, stride, isChase, guard.attackTimer > 0);
    } else if (guard.kind === 'bramble-brute') {
      this.drawBrambleBrute3Q(ctx, r, dir, stride, isChase, guard.roarTimer > 0);
    } else if (guard.kind === 'spike-crawler') {
      this.drawSpikeCrawler3Q(ctx, r, dir, stride, isChase, guard.attackTimer > 0);
    } else {
      this.drawGlowHornBeast3Q(ctx, r, dir, stride, isChase, time, reducedMotion);
    }

    ctx.restore();

    // Floating red alert ticks / "!" badge when detecting or roaring
    if (guard.alertFlash > 0 || guard.roarTimer > 0) {
      ctx.fillStyle = '#EF4444';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = Math.max(1.5, r * 0.12);
      ctx.font = `900 ${Math.max(13, Math.round(r * 1.05))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.strokeText('!', 0, -r * 1.95);
      ctx.fillText('!', 0, -r * 1.95);
    }

    ctx.restore();
  }

  private drawHornedStalker3Q(
    ctx: CanvasRenderingContext2D,
    r: number,
    dir: 'front' | 'back' | 'left' | 'right',
    stride: number,
    isChase: boolean,
    attacking: boolean,
  ): void {
    const out = '#170E1A';
    const lw = Math.max(1.4, r * 0.11);
    ctx.strokeStyle = out;
    ctx.lineWidth = lw;

    const flip = dir === 'left' ? -1 : 1;
    ctx.save();
    if (dir === 'left' || dir === 'right') ctx.scale(flip, 1);

    // Muscular digitigrade demon legs
    for (const side of [-1, 1]) {
      const lx = dir === 'left' || dir === 'right' ? side * stride * r * 0.25 : side * r * 0.34;
      const ly = dir === 'left' || dir === 'right' ? 0 : side * stride * r * 0.15;
      ctx.fillStyle = '#3B2542';
      ctx.beginPath();
      ctx.roundRect(lx - r * 0.18, -r * 0.12 + ly, r * 0.36, r * 0.42, r * 0.12);
      ctx.fill();
      ctx.stroke();
    }

    // Broad muscular violet-charcoal torso
    const bodyGrad = ctx.createRadialGradient(0, -r * 0.85, r * 0.1, 0, -r * 0.65, r * 1.15);
    bodyGrad.addColorStop(0, '#6E4C78');
    bodyGrad.addColorStop(0.6, '#462D4F');
    bodyGrad.addColorStop(1, '#27172E');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.68, r * 0.78, r * 0.68, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Heavy clawed demon arms
    for (const side of [-1, 1]) {
      const ax = dir === 'left' || dir === 'right' ? r * 0.25 + side * stride * r * 0.22 : side * r * 0.84;
      const ay = -r * 0.56 - (attacking && side === 1 ? r * 0.38 : side * stride * r * 0.14);
      ctx.fillStyle = '#4F3459';
      ctx.beginPath();
      ctx.ellipse(ax, ay, r * 0.26, r * 0.44, side * -0.25, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Crimson claw tips
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.arc(ax + (dir === 'left' || dir === 'right' ? r * 0.18 : 0), ay + r * 0.34, r * 0.11, 0, TAU);
      ctx.fill();
    }

    // Sweeping Curved Ivory Bull Horns
    for (const side of [-1, 1]) {
      if ((dir === 'left' || dir === 'right') && side === -1) continue;
      const hx = dir === 'left' || dir === 'right' ? r * 0.1 : side * r * 0.36;
      const hDir = dir === 'left' || dir === 'right' ? 1 : side;
      ctx.fillStyle = '#F5EFE0';
      ctx.beginPath();
      ctx.moveTo(hx, -r * 1.32);
      ctx.quadraticCurveTo(hx + hDir * r * 0.62, -r * 1.36, hx + hDir * r * 0.56, -r * 1.84);
      ctx.quadraticCurveTo(hx + hDir * r * 0.34, -r * 1.5, hx + hDir * r * 0.1, -r * 1.15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Demon head crown
    ctx.fillStyle = '#53385E';
    ctx.beginPath();
    ctx.arc(dir === 'left' || dir === 'right' ? r * 0.18 : 0, -r * 1.16, r * 0.46, 0, TAU);
    ctx.fill();
    ctx.stroke();

    if (dir === 'back') {
      // Glowing pink-crimson dorsal spine crystals down the back (from Asset Sheet!)
      ctx.fillStyle = '#F43F5E';
      for (const sy of [-1.05, -0.78, -0.5]) {
        ctx.beginPath();
        ctx.moveTo(0, sy * r - r * 0.14);
        ctx.lineTo(-r * 0.12, sy * r + r * 0.08);
        ctx.lineTo(r * 0.12, sy * r + r * 0.08);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      // Glowing Red Eyes & Fanged Snarl
      const faceX = dir === 'left' || dir === 'right' ? r * 0.34 : 0;
      ctx.fillStyle = isChase ? '#FF2E2E' : '#F97316';
      if (dir === 'left' || dir === 'right') {
        ctx.beginPath();
        ctx.ellipse(faceX + r * 0.1, -r * 1.18, r * 0.11, r * 0.08, -0.2, 0, TAU);
        ctx.fill();
      } else {
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(side * r * 0.19, -r * 1.18, r * 0.12, r * 0.08, side * 0.28, 0, TAU);
          ctx.fill();
        }
        // Fanged grin
        ctx.fillStyle = '#FEE2E2';
        ctx.beginPath();
        ctx.moveTo(-r * 0.18, -r * 0.98);
        ctx.lineTo(-r * 0.1, -r * 0.86);
        ctx.lineTo(0, -r * 0.96);
        ctx.lineTo(r * 0.1, -r * 0.86);
        ctx.lineTo(r * 0.18, -r * 0.98);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Claw-Swipe Slash FX when capturing a prisoner ("Attacking" pose!)
    if (attacking) {
      ctx.strokeStyle = '#FB923C';
      ctx.lineWidth = Math.max(2, r * 0.12);
      ctx.beginPath();
      ctx.arc(r * 0.45, -r * 0.55, r * 0.65, -0.7, 0.8);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawBrambleBrute3Q(
    ctx: CanvasRenderingContext2D,
    r: number,
    dir: 'front' | 'back' | 'left' | 'right',
    stride: number,
    isChase: boolean,
    roaring: boolean,
  ): void {
    const out = '#12210B';
    const lw = Math.max(1.4, r * 0.11);
    ctx.strokeStyle = out;
    ctx.lineWidth = lw;

    const flip = dir === 'left' ? -1 : 1;
    ctx.save();
    if (dir === 'left' || dir === 'right') ctx.scale(flip, 1);

    // Mossy trunk legs
    for (const side of [-1, 1]) {
      const lx = dir === 'left' || dir === 'right' ? side * stride * r * 0.24 : side * r * 0.34;
      const ly = dir === 'left' || dir === 'right' ? 0 : side * stride * r * 0.15;
      ctx.fillStyle = '#3F6212';
      ctx.beginPath();
      ctx.roundRect(lx - r * 0.19, -r * 0.12 + ly, r * 0.38, r * 0.42, r * 0.12);
      ctx.fill();
      ctx.stroke();
    }

    // Wide roaring or swinging leafy arms
    for (const side of [-1, 1]) {
      const spread = roaring ? side * r * 0.98 : side * r * 0.82;
      const ax = dir === 'left' || dir === 'right' ? r * 0.22 + side * stride * r * 0.24 : spread;
      const ay = roaring ? -r * 0.92 : -r * 0.56 + side * stride * r * 0.14;
      ctx.fillStyle = '#4D7C0F';
      ctx.beginPath();
      ctx.ellipse(ax, ay, r * 0.28, r * 0.46, roaring ? side * 0.55 : side * -0.2, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // Layered Spiky Leaf-Golem Body & Mane
    const spikes = 12;
    ctx.fillStyle = '#65A30D';
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i += 1) {
      const a = (i / (spikes * 2)) * TAU;
      const rad = i % 2 === 0 ? r * 0.96 : r * 0.68;
      const px = Math.cos(a) * rad * 0.92;
      const py = -r * 0.86 + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Protruding brown wooden branch-horns
    ctx.fillStyle = '#784D2A';
    for (const side of [-1, 1]) {
      if ((dir === 'left' || dir === 'right') && side === -1) continue;
      const hDir = dir === 'left' || dir === 'right' ? -1 : side;
      ctx.beginPath();
      ctx.moveTo(hDir * r * 0.34, -r * 1.38);
      ctx.lineTo(hDir * r * 0.72, -r * 1.72);
      ctx.lineTo(hDir * r * 0.52, -r * 1.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (dir !== 'back') {
      const fx = dir === 'left' || dir === 'right' ? r * 0.26 : 0;
      // Glowing red eyes
      ctx.fillStyle = isChase || roaring ? '#FF2E2E' : '#F97316';
      if (dir === 'left' || dir === 'right') {
        ctx.beginPath();
        ctx.arc(fx + r * 0.14, -r * 1.02, r * 0.11, 0, TAU);
        ctx.fill();
      } else {
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(side * r * 0.22, -r * 1.04, r * 0.13, r * 0.09, side * 0.25, 0, TAU);
          ctx.fill();
        }
      }

      // Open Roaring Maw vs Jagged Leaf Mouth
      ctx.fillStyle = '#14290B';
      ctx.beginPath();
      if (roaring) {
        ctx.ellipse(fx, -r * 0.72, r * 0.34, r * 0.26, 0, 0, TAU);
      } else {
        ctx.roundRect(fx - r * 0.24, -r * 0.82, r * 0.48, r * 0.16, r * 0.06);
      }
      ctx.fill();
    }

    ctx.restore();
  }

  private drawSpikeCrawler3Q(
    ctx: CanvasRenderingContext2D,
    r: number,
    dir: 'front' | 'back' | 'left' | 'right',
    stride: number,
    isChase: boolean,
    attacking: boolean,
  ): void {
    const out = '#1A0F0C';
    const lw = Math.max(1.4, r * 0.11);
    ctx.strokeStyle = out;
    ctx.lineWidth = lw;

    if (dir === 'left' || dir === 'right') {
      // Quadruped prowling side profile matching "Spike Crawler" in Asset Sheet!
      const sign = dir === 'right' ? 1 : -1;
      ctx.save();
      ctx.scale(sign, 1);

      // 4 Clawed quadruped legs
      for (const [lxBase, phaseSign] of [
        [-0.52, 1],
        [-0.18, -1],
        [0.24, -1],
        [0.54, 1],
      ]) {
        const lx = (lxBase + phaseSign * stride * 0.14) * r;
        ctx.fillStyle = '#573A32';
        ctx.beginPath();
        ctx.roundRect(lx - r * 0.14, -r * 0.24, r * 0.28, r * 0.5, r * 0.1);
        ctx.fill();
        ctx.stroke();
      }

      // Arched armored brown carapace + tail
      const shellGrad = ctx.createLinearGradient(0, -r * 1.15, 0, 0);
      shellGrad.addColorStop(0, '#8A5E52');
      shellGrad.addColorStop(1, '#4A2F28');
      ctx.fillStyle = shellGrad;
      ctx.beginPath();
      ctx.moveTo(-r * 1.08, -r * 0.62);
      ctx.quadraticCurveTo(-r * 0.2, -r * 1.32, r * 0.68, -r * 0.58);
      ctx.quadraticCurveTo(0, -r * 0.1, -r * 1.08, -r * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bristling ivory-rose dorsal spikes curving backward along spine
      for (const [sx, sy] of [
        [-0.58, -0.82],
        [-0.28, -0.98],
        [0.04, -0.96],
        [0.32, -0.82],
      ]) {
        ctx.fillStyle = '#FCE7F3';
        ctx.beginPath();
        ctx.moveTo(sx * r - r * 0.22, sy * r - r * 0.36);
        ctx.lineTo(sx * r - r * 0.08, sy * r + r * 0.08);
        ctx.lineTo(sx * r + r * 0.16, sy * r + r * 0.06);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Snout head & glowing predator eye
      ctx.fillStyle = '#6E493F';
      ctx.beginPath();
      ctx.ellipse(r * 0.68, -r * 0.54, r * 0.42, r * 0.32, 0.2, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isChase || attacking ? '#FF3B30' : '#FBBF24';
      ctx.beginPath();
      ctx.arc(r * 0.8, -r * 0.6, r * 0.1, 0, TAU);
      ctx.fill();

      ctx.restore();
      return;
    }

    // Front / Back hunched armored crawler view
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#573A32';
      ctx.beginPath();
      ctx.roundRect(side * r * 0.52 - r * 0.16, -r * 0.2 + side * stride * r * 0.14, r * 0.32, r * 0.48, r * 0.1);
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#6E493F';
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.64, r * 0.88, r * 0.64, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Crown of dorsal spikes fanning upward
    for (const side of [-1.2, -0.55, 0, 0.55, 1.2]) {
      ctx.fillStyle = '#FCE7F3';
      ctx.beginPath();
      ctx.moveTo(side * r * 0.38, -r * 1.44 + Math.abs(side) * r * 0.14);
      ctx.lineTo(side * r * 0.22 - r * 0.14, -r * 0.92);
      ctx.lineTo(side * r * 0.22 + r * 0.14, -r * 0.92);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (dir === 'front') {
      ctx.fillStyle = isChase || attacking ? '#FF3B30' : '#FBBF24';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * r * 0.26, -r * 0.62, r * 0.12, r * 0.09, side * 0.3, 0, TAU);
        ctx.fill();
      }
    }
  }

  private drawGlowHornBeast3Q(
    ctx: CanvasRenderingContext2D,
    r: number,
    dir: 'front' | 'back' | 'left' | 'right',
    stride: number,
    isChase: boolean,
    time: number,
    reducedMotion: boolean,
  ): void {
    const out = '#291805';
    const lw = Math.max(1.4, r * 0.11);
    ctx.strokeStyle = out;
    ctx.lineWidth = lw;

    const flip = dir === 'left' ? -1 : 1;
    ctx.save();
    if (dir === 'left' || dir === 'right') ctx.scale(flip, 1);

    // Golden hoofed legs
    for (const side of [-1, 1]) {
      const lx = dir === 'left' || dir === 'right' ? side * stride * r * 0.26 : side * r * 0.36;
      const ly = dir === 'left' || dir === 'right' ? 0 : side * stride * r * 0.15;
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.roundRect(lx - r * 0.18, -r * 0.12 + ly, r * 0.36, r * 0.42, r * 0.12);
      ctx.fill();
      ctx.stroke();
    }

    // Radiant Golden Furred Minotaur Torso
    const glowPulse = reducedMotion ? 1 : 0.92 + Math.sin(time * 8) * 0.08;
    const furGrad = ctx.createRadialGradient(0, -r * 0.95, r * 0.1, 0, -r * 0.7, r * 1.15);
    furGrad.addColorStop(0, '#FEF08A');
    furGrad.addColorStop(0.5 * glowPulse, '#F59E0B');
    furGrad.addColorStop(1, '#B45309');
    ctx.fillStyle = furGrad;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.72, r * 0.84, r * 0.7, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Muscular golden arms
    for (const side of [-1, 1]) {
      const ax = dir === 'left' || dir === 'right' ? r * 0.24 + side * stride * r * 0.24 : side * r * 0.88;
      const ay = -r * 0.58 + side * stride * r * 0.15;
      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.ellipse(ax, ay, r * 0.26, r * 0.46, side * -0.22, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // Glowing Golden-Tipped Bull Horns
    for (const side of [-1, 1]) {
      if ((dir === 'left' || dir === 'right') && side === -1) continue;
      const hx = dir === 'left' || dir === 'right' ? r * 0.1 : side * r * 0.36;
      const hDir = dir === 'left' || dir === 'right' ? 1 : side;
      const hornGrad = ctx.createLinearGradient(hx, -r * 1.25, hx + hDir * r * 0.6, -r * 1.88);
      hornGrad.addColorStop(0, '#78350F');
      hornGrad.addColorStop(0.55, '#F59E0B');
      hornGrad.addColorStop(1, '#FEF9C3');
      ctx.fillStyle = hornGrad;
      ctx.beginPath();
      ctx.moveTo(hx, -r * 1.32);
      ctx.quadraticCurveTo(hx + hDir * r * 0.66, -r * 1.38, hx + hDir * r * 0.58, -r * 1.88);
      ctx.quadraticCurveTo(hx + hDir * r * 0.34, -r * 1.52, hx + hDir * r * 0.1, -r * 1.16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Golden Mane & Head
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(dir === 'left' || dir === 'right' ? r * 0.2 : 0, -r * 1.18, r * 0.48, 0, TAU);
    ctx.fill();
    ctx.stroke();

    if (dir !== 'back') {
      const fx = dir === 'left' || dir === 'right' ? r * 0.38 : 0;
      ctx.fillStyle = isChase ? '#FFFFFF' : '#FEF9C3';
      if (dir === 'left' || dir === 'right') {
        ctx.beginPath();
        ctx.arc(fx + r * 0.08, -r * 1.2, r * 0.11, 0, TAU);
        ctx.fill();
      } else {
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(side * r * 0.2, -r * 1.2, r * 0.12, r * 0.085, side * 0.25, 0, TAU);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  /**
   * Replaces sci-fi electric barbed wire with realistic carved corner/mid stone pillars,
   * thick twisted thorny jungle bramble vines, and arched wooden side-gate plaques.
   */
  private drawThornyVinePerimeter(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    vp: ArenaViewport,
    _time: number,
    _reducedMotion: boolean,
  ): void {
    const leftX = vp.offsetX + 0.22 * vp.scale;
    const rightX = vp.offsetX + (state.mapWidth - 0.22) * vp.scale;
    const topY = vp.offsetY + 0.25 * vp.scale;
    const botY = vp.offsetY + (state.mapHeight - 0.25) * vp.scale;
    const fenceH = botY - topY;

    for (let f = 0; f < 2; f += 1) {
      const fx = f === 0 ? leftX : rightX;
      const dir = f === 0 ? 1 : -1;

      ctx.save();

      // Deep foliage shadow along the bramble wall
      const vineShadow = ctx.createLinearGradient(fx - vp.scale * 0.4, 0, fx + vp.scale * 0.4, 0);
      vineShadow.addColorStop(0, 'rgba(5, 16, 10, 0)');
      vineShadow.addColorStop(0.5, 'rgba(6, 18, 11, 0.55)');
      vineShadow.addColorStop(1, 'rgba(5, 16, 10, 0)');
      ctx.fillStyle = vineShadow;
      ctx.fillRect(fx - vp.scale * 0.4, topY, vp.scale * 0.8, fenceH);

      // Intertwined woody & mossy thorny bramble vines running vertically
      const waves = 16;
      for (let strand = 0; strand < 2; strand += 1) {
        const sign = strand === 0 ? 1 : -1;
        ctx.strokeStyle = strand === 0 ? '#4B3621' : '#3E6B2C';
        ctx.lineWidth = Math.max(2, vp.scale * (strand === 0 ? 0.13 : 0.11));
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let s = 0; s <= waves * 2; s += 1) {
          const t = s / (waves * 2);
          const sy = topY + t * fenceH;
          const sx = fx + Math.sin(t * waves * Math.PI) * sign * vp.scale * 0.14;
          if (s === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }

      // Sharp thorns & small ivy leaves sprouting along the vine
      for (let c = 0; c < 22; c += 1) {
        const sy = topY + ((c + 0.5) / 22) * fenceH;
        const side = c % 2 === 0 ? 1 : -1;
        ctx.fillStyle = '#5A8F3D';
        ctx.beginPath();
        ctx.ellipse(
          fx + side * vp.scale * 0.18,
          sy,
          vp.scale * 0.13,
          vp.scale * 0.07,
          side * 0.5,
          0,
          TAU,
        );
        ctx.fill();

        ctx.fillStyle = '#D6C7A9';
        ctx.beginPath();
        ctx.moveTo(fx, sy + vp.scale * 0.12);
        ctx.lineTo(fx - side * vp.scale * 0.18, sy + vp.scale * 0.08);
        ctx.lineTo(fx, sy + vp.scale * 0.04);
        ctx.closePath();
        ctx.fill();
      }

      // Carved stone fence pillars at corners & upper/lower junctions
      const postW = vp.scale * 0.56;
      const postH = vp.scale * 0.52;
      for (const pyRatio of [0, 0.27, 0.71, 1]) {
        const py = vp.offsetY + pyRatio * (vp.mapPixelH - postH);
        const pGrad = ctx.createLinearGradient(fx - postW * 0.5, py, fx + postW * 0.5, py + postH);
        pGrad.addColorStop(0, '#8A9892');
        pGrad.addColorStop(1, '#4E5A56');
        ctx.fillStyle = pGrad;
        ctx.strokeStyle = '#1C2421';
        ctx.lineWidth = Math.max(1, vp.scale * 0.035);
        ctx.beginPath();
        ctx.roundRect(fx - postW * 0.5, py, postW, postH, vp.scale * 0.08);
        ctx.fill();
        ctx.stroke();
      }

      // Rustic arched wooden side-gate plaque at mid-fence (y = 7.0, matching reference image!)
      const midY = (topY + botY) * 0.5;
      const gateW = vp.scale * 0.44;
      const gateH = vp.scale * 1.25;
      const gx = fx - gateW * 0.5 + dir * vp.scale * 0.04;
      ctx.fillStyle = '#7C4D25';
      ctx.strokeStyle = '#2B180A';
      ctx.lineWidth = Math.max(1.3, vp.scale * 0.04);
      ctx.beginPath();
      ctx.roundRect(gx, midY - gateH * 0.5, gateW, gateH, vp.scale * 0.16);
      ctx.fill();
      ctx.stroke();

      // Iron hinges on side-gate
      ctx.fillStyle = '#333C3E';
      ctx.fillRect(gx + 1, midY - gateH * 0.28, gateW - 2, vp.scale * 0.09);
      ctx.fillRect(gx + 1, midY + gateH * 0.2, gateW - 2, vp.scale * 0.09);

      ctx.restore();
    }
  }

  private drawAmbientFireflies(
    ctx: CanvasRenderingContext2D,
    vp: ArenaViewport,
    time: number,
    reducedMotion: boolean,
  ): void {
    ctx.save();
    for (let i = 0; i < FIREFLIES.length; i += 1) {
      const f = FIREFLIES[i];
      const t = reducedMotion ? 0 : time * f.speed;
      const wx = f.x + Math.cos(t + f.phase) * f.driftR;
      const wy = f.y + Math.sin(t * 0.85 + f.phase) * f.driftR;
      const fx = vp.offsetX + wx * vp.scale;
      const fy = vp.offsetY + wy * vp.scale;
      const pulse = reducedMotion ? 0.65 : 0.35 + (0.5 + 0.5 * Math.sin(time * 3.1 + f.phase)) * 0.65;
      const r = Math.max(1.4, f.size * vp.scale);

      ctx.globalAlpha = pulse * 0.85;
      const glow = ctx.createRadialGradient(fx, fy, 0, fx, fy, r * 3.8);
      glow.addColorStop(0, '#FEF9C3');
      glow.addColorStop(0.35, 'rgba(250, 204, 21, 0.55)');
      glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(fx, fy, r * 3.8, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.arc(fx, fy, r * 0.85, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    particles: readonly Particle[],
    vp: ArenaViewport,
  ): void {
    if (particles.length === 0) return;
    ctx.save();
    for (const p of particles) {
      const px = vp.offsetX + p.x * vp.scale;
      const py = vp.offsetY + p.y * vp.scale;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const progress = 1 - alpha;
      const size = Math.max(1.2, p.size * vp.scale);

      if (p.kind === 'ring') {
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, vp.scale * 0.055 * alpha);
        ctx.beginPath();
        ctx.arc(px, py, size + progress * vp.scale * 0.75, 0, TAU);
        ctx.stroke();
        continue;
      }

      if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(-size * 0.75, -size * 0.42, size * 1.5, size * 0.84);
        ctx.restore();
        continue;
      }

      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, size * (1 - progress * 0.35), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawNightVignette(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
  ): void {
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.38,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.8,
    );
    vig.addColorStop(0, 'rgba(4, 14, 10, 0)');
    vig.addColorStop(1, 'rgba(2, 10, 8, 0.5)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }
}
