import type {
  CheckpointZone,
  CurbQuad,
  GameEvent,
  GameInput,
  GameState,
  IceDriftUiState,
  IceFloe,
  ParticleKind,
  Player,
  PlayerId,
  PlayerMoveMap,
  SeaCreature,
  SectorLine,
  TrackArrow,
  Vec2,
} from './types';
import { START_GO_SECONDS } from '../startSequence';
import { paintSlot, type SlotColors } from '../slotColors';

export const WORLD_WIDTH = 17.6;
export const WORLD_HEIGHT = 10.8;
export const TARGET_LAPS = 4;
export const COUNTDOWN_SECONDS = 3;
export const RESPAWN_DURATION = 1.2;

/** Half-width of the narrower winding Grand Prix ice ribbon (total width = 1.24 units). */
export const TRACK_HALF_WIDTH = 0.62;

const TAU = Math.PI * 2;
const PLAYER_RADIUS = 0.24;
const ACCEL = 7.0;
export const MAX_SPEED = 2.75;
/** Low exponential drag keeps slippery ice momentum when gliding straight. */
const ICE_DRAG = 1.42;
/** Skate edge grip lets racers carve through tight hairpins while still drifting sideways. */
const CARVE_GRIP = 6.2;
export const FINISH_LINE_X = 8.9;
const MAX_PARTICLES = 480;
const MAX_SKIDS = 280;

/**
 * Control points of the closed Grand Prix circuit (counter-clockwise),
 * matching the winding multi-hairpin & S-chicane layout laid horizontally for landscape play:
 * - Long straight across the bottom (with Checkered Start/Finish line at x = 8.9)
 * - Far-right sweeping U-turn into an upper-right S-chicane
 * - Top-center hairpin diving diagonally down-right into a middle-right inner hairpin
 * - Wavy central spine heading left into a lower-left-center hairpin
 * - Diagonal climb to an upper-left loop, then straight down the far-left edge to the bottom-left 90° corner
 */
const SPLINE_CONTROL_POINTS: readonly Vec2[] = [
  // 1. Bottom long main straight (left -> right)
  { x: 3.1, y: 9.32 },
  { x: 5.9, y: 9.36 },
  { x: 8.9, y: 9.36 }, // Start / Finish gate
  { x: 12.1, y: 9.36 },
  { x: 14.75, y: 9.28 },

  // 2. Far-right sweeping U-turn
  { x: 16.05, y: 8.45 },
  { x: 16.02, y: 6.95 },
  { x: 14.75, y: 5.95 },

  // 3. Upper-right diagonal & S-chicane
  { x: 13.55, y: 4.85 },
  { x: 12.82, y: 3.52 },
  { x: 11.25, y: 2.58 },
  { x: 9.65, y: 1.48 },

  // 4. Top-center Hairpin #1
  { x: 8.28, y: 1.42 },
  { x: 7.92, y: 2.38 },
  { x: 8.75, y: 3.35 },

  // 5. Inner diagonal down-right to Middle-Right Hairpin #2
  { x: 10.22, y: 4.48 },
  { x: 11.72, y: 5.62 },
  { x: 12.35, y: 6.52 },
  { x: 11.52, y: 7.35 },

  // 6. Central wavy horizontal spine (right -> left)
  { x: 9.55, y: 6.95 },
  { x: 7.45, y: 6.72 },
  { x: 5.55, y: 7.28 },

  // 7. Lower-left-center Hairpin #3
  { x: 4.22, y: 7.12 },
  { x: 3.98, y: 6.02 },
  { x: 4.78, y: 4.95 },

  // 8. Climb to Upper-left Hairpin #4
  { x: 5.88, y: 3.85 },
  { x: 6.22, y: 2.68 },
  { x: 5.38, y: 1.92 },

  // 9. Upper-left cross & Far-left vertical straight down to Bottom-left 90° corner
  { x: 3.65, y: 2.02 },
  { x: 2.22, y: 2.45 },
  { x: 1.88, y: 4.05 },
  { x: 1.88, y: 6.25 },
  { x: 1.94, y: 8.28 },
  { x: 2.32, y: 9.12 },
];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const hash = (seed: number): number => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const angleDiff = (from: number, to: number): number => {
  let delta = ((to - from + Math.PI) % TAU) - Math.PI;
  if (delta < -Math.PI) delta += TAU;
  return delta;
};

const angleLerp = (from: number, to: number, amount: number): number =>
  from + angleDiff(from, to) * amount;

/** Centripetal / uniform Catmull-Rom evaluation between p1 and p2. */
const catmullRom = (p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 => {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
};

interface BuiltTrackGeometry {
  centerline: Vec2[];
  outerPoly: Vec2[];
  innerPoly: Vec2[];
  curbs: CurbQuad[];
  checkpoints: CheckpointZone[];
  arrows: TrackArrow[];
  sectorLines: SectorLine[];
  finishIndex: number;
}

const buildTrackGeometry = (): BuiltTrackGeometry => {
  const nCtrl = SPLINE_CONTROL_POINTS.length;
  const dense: Vec2[] = [];
  const subSteps = 16;

  for (let i = 0; i < nCtrl; i += 1) {
    const p0 = SPLINE_CONTROL_POINTS[(i - 1 + nCtrl) % nCtrl];
    const p1 = SPLINE_CONTROL_POINTS[i];
    const p2 = SPLINE_CONTROL_POINTS[(i + 1) % nCtrl];
    const p3 = SPLINE_CONTROL_POINTS[(i + 2) % nCtrl];
    for (let s = 0; s < subSteps; s += 1) {
      dense.push(catmullRom(p0, p1, p2, p3, s / subSteps));
    }
  }

  // Resample to N uniform arc-length points around the closed loop.
  const cumLen: number[] = [0];
  for (let i = 0; i < dense.length; i += 1) {
    const a = dense[i];
    const b = dense[(i + 1) % dense.length];
    cumLen.push(cumLen[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const totalLen = cumLen[cumLen.length - 1];
  const sampleCount = 220;
  const rawCenter: Vec2[] = [];

  let cursor = 0;
  for (let k = 0; k < sampleCount; k += 1) {
    const target = (k / sampleCount) * totalLen;
    while (cursor < dense.length - 1 && cumLen[cursor + 1] < target) {
      cursor += 1;
    }
    const segLen = Math.max(1e-6, cumLen[cursor + 1] - cumLen[cursor]);
    const frac = (target - cumLen[cursor]) / segLen;
    const a = dense[cursor];
    const b = dense[(cursor + 1) % dense.length];
    rawCenter.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
    });
  }

  // Light Laplacian smoothing pass so tight hairpin curvature radius stays > TRACK_HALF_WIDTH.
  let centerline = rawCenter;
  for (let pass = 0; pass < 3; pass += 1) {
    centerline = centerline.map((pt, i) => {
      const prev = centerline[(i - 1 + sampleCount) % sampleCount];
      const next = centerline[(i + 1) % sampleCount];
      return {
        x: pt.x * 0.6 + (prev.x + next.x) * 0.2,
        y: pt.y * 0.6 + (prev.y + next.y) * 0.2,
      };
    });
  }

  // For a counter-clockwise loop in screen coordinates (+Y down):
  // Forward tangent T = (tx, ty) -> Right-hand outward normal = (-ty, tx), Left-hand inward normal = (ty, -tx).
  const outerPoly: Vec2[] = [];
  const innerPoly: Vec2[] = [];
  const normalsOut: Vec2[] = [];
  const curvatures: number[] = [];

  for (let i = 0; i < sampleCount; i += 1) {
    const prev = centerline[(i - 1 + sampleCount) % sampleCount];
    const curr = centerline[i];
    const next = centerline[(i + 1) % sampleCount];

    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const ux = tx / len;
    const uy = ty / len;

    // Outward normal (to the right of counter-clockwise screen travel)
    const ox = -uy;
    const oy = ux;
    normalsOut.push({ x: ox, y: oy });

    outerPoly.push({
      x: curr.x + ox * TRACK_HALF_WIDTH,
      y: curr.y + oy * TRACK_HALF_WIDTH,
    });
    innerPoly.push({
      x: curr.x - ox * TRACK_HALF_WIDTH,
      y: curr.y - oy * TRACK_HALF_WIDTH,
    });

    const a1 = Math.atan2(curr.y - prev.y, curr.x - prev.x);
    const a2 = Math.atan2(next.y - curr.y, next.x - curr.x);
    const segStep = totalLen / sampleCount;
    curvatures.push(angleDiff(a1, a2) / Math.max(0.05, segStep));
  }

  // Build frosty red-and-white striped racing curbs on sharp corner shoulders.
  const curbs: CurbQuad[] = [];
  const curbWidth = 0.13;
  let stripeCounter = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    const k = curvatures[i];
    if (Math.abs(k) < 0.72) {
      stripeCounter = 0;
      continue;
    }
    const j = (i + 1) % sampleCount;
    // Place curb on the apex / load-bearing edge of the bend.
    const side = k < 0 ? -1 : 1; // k < 0: turning up/left (CCW), inner apex is -outwardNormal; k > 0: outer/opposite apex
    const nA = normalsOut[i];
    const nB = normalsOut[j];
    const cA = centerline[i];
    const cB = centerline[j];
    const rOuter = TRACK_HALF_WIDTH - 0.02;
    const rInner = rOuter - curbWidth;

    curbs.push({
      ax: cA.x + nA.x * side * rOuter,
      ay: cA.y + nA.y * side * rOuter,
      bx: cB.x + nB.x * side * rOuter,
      by: cB.y + nB.y * side * rOuter,
      cx: cB.x + nB.x * side * rInner,
      cy: cB.y + nB.y * side * rInner,
      dx: cA.x + nA.x * side * rInner,
      dy: cA.y + nA.y * side * rInner,
      isAccent: stripeCounter % 2 === 0,
    });
    stripeCounter += 1;
  }

  // Locate the index closest to the Start/Finish line on the bottom straight (x = FINISH_LINE_X, y > 8.5).
  let finishIndex = 0;
  let bestFinishDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < sampleCount; i += 1) {
    const pt = centerline[i];
    if (pt.y < 8.4) continue;
    const d = Math.abs(pt.x - FINISH_LINE_X);
    if (d < bestFinishDist) {
      bestFinishDist = d;
      finishIndex = i;
    }
  }

  // Place 8 sequential checkpoints evenly spaced around the loop AFTER finishIndex.
  const cpCount = 8;
  const checkpoints: CheckpointZone[] = [];
  for (let c = 0; c < cpCount; c += 1) {
    const frac = (c + 0.85) / (cpCount + 0.7);
    const idx = (finishIndex + Math.round(frac * sampleCount)) % sampleCount;
    const pt = centerline[idx];
    checkpoints.push({
      id: c,
      x: pt.x,
      y: pt.y,
      radius: TRACK_HALF_WIDTH + 0.22,
    });
  }

  // Place directional route arrows along key straightaways and hairpin entries.
  const arrowFractions = [0.04, 0.17, 0.3, 0.43, 0.57, 0.7, 0.84, 0.94];
  const arrows: TrackArrow[] = arrowFractions.map((frac) => {
    const idx = (finishIndex + Math.round(frac * sampleCount)) % sampleCount;
    const curr = centerline[idx];
    const next = centerline[(idx + 2) % sampleCount];
    return {
      x: curr.x,
      y: curr.y,
      angle: Math.atan2(next.y - curr.y, next.x - curr.x),
    };
  });

  // Start / Finish checkered line perpendicular to the bottom main straight at finishIndex.
  const fPt = centerline[finishIndex];
  const fNorm = normalsOut[finishIndex];
  const sectorLines: SectorLine[] = [
    {
      ax: fPt.x - fNorm.x * TRACK_HALF_WIDTH,
      ay: fPt.y - fNorm.y * TRACK_HALF_WIDTH,
      bx: fPt.x + fNorm.x * TRACK_HALF_WIDTH,
      by: fPt.y + fNorm.y * TRACK_HALF_WIDTH,
      isFinish: true,
    },
  ];

  return {
    centerline,
    outerPoly,
    innerPoly,
    curbs,
    checkpoints,
    arrows,
    sectorLines,
    finishIndex,
  };
};

const TRACK = buildTrackGeometry();

export const TRACK_CENTERLINE: readonly Vec2[] = TRACK.centerline;
export const OUTER_POLY: readonly Vec2[] = TRACK.outerPoly;
export const INNER_POLY: readonly Vec2[] = TRACK.innerPoly;
export const TRACK_CURBS: readonly CurbQuad[] = TRACK.curbs;
export const TRACK_WAYPOINTS: readonly Vec2[] = TRACK.centerline;
export const CHECKPOINTS: readonly CheckpointZone[] = TRACK.checkpoints;
export const TRACK_ARROWS: readonly TrackArrow[] = TRACK.arrows;
export const SECTOR_LINES: readonly SectorLine[] = TRACK.sectorLines;

interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
}

export const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = [
  {
    id: 'player-1',
    name: 'Pemain 1',
    shortName: 'P1',
    color: '#EF4444',
    deepColor: '#B91C1C',
    outline: '#FEE2E2',
  },
  {
    id: 'player-2',
    name: 'Pemain 2',
    shortName: 'P2',
    color: '#3B82F6',
    deepColor: '#1D4ED8',
    outline: '#DBEAFE',
  },
  {
    id: 'player-3',
    name: 'Pemain 3',
    shortName: 'P3',
    color: '#EAB308',
    deepColor: '#A16207',
    outline: '#FEF9C3',
  },
  {
    id: 'player-4',
    name: 'Pemain 4',
    shortName: 'P4',
    color: '#22C55E',
    deepColor: '#15803D',
    outline: '#DCFCE7',
  },
];

export const createDefaultMoves = (): PlayerMoveMap => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});

/** Squared distance from point P to segment AB, plus clamped t in [0, 1]. */
const projectToSegment = (
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number; distSq: number; t: number } => {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-8 ? clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1) : 0;
  const x = ax + dx * t;
  const y = ay + dy * t;
  const ex = px - x;
  const ey = py - y;
  return { x, y, distSq: ex * ex + ey * ey, t };
};

const segmentIntersectsCircle = (
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  radius: number,
): boolean => projectToSegment(cx, cy, ax, ay, bx, by).distSq <= radius * radius;

/** Minimum distance squared from (x, y) to the closed centerline spline, plus nearest index. */
export const nearestCenterlinePoint = (
  px: number,
  py: number,
  hintIndex?: number,
): { index: number; x: number; y: number; distSq: number; facing: number } => {
  const pts = TRACK_CENTERLINE;
  const n = pts.length;
  let bestDistSq = Number.POSITIVE_INFINITY;
  let bestIdx = 0;
  let bestX = pts[0].x;
  let bestY = pts[0].y;

  // Fast local window search around hintIndex first if available.
  if (hintIndex !== undefined) {
    const windowRadius = 18;
    for (let offset = -windowRadius; offset <= windowRadius; offset += 1) {
      const i = (hintIndex + offset + n) % n;
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const proj = projectToSegment(px, py, a.x, a.y, b.x, b.y);
      if (proj.distSq < bestDistSq) {
        bestDistSq = proj.distSq;
        bestIdx = i;
        bestX = proj.x;
        bestY = proj.y;
      }
    }
    if (bestDistSq <= TRACK_HALF_WIDTH * TRACK_HALF_WIDTH * 1.45) {
      const a = pts[bestIdx];
      const b = pts[(bestIdx + 1) % n];
      return {
        index: bestIdx,
        x: bestX,
        y: bestY,
        distSq: bestDistSq,
        facing: Math.atan2(b.y - a.y, b.x - a.x),
      };
    }
  }

  for (let i = 0; i < n; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const proj = projectToSegment(px, py, a.x, a.y, b.x, b.y);
    if (proj.distSq < bestDistSq) {
      bestDistSq = proj.distSq;
      bestIdx = i;
      bestX = proj.x;
      bestY = proj.y;
    }
  }

  const a = pts[bestIdx];
  const b = pts[(bestIdx + 1) % n];
  return {
    index: bestIdx,
    x: bestX,
    y: bestY,
    distSq: bestDistSq,
    facing: Math.atan2(b.y - a.y, b.x - a.x),
  };
};

/** True when (x, y) lies on the playable narrow ice ribbon. */
export const isOnIce = (x: number, y: number, hintIndex?: number): boolean =>
  nearestCenterlinePoint(x, y, hintIndex).distSq <= TRACK_HALF_WIDTH * TRACK_HALF_WIDTH;

const buildAmbientFloes = (): IceFloe[] => {
  const candidates: ReadonlyArray<readonly [number, number, number]> = [
    [0.9, 0.85, 0.48],
    [4.6, 0.62, 0.42],
    [7.2, 0.65, 0.36],
    [11.4, 0.72, 0.44],
    [14.8, 1.35, 0.52],
    [16.6, 3.2, 0.48],
    [16.8, 5.4, 0.42],
    [16.8, 9.6, 0.5],
    [13.6, 10.35, 0.38],
    [9.8, 10.38, 0.36],
    [5.8, 10.35, 0.4],
    [1.1, 9.85, 0.46],
    [0.72, 6.8, 0.42],
    [0.75, 3.4, 0.44],
    // Interior lagoon ice shards between the Grand Prix hairpins
    [7.4, 4.9, 0.34],
    [9.8, 8.2, 0.3],
    [6.5, 8.25, 0.32],
    [3.1, 4.3, 0.28],
    [14.2, 7.6, 0.32],
  ];

  // Keep only floes safely clear of the ice track ribbon.
  return candidates
    .filter(([x, y, scale]) => {
      const minClear = TRACK_HALF_WIDTH + scale * 0.85 + 0.18;
      return nearestCenterlinePoint(x, y).distSq > minClear * minClear;
    })
    .map(([x, y, scale], idx) => {
      const sides = 5 + (idx % 2);
      const points: Vec2[] = [];
      for (let i = 0; i < sides; i += 1) {
        const a = (i / sides) * TAU + hash(idx * 11 + i) * 0.42;
        const r = 0.62 + hash(idx * 19 + i * 3) * 0.42;
        points.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.78 });
      }
      return {
        x,
        y,
        scale,
        rotation: hash(idx * 7.3) * TAU,
        bobPhase: hash(idx * 13.7) * TAU,
        points,
      };
    });
};

const createSeaCreatures = (): SeaCreature[] => [
  {
    x: 0.9,
    y: 5.4,
    angle: -Math.PI / 2,
    speed: 0.38,
    scale: 1.0,
    phase: 0,
    orbitRadiusX: 8.25,
    orbitRadiusY: 5.05,
    orbitAngle: Math.PI * 0.85,
    angularSpeed: 0.09,
  },
  {
    x: 16.5,
    y: 5.2,
    angle: Math.PI / 2,
    speed: 0.32,
    scale: 0.85,
    phase: 2.1,
    orbitRadiusX: 8.35,
    orbitRadiusY: 5.1,
    orbitAngle: -Math.PI * 0.15,
    angularSpeed: 0.078,
  },
];

export class IceDriftEngine {
  readonly playerCount: number;
  state: GameState;
  private pendingEvents: GameEvent[] = [];
  private nextParticleId = 1;
  private lastCountdownNumber = 4;
  private driftSoundCooldown = 0;
  private bumpSoundCooldown = 0;

  constructor(playerCount = 4, private readonly colors?: SlotColors) {
    this.playerCount = clamp(Math.round(playerCount), 2, PLAYER_BLUEPRINTS.length);
    this.state = this.createInitialState();
  }

  restart(): void {
    this.pendingEvents = [];
    this.nextParticleId = 1;
    this.lastCountdownNumber = COUNTDOWN_SECONDS + 1;
    this.driftSoundCooldown = 0;
    this.bumpSoundCooldown = 0;
    this.state = this.createInitialState();
  }

  pause(): void {
    if (this.state.phase !== 'PLAYING' && this.state.phase !== 'COUNTDOWN') return;
    this.state.phaseBeforePause = this.state.phase;
    this.state.phase = 'PAUSED';
  }

  resume(): void {
    if (this.state.phase !== 'PAUSED') return;
    this.state.phase = this.state.phaseBeforePause ?? 'PLAYING';
    this.state.phaseBeforePause = null;
  }

  getUiState(): IceDriftUiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      targetLaps: state.targetLaps,
      players: state.players.map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        deepColor: p.deepColor,
        outline: p.outline,
        laps: p.laps,
        respawning: p.respawnTimer > 0,
        lapFlash: p.lapFlash,
      })),
      winnerId: state.winnerId,
      standings: state.standings.map((s) => ({ ...s })),
    };
  }

  update(deltaSeconds: number, input: GameInput): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    this.pendingEvents = [];

    this.driftSoundCooldown = Math.max(0, this.driftSoundCooldown - dt);
    this.bumpSoundCooldown = Math.max(0, this.bumpSoundCooldown - dt);

    if (this.state.phase === 'PAUSED') {
      return this.pendingEvents;
    }

    this.updateCreatures(dt);

    if (this.state.phase === 'COUNTDOWN') {
      this.state.countdown = Math.max(0, this.state.countdown - dt);
      const shown = Math.ceil(this.state.countdown);
      if (shown >= 1 && shown !== this.lastCountdownNumber) {
        this.lastCountdownNumber = shown;
        this.pendingEvents.push({ type: 'countdown', value: shown });
      }
      this.updateParticles(dt);
      if (this.state.countdown <= 0) {
        this.state.phase = 'PLAYING';
        this.state.goFlash = START_GO_SECONDS;
        this.pendingEvents.push({ type: 'go' });
      }
      return this.pendingEvents;
    }

    if (this.state.phase === 'FINISHED') {
      this.state.goFlash = Math.max(0, this.state.goFlash - dt);
      this.updateParticles(dt);
      this.updateSkids(dt);
      return this.pendingEvents;
    }

    // PLAYING phase
    this.state.elapsed += dt;
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);

    this.updatePlayers(dt, input);
    this.resolvePlayerCollisions();
    this.checkHazardsAndProgress(dt);
    this.updateParticles(dt);
    this.updateSkids(dt);

    return this.pendingEvents;
  }

  private createInitialState(): GameState {
    const players = this.createPlayers();
    this.lastCountdownNumber = COUNTDOWN_SECONDS + 1;
    return {
      phase: 'COUNTDOWN',
      phaseBeforePause: null,
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      trackHalfWidth: TRACK_HALF_WIDTH,
      centerline: TRACK_CENTERLINE,
      outerPoly: OUTER_POLY,
      innerPoly: INNER_POLY,
      curbs: TRACK_CURBS,
      waypoints: TRACK_WAYPOINTS,
      checkpoints: CHECKPOINTS,
      arrows: TRACK_ARROWS,
      sectorLines: SECTOR_LINES,
      floes: buildAmbientFloes(),
      creatures: createSeaCreatures(),
      players,
      particles: [],
      skids: [],
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      targetLaps: TARGET_LAPS,
      elapsed: 0,
      winnerId: null,
      standings: [],
    };
  }

  private createPlayers(): Player[] {
    const blueprints = PLAYER_BLUEPRINTS.slice(0, this.playerCount).map((blueprint, index) =>
      paintSlot(blueprint, this.colors, index),
    );
    const finishPt = TRACK_CENTERLINE[TRACK.finishIndex];
    const baseY = finishPt.y;
    const laneOffset = 0.28;

    // Starting grid behind the Start/Finish line sized cleanly for elongated Sport Jet Skis.
    const twoPlayerSpawns: readonly Vec2[] = [
      { x: FINISH_LINE_X - 0.74, y: baseY - laneOffset },
      { x: FINISH_LINE_X - 0.74, y: baseY + laneOffset },
    ];
    const multiSpawns: readonly Vec2[] = [
      { x: FINISH_LINE_X - 0.72, y: baseY - laneOffset },
      { x: FINISH_LINE_X - 0.72, y: baseY + laneOffset },
      { x: FINISH_LINE_X - 1.78, y: baseY - laneOffset },
      { x: FINISH_LINE_X - 1.78, y: baseY + laneOffset },
    ];
    const spawns = this.playerCount === 2 ? twoPlayerSpawns : multiSpawns;

    return blueprints.map((bp, index) => {
      const spawn = spawns[index] ?? multiSpawns[0];
      const nearest = nearestCenterlinePoint(spawn.x, spawn.y);
      return {
        id: bp.id,
        name: bp.name,
        shortName: bp.shortName,
        color: bp.color,
        deepColor: bp.deepColor,
        outline: bp.outline,
        x: spawn.x,
        y: spawn.y,
        prevX: spawn.x,
        prevY: spawn.y,
        vx: 0,
        vy: 0,
        radius: PLAYER_RADIUS,
        facing: 0,
        lean: 0,
        driftIntensity: 0,
        laps: 0,
        lastLapAt: null,
        nextCheckpoint: 0,
        lastSafeIndex: nearest.index,
        respawnTimer: 0,
        splashPos: null,
        respawnPos: { x: nearest.x, y: nearest.y },
        respawnFacing: nearest.facing,
        invulnTimer: 0,
        lapFlash: 0,
        skidTimer: 0,
        skatePhase: index * 1.1,
      };
    });
  }

  private updateCreatures(dt: number): void {
    const cx = WORLD_WIDTH / 2;
    const cy = WORLD_HEIGHT / 2;
    for (const creature of this.state.creatures) {
      creature.orbitAngle = (creature.orbitAngle + creature.angularSpeed * dt) % TAU;
      creature.phase = (creature.phase + dt * 3.4) % TAU;
      const nextX = cx + Math.cos(creature.orbitAngle) * creature.orbitRadiusX;
      const nextY = cy + Math.sin(creature.orbitAngle) * creature.orbitRadiusY;
      const dx = nextX - creature.x;
      const dy = nextY - creature.y;
      if (Math.hypot(dx, dy) > 1e-4) {
        creature.angle = Math.atan2(dy, dx);
      }
      creature.x = nextX;
      creature.y = nextY;
    }
  }

  private updatePlayers(dt: number, input: GameInput): void {
    let loudestDrift = 0;

    for (const player of this.state.players) {
      player.invulnTimer = Math.max(0, player.invulnTimer - dt);
      player.lapFlash = Math.max(0, player.lapFlash - dt);

      if (player.respawnTimer > 0) {
        player.respawnTimer = Math.max(0, player.respawnTimer - dt);
        player.driftIntensity = 0;
        player.lean *= Math.exp(-8 * dt);
        if (player.respawnTimer <= 0) {
          const safeSpot = this.resolveNonOverlappingRespawn(player);
          player.x = safeSpot.x;
          player.y = safeSpot.y;
          player.prevX = safeSpot.x;
          player.prevY = safeSpot.y;
          player.vx = 0;
          player.vy = 0;
          player.facing = player.respawnFacing;
          player.splashPos = null;
          player.invulnTimer = 0.75;
          this.spawnRespawnPop(player.x, player.y, player.outline);
          this.pendingEvents.push({ type: 'respawn', playerId: player.id });
        }
        continue;
      }

      player.prevX = player.x;
      player.prevY = player.y;

      const rawMove = input.moves[player.id] ?? { x: 0, y: 0 };
      const moveMag = Math.hypot(rawMove.x, rawMove.y);
      const clampedMag = Math.min(1, moveMag);
      const dirX = moveMag > 1e-4 ? rawMove.x / moveMag : 0;
      const dirY = moveMag > 1e-4 ? rawMove.y / moveMag : 0;

      if (clampedMag > 0.02) {
        player.vx += dirX * clampedMag * ACCEL * dt;
        player.vy += dirY * clampedMag * ACCEL * dt;
        const targetAngle = Math.atan2(dirY, dirX);
        player.facing = angleLerp(player.facing, targetAngle, clamp(dt * 11.5, 0, 1));
      }

      // Skate carve traction + sideways blade scrub: glides fast on straights, drifts & carves hairpins.
      const speedBefore = Math.hypot(player.vx, player.vy);
      let bladeScrub = 0;
      if (speedBefore > 0.25 && clampedMag > 0.1) {
        const velAngle = Math.atan2(player.vy, player.vx);
        const slip = Math.abs(Math.sin(angleDiff(velAngle, player.facing)));
        bladeScrub = slip * 2.35;
        const forwardX = Math.cos(player.facing);
        const forwardY = Math.sin(player.facing);
        const desiredVx = forwardX * speedBefore;
        const desiredVy = forwardY * speedBefore;
        const gripBlend = 1 - Math.exp(-CARVE_GRIP * dt * 0.5);
        player.vx += (desiredVx - player.vx) * gripBlend;
        player.vy += (desiredVy - player.vy) * gripBlend;
      }

      const damping = Math.exp(-(ICE_DRAG + bladeScrub) * dt);
      player.vx *= damping;
      player.vy *= damping;

      const speed = Math.hypot(player.vx, player.vy);
      if (speed > MAX_SPEED) {
        const excess = speed - MAX_SPEED;
        const targetSpeed = MAX_SPEED + excess * Math.exp(-9 * dt);
        player.vx = (player.vx / speed) * targetSpeed;
        player.vy = (player.vy / speed) * targetSpeed;
      }

      const currentSpeed = Math.hypot(player.vx, player.vy);
      if (clampedMag <= 0.02 && currentSpeed > 0.45) {
        const velAngle = Math.atan2(player.vy, player.vx);
        player.facing = angleLerp(player.facing, velAngle, clamp(dt * 5, 0, 1));
      }

      player.x += player.vx * dt;
      player.y += player.vy * dt;
      player.skatePhase = (player.skatePhase + currentSpeed * dt * 3.0) % TAU;

      if (currentSpeed > 0.8) {
        const velAngle = Math.atan2(player.vy, player.vx);
        const slip = angleDiff(velAngle, player.facing);
        const drift = clamp((Math.abs(Math.sin(slip)) * currentSpeed) / 1.55, 0, 1);
        player.driftIntensity = drift;
        player.lean = angleLerp(player.lean, clamp(slip * 0.55, -0.45, 0.45), clamp(dt * 10, 0, 1));

        if (drift > 0.28) {
          loudestDrift = Math.max(loudestDrift, drift);
          this.recordSkidAndSpray(player, dt, drift);
        }
      } else {
        player.driftIntensity = 0;
        player.lean *= Math.exp(-8 * dt);
      }
    }

    if (loudestDrift > 0.32 && this.driftSoundCooldown <= 0) {
      this.driftSoundCooldown = 0.11;
      this.pendingEvents.push({ type: 'drift', intensity: loudestDrift });
    }
  }

  private recordSkidAndSpray(player: Player, dt: number, drift: number): void {
    player.skidTimer -= dt;
    if (player.skidTimer > 0) return;
    player.skidTimer = 0.032;

    const perpX = -Math.sin(player.facing);
    const perpY = Math.cos(player.facing);
    const runnerOffset = player.radius * 0.52;

    for (const side of [-1, 1]) {
      const sx1 = player.prevX + perpX * runnerOffset * side;
      const sy1 = player.prevY + perpY * runnerOffset * side;
      const sx2 = player.x + perpX * runnerOffset * side;
      const sy2 = player.y + perpY * runnerOffset * side;
      this.state.skids.push({
        x1: sx1,
        y1: sy1,
        x2: sx2,
        y2: sy2,
        life: 3.2,
        maxLife: 3.2,
        color: player.color,
      });
    }
    if (this.state.skids.length > MAX_SKIDS) {
      this.state.skids.splice(0, this.state.skids.length - MAX_SKIDS);
    }

    if (Math.random() < 0.75) {
      const backAngle = Math.atan2(-player.vy, -player.vx) + (Math.random() - 0.5) * 0.9;
      const spraySpeed = 0.55 + drift * 1.35;
      this.pushParticle({
        kind: 'snow',
        x: player.x - Math.cos(player.facing) * player.radius * 0.6,
        y: player.y - Math.sin(player.facing) * player.radius * 0.6,
        vx: Math.cos(backAngle) * spraySpeed,
        vy: Math.sin(backAngle) * spraySpeed,
        life: 0.36 + Math.random() * 0.2,
        size: 0.055 + drift * 0.045,
        color: Math.random() < 0.35 ? player.outline : '#FFFFFF',
        drag: 3.2,
      });
    }
  }

  private resolvePlayerCollisions(): void {
    const { players } = this.state;
    for (let i = 0; i < players.length; i += 1) {
      const a = players[i];
      if (a.respawnTimer > 0) continue;

      for (let j = i + 1; j < players.length; j += 1) {
        const b = players[j];
        if (b.respawnTimer > 0) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const dist = Math.hypot(dx, dy);
        if (dist >= minDist) continue;

        const nx = dist > 1e-5 ? dx / dist : 1;
        const ny = dist > 1e-5 ? dy / dist : 0;
        const overlap = minDist - dist;

        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.y += ny * overlap * 0.5;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;

        if (velAlongNormal < 0.35) {
          const restitution = 0.85;
          const rawImpulse = -(1 + restitution) * velAlongNormal * 0.5;
          const impulse = Math.max(0.95, rawImpulse);
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;

          const hitX = (a.x + b.x) * 0.5;
          const hitY = (a.y + b.y) * 0.5;
          const intensity = clamp(impulse / 3.0, 0.3, 1);
          this.spawnBumpSparks(hitX, hitY, intensity);

          if (this.bumpSoundCooldown <= 0) {
            this.bumpSoundCooldown = 0.12;
            this.pendingEvents.push({ type: 'bump', intensity });
          }
        }
      }
    }
  }

  private checkHazardsAndProgress(dt: number): void {
    const maxDistSq = TRACK_HALF_WIDTH * TRACK_HALF_WIDTH;
    const finishers: { player: Player; crossTime: number }[] = [];

    for (const player of this.state.players) {
      if (player.respawnTimer > 0) continue;

      // 1. Update sequential checkpoint progression along segment (prev -> current).
      let guard = 0;
      while (player.nextCheckpoint < CHECKPOINTS.length && guard < CHECKPOINTS.length) {
        const cp = CHECKPOINTS[player.nextCheckpoint];
        if (
          segmentIntersectsCircle(
            player.prevX,
            player.prevY,
            player.x,
            player.y,
            cp.x,
            cp.y,
            cp.radius,
          )
        ) {
          player.nextCheckpoint += 1;
          guard += 1;
        } else {
          break;
        }
      }

      // 2. Check Start/Finish line crossing on the bottom main straight (left -> right).
      if (
        player.nextCheckpoint >= CHECKPOINTS.length &&
        player.y >= 8.5 &&
        player.y <= 10.1 &&
        player.prevX < FINISH_LINE_X &&
        player.x >= FINISH_LINE_X
      ) {
        const dx = Math.max(1e-6, player.x - player.prevX);
        const frac = clamp((FINISH_LINE_X - player.prevX) / dx, 0, 1);
        const exactCrossTime = Math.max(0, this.state.elapsed - dt) + frac * dt;

        player.laps += 1;
        player.lastLapAt = exactCrossTime;
        player.nextCheckpoint = 0;
        player.lapFlash = 0.9;
        this.spawnLapBurst(player.x, player.y, player.color, player.outline);

        if (player.laps >= this.state.targetLaps) {
          finishers.push({ player, crossTime: exactCrossTime });
        } else {
          this.pendingEvents.push({ type: 'lap', playerId: player.id, laps: player.laps });
        }
      }

      // 3. Check out-of-bounds water hazard relative to the player's active lane!
      const nearest = nearestCenterlinePoint(player.x, player.y, player.lastSafeIndex);
      if (nearest.distSq <= maxDistSq) {
        player.lastSafeIndex = nearest.index;
      } else {
        this.triggerSplashPenalty(player);
      }
    }

    if (finishers.length > 0) {
      finishers.sort((a, b) => {
        if (a.crossTime !== b.crossTime) return a.crossTime - b.crossTime;
        if (b.player.x !== a.player.x) return b.player.x - a.player.x;
        return a.player.id.localeCompare(b.player.id);
      });
      this.finishMatch(finishers[0].player);
    }
  }

  private triggerSplashPenalty(player: Player): void {
    const splashX = player.x;
    const splashY = player.y;
    const safe = nearestCenterlinePoint(player.prevX, player.prevY, player.lastSafeIndex);

    player.respawnTimer = RESPAWN_DURATION;
    player.splashPos = { x: splashX, y: splashY };
    player.respawnPos = { x: safe.x, y: safe.y };
    player.respawnFacing = safe.facing;
    player.lastSafeIndex = safe.index;
    player.vx = 0;
    player.vy = 0;
    player.driftIntensity = 0;

    this.spawnSplashEffects(splashX, splashY);
    this.pendingEvents.push({ type: 'splash', playerId: player.id });
  }

  private resolveNonOverlappingRespawn(target: Player): Vec2 {
    const base = target.respawnPos;
    const perpX = -Math.sin(target.respawnFacing);
    const perpY = Math.cos(target.respawnFacing);
    const tangX = Math.cos(target.respawnFacing);
    const tangY = Math.sin(target.respawnFacing);

    const candidates: readonly [number, number][] = [
      [0, 0],
      [0, 0.24],
      [0, -0.24],
      [-0.48, 0],
      [0.48, 0],
    ];

    for (const [along, lat] of candidates) {
      const cx = base.x + tangX * along + perpX * lat;
      const cy = base.y + tangY * along + perpY * lat;
      if (!isOnIce(cx, cy, target.lastSafeIndex)) continue;
      const crowded = this.state.players.some(
        (other) =>
          other.id !== target.id &&
          other.respawnTimer <= 0 &&
          Math.hypot(other.x - cx, other.y - cy) < target.radius + other.radius + 0.05,
      );
      if (!crowded) return { x: cx, y: cy };
    }
    return { ...base };
  }

  private finishMatch(winner: Player): void {
    this.state.phase = 'FINISHED';
    this.state.winnerId = winner.id;

    // Cap non-winners who happened to cross in the exact same frame behind the winner.
    for (const player of this.state.players) {
      player.vx = 0;
      player.vy = 0;
      player.driftIntensity = 0;
      if (player.id !== winner.id && player.laps >= this.state.targetLaps) {
        player.laps = this.state.targetLaps - 1;
      }
    }

    const sorted = [...this.state.players].sort((a, b) => {
      if (a.id === winner.id) return -1;
      if (b.id === winner.id) return 1;
      if (b.laps !== a.laps) return b.laps - a.laps;
      if (b.nextCheckpoint !== a.nextCheckpoint) return b.nextCheckpoint - a.nextCheckpoint;
      const timeA = a.lastLapAt ?? Number.POSITIVE_INFINITY;
      const timeB = b.lastLapAt ?? Number.POSITIVE_INFINITY;
      if (timeA !== timeB) return timeA - timeB;
      return a.id.localeCompare(b.id);
    });

    this.state.standings = sorted.map((p, index) => ({
      id: p.id,
      name: p.name,
      shortName: p.shortName,
      color: p.color,
      outline: p.outline,
      laps: p.laps,
      lastLapAt: p.lastLapAt,
      rank: index + 1,
      isWinner: p.id === winner.id,
    }));

    this.spawnVictoryConfetti(winner.x, winner.y, winner.color, winner.outline);
    this.pendingEvents.push({ type: 'finish', winnerId: winner.id });
  }

  private spawnBumpSparks(x: number, y: number, intensity: number): void {
    const count = Math.round(5 + intensity * 6);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + Math.random() * 0.5;
      const speed = 1.2 + Math.random() * 2.2 * intensity;
      this.pushParticle({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.26 + Math.random() * 0.15,
        size: 0.055 + Math.random() * 0.04,
        color: i % 2 === 0 ? '#FEF08A' : '#E0F2FE',
        drag: 4.5,
      });
    }
  }

  private spawnSplashEffects(x: number, y: number): void {
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.62,
      size: 0.2,
      color: '#E0F2FE',
      drag: 0,
    });
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.82,
      size: 0.11,
      color: '#7DD3FC',
      drag: 0,
    });
    for (let i = 0; i < 15; i += 1) {
      const angle = (i / 15) * TAU + (Math.random() - 0.5) * 0.3;
      const speed = 0.9 + Math.random() * 2.1;
      this.pushParticle({
        kind: 'splash',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.42 + Math.random() * 0.25,
        size: 0.065 + Math.random() * 0.065,
        color: i % 3 === 0 ? '#FFFFFF' : '#7DD3FC',
        drag: 3.4,
      });
    }
  }

  private spawnRespawnPop(x: number, y: number, color: string): void {
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.4,
      size: 0.15,
      color,
      drag: 0,
    });
  }

  private spawnLapBurst(x: number, y: number, color: string, outline: string): void {
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.52,
      size: 0.18,
      color,
      drag: 0,
    });
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * TAU + Math.random() * 0.3;
      const speed = 1.2 + Math.random() * 2.0;
      this.pushParticle({
        kind: 'confetti',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.52 + Math.random() * 0.28,
        size: 0.075 + Math.random() * 0.045,
        color: i % 2 === 0 ? color : outline,
        drag: 2.8,
      });
    }
  }

  private spawnVictoryConfetti(x: number, y: number, color: string, outline: string): void {
    const palette = [color, outline, '#FACC15', '#38BDF8', '#FFFFFF'];
    for (let i = 0; i < 38; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 1.1 + Math.random() * 3.4;
      this.pushParticle({
        kind: 'confetti',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.9 + Math.random() * 0.7,
        size: 0.085 + Math.random() * 0.06,
        color: palette[i % palette.length],
        drag: 1.9,
      });
    }
  }

  private pushParticle(input: {
    kind: ParticleKind;
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    size: number;
    color: string;
    drag: number;
  }): void {
    if (this.state.particles.length >= MAX_PARTICLES) {
      this.state.particles.shift();
    }
    this.state.particles.push({
      id: this.nextParticleId,
      kind: input.kind,
      x: input.x,
      y: input.y,
      vx: input.vx,
      vy: input.vy,
      life: input.life,
      maxLife: input.life,
      size: input.size,
      color: input.color,
      rotation: Math.random() * TAU,
      rotationSpeed: (Math.random() - 0.5) * 9,
      drag: input.drag,
    });
    this.nextParticleId += 1;
  }

  private updateParticles(dt: number): void {
    const list = this.state.particles;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      if (p.drag > 0) {
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.rotationSpeed * dt;
    }
  }

  private updateSkids(dt: number): void {
    const skids = this.state.skids;
    for (let i = skids.length - 1; i >= 0; i -= 1) {
      skids[i].life -= dt;
      if (skids[i].life <= 0) {
        skids.splice(i, 1);
      }
    }
  }
}



