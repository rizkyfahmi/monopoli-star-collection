import type {
  CellZone,
  ExitGate,
  ExplorerClass,
  GameEvent,
  GameInput,
  GameState,
  Guard,
  KeyItem,
  LaserBarrier,
  ParticleKind,
  Player,
  PlayerId,
  PlayerMoveMap,
  PrisonEscapeStanding,
  PrisonEscapeUiState,
  Vec2,
  WallRect,
} from './types';

export const MAP_WIDTH = 20;
export const MAP_HEIGHT = 14;
export const COUNTDOWN_SECONDS = 3;
export const REQUIRED_KEYS = 2;

const TAU = Math.PI * 2;
const MIN_BOUND_X = 0.46;
const MAX_BOUND_X = MAP_WIDTH - 0.46;
const MIN_BOUND_Y = 0.46;
const MAX_BOUND_Y = MAP_HEIGHT - 0.46;

const PLAYER_RADIUS = 0.33;
const PLAYER_SPEED = 3.55;
const BOT_SPEED_FACTOR = 0.94;
const PLAYER_ACCEL = 18;

const GUARD_RADIUS = 0.36;
const GUARD_PATROL_SPEED = 2.25;
const GUARD_CHASE_SPEED = 3.32;
const GUARD_VISION_RANGE = 4.65;
const GUARD_VISION_HALF_ANGLE = 0.58; // ~33 degrees each side (66 deg cone)
const GUARD_MEMORY_SECONDS = 1.5;
const VISION_RAY_COUNT = 31;

const KEY_PICKUP_RADIUS = 0.62;
const MAX_ACTIVE_KEYS = 2;
const KEY_RESPAWN_MIN_DELAY = 1.4;
const KEY_RESPAWN_MAX_DELAY = 2.4;
const MAX_PARTICLES = 360;

const NAV_STEP = 0.5;
const NAV_COLS = Math.round(MAP_WIDTH / NAV_STEP); // 40
const NAV_ROWS = Math.round(MAP_HEIGHT / NAV_STEP); // 28
const NAV_COUNT = NAV_COLS * NAV_ROWS;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const angleDiff = (from: number, to: number): number => {
  let delta = ((to - from + Math.PI) % TAU) - Math.PI;
  if (delta < -Math.PI) delta += TAU;
  return delta;
};

const angleLerp = (from: number, to: number, amount: number): number =>
  from + angleDiff(from, to) * amount;

interface PlayerSlotBlueprint {
  id: PlayerId;
  explorerClass: ExplorerClass;
  humanName: string;
  botName: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  cell: Omit<CellZone, 'ownerId' | 'color' | 'deepColor'>;
  exit: Omit<
    ExitGate,
    'ownerId' | 'color' | 'outline' | 'keysInserted' | 'requiredKeys' | 'isOpen'
  >;
}

/**
 * 4 Explorer / Prisoner classes mapped to their color-coded forest cells and corner exit gates:
 * - P1 Red Ranger       : Lower-Left Cell  -> Bottom-Left Exit
 * - P2 Blue Scout       : Upper-Right Cell -> Top-Right Exit
 * - P3 Yellow Explorer  : Upper-Left Cell  -> Top-Left Exit
 * - P4 Green Specialist : Lower-Right Cell -> Bottom-Right Exit
 */
export const PLAYER_BLUEPRINTS: readonly PlayerSlotBlueprint[] = [
  {
    id: 'player-1',
    explorerClass: 'red-ranger',
    humanName: 'Pemain 1',
    botName: 'Bot Merah',
    shortName: 'P1',
    color: '#EF4444',
    deepColor: '#991B1B',
    outline: '#FECACA',
    cell: {
      x: 4.0,
      y: 8.2,
      w: 2.3,
      h: 1.5,
      spawnX: 5.05,
      spawnY: 8.95,
      doorSide: 'right',
    },
    exit: {
      x: 5.05,
      y: 12.74,
      w: 2.1,
      h: 0.82,
      side: 'bottom',
    },
  },
  {
    id: 'player-2',
    explorerClass: 'blue-scout',
    humanName: 'Pemain 2',
    botName: 'Bot Biru',
    shortName: 'P2',
    color: '#29B6F6',
    deepColor: '#0369A1',
    outline: '#BAE6FD',
    cell: {
      x: 13.7,
      y: 4.3,
      w: 2.3,
      h: 1.5,
      spawnX: 14.95,
      spawnY: 5.05,
      doorSide: 'left',
    },
    exit: {
      x: 12.85,
      y: 0.44,
      w: 2.1,
      h: 0.82,
      side: 'top',
    },
  },
  {
    id: 'player-3',
    explorerClass: 'yellow-explorer',
    humanName: 'Pemain 3',
    botName: 'Bot Kuning',
    shortName: 'P3',
    color: '#FACC15',
    deepColor: '#A16207',
    outline: '#FEF08A',
    cell: {
      x: 4.0,
      y: 4.3,
      w: 2.3,
      h: 1.5,
      spawnX: 5.05,
      spawnY: 5.05,
      doorSide: 'right',
    },
    exit: {
      x: 5.05,
      y: 0.44,
      w: 2.1,
      h: 0.82,
      side: 'top',
    },
  },
  {
    id: 'player-4',
    explorerClass: 'green-specialist',
    humanName: 'Pemain 4',
    botName: 'Bot Hijau',
    shortName: 'P4',
    color: '#22C55E',
    deepColor: '#15803D',
    outline: '#BBF7D0',
    cell: {
      x: 13.7,
      y: 8.2,
      w: 2.3,
      h: 1.5,
      spawnX: 14.95,
      spawnY: 8.95,
      doorSide: 'left',
    },
    exit: {
      x: 12.85,
      y: 12.74,
      w: 2.1,
      h: 0.82,
      side: 'bottom',
    },
  },
];

/** Symmetric concrete maze walls matching the prison layout & corridor intersections. */
export const PRISON_WALLS: readonly WallRect[] = [
  // 4 Corner L-shaped key alcoves
  { x: 3.5, y: 0.44, w: 0.5, h: 1.96 },
  { x: 1.9, y: 1.9, w: 2.1, h: 0.5 },

  { x: 16.0, y: 0.44, w: 0.5, h: 1.96 },
  { x: 16.0, y: 1.9, w: 2.1, h: 0.5 },

  { x: 3.5, y: 11.6, w: 0.5, h: 1.96 },
  { x: 1.9, y: 11.6, w: 2.1, h: 0.5 },

  { x: 16.0, y: 11.6, w: 0.5, h: 1.96 },
  { x: 16.0, y: 11.6, w: 2.1, h: 0.5 },

  // 4 Outer flanking corridor wall stubs
  { x: 0.44, y: 3.8, w: 1.46, h: 0.5 },
  { x: 0.44, y: 9.7, w: 1.46, h: 0.5 },
  { x: 18.1, y: 3.8, w: 1.46, h: 0.5 },
  { x: 18.1, y: 9.7, w: 1.46, h: 0.5 },

  // Upper-Left Spawn Cell (Yellow — open on right)
  { x: 3.5, y: 3.8, w: 2.8, h: 0.5 },
  { x: 3.5, y: 3.8, w: 0.5, h: 2.5 },
  { x: 2.3, y: 5.8, w: 4.0, h: 0.5 },

  // Lower-Left Spawn Cell (Red — open on right)
  { x: 2.3, y: 7.7, w: 4.0, h: 0.5 },
  { x: 3.5, y: 7.7, w: 0.5, h: 2.5 },
  { x: 3.5, y: 9.7, w: 2.8, h: 0.5 },

  // Upper-Right Spawn Cell (Blue — open on left)
  { x: 13.7, y: 3.8, w: 2.8, h: 0.5 },
  { x: 16.0, y: 3.8, w: 0.5, h: 2.5 },
  { x: 13.7, y: 5.8, w: 4.0, h: 0.5 },

  // Lower-Right Spawn Cell (Green — open on left)
  { x: 13.7, y: 7.7, w: 4.0, h: 0.5 },
  { x: 16.0, y: 7.7, w: 0.5, h: 2.5 },
  { x: 13.7, y: 9.7, w: 2.8, h: 0.5 },

  // Stepped Central Vertical Boulevard Walls
  { x: 8.4, y: 0.44, w: 0.5, h: 3.46 },
  { x: 8.0, y: 3.4, w: 0.5, h: 2.9 },

  { x: 8.0, y: 7.7, w: 0.5, h: 2.9 },
  { x: 8.4, y: 10.1, w: 0.5, h: 3.46 },

  { x: 11.1, y: 0.44, w: 0.5, h: 3.46 },
  { x: 11.5, y: 3.4, w: 0.5, h: 2.9 },

  { x: 11.5, y: 7.7, w: 0.5, h: 2.9 },
  { x: 11.1, y: 10.1, w: 0.5, h: 3.46 },
];

const BOT_LOITER_NODES: readonly Vec2[] = [
  { x: 1.2, y: 7.0 },
  { x: 18.8, y: 7.0 },
  { x: 7.15, y: 3.0 },
  { x: 12.85, y: 11.0 },
  { x: 10.0, y: 7.0 },
];

/** Warden 1 (Horned Stalker): inner-left vertical & cross corridors (leaves corner shelters clear). */
const GUARD_1_WAYPOINTS: readonly Vec2[] = [
  { x: 7.15, y: 4.5 },
  { x: 7.15, y: 3.05 },
  { x: 4.5, y: 3.05 },
  { x: 7.15, y: 3.05 },
  { x: 7.15, y: 10.95 },
  { x: 4.5, y: 10.95 },
  { x: 7.15, y: 10.95 },
  { x: 7.15, y: 7.0 },
];

/** Warden 2 (Bramble Brute): mid-right & outer-right corridors (leaves corner shelters clear). */
const GUARD_2_WAYPOINTS: readonly Vec2[] = [
  { x: 12.85, y: 7.0 },
  { x: 12.85, y: 10.95 },
  { x: 17.3, y: 10.95 },
  { x: 18.75, y: 10.95 },
  { x: 17.3, y: 10.95 },
  { x: 17.3, y: 9.0 },
  { x: 18.65, y: 9.0 },
  { x: 18.65, y: 7.0 },
  { x: 18.65, y: 5.0 },
  { x: 17.3, y: 5.0 },
  { x: 17.3, y: 3.05 },
  { x: 18.75, y: 3.05 },
  { x: 17.3, y: 3.05 },
  { x: 12.85, y: 3.05 },
];

/** Warden 3 (Spike Crawler): central horizontal lane & central vertical boulevard. */
const GUARD_3_WAYPOINTS: readonly Vec2[] = [
  { x: 10.0, y: 7.0 },
  { x: 7.15, y: 7.0 },
  { x: 10.0, y: 7.0 },
  { x: 12.85, y: 7.0 },
  { x: 10.0, y: 7.0 },
  { x: 10.0, y: 2.15 },
  { x: 10.0, y: 7.0 },
  { x: 10.0, y: 11.85 },
];

/** Warden 4 (Glow-Horn Beast): outer-left lane patrol (leaves corner shelters clear). */
const GUARD_4_WAYPOINTS: readonly Vec2[] = [
  { x: 2.7, y: 7.0 },
  { x: 1.35, y: 7.0 },
  { x: 1.35, y: 5.0 },
  { x: 2.7, y: 5.0 },
  { x: 2.7, y: 3.05 },
  { x: 1.25, y: 3.05 },
  { x: 2.7, y: 3.05 },
  { x: 2.7, y: 9.0 },
  { x: 1.35, y: 9.0 },
  { x: 1.25, y: 10.95 },
  { x: 2.7, y: 10.95 },
  { x: 2.7, y: 9.0 },
];

export const createDefaultMoves = (): PlayerMoveMap => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});

/** Closest point on segment AB to point P and squared distance. */
const closestPointOnSegment = (
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number; distSq: number } => {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-8 ? clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1) : 0;
  const x = ax + dx * t;
  const y = ay + dy * t;
  const ex = px - x;
  const ey = py - y;
  return { x, y, distSq: ex * ex + ey * ey };
};

/** Slab-method ray distance from (ox, oy) along unit vector (dx, dy) up to maxDist. */
const raycastWalls = (
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  maxDist: number,
  walls: readonly WallRect[],
): number => {
  let closest = maxDist;

  // Compound perimeter bounds
  if (dx < -1e-6) {
    const t = (MIN_BOUND_X - ox) / dx;
    if (t >= 0 && t < closest) closest = t;
  } else if (dx > 1e-6) {
    const t = (MAX_BOUND_X - ox) / dx;
    if (t >= 0 && t < closest) closest = t;
  }
  if (dy < -1e-6) {
    const t = (MIN_BOUND_Y - oy) / dy;
    if (t >= 0 && t < closest) closest = t;
  } else if (dy > 1e-6) {
    const t = (MAX_BOUND_Y - oy) / dy;
    if (t >= 0 && t < closest) closest = t;
  }

  const invDx = Math.abs(dx) > 1e-8 ? 1 / dx : dx >= 0 ? 1e12 : -1e12;
  const invDy = Math.abs(dy) > 1e-8 ? 1 / dy : dy >= 0 ? 1e12 : -1e12;

  for (let i = 0; i < walls.length; i += 1) {
    const w = walls[i];
    const tx1 = (w.x - ox) * invDx;
    const tx2 = (w.x + w.w - ox) * invDx;
    let tmin = Math.min(tx1, tx2);
    let tmax = Math.max(tx1, tx2);

    const ty1 = (w.y - oy) * invDy;
    const ty2 = (w.y + w.h - oy) * invDy;
    tmin = Math.max(tmin, Math.min(ty1, ty2));
    tmax = Math.min(tmax, Math.max(ty1, ty2));

    if (tmax >= Math.max(0, tmin) && tmin < closest) {
      closest = Math.max(0, tmin);
    }
  }

  return closest;
};

export const hasLineOfSight = (
  ax: number,
  ay: number,
  bx: number,
  by: number,
  walls: readonly WallRect[],
): boolean => {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) return true;
  const hit = raycastWalls(ax, ay, dx / dist, dy / dist, dist, walls);
  return hit >= dist - 0.04;
};

export class PrisonEscapeEngine {
  readonly humanPlayerCount: number;
  state: GameState;
  private pendingEvents: GameEvent[] = [];
  private nextParticleId = 1;
  private nextDecalId = 1;
  private nextKeyId = 1;
  private keySpawnTimer = 0;
  private lastCapturePos: Vec2 | null = null;
  private lastCountdownNumber = COUNTDOWN_SECONDS + 1;

  // Precomputed half-tile static walkability tables & random key candidate spots
  private readonly navWallBlocked = new Uint8Array(NAV_COUNT);
  private readonly navCellInterior = new Uint8Array(NAV_COUNT);
  private readonly navDist = new Float32Array(NAV_COUNT);
  private readonly navPrev = new Int32Array(NAV_COUNT);
  private readonly navVisited = new Uint8Array(NAV_COUNT);
  private readonly validKeySpots: Vec2[] = [];

  constructor(humanPlayers = 2) {
    this.humanPlayerCount = clamp(Math.round(humanPlayers), 2, 4);
    this.precomputeStaticNavGrid();
    this.state = this.createInitialState(null);
  }

  restart(rematchNames: string[] | null = null): void {
    this.pendingEvents = [];
    this.nextParticleId = 1;
    this.nextDecalId = 1;
    this.nextKeyId = 1;
    this.keySpawnTimer = 0;
    this.lastCapturePos = null;
    this.lastCountdownNumber = COUNTDOWN_SECONDS + 1;
    this.state = this.createInitialState(rematchNames);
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

  getUiState(): PrisonEscapeUiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      elapsedSeconds: Math.floor(state.elapsed),
      players: state.players.map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        isBot: p.isBot,
        color: p.color,
        deepColor: p.deepColor,
        outline: p.outline,
        hasKey: p.hasKey,
        keysDelivered: p.keysDelivered,
        requiredKeys: p.requiredKeys,
        caughtCount: p.caughtCount,
        stunned: p.stunTimer > 0,
      })),
      winnerId: state.winnerId,
      rematch: state.rematch ? [...state.rematch] : null,
      standings: state.standings.map((s) => ({ ...s })),
    };
  }

  update(deltaSeconds: number, input: GameInput): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    this.pendingEvents = [];

    if (this.state.phase === 'PAUSED') {
      return this.pendingEvents;
    }

    if (this.state.phase === 'COUNTDOWN') {
      this.state.countdown = Math.max(0, this.state.countdown - dt);
      const shown = Math.ceil(this.state.countdown);
      if (shown >= 1 && shown !== this.lastCountdownNumber) {
        this.lastCountdownNumber = shown;
        this.pendingEvents.push({ type: 'countdown', value: shown });
      }
      this.updateGuardVisionPolygons();
      this.updateParticlesAndDecals(dt);
      if (this.state.countdown <= 0) {
        this.state.phase = 'PLAYING';
        this.state.goFlash = 0.85;
        this.state.rematch = null;
        this.pendingEvents.push({ type: 'go' });
      }
      return this.pendingEvents;
    }

    if (this.state.phase === 'FINISHED') {
      this.state.goFlash = Math.max(0, this.state.goFlash - dt);
      this.updateParticlesAndDecals(dt);
      return this.pendingEvents;
    }

    // PLAYING phase
    this.state.elapsed += dt;
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);

    this.updateLasers();
    this.updatePlayers(dt, input);
    this.resolvePlayerToPlayerCollisions();
    this.updateGuards(dt);
    this.updateKeys(dt);
    this.checkExitVictory();
    this.updateParticlesAndDecals(dt);

    return this.pendingEvents;
  }

  private createInitialState(rematch: string[] | null): GameState {
    const cells: CellZone[] = PLAYER_BLUEPRINTS.map((bp) => ({
      ownerId: bp.id,
      color: bp.color,
      deepColor: bp.deepColor,
      ...bp.cell,
    }));

    const exits: ExitGate[] = PLAYER_BLUEPRINTS.map((bp) => ({
      ownerId: bp.id,
      color: bp.color,
      outline: bp.outline,
      keysInserted: 0,
      requiredKeys: REQUIRED_KEYS,
      isOpen: false,
      ...bp.exit,
    }));

    const players: Player[] = PLAYER_BLUEPRINTS.map((bp, idx) => {
      const isBot = idx >= this.humanPlayerCount;
      const facing = bp.cell.doorSide === 'right' ? 0 : Math.PI;
      return {
        id: bp.id,
        explorerClass: bp.explorerClass,
        name: isBot ? bp.botName : bp.humanName,
        shortName: bp.shortName,
        isBot,
        color: bp.color,
        deepColor: bp.deepColor,
        outline: bp.outline,
        x: bp.cell.spawnX,
        y: bp.cell.spawnY,
        vx: 0,
        vy: 0,
        radius: PLAYER_RADIUS,
        facing,
        cellX: bp.cell.spawnX,
        cellY: bp.cell.spawnY,
        hasKey: false,
        keyId: null,
        keysDelivered: 0,
        requiredKeys: REQUIRED_KEYS,
        caughtCount: 0,
        stunTimer: 0,
        actionTimer: 0,
        laserZapCooldown: 0,
        stepPhase: idx * 1.3,
        botPath: [],
        botThinkTimer: idx * 0.06,
      };
    });

    const lasers: LaserBarrier[] = [
      // Phase A & Phase B alternating periodic red-orange laser barriers
      {
        id: 1,
        x1: 1.9,
        y1: 4.05,
        x2: 3.5,
        y2: 4.05,
        horizontal: true,
        phaseOffset: 0,
        period: 6.8,
        onDuration: 3.2,
        active: true,
        warning: false,
      },
      {
        id: 2,
        x1: 1.9,
        y1: 9.95,
        x2: 3.5,
        y2: 9.95,
        horizontal: true,
        phaseOffset: 3.4,
        period: 6.8,
        onDuration: 3.2,
        active: false,
        warning: false,
      },
      {
        id: 3,
        x1: 3.75,
        y1: 2.4,
        x2: 3.75,
        y2: 3.8,
        horizontal: false,
        phaseOffset: 3.4,
        period: 6.8,
        onDuration: 3.2,
        active: false,
        warning: false,
      },
      {
        id: 4,
        x1: 16.25,
        y1: 2.4,
        x2: 16.25,
        y2: 3.8,
        horizontal: false,
        phaseOffset: 0,
        period: 6.8,
        onDuration: 3.2,
        active: true,
        warning: false,
      },
      {
        id: 5,
        x1: 16.25,
        y1: 10.2,
        x2: 16.25,
        y2: 11.6,
        horizontal: false,
        phaseOffset: 3.4,
        period: 6.8,
        onDuration: 3.2,
        active: false,
        warning: false,
      },
      {
        id: 6,
        x1: 6.3,
        y1: 4.05,
        x2: 8.0,
        y2: 4.05,
        horizontal: true,
        phaseOffset: 1.7,
        period: 6.8,
        onDuration: 2.9,
        active: false,
        warning: false,
      },
      {
        id: 7,
        x1: 12.0,
        y1: 9.95,
        x2: 13.7,
        y2: 9.95,
        horizontal: true,
        phaseOffset: 5.1,
        period: 6.8,
        onDuration: 2.9,
        active: false,
        warning: false,
      },
    ];

    const keys: KeyItem[] = [];

    const guards: Guard[] = [
      {
        id: 1,
        kind: 'horned-stalker',
        x: GUARD_1_WAYPOINTS[0].x,
        y: GUARD_1_WAYPOINTS[0].y,
        vx: 0,
        vy: 0,
        radius: GUARD_RADIUS,
        facing: -Math.PI / 2,
        mode: 'PATROL',
        targetPlayerId: null,
        lastSeenPos: null,
        memoryTimer: 0,
        waypoints: GUARD_1_WAYPOINTS,
        waypointIndex: 1,
        navPath: [],
        navTimer: 0,
        patrolSpeed: GUARD_PATROL_SPEED,
        chaseSpeed: GUARD_CHASE_SPEED,
        visionRange: GUARD_VISION_RANGE,
        visionHalfAngle: 0.62,
        coneColor: 'red',
        visionPoly: [],
        stepPhase: 0,
        alertFlash: 0,
        attackTimer: 0,
        roarTimer: 0,
      },
      {
        id: 2,
        kind: 'bramble-brute',
        x: GUARD_2_WAYPOINTS[0].x,
        y: GUARD_2_WAYPOINTS[0].y,
        vx: 0,
        vy: 0,
        radius: GUARD_RADIUS,
        facing: Math.PI / 2,
        mode: 'PATROL',
        targetPlayerId: null,
        lastSeenPos: null,
        memoryTimer: 0,
        waypoints: GUARD_2_WAYPOINTS,
        waypointIndex: 1,
        navPath: [],
        navTimer: 0,
        patrolSpeed: 2.18,
        chaseSpeed: 3.26,
        visionRange: GUARD_VISION_RANGE,
        visionHalfAngle: GUARD_VISION_HALF_ANGLE,
        coneColor: 'red',
        visionPoly: [],
        stepPhase: 1.7,
        alertFlash: 0,
        attackTimer: 0,
        roarTimer: 0,
      },
      {
        id: 3,
        kind: 'spike-crawler',
        x: GUARD_3_WAYPOINTS[0].x,
        y: GUARD_3_WAYPOINTS[0].y,
        vx: 0,
        vy: 0,
        radius: GUARD_RADIUS,
        facing: Math.PI,
        mode: 'PATROL',
        targetPlayerId: null,
        lastSeenPos: null,
        memoryTimer: 0,
        waypoints: GUARD_3_WAYPOINTS,
        waypointIndex: 1,
        navPath: [],
        navTimer: 0,
        patrolSpeed: 2.3,
        chaseSpeed: 3.35,
        visionRange: GUARD_VISION_RANGE,
        visionHalfAngle: 0.64,
        coneColor: 'amber',
        visionPoly: [],
        stepPhase: 3.1,
        alertFlash: 0,
        attackTimer: 0,
        roarTimer: 0,
      },
      {
        id: 4,
        kind: 'glow-horn-beast',
        x: GUARD_4_WAYPOINTS[0].x,
        y: GUARD_4_WAYPOINTS[0].y,
        vx: 0,
        vy: 0,
        radius: GUARD_RADIUS,
        facing: Math.PI,
        mode: 'PATROL',
        targetPlayerId: null,
        lastSeenPos: null,
        memoryTimer: 0,
        waypoints: GUARD_4_WAYPOINTS,
        waypointIndex: 1,
        navPath: [],
        navTimer: 0,
        patrolSpeed: 2.25,
        chaseSpeed: 3.52,
        visionRange: 4.85,
        visionHalfAngle: 0.56,
        coneColor: 'gold',
        visionPoly: [],
        stepPhase: 4.4,
        alertFlash: 0,
        attackTimer: 0,
        roarTimer: 0,
      },
    ];

    const state: GameState = {
      phase: 'COUNTDOWN',
      phaseBeforePause: null,
      mapWidth: MAP_WIDTH,
      mapHeight: MAP_HEIGHT,
      walls: PRISON_WALLS,
      cells,
      exits,
      lasers,
      keys,
      guards,
      players,
      bustedDecals: [],
      particles: [],
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      elapsed: 0,
      winnerId: null,
      rematch,
      standings: [],
    };

    this.state = state;
    this.spawnRandomKeyBatch();
    this.updateLasers();
    this.updateGuardVisionPolygons();
    return state;
  }

  private precomputeStaticNavGrid(): void {
    const pad = 0.28;
    const keyWallClearance = 0.64;

    // Laser segments to keep random key spawns cleanly off laser Emitter lines
    const laserLines: ReadonlyArray<readonly [number, number, number, number]> = [
      [1.9, 4.05, 3.5, 4.05],
      [1.9, 9.95, 3.5, 9.95],
      [3.75, 2.4, 3.75, 3.8],
      [16.25, 2.4, 16.25, 3.8],
      [16.25, 10.2, 16.25, 11.6],
      [6.3, 4.05, 8.0, 4.05],
      [12.0, 9.95, 13.7, 9.95],
    ];

    this.validKeySpots.length = 0;

    for (let r = 0; r < NAV_ROWS; r += 1) {
      const wy = (r + 0.5) * NAV_STEP;
      for (let c = 0; c < NAV_COLS; c += 1) {
        const wx = (c + 0.5) * NAV_STEP;
        const idx = r * NAV_COLS + c;

        let blocked =
          wx < MIN_BOUND_X + pad ||
          wx > MAX_BOUND_X - pad ||
          wy < MIN_BOUND_Y + pad ||
          wy > MAX_BOUND_Y - pad;

        let nearWallForKey =
          wx < MIN_BOUND_X + keyWallClearance ||
          wx > MAX_BOUND_X - keyWallClearance ||
          wy < MIN_BOUND_Y + keyWallClearance ||
          wy > MAX_BOUND_Y - keyWallClearance;

        for (const w of PRISON_WALLS) {
          const nx = clamp(wx, w.x, w.x + w.w);
          const ny = clamp(wy, w.y, w.y + w.h);
          const dSq = (wx - nx) * (wx - nx) + (wy - ny) * (wy - ny);
          if (dSq < pad * pad) {
            blocked = true;
          }
          if (dSq < keyWallClearance * keyWallClearance) {
            nearWallForKey = true;
          }
        }
        this.navWallBlocked[idx] = blocked ? 1 : 0;

        let inCell = false;
        let nearCellOrExit = false;
        for (const bp of PLAYER_BLUEPRINTS) {
          const cell = bp.cell;
          if (
            wx >= cell.x - 0.15 &&
            wx <= cell.x + cell.w + 0.15 &&
            wy >= cell.y - 0.1 &&
            wy <= cell.y + cell.h + 0.1
          ) {
            inCell = true;
          }
          if (Math.hypot(wx - cell.spawnX, wy - cell.spawnY) < 2.3) {
            nearCellOrExit = true;
          }
          const ex = bp.exit;
          const exCx = ex.x + ex.w * 0.5;
          const exCy = ex.y + ex.h * 0.5;
          // Keep random key spawns well away from all 4 exit gates and exit lobbies
          if (Math.hypot(wx - exCx, wy - exCy) < 4.15) {
            nearCellOrExit = true;
          }
          const inExitLobbyX = wx >= ex.x - 1.15 && wx <= ex.x + ex.w + 1.15;
          const inExitLobbyY =
            ex.side === 'top' ? wy < 3.85 : wy > MAP_HEIGHT - 3.85;
          if (inExitLobbyX && inExitLobbyY) {
            nearCellOrExit = true;
          }
        }
        this.navCellInterior[idx] = inCell ? 1 : 0;

        if (!blocked && !nearWallForKey && !inCell && !nearCellOrExit) {
          let nearLaser = false;
          for (const [lx1, ly1, lx2, ly2] of laserLines) {
            if (closestPointOnSegment(wx, wy, lx1, ly1, lx2, ly2).distSq < 0.72 * 0.72) {
              nearLaser = true;
              break;
            }
          }
          if (!nearLaser) {
            this.validKeySpots.push({ x: wx, y: wy });
          }
        }
      }
    }
  }

  private isInsideAnyCell(x: number, y: number): boolean {
    for (const cell of this.state.cells) {
      if (x >= cell.x && x <= cell.x + cell.w && y >= cell.y && y <= cell.y + cell.h) {
        return true;
      }
    }
    return false;
  }

  private updateLasers(): void {
    const t = this.state.elapsed;
    for (const laser of this.state.lasers) {
      const cycle = (t + laser.phaseOffset) % laser.period;
      const wasActive = laser.active;
      laser.active = cycle < laser.onDuration;
      laser.warning = !laser.active && cycle >= laser.period - 0.75;

      // If laser just turned ON while a prisoner is touching the beam, eliminate them immediately.
      if (!wasActive && laser.active) {
        for (const player of this.state.players) {
          if (player.stunTimer > 0 || this.isInsideAnyCell(player.x, player.y)) continue;
          this.checkLaserLethalHit(player, laser);
        }
      }
    }
  }

  private updatePlayers(dt: number, input: GameInput): void {
    for (const player of this.state.players) {
      player.laserZapCooldown = Math.max(0, player.laserZapCooldown - dt);
      player.actionTimer = Math.max(0, player.actionTimer - dt);

      if (player.stunTimer > 0) {
        player.stunTimer = Math.max(0, player.stunTimer - dt);
        player.vx = 0;
        player.vy = 0;
        continue;
      }

      const desiredMove = player.isBot
        ? this.computeBotMove(player, dt)
        : input.moves[player.id] ?? { x: 0, y: 0 };

      const mag = Math.hypot(desiredMove.x, desiredMove.y);
      const clampedMag = Math.min(1, mag);
      const dirX = mag > 1e-4 ? desiredMove.x / mag : 0;
      const dirY = mag > 1e-4 ? desiredMove.y / mag : 0;

      const maxSpeed = PLAYER_SPEED * (player.isBot ? BOT_SPEED_FACTOR : 1);
      const targetVx = dirX * clampedMag * maxSpeed;
      const targetVy = dirY * clampedMag * maxSpeed;
      const blend = 1 - Math.exp(-PLAYER_ACCEL * dt);

      player.vx += (targetVx - player.vx) * blend;
      player.vy += (targetVy - player.vy) * blend;

      player.x += player.vx * dt;
      player.y += player.vy * dt;

      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 0.2) {
        const moveAngle = Math.atan2(player.vy, player.vx);
        player.facing = angleLerp(player.facing, moveAngle, clamp(dt * 14, 0, 1));
        player.stepPhase = (player.stepPhase + speed * dt * 4.2) % TAU;
      }

      const ownGate = this.getOpenGateForPlayer(player);
      this.resolveCircleWorldAndWalls(player, ownGate);
      for (const laser of this.state.lasers) {
        if (laser.active && this.checkLaserLethalHit(player, laser)) {
          break;
        }
      }
    }
  }

  private getOpenGateForPlayer(player: Player): ExitGate | null {
    const gate = this.state.exits.find((e) => e.ownerId === player.id);
    return gate && gate.isOpen ? gate : null;
  }

  private resolvePlayerToPlayerCollisions(): void {
    const { players } = this.state;
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i];
        const b = players[j];
        if (a.stunTimer > 0 || b.stunTimer > 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;
        if (dist > 1e-5 && dist < minDist) {
          const overlap = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
          this.resolveCircleWorldAndWalls(a, this.getOpenGateForPlayer(a));
          this.resolveCircleWorldAndWalls(b, this.getOpenGateForPlayer(b));
        }
      }
    }
  }

  private resolveCircleWorldAndWalls(
    entity: { x: number; y: number; radius: number },
    openGate: ExitGate | null = null,
  ): void {
    const r = entity.radius;
    entity.x = clamp(entity.x, MIN_BOUND_X + r, MAX_BOUND_X - r);

    const clampPerimeterY = (): void => {
      if (!openGate) {
        entity.y = clamp(entity.y, MIN_BOUND_Y + r, MAX_BOUND_Y - r);
        return;
      }

      const jambLeft = openGate.x + openGate.w * 0.16;
      const jambRight = openGate.x + openGate.w * 0.84;
      const doorMinX = jambLeft + r;
      const doorMaxX = jambRight - r;

      if (openGate.side === 'top') {
        entity.y = Math.min(entity.y, MAX_BOUND_Y - r);
        if (entity.x >= doorMinX && entity.x <= doorMaxX) {
          entity.y = Math.max(entity.y, -0.25);
        } else if (entity.x > jambLeft - r && entity.x < jambRight + r) {
          // Smoothly funnel circular player body around the rounded left/right gate jamb posts
          const postX = entity.x < (jambLeft + jambRight) * 0.5 ? jambLeft : jambRight;
          const postY = MIN_BOUND_Y;
          const dx = entity.x - postX;
          const dy = entity.y - postY;
          const dSq = dx * dx + dy * dy;
          if (entity.y < postY) {
            entity.x = clamp(entity.x, doorMinX, doorMaxX);
          } else if (dSq < r * r && dSq > 1e-8) {
            const d = Math.sqrt(dSq);
            entity.x = postX + (dx / d) * r;
            entity.y = postY + (dy / d) * r;
          }
        } else {
          entity.y = Math.max(entity.y, MIN_BOUND_Y + r);
        }
      } else {
        entity.y = Math.max(entity.y, MIN_BOUND_Y + r);
        if (entity.x >= doorMinX && entity.x <= doorMaxX) {
          entity.y = Math.min(entity.y, MAP_HEIGHT + 0.25);
        } else if (entity.x > jambLeft - r && entity.x < jambRight + r) {
          const postX = entity.x < (jambLeft + jambRight) * 0.5 ? jambLeft : jambRight;
          const postY = MAX_BOUND_Y;
          const dx = entity.x - postX;
          const dy = entity.y - postY;
          const dSq = dx * dx + dy * dy;
          if (entity.y > postY) {
            entity.x = clamp(entity.x, doorMinX, doorMaxX);
          } else if (dSq < r * r && dSq > 1e-8) {
            const d = Math.sqrt(dSq);
            entity.x = postX + (dx / d) * r;
            entity.y = postY + (dy / d) * r;
          }
        } else {
          entity.y = Math.min(entity.y, MAX_BOUND_Y - r);
        }
      }
    };

    clampPerimeterY();

    for (let pass = 0; pass < 2; pass += 1) {
      for (const w of this.state.walls) {
        const closestX = clamp(entity.x, w.x, w.x + w.w);
        const closestY = clamp(entity.y, w.y, w.y + w.h);
        const dx = entity.x - closestX;
        const dy = entity.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < r * r) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = r - dist;
            entity.x += (dx / dist) * push;
            entity.y += (dy / dist) * push;
          } else {
            // Center fell inside AABB; push out along shallowest axis
            const leftPen = entity.x - w.x;
            const rightPen = w.x + w.w - entity.x;
            const topPen = entity.y - w.y;
            const botPen = w.y + w.h - entity.y;
            const minPen = Math.min(leftPen, rightPen, topPen, botPen);
            if (minPen === leftPen) entity.x = w.x - r;
            else if (minPen === rightPen) entity.x = w.x + w.w + r;
            else if (minPen === topPen) entity.y = w.y - r;
            else entity.y = w.y + w.h + r;
          }
        }
      }
    }

    entity.x = clamp(entity.x, MIN_BOUND_X + r, MAX_BOUND_X - r);
    clampPerimeterY();
  }

  private checkLaserLethalHit(player: Player, laser: LaserBarrier): boolean {
    const beamThickness = 0.08;
    const hitDist = player.radius * 0.88 + beamThickness;
    const proj = closestPointOnSegment(
      player.x,
      player.y,
      laser.x1,
      laser.y1,
      laser.x2,
      laser.y2,
    );

    if (proj.distSq >= hitDist * hitDist) return false;

    this.killPrisonerByLaser(player, proj.x, proj.y);
    return true;
  }

  private killPrisonerByLaser(player: Player, beamX: number, beamY: number): void {
    const deathX = player.x;
    const deathY = player.y;

    this.state.bustedDecals.push({
      id: this.nextDecalId,
      x: deathX,
      y: deathY,
      facing: player.facing,
      life: 1.05,
      maxLife: 1.05,
    });
    this.nextDecalId += 1;

    this.spawnSparks(beamX, beamY, '#FB923C', 16);
    this.spawnSparks(deathX, deathY, '#EF4444', 12);
    this.spawnSparks(deathX, deathY, player.color, 10);
    this.spawnParticle('ring', deathX, deathY, 0, 0, 0.45, 0.36, '#F97316');

    // Carried key completely disappears when the prisoner dies on a laser
    if (player.hasKey && player.keyId !== null) {
      const keyIdx = this.state.keys.findIndex((k) => k.id === player.keyId);
      if (keyIdx !== -1) {
        const vanished = this.state.keys[keyIdx];
        this.spawnSparks(vanished.x, vanished.y, '#FDE047', 10);
        this.state.keys.splice(keyIdx, 1);
      }
      player.hasKey = false;
      player.keyId = null;
      this.lastCapturePos = { x: deathX, y: deathY };
      this.keySpawnTimer = Math.max(
        this.keySpawnTimer,
        KEY_RESPAWN_MIN_DELAY + Math.random() * (KEY_RESPAWN_MAX_DELAY - KEY_RESPAWN_MIN_DELAY),
      );
      this.pendingEvents.push({ type: 'key-drop', playerId: player.id });
    }

    // Respawn prisoner back inside their starting cell
    player.x = player.cellX;
    player.y = player.cellY;
    player.vx = 0;
    player.vy = 0;
    player.caughtCount += 1;
    player.stunTimer = 0.78;
    player.botPath = [];

    for (const guard of this.state.guards) {
      if (guard.targetPlayerId === player.id) {
        guard.targetPlayerId = null;
        guard.lastSeenPos = null;
        guard.memoryTimer = 0.25;
      }
    }

    this.spawnParticle('ring', player.cellX, player.cellY, 0, 0, 0.5, 0.25, player.outline);
    this.pendingEvents.push({ type: 'laser-zap', playerId: player.id });
  }

  private updateGuards(dt: number): void {
    for (const guard of this.state.guards) {
      guard.alertFlash = Math.max(0, guard.alertFlash - dt);
      guard.attackTimer = Math.max(0, guard.attackTimer - dt);
      guard.roarTimer = Math.max(0, guard.roarTimer - dt);

      // 1. Check vision cone for any visible prisoner outside safe spawn cells
      const spotted = this.findClosestVisiblePrisoner(guard);

      if (spotted) {
        if (guard.mode !== 'CHASE') {
          guard.mode = 'CHASE';
          guard.alertFlash = 0.72;
          this.spawnParticle('alert', guard.x, guard.y - 0.5, 0, -0.6, 0.55, 0.25, '#EF4444');

          if (guard.kind === 'bramble-brute') {
            // Bramble Brute Roaring state: shockwave ring, brief micro-stagger & alerts nearby wardens
            guard.roarTimer = 0.68;
            this.spawnParticle('ring', guard.x, guard.y, 0, 0, 0.55, 0.45, '#84CC16');
            this.pendingEvents.push({ type: 'warden-roar', guardId: guard.id });
            for (const p of this.state.players) {
              if (p.stunTimer <= 0 && !this.isInsideAnyCell(p.x, p.y)) {
                if (Math.hypot(p.x - guard.x, p.y - guard.y) < 2.25) {
                  p.stunTimer = 0.24;
                }
              }
            }
            for (const ally of this.state.guards) {
              if (
                ally.id !== guard.id &&
                ally.mode === 'PATROL' &&
                Math.hypot(ally.x - guard.x, ally.y - guard.y) < 6.8
              ) {
                ally.mode = 'CHASE';
                ally.alertFlash = 0.5;
                ally.targetPlayerId = spotted.id;
                ally.lastSeenPos = { x: spotted.x, y: spotted.y };
                ally.memoryTimer = GUARD_MEMORY_SECONDS * 0.85;
              }
            }
          } else {
            this.pendingEvents.push({ type: 'guard-alert', guardId: guard.id });
          }
        }
        guard.targetPlayerId = spotted.id;
        guard.lastSeenPos = { x: spotted.x, y: spotted.y };
        guard.memoryTimer = GUARD_MEMORY_SECONDS;
      } else if (guard.mode === 'CHASE') {
        guard.memoryTimer = Math.max(0, guard.memoryTimer - dt);
        if (guard.memoryTimer <= 0) {
          guard.mode = 'PATROL';
          guard.targetPlayerId = null;
          guard.lastSeenPos = null;
          guard.navPath = [];
          guard.waypointIndex = this.findNearestWaypointIndex(guard);
        }
      }

      // 2. Determine steering target
      let moveTarget: Vec2 | null = null;
      const speed = guard.mode === 'CHASE' ? guard.chaseSpeed : guard.patrolSpeed;

      if (guard.mode === 'CHASE' && guard.lastSeenPos) {
        if (spotted) {
          moveTarget = { x: spotted.x, y: spotted.y };
          guard.navPath = [];
        } else {
          const distToLast = Math.hypot(
            guard.lastSeenPos.x - guard.x,
            guard.lastSeenPos.y - guard.y,
          );
          if (distToLast < 0.35) {
            // Reached last seen corner; sweep look briefly until memoryTimer expires
            guard.facing += Math.sin(this.state.elapsed * 7 + guard.id) * dt * 2.6;
          } else {
            guard.navTimer -= dt;
            if (guard.navTimer <= 0 || guard.navPath.length === 0) {
              guard.navTimer = 0.22;
              guard.navPath = this.findGridPath(
                guard.x,
                guard.y,
                guard.lastSeenPos.x,
                guard.lastSeenPos.y,
                true,
              );
            }
            moveTarget = this.consumeNextPathWaypoint(guard.x, guard.y, guard.navPath) ?? guard.lastSeenPos;
          }
        }
      } else {
        const wp = guard.waypoints[guard.waypointIndex];
        const distToWp = Math.hypot(wp.x - guard.x, wp.y - guard.y);
        if (distToWp < 0.32) {
          guard.waypointIndex = (guard.waypointIndex + 1) % guard.waypoints.length;
          guard.navPath = [];
        }
        const activeWp = guard.waypoints[guard.waypointIndex];
        if (hasLineOfSight(guard.x, guard.y, activeWp.x, activeWp.y, this.state.walls)) {
          moveTarget = activeWp;
          guard.navPath = [];
        } else {
          guard.navTimer -= dt;
          if (guard.navTimer <= 0 || guard.navPath.length === 0) {
            guard.navTimer = 0.28;
            guard.navPath = this.findGridPath(guard.x, guard.y, activeWp.x, activeWp.y, true);
          }
          moveTarget = this.consumeNextPathWaypoint(guard.x, guard.y, guard.navPath) ?? activeWp;
        }
      }

      if (moveTarget) {
        const dx = moveTarget.x - guard.x;
        const dy = moveTarget.y - guard.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.04) {
          const ux = dx / dist;
          const uy = dy / dist;
          guard.vx = ux * speed;
          guard.vy = uy * speed;
          guard.x += guard.vx * dt;
          guard.y += guard.vy * dt;
          const desiredFacing = Math.atan2(uy, ux);
          const turnRate = guard.mode === 'CHASE' ? 11.5 : 7.5;
          guard.facing = angleLerp(guard.facing, desiredFacing, clamp(dt * turnRate, 0, 1));
          guard.stepPhase = (guard.stepPhase + speed * dt * 4.0) % TAU;
        } else {
          guard.vx = 0;
          guard.vy = 0;
        }
      } else {
        guard.vx = 0;
        guard.vy = 0;
      }

      this.resolveCircleWorldAndWalls(guard);
      this.preventGuardEnteringCells(guard);

      // 3. Check prisoner capture collisions
      for (const player of this.state.players) {
        if (player.stunTimer > 0 || this.isInsideAnyCell(player.x, player.y)) continue;
        const dist = Math.hypot(player.x - guard.x, player.y - guard.y);
        if (dist < guard.radius + player.radius * 0.92) {
          this.capturePrisoner(guard, player);
        }
      }
    }

    // Separate guards slightly if any two patrol paths cross
    for (let i = 0; i < this.state.guards.length; i += 1) {
      for (let j = i + 1; j < this.state.guards.length; j += 1) {
        const g1 = this.state.guards[i];
        const g2 = this.state.guards[j];
        const dx = g2.x - g1.x;
        const dy = g2.y - g1.y;
        const dist = Math.hypot(dx, dy);
        const minDist = g1.radius + g2.radius;
        if (dist > 1e-5 && dist < minDist) {
          const push = (minDist - dist) * 0.5;
          g1.x -= (dx / dist) * push;
          g1.y -= (dy / dist) * push;
          g2.x += (dx / dist) * push;
          g2.y += (dy / dist) * push;
          this.resolveCircleWorldAndWalls(g1);
          this.resolveCircleWorldAndWalls(g2);
        }
      }
    }

    this.updateGuardVisionPolygons();
  }

  private preventGuardEnteringCells(guard: Guard): void {
    const r = guard.radius;
    for (const cell of this.state.cells) {
      const closestX = clamp(guard.x, cell.x, cell.x + cell.w);
      const closestY = clamp(guard.y, cell.y, cell.y + cell.h);
      const dx = guard.x - closestX;
      const dy = guard.y - closestY;
      const distSq = dx * dx + dy * dy;
      if (distSq < r * r) {
        if (cell.doorSide === 'right') {
          guard.x = Math.max(guard.x, cell.x + cell.w + r);
        } else {
          guard.x = Math.min(guard.x, cell.x - r);
        }
      }
    }
  }

  private findNearestWaypointIndex(guard: Guard): number {
    let bestIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < guard.waypoints.length; i += 1) {
      const wp = guard.waypoints[i];
      const d = Math.hypot(wp.x - guard.x, wp.y - guard.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private findClosestVisiblePrisoner(guard: Guard): Player | null {
    let best: Player | null = null;
    let bestDist = Number.POSITIVE_INFINITY;

    for (const player of this.state.players) {
      if (player.stunTimer > 0 || this.isInsideAnyCell(player.x, player.y)) continue;
      const dx = player.x - guard.x;
      const dy = player.y - guard.y;
      const dist = Math.hypot(dx, dy);
      if (dist > guard.visionRange) continue;

      const angleToPlayer = Math.atan2(dy, dx);
      const diff = Math.abs(angleDiff(guard.facing, angleToPlayer));
      const inCone = diff <= guard.visionHalfAngle || (dist <= 0.95 && diff <= 1.15);
      if (!inCone) continue;

      if (!hasLineOfSight(guard.x, guard.y, player.x, player.y, this.state.walls)) continue;

      if (dist < bestDist) {
        bestDist = dist;
        best = player;
      }
    }

    return best;
  }

  private updateGuardVisionPolygons(): void {
    for (const guard of this.state.guards) {
      const poly: Vec2[] = [{ x: guard.x, y: guard.y }];
      const startAngle = guard.facing - guard.visionHalfAngle;
      const step = (guard.visionHalfAngle * 2) / (VISION_RAY_COUNT - 1);

      for (let i = 0; i < VISION_RAY_COUNT; i += 1) {
        const angle = startAngle + step * i;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const hitDist = raycastWalls(
          guard.x,
          guard.y,
          dx,
          dy,
          guard.visionRange,
          this.state.walls,
        );
        poly.push({
          x: guard.x + dx * hitDist,
          y: guard.y + dy * hitDist,
        });
      }

      guard.visionPoly = poly;
    }
  }

  private capturePrisoner(guard: Guard, player: Player): void {
    const captureX = player.x;
    const captureY = player.y;
    guard.attackTimer = 0.45;
    guard.facing = Math.atan2(captureY - guard.y, captureX - guard.x);

    this.state.bustedDecals.push({
      id: this.nextDecalId,
      x: captureX,
      y: captureY,
      facing: player.facing,
      life: 1.05,
      maxLife: 1.05,
    });
    this.nextDecalId += 1;

    this.spawnSparks(captureX, captureY, '#38BDF8', 14);
    this.spawnSparks(captureX, captureY, player.color, 10);
    this.spawnParticle('ring', captureX, captureY, 0, 0, 0.45, 0.35, '#FACC15');

    // Carried key completely disappears on death — never drops at the capture spot!
    if (player.hasKey && player.keyId !== null) {
      const keyIdx = this.state.keys.findIndex((k) => k.id === player.keyId);
      if (keyIdx !== -1) {
        const vanished = this.state.keys[keyIdx];
        this.spawnSparks(vanished.x, vanished.y, '#FDE047', 10);
        this.state.keys.splice(keyIdx, 1);
      }
      player.hasKey = false;
      player.keyId = null;
      this.lastCapturePos = { x: captureX, y: captureY };
      this.keySpawnTimer = Math.max(
        this.keySpawnTimer,
        KEY_RESPAWN_MIN_DELAY + Math.random() * (KEY_RESPAWN_MAX_DELAY - KEY_RESPAWN_MIN_DELAY),
      );
      this.pendingEvents.push({ type: 'key-drop', playerId: player.id });
    }

    // Respawn prisoner back inside their starting cell
    player.x = player.cellX;
    player.y = player.cellY;
    player.vx = 0;
    player.vy = 0;
    player.caughtCount += 1;
    player.stunTimer = 0.78;
    player.botPath = [];

    if (guard.targetPlayerId === player.id) {
      guard.targetPlayerId = null;
      guard.lastSeenPos = null;
      guard.memoryTimer = 0.25;
    }

    this.spawnParticle('ring', player.cellX, player.cellY, 0, 0, 0.5, 0.25, player.outline);
    this.pendingEvents.push({ type: 'caught', playerId: player.id });
  }

  private updateKeys(dt: number): void {
    // Periodic random spawner: spawns 1..2 keys at random spots whenever active keys < MAX_ACTIVE_KEYS (2)
    if (this.state.keys.length < MAX_ACTIVE_KEYS) {
      this.keySpawnTimer -= dt;
      if (this.keySpawnTimer <= 0) {
        this.spawnRandomKeyBatch();
        this.keySpawnTimer =
          KEY_RESPAWN_MIN_DELAY + Math.random() * (KEY_RESPAWN_MAX_DELAY - KEY_RESPAWN_MIN_DELAY);
      }
    }

    for (const key of this.state.keys) {
      key.spawnAge += dt;
      key.bobPhase = (key.bobPhase + dt * 3.2) % TAU;

      if (key.carrierId !== null) {
        const carrier = this.state.players.find((p) => p.id === key.carrierId);
        if (!carrier) {
          key.carrierId = null;
          continue;
        }
        const trailX = carrier.x - Math.cos(carrier.facing) * 0.48;
        const trailY = carrier.y - Math.sin(carrier.facing) * 0.48;
        const follow = 1 - Math.exp(-16 * dt);
        key.x += (trailX - key.x) * follow;
        key.y += (trailY - key.y) * follow;
        continue;
      }

      if (key.spawnAge < 0.22) continue;

      // Free key on ground: attach to first touching prisoner who still needs a key
      for (const player of this.state.players) {
        if (
          player.hasKey ||
          player.stunTimer > 0 ||
          player.keysDelivered >= player.requiredKeys
        ) {
          continue;
        }
        const dist = Math.hypot(player.x - key.x, player.y - key.y);
        if (dist <= KEY_PICKUP_RADIUS) {
          key.carrierId = player.id;
          player.hasKey = true;
          player.keyId = key.id;
          player.actionTimer = 0.55;
          player.botPath = [];
          this.spawnKeySparkles(key.x, key.y);
          this.pendingEvents.push({ type: 'key-pickup', playerId: player.id });
          break;
        }
      }
    }
  }

  /**
   * Spawns a random batch of 1..2 keys (never exceeding MAX_ACTIVE_KEYS = 2 total active keys)
   * at uniformly randomized walkable corridor/alcove coordinates far from recent capture spots.
   */
  private spawnRandomKeyBatch(): void {
    const slotsAvailable = MAX_ACTIVE_KEYS - this.state.keys.length;
    if (slotsAvailable <= 0 || this.validKeySpots.length === 0) return;

    // Spawn 1 or 2 keys at once (max 2 per spawn wave, capped by slotsAvailable)
    const countToSpawn =
      this.state.elapsed === 0
        ? Math.min(MAX_ACTIVE_KEYS, slotsAvailable)
        : Math.min(slotsAvailable, 1 + Math.floor(Math.random() * 2));

    for (let n = 0; n < countToSpawn; n += 1) {
      const spot = this.pickRandomWalkableKeySpot();
      const newKey: KeyItem = {
        id: this.nextKeyId,
        x: spot.x,
        y: spot.y,
        carrierId: null,
        spawnAge: 0,
        bobPhase: Math.random() * TAU,
      };
      this.nextKeyId += 1;
      this.state.keys.push(newKey);

      if (this.state.elapsed > 0) {
        this.spawnParticle('ring', spot.x, spot.y, 0, 0, 0.45, 0.22, '#FACC15');
      }
    }
  }

  private pickRandomWalkableKeySpot(): Vec2 {
    const candidates: Vec2[] = [];

    for (const spot of this.validKeySpots) {
      // Never spawn near the spot where a player just died!
      if (
        this.lastCapturePos &&
        Math.hypot(spot.x - this.lastCapturePos.x, spot.y - this.lastCapturePos.y) < 5.0
      ) {
        continue;
      }

      // Keep well separated from any other active key
      let tooCloseToKey = false;
      for (const other of this.state.keys) {
        if (Math.hypot(other.x - spot.x, other.y - spot.y) < 4.5) {
          tooCloseToKey = true;
          break;
        }
      }
      if (tooCloseToKey) continue;

      // Keep fair distance from players so a key doesn't spawn directly under someone's feet
      let tooCloseToPlayer = false;
      for (const p of this.state.players) {
        if (Math.hypot(p.x - spot.x, p.y - spot.y) < 2.4) {
          tooCloseToPlayer = true;
          break;
        }
      }
      if (tooCloseToPlayer) continue;

      candidates.push(spot);
    }

    const pool = candidates.length > 0 ? candidates : this.validKeySpots;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private checkExitVictory(): void {
    const winners: Player[] = [];

    for (const player of this.state.players) {
      if (player.stunTimer > 0) continue;
      const gate = this.state.exits.find((e) => e.ownerId === player.id);
      if (!gate) continue;

      // Stage 1: Insert carried key into lock slot (1/2 -> 2/2 opens the gate bars, does NOT auto-win!)
      if (player.hasKey && !gate.isOpen) {
        const nearX = clamp(player.x, gate.x, gate.x + gate.w);
        const nearY = clamp(player.y, gate.y, gate.y + gate.h);
        const distSq = (player.x - nearX) ** 2 + (player.y - nearY) ** 2;
        if (distSq <= (player.radius + 0.18) ** 2) {
          if (player.keyId !== null) {
            const usedIdx = this.state.keys.findIndex((k) => k.id === player.keyId);
            if (usedIdx !== -1) {
              this.state.keys.splice(usedIdx, 1);
            }
          }
          this.keySpawnTimer = Math.max(this.keySpawnTimer, KEY_RESPAWN_MIN_DELAY);
          player.hasKey = false;
          player.keyId = null;
          player.actionTimer = 0.6;
          player.botPath = [];
          player.keysDelivered = Math.min(player.requiredKeys, player.keysDelivered + 1);
          gate.keysInserted = player.keysDelivered;

          const slotSide = player.keysDelivered === 1 ? -1 : 1;
          const pedestalX = gate.x + gate.w * 0.5 + slotSide * 1.48;
          const pedestalY = gate.side === 'top' ? 1.5 : 12.5;
          this.spawnKeySparkles(pedestalX, pedestalY);
          this.spawnParticle('ring', pedestalX, pedestalY, 0, 0, 0.55, 0.28, player.color);

          if (player.keysDelivered >= player.requiredKeys) {
            gate.isOpen = true;
            const gateCx = gate.x + gate.w * 0.5;
            const gateCy = gate.side === 'top' ? 0.52 : MAP_HEIGHT - 0.52;
            this.spawnParticle('ring', gateCx, gateCy, 0, 0, 0.65, 0.42, '#FFFFFF');
            this.spawnKeySparkles(gateCx, gateCy);
            this.pendingEvents.push({ type: 'gate-open', playerId: player.id });
          } else {
            this.pendingEvents.push({
              type: 'key-unlock',
              playerId: player.id,
              keysDelivered: player.keysDelivered,
            });
          }
        }
      }

      // Stage 2: Once gate is open, player only wins after steering character OUT past the gate!
      if (gate.isOpen && player.x >= gate.x && player.x <= gate.x + gate.w) {
        const escapedOut =
          gate.side === 'top' ? player.y <= 0.1 : player.y >= MAP_HEIGHT - 0.1;
        if (escapedOut) {
          winners.push(player);
        }
      }
    }

    if (winners.length === 0) return;

    // Simultaneous walk-out escape on the exact same tick -> instant RematchBanner round!
    if (winners.length > 1) {
      const names = winners.map((w) => w.name);
      this.restart(names);
      this.pendingEvents.push({ type: 'rematch', names });
      return;
    }

    const winner = winners[0];
    this.state.phase = 'FINISHED';
    this.state.winnerId = winner.id;
    this.state.standings = this.buildStandings(winner.id);
    this.spawnVictoryConfetti(
      winner.x,
      clamp(winner.y, 0.7, MAP_HEIGHT - 0.7),
    );
    this.pendingEvents.push({ type: 'finish', winnerId: winner.id });
  }

  private buildStandings(winnerId: PlayerId): PrisonEscapeStanding[] {
    return [...this.state.players]
      .sort((a, b) => {
        if (a.id === winnerId) return -1;
        if (b.id === winnerId) return 1;
        if (a.keysDelivered !== b.keysDelivered) return b.keysDelivered - a.keysDelivered;
        if (a.hasKey !== b.hasKey) return a.hasKey ? -1 : 1;
        return a.caughtCount - b.caughtCount;
      })
      .map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        isBot: p.isBot,
        color: p.color,
        outline: p.outline,
        hasKey: p.hasKey,
        keysDelivered: p.keysDelivered,
        requiredKeys: p.requiredKeys,
        caughtCount: p.caughtCount,
        isWinner: p.id === winnerId,
      }));
  }

  /** Smart stealth & maze-navigation AI for bot prisoners. */
  private computeBotMove(bot: Player, dt: number): Vec2 {
    bot.botThinkTimer -= dt;

    // If this bot's exit gate is already open (2/2 keys) and the bot is right in front of it, walk straight OUT!
    const ownGate = this.getOpenGateForPlayer(bot);
    if (ownGate) {
      const gateCx = ownGate.x + ownGate.w * 0.5;
      if (
        Math.abs(bot.x - gateCx) < 1.35 &&
        (ownGate.side === 'top' ? bot.y < 2.3 : bot.y > MAP_HEIGHT - 2.3)
      ) {
        const outY = ownGate.side === 'top' ? -0.35 : MAP_HEIGHT + 0.35;
        const dx = gateCx - bot.x;
        const dy = outY - bot.y;
        const d = Math.hypot(dx, dy) || 1;
        return { x: dx / d, y: dy / d };
      }
    }

    // Immediate danger check: is a guard very close with unobstructed line-of-sight?
    let urgentThreat: Guard | null = null;
    let closestThreatDist = Number.POSITIVE_INFINITY;
    for (const guard of this.state.guards) {
      const dist = Math.hypot(bot.x - guard.x, bot.y - guard.y);
      const chasingMe = guard.mode === 'CHASE' && guard.targetPlayerId === bot.id;
      if (
        (chasingMe && dist < 4.6) ||
        (dist < 2.5 && hasLineOfSight(guard.x, guard.y, bot.x, bot.y, this.state.walls))
      ) {
        if (dist < closestThreatDist) {
          closestThreatDist = dist;
          urgentThreat = guard;
        }
      }
    }

    if (bot.botThinkTimer <= 0 || bot.botPath.length === 0) {
      bot.botThinkTimer = urgentThreat ? 0.14 : 0.22;
      const goal = this.selectBotGoal(bot, urgentThreat);
      bot.botPath = this.findGridPath(bot.x, bot.y, goal.x, goal.y, false);
    }

    const nextPt = this.consumeNextPathWaypoint(bot.x, bot.y, bot.botPath);
    if (!nextPt) return { x: 0, y: 0 };

    const dx = nextPt.x - bot.x;
    const dy = nextPt.y - bot.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.05) return { x: 0, y: 0 };
    const stepX = bot.x + (dx / dist) * 0.42;
    const stepY = bot.y + (dy / dist) * 0.42;

    // Wait safely before a blinking warning or active lethal laser if the next step approaches it
    for (const laser of this.state.lasers) {
      if (!laser.active && !laser.warning) continue;
      const projNext = closestPointOnSegment(
        nextPt.x,
        nextPt.y,
        laser.x1,
        laser.y1,
        laser.x2,
        laser.y2,
      );
      const projStep = closestPointOnSegment(
        stepX,
        stepY,
        laser.x1,
        laser.y1,
        laser.x2,
        laser.y2,
      );
      const projNow = closestPointOnSegment(
        bot.x,
        bot.y,
        laser.x1,
        laser.y1,
        laser.x2,
        laser.y2,
      );
      const safeDistSq = 0.66 * 0.66;
      if (
        (projStep.distSq < safeDistSq || projNext.distSq < 0.56 * 0.56) &&
        projStep.distSq < projNow.distSq
      ) {
        bot.botThinkTimer = 0.1;
        return { x: 0, y: 0 };
      }
    }

    return { x: dx / dist, y: dy / dist };
  }

  private selectBotGoal(bot: Player, threat: Guard | null): Vec2 {
    const exit = this.state.exits.find((e) => e.ownerId === bot.id);
    const exitCenter: Vec2 = exit
      ? { x: exit.x + exit.w * 0.5, y: exit.side === 'top' ? 0.95 : MAP_HEIGHT - 0.95 }
      : { x: bot.cellX, y: bot.cellY };
    const headingToExit = bot.hasKey || (exit?.isOpen ?? false);

    // If holding a key (or gate already open) and close to own exit, sprint straight for the exit!
    if (headingToExit && Math.hypot(exitCenter.x - bot.x, exitCenter.y - bot.y) < 3.4) {
      return exitCenter;
    }

    // If actively hunted by a close guard, pick an evasion node that breaks line-of-sight
    if (threat && !this.isInsideAnyCell(bot.x, bot.y)) {
      let bestSpot: Vec2 | null = null;
      let bestScore = Number.NEGATIVE_INFINITY;
      const candidates: Vec2[] = [
        ...BOT_LOITER_NODES,
        { x: bot.cellX, y: bot.cellY },
        ...(headingToExit ? [exitCenter] : []),
      ];
      for (const cand of candidates) {
        const dThreat = Math.hypot(cand.x - threat.x, cand.y - threat.y);
        const hidden = !hasLineOfSight(threat.x, threat.y, cand.x, cand.y, this.state.walls);
        const dSelf = Math.hypot(cand.x - bot.x, cand.y - bot.y);
        const score = dThreat * 2.2 + (hidden ? 6.0 : 0) - dSelf * 0.55;
        if (score > bestScore) {
          bestScore = score;
          bestSpot = cand;
        }
      }
      if (bestSpot) return bestSpot;
    }

    if (headingToExit) {
      return exitCenter;
    }

    // Find safest & closest available ground key
    let bestKey: Vec2 | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const key of this.state.keys) {
      if (key.carrierId !== null) continue;
      let cost = Math.hypot(key.x - bot.x, key.y - bot.y);
      for (const g of this.state.guards) {
        const dg = Math.hypot(key.x - g.x, key.y - g.y);
        if (dg < 3.2) cost += (3.2 - dg) * 3.0;
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestKey = { x: key.x, y: key.y };
      }
    }
    if (bestKey) return bestKey;

    // Fallback loiter spot furthest from guards
    let safest = BOT_LOITER_NODES[0];
    let bestMinGuardDist = -1;
    for (const node of BOT_LOITER_NODES) {
      let minG = Number.POSITIVE_INFINITY;
      for (const g of this.state.guards) {
        minG = Math.min(minG, Math.hypot(node.x - g.x, node.y - g.y));
      }
      if (minG > bestMinGuardDist) {
        bestMinGuardDist = minG;
        safest = node;
      }
    }
    return safest;
  }

  private consumeNextPathWaypoint(x: number, y: number, path: Vec2[]): Vec2 | null {
    while (path.length > 1 && Math.hypot(path[0].x - x, path[0].y - y) < 0.36) {
      path.shift();
    }
    return path[0] ?? null;
  }

  /**
   * Weighted 8-way Dijkstra pathfinder on the 40x28 half-tile grid.
   * Avoids concrete walls, active/warning lasers (for prisoners), spawn cells (for guards),
   * and penalizes cells inside guard flashlight cones.
   */
  private findGridPath(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
    forGuard: boolean,
  ): Vec2[] {
    const sc = clamp(Math.floor(startX / NAV_STEP), 0, NAV_COLS - 1);
    const sr = clamp(Math.floor(startY / NAV_STEP), 0, NAV_ROWS - 1);
    const gc = clamp(Math.floor(goalX / NAV_STEP), 0, NAV_COLS - 1);
    const gr = clamp(Math.floor(goalY / NAV_STEP), 0, NAV_ROWS - 1);

    const startIdx = this.nearestWalkableNavIndex(sc, sr, forGuard);
    const goalIdx = this.nearestWalkableNavIndex(gc, gr, forGuard);
    if (startIdx === goalIdx) return [{ x: goalX, y: goalY }];

    const dist = this.navDist;
    const prev = this.navPrev;
    const visited = this.navVisited;
    dist.fill(1e9);
    prev.fill(-1);
    visited.fill(0);

    dist[startIdx] = 0;

    const dirs: ReadonlyArray<readonly [number, number, number]> = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [-1, 1, 1.414],
      [1, -1, 1.414],
      [-1, -1, 1.414],
    ];

    for (let step = 0; step < NAV_COUNT; step += 1) {
      let u = -1;
      let best = 1e9;
      for (let i = 0; i < NAV_COUNT; i += 1) {
        if (visited[i] === 0 && dist[i] < best) {
          best = dist[i];
          u = i;
        }
      }
      if (u === -1 || u === goalIdx) break;
      visited[u] = 1;

      const ur = Math.floor(u / NAV_COLS);
      const uc = u - ur * NAV_COLS;

      for (let d = 0; d < dirs.length; d += 1) {
        const [dc, dr, moveCost] = dirs[d];
        const nc = uc + dc;
        const nr = ur + dr;
        if (nc < 0 || nc >= NAV_COLS || nr < 0 || nr >= NAV_ROWS) continue;
        const v = nr * NAV_COLS + nc;
        if (visited[v] !== 0) continue;
        if (this.navWallBlocked[v] !== 0 && v !== goalIdx) continue;
        if (forGuard && this.navCellInterior[v] !== 0) continue;

        // Prevent diagonal corner-cutting across wall corners
        if (dc !== 0 && dr !== 0) {
          if (
            this.navWallBlocked[ur * NAV_COLS + nc] !== 0 ||
            this.navWallBlocked[nr * NAV_COLS + uc] !== 0
          ) {
            continue;
          }
        }

        const wx = (nc + 0.5) * NAV_STEP;
        const wy = (nr + 0.5) * NAV_STEP;
        let penalty = 0;

        if (!forGuard) {
          // Strongly avoid active or about-to-activate lethal lasers
          for (const laser of this.state.lasers) {
            if (!laser.active && !laser.warning) continue;
            const proj = closestPointOnSegment(wx, wy, laser.x1, laser.y1, laser.x2, laser.y2);
            if (proj.distSq < 0.55 * 0.55) {
              penalty += laser.active ? 220 : 90;
            }
          }

          // Stealth cost around guards and their vision cones
          for (const g of this.state.guards) {
            const gd = Math.hypot(wx - g.x, wy - g.y);
            if (gd < 1.5) {
              penalty += 38;
            } else if (gd < g.visionRange + 0.3) {
              const ang = Math.atan2(wy - g.y, wx - g.x);
              if (Math.abs(angleDiff(g.facing, ang)) <= g.visionHalfAngle + 0.16) {
                penalty += 22;
              } else if (gd < 2.4) {
                penalty += 8;
              }
            }
          }
        }

        const nextCost = best + moveCost + penalty;
        if (nextCost < dist[v]) {
          dist[v] = nextCost;
          prev[v] = u;
        }
      }
    }

    if (prev[goalIdx] === -1) {
      return [{ x: goalX, y: goalY }];
    }

    const out: Vec2[] = [{ x: goalX, y: goalY }];
    let cur = goalIdx;
    while (cur !== -1 && cur !== startIdx) {
      const r = Math.floor(cur / NAV_COLS);
      const c = cur - r * NAV_COLS;
      out.push({ x: (c + 0.5) * NAV_STEP, y: (r + 0.5) * NAV_STEP });
      cur = prev[cur];
    }
    out.reverse();
    return out;
  }

  private nearestWalkableNavIndex(c: number, r: number, forGuard: boolean): number {
    const base = r * NAV_COLS + c;
    if (
      this.navWallBlocked[base] === 0 &&
      (!forGuard || this.navCellInterior[base] === 0)
    ) {
      return base;
    }
    for (let rad = 1; rad <= 4; rad += 1) {
      for (let dr = -rad; dr <= rad; dr += 1) {
        for (let dc = -rad; dc <= rad; dc += 1) {
          const nc = c + dc;
          const nr = r + dr;
          if (nc < 0 || nc >= NAV_COLS || nr < 0 || nr >= NAV_ROWS) continue;
          const idx = nr * NAV_COLS + nc;
          if (
            this.navWallBlocked[idx] === 0 &&
            (!forGuard || this.navCellInterior[idx] === 0)
          ) {
            return idx;
          }
        }
      }
    }
    return base;
  }

  private updateParticlesAndDecals(dt: number): void {
    const { particles, bustedDecals } = this.state;
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-4.5 * dt);
      p.vy *= Math.exp(-4.5 * dt);
      p.rotation += dt * 4;
    }

    for (let i = bustedDecals.length - 1; i >= 0; i -= 1) {
      bustedDecals[i].life -= dt;
      if (bustedDecals[i].life <= 0) {
        bustedDecals.splice(i, 1);
      }
    }
  }

  private spawnParticle(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: string,
  ): void {
    if (this.state.particles.length >= MAX_PARTICLES) {
      this.state.particles.shift();
    }
    this.state.particles.push({
      id: this.nextParticleId,
      kind,
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      size,
      color,
      rotation: Math.random() * TAU,
    });
    this.nextParticleId += 1;
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + Math.random() * 0.5;
      const speed = 1.4 + Math.random() * 3.6;
      this.spawnParticle(
        'spark',
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.3 + Math.random() * 0.25,
        0.07 + Math.random() * 0.05,
        color,
      );
    }
  }

  private spawnKeySparkles(x: number, y: number): void {
    this.spawnParticle('ring', x, y, 0, 0, 0.42, 0.22, '#FDE047');
    for (let i = 0; i < 10; i += 1) {
      const angle = (i / 10) * TAU;
      const speed = 1.2 + Math.random() * 2.0;
      this.spawnParticle(
        'key',
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.4 + Math.random() * 0.2,
        0.09,
        i % 2 === 0 ? '#FACC15' : '#FEF9C3',
      );
    }
  }

  private spawnVictoryConfetti(x: number, y: number): void {
    const colors = ['#EF4444', '#29B6F6', '#FACC15', '#22C55E', '#FFFFFF'];
    for (let i = 0; i < 48; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 1.5 + Math.random() * 5.2;
      this.spawnParticle(
        'confetti',
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.9 + Math.random() * 0.7,
        0.12 + Math.random() * 0.08,
        colors[i % colors.length],
      );
    }
  }
}
