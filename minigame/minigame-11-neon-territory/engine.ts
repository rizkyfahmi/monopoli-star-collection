import type {
  DeathReason,
  GameEvent,
  GameInput,
  GameState,
  NeonTerritoryUiState,
  ParticleKind,
  Player,
  PlayerId,
  PlayerMoveMap,
  PowerUpItem,
  PowerUpKind,
} from './types';
import { START_GO_SECONDS } from '../startSequence';
import { paintSlot, type SlotColors } from '../slotColors';

export const GRID_COLS = 110;
export const GRID_ROWS = 60;
export const TOTAL_CELLS = GRID_COLS * GRID_ROWS;

export const COUNTDOWN_SECONDS = 3;
export const MATCH_DURATION_SECONDS = 85;
export const RESPAWN_SECONDS = 2.5;
export const INVULN_SECONDS = 1.5;
export const FREEZE_SECONDS = 4.0;
export const BOOST_SECONDS = 5.0;
export const BOOST_MULTIPLIER = 1.45;

const TAU = Math.PI * 2;
const BASE_SPEED = 10.2;
const STEER_ACCEL = 6.8;
const COAST_DRAG = 4.0;
const CAR_RADIUS = 2.15;
const WALL_MARGIN = 1.5;
const INITIAL_BASE_RADIUS = 6.2;
const POWERUP_MIN_INTERVAL = 12;
const POWERUP_MAX_INTERVAL = 16;
const MAX_ACTIVE_POWERUPS = 2;
const POWERUP_PICKUP_RADIUS = 3.4;
const OPPONENT_TRAIL_HIT_RADIUS = 2.05;
const SELF_TRAIL_HIT_RADIUS = 1.05;
/** Minimum arc length behind the car before older own-trail segments become lethal. */
const SELF_TRAIL_GRACE_ARC = 5.2;
const MAX_PARTICLES = 540;

interface PlayerBlueprint {
  id: PlayerId;
  numId: number;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  glowColor: string;
}

/** Cahaya neon per warna lobi (glowColor tidak ikut `paintSlot`). */
const GLOW_BY_COLOR_ID: Record<string, string> = {
  red: '#FF4D6D',
  blue: '#38BDF8',
  yellow: '#FACC15',
  green: '#4ADE80',
};

/** Warna pilihan lobi untuk slot `index`: color/deepColor/outline lewat `paintSlot`, glowColor mengikuti warnanya. */
const paintBlueprint = (blueprint: PlayerBlueprint, colors: SlotColors, index: number): PlayerBlueprint => {
  const painted = paintSlot(blueprint, colors, index);
  const picked = colors?.[index];
  return picked ? { ...painted, glowColor: GLOW_BY_COLOR_ID[picked.id] ?? picked.color } : painted;
};

export const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = [
  {
    id: 'player-1',
    numId: 1,
    name: 'Pemain 1',
    shortName: 'P1',
    color: '#EF4444',
    deepColor: '#991B1B',
    outline: '#FECACA',
    glowColor: '#FF4D6D',
  },
  {
    id: 'player-2',
    numId: 2,
    name: 'Pemain 2',
    shortName: 'P2',
    color: '#3B82F6',
    deepColor: '#1E40AF',
    outline: '#BFDBFE',
    glowColor: '#38BDF8',
  },
  {
    id: 'player-3',
    numId: 3,
    name: 'Pemain 3',
    shortName: 'P3',
    color: '#EAB308',
    deepColor: '#854D0E',
    outline: '#FEF08A',
    glowColor: '#FACC15',
  },
  {
    id: 'player-4',
    numId: 4,
    name: 'Pemain 4',
    shortName: 'P4',
    color: '#22C55E',
    deepColor: '#166534',
    outline: '#BBF7D0',
    glowColor: '#4ADE80',
  },
];

interface CornerSpawn {
  x: number;
  y: number;
  heading: number;
}

const CORNER_SPAWNS: readonly CornerSpawn[] = [
  // Top-Left (facing inward down-right)
  { x: 16.5, y: 12.5, heading: 0.42 },
  // Top-Right (facing inward down-left)
  { x: GRID_COLS - 16.5, y: 12.5, heading: Math.PI - 0.42 },
  // Bottom-Left (facing inward up-right)
  { x: 16.5, y: GRID_ROWS - 12.5, heading: -0.42 },
  // Bottom-Right (facing inward up-left)
  { x: GRID_COLS - 16.5, y: GRID_ROWS - 12.5, heading: -Math.PI + 0.42 },
];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const randomRange = (min: number, max: number): number =>
  min + Math.random() * (max - min);

const angleDiff = (from: number, to: number): number => {
  let delta = ((to - from + Math.PI) % TAU) - Math.PI;
  if (delta < -Math.PI) delta += TAU;
  return delta;
};

const angleLerp = (from: number, to: number, amount: number): number =>
  from + angleDiff(from, to) * amount;

export const createDefaultMoves = (): PlayerMoveMap => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});

const distToSegmentSq = (
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-8 ? clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1) : 0;
  const ex = px - (ax + dx * t);
  const ey = py - (ay + dy * t);
  return ex * ex + ey * ey;
};

export class NeonTerritoryEngine {
  readonly playerCount: number;
  state: GameState;

  private pendingEvents: GameEvent[] = [];
  private nextParticleId = 1;
  private nextPowerUpId = 1;
  private powerUpSpawnTimer = randomRange(8, 12);
  private lastCountdownNumber = COUNTDOWN_SECONDS + 1;
  private lastTickSecond = 0;

  // Pre-allocated buffers for zero-GC (82 x 52) virtual-border flood-fill BFS
  private readonly bfsVisited = new Uint8Array((GRID_COLS + 2) * (GRID_ROWS + 2));
  private readonly bfsQueue = new Int32Array((GRID_COLS + 2) * (GRID_ROWS + 2));

  constructor(playerCount = 4, private readonly colors?: SlotColors) {
    this.playerCount = clamp(Math.round(playerCount), 2, PLAYER_BLUEPRINTS.length);
    this.state = this.createInitialState();
  }

  restart(): void {
    this.pendingEvents = [];
    this.nextParticleId = 1;
    this.nextPowerUpId = 1;
    this.powerUpSpawnTimer = randomRange(8, 12);
    this.lastCountdownNumber = COUNTDOWN_SECONDS + 1;
    this.lastTickSecond = 0;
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

  getUiState(): NeonTerritoryUiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      timeLeft: state.timeLeft,
      duration: state.duration,
      players: state.players.map((p) => ({
        id: p.id,
        numId: p.numId,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        deepColor: p.deepColor,
        outline: p.outline,
        percentage: p.percentage,
        kills: p.kills,
        respawning: !p.eliminated && p.respawnTimer > 0,
        eliminated: p.eliminated,
        frozen: p.frozenTimer > 0,
        boosted: p.boostTimer > 0,
        captureFlash: p.captureFlash,
      })),
      winnerId: state.winnerId,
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
      return this.pendingEvents;
    }

    // PLAYING phase
    this.state.elapsed += dt;
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);
    this.state.timeLeft = Math.max(0, this.state.timeLeft - dt);

    const wholeLeft = Math.ceil(this.state.timeLeft);
    if (wholeLeft >= 1 && wholeLeft <= 10 && wholeLeft !== this.lastTickSecond) {
      this.lastTickSecond = wholeLeft;
      this.pendingEvents.push({ type: 'tick', secondsLeft: wholeLeft });
    }

    this.updatePowerUpSpawning(dt);
    this.updatePlayerMovement(dt, input);
    this.checkCarAndTrailDeaths();
    this.updateTrailsAndCaptures();
    this.checkPowerUpPickups();
    this.updateParticles(dt);

    // Check instant victory (only 1 non-eliminated player left) or timer expiry
    const survivors = this.state.players.filter((p) => !p.eliminated);
    if (survivors.length <= 1 || this.state.timeLeft <= 0) {
      this.finishMatch();
    }

    return this.pendingEvents;
  }

  private createInitialState(): GameState {
    const ownerGrid = new Uint8Array(TOTAL_CELLS);
    const trailGrid = new Uint8Array(TOTAL_CELLS);
    const blueprints = PLAYER_BLUEPRINTS.slice(0, this.playerCount).map((blueprint, index) =>
      paintBlueprint(blueprint, this.colors, index),
    );

    const players: Player[] = blueprints.map((bp, idx) => {
      // 2 pemain: diagonal berseberangan (P1 kiri atas, P2 kanan bawah).
      const corner =
        this.playerCount === 2 && idx === 1
          ? CORNER_SPAWNS[3]
          : CORNER_SPAWNS[idx] ?? CORNER_SPAWNS[0];

      return {
        id: bp.id,
        numId: bp.numId,
        name: bp.name,
        shortName: bp.shortName,
        color: bp.color,
        deepColor: bp.deepColor,
        outline: bp.outline,
        glowColor: bp.glowColor,
        homeX: corner.x,
        homeY: corner.y,
        homeHeading: corner.heading,
        x: corner.x,
        y: corner.y,
        prevX: corner.x,
        prevY: corner.y,
        vx: 0,
        vy: 0,
        heading: corner.heading,
        radius: CAR_RADIUS,
        hasTrail: false,
        trailPoints: [],
        respawnTimer: 0,
        eliminated: false,
        frozenTimer: 0,
        boostTimer: 0,
        invulnTimer: 0,
        captureFlash: 0,
        ownedCells: 0,
        percentage: 0,
        kills: 0,
        antennaPhase: idx * 1.4,
      };
    });

    for (const player of players) {
      this.stampOctagonBase(
        ownerGrid,
        player.homeX,
        player.homeY,
        INITIAL_BASE_RADIUS,
        player.numId,
      );
    }

    const state: GameState = {
      phase: 'COUNTDOWN',
      phaseBeforePause: null,
      gridCols: GRID_COLS,
      gridRows: GRID_ROWS,
      totalCells: TOTAL_CELLS,
      ownerGrid,
      trailGrid,
      gridVersion: 1,
      players,
      powerUps: [],
      particles: [],
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      timeLeft: MATCH_DURATION_SECONDS,
      duration: MATCH_DURATION_SECONDS,
      elapsed: 0,
      winnerId: null,
      standings: [],
    };

    this.recalculateOwnership(state);
    return state;
  }

  /** Stamps an octagonal / chamfered-square territory pad around (cx, cy). */
  private stampOctagonBase(
    ownerGrid: Uint8Array,
    cx: number,
    cy: number,
    radius: number,
    numId: number,
  ): void {
    const minCol = Math.max(0, Math.floor(cx - radius - 1));
    const maxCol = Math.min(GRID_COLS - 1, Math.ceil(cx + radius + 1));
    const minRow = Math.max(0, Math.floor(cy - radius - 1));
    const maxRow = Math.min(GRID_ROWS - 1, Math.ceil(cy + radius + 1));
    const diagLimit = radius * 1.42;

    for (let r = minRow; r <= maxRow; r += 1) {
      for (let c = minCol; c <= maxCol; c += 1) {
        const dx = Math.abs(c + 0.5 - cx);
        const dy = Math.abs(r + 0.5 - cy);
        if (dx <= radius && dy <= radius && dx + dy <= diagLimit) {
          ownerGrid[r * GRID_COLS + c] = numId;
        }
      }
    }
  }

  private recalculateOwnership(state: GameState = this.state): void {
    const counts = [0, 0, 0, 0, 0];
    const { ownerGrid } = state;
    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      const owner = ownerGrid[i];
      if (owner >= 1 && owner <= 4) {
        counts[owner] += 1;
      }
    }
    for (const player of state.players) {
      player.ownedCells = counts[player.numId] ?? 0;
      player.percentage = (player.ownedCells / TOTAL_CELLS) * 100;
    }
  }

  /** Checks if any player's territory dropped to 0% and permanently eliminates them. */
  private checkPermanentEliminations(): void {
    for (const player of this.state.players) {
      if (player.eliminated) continue;
      if (player.ownedCells > 0) continue;

      player.eliminated = true;
      player.respawnTimer = 0;
      player.vx = 0;
      player.vy = 0;
      player.frozenTimer = 0;
      player.boostTimer = 0;
      player.invulnTimer = 0;
      this.clearPlayerTrail(player);

      this.spawnExplosion(player.x, player.y, player.color, player.outline, player.glowColor, 28);
      this.pendingEvents.push({ type: 'perm-eliminate', playerId: player.id });
    }
  }

  private updatePowerUpSpawning(dt: number): void {
    for (const item of this.state.powerUps) {
      item.spawnAge += dt;
    }

    if (this.state.powerUps.length >= MAX_ACTIVE_POWERUPS) return;

    this.powerUpSpawnTimer -= dt;
    if (this.powerUpSpawnTimer > 0) return;

    this.powerUpSpawnTimer = randomRange(POWERUP_MIN_INTERVAL, POWERUP_MAX_INTERVAL);

    const padX = GRID_COLS * 0.22;
    const padY = GRID_ROWS * 0.22;
    let chosenX = GRID_COLS * 0.5;
    let chosenY = GRID_ROWS * 0.5;

    for (let attempt = 0; attempt < 16; attempt += 1) {
      const cx = randomRange(padX, GRID_COLS - padX);
      const cy = randomRange(padY, GRID_ROWS - padY);
      const tooCloseToCar = this.state.players.some(
        (p) => !p.eliminated && p.respawnTimer <= 0 && Math.hypot(p.x - cx, p.y - cy) < 7.5,
      );
      const tooCloseToItem = this.state.powerUps.some(
        (item) => Math.hypot(item.x - cx, item.y - cy) < 10,
      );
      if (!tooCloseToCar && !tooCloseToItem) {
        chosenX = cx;
        chosenY = cy;
        break;
      }
    }

    const kind: PowerUpKind = Math.random() < 0.5 ? 'freeze' : 'boost';
    this.state.powerUps.push({
      id: this.nextPowerUpId,
      kind,
      x: chosenX,
      y: chosenY,
      spawnAge: 0,
    });
    this.nextPowerUpId += 1;

    this.pushParticle({
      kind: 'ring',
      x: chosenX,
      y: chosenY,
      vx: 0,
      vy: 0,
      life: 0.55,
      size: 0.7,
      color: kind === 'freeze' ? '#7DD3FC' : '#FDE047',
      drag: 0,
    });
  }

  /**
   * Full manual control: cars only move when joystick input is outside deadzone,
   * stop completely when released, and face their last movement vector.
   */
  private updatePlayerMovement(dt: number, input: GameInput): void {
    for (const player of this.state.players) {
      if (player.eliminated) continue;

      player.invulnTimer = Math.max(0, player.invulnTimer - dt);
      player.captureFlash = Math.max(0, player.captureFlash - dt);
      player.boostTimer = Math.max(0, player.boostTimer - dt);
      player.frozenTimer = Math.max(0, player.frozenTimer - dt);

      if (player.respawnTimer > 0) {
        player.respawnTimer = Math.max(0, player.respawnTimer - dt);
        if (player.respawnTimer <= 0) {
          this.respawnPlayer(player);
        }
        continue;
      }

      player.prevX = player.x;
      player.prevY = player.y;

      // Frozen cars cannot move while encased in ice.
      if (player.frozenTimer > 0) {
        player.vx = 0;
        player.vy = 0;
        if (Math.random() < dt * 9) {
          this.pushParticle({
            kind: 'frost',
            x: player.x + randomRange(-0.9, 0.9),
            y: player.y + randomRange(-0.9, 0.9),
            vx: randomRange(-1.2, 1.2),
            vy: randomRange(-1.6, 0.6),
            life: 0.45,
            size: 0.24,
            color: '#BAE6FD',
            drag: 2.0,
          });
        }
        continue;
      }

      const move = input.moves[player.id] ?? { x: 0, y: 0 };
      const mag = Math.hypot(move.x, move.y);
      const maxSpeed = BASE_SPEED * (player.boostTimer > 0 ? BOOST_MULTIPLIER : 1);

      if (mag > 0.02) {
        const clampedMag = Math.min(1, mag);
        const dirX = move.x / mag;
        const dirY = move.y / mag;
        const targetVx = dirX * maxSpeed * clampedMag;
        const targetVy = dirY * maxSpeed * clampedMag;
        const blend = 1 - Math.exp(-STEER_ACCEL * dt);
        player.vx += (targetVx - player.vx) * blend;
        player.vy += (targetVy - player.vy) * blend;

        const desiredHeading = Math.atan2(dirY, dirX);
        player.heading = angleLerp(player.heading, desiredHeading, clamp(dt * 14, 0, 1));
      } else {
        // Released / deadzone: glide slightly with momentum before coming to a stop.
        const drag = Math.exp(-COAST_DRAG * dt);
        player.vx *= drag;
        player.vy *= drag;
        if (Math.hypot(player.vx, player.vy) < 0.14) {
          player.vx = 0;
          player.vy = 0;
        }
      }

      const currentSpeed = Math.hypot(player.vx, player.vy);
      if (currentSpeed <= 0) {
        continue;
      }

      const nextX = player.x + player.vx * dt;
      const nextY = player.y + player.vy * dt;
      if (nextX <= WALL_MARGIN || nextX >= GRID_COLS - WALL_MARGIN) {
        player.vx = 0;
      }
      if (nextY <= WALL_MARGIN || nextY >= GRID_ROWS - WALL_MARGIN) {
        player.vy = 0;
      }

      player.x = clamp(nextX, WALL_MARGIN, GRID_COLS - WALL_MARGIN);
      player.y = clamp(nextY, WALL_MARGIN, GRID_ROWS - WALL_MARGIN);
      player.antennaPhase = (player.antennaPhase + currentSpeed * dt * 0.85) % TAU;

      // Nitro twin rocket thruster flames while moving
      if (player.boostTimer > 0 && Math.random() < 0.85) {
        const backX = -Math.cos(player.heading);
        const backY = -Math.sin(player.heading);
        const sideX = -backY;
        const sideY = backX;
        for (const side of [-0.52, 0.52]) {
          this.pushParticle({
            kind: 'flame',
            x: player.x + backX * 0.92 + sideX * side,
            y: player.y + backY * 0.92 + sideY * side,
            vx: backX * randomRange(4, 8) + randomRange(-0.8, 0.8),
            vy: backY * randomRange(4, 8) + randomRange(-0.8, 0.8),
            life: 0.2 + Math.random() * 0.12,
            size: 0.28 + Math.random() * 0.14,
            color: Math.random() < 0.45 ? '#38BDF8' : '#FACC15',
            drag: 5.5,
          });
        }
      }
    }
  }

  /**
   * Resolves all three non-permanent death rules on the current frame:
   * 1. Cutting an opponent's active trail
   * 2. Hitting one's own older active trail
   * 3. Physical car-to-car collision (kills BOTH non-invulnerable cars)
   */
  private checkCarAndTrailDeaths(): void {
    const deaths = new Map<Player, { killer: Player | null; reason: DeathReason }>();
    const oppHitSq = OPPONENT_TRAIL_HIT_RADIUS * OPPONENT_TRAIL_HIT_RADIUS;
    const selfHitSq = SELF_TRAIL_HIT_RADIUS * SELF_TRAIL_HIT_RADIUS;
    const { players, trailGrid } = this.state;

    // 1. Physical car-to-car collision (kills both unless either has post-respawn invuln)
    for (let i = 0; i < players.length; i += 1) {
      const a = players[i];
      if (a.eliminated || a.respawnTimer > 0) continue;

      for (let j = i + 1; j < players.length; j += 1) {
        const b = players[j];
        if (b.eliminated || b.respawnTimer > 0) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const dist = Math.hypot(dx, dy);
        if (dist >= minDist) continue;

        if (a.invulnTimer <= 0 && b.invulnTimer <= 0) {
          deaths.set(a, { killer: b, reason: 'car-crash' });
          deaths.set(b, { killer: a, reason: 'car-crash' });
        } else {
          // Gently separate if either car is invulnerable after respawn
          const nx = dist > 1e-4 ? dx / dist : 1;
          const ny = dist > 1e-4 ? dy / dist : 0;
          const push = (minDist - dist) * 0.5;
          a.x = clamp(a.x - nx * push, WALL_MARGIN, GRID_COLS - WALL_MARGIN);
          a.y = clamp(a.y - ny * push, WALL_MARGIN, GRID_ROWS - WALL_MARGIN);
          b.x = clamp(b.x + nx * push, WALL_MARGIN, GRID_COLS - WALL_MARGIN);
          b.y = clamp(b.y + ny * push, WALL_MARGIN, GRID_ROWS - WALL_MARGIN);
        }
      }
    }

    // 2. Opponent trail cutting
    for (const attacker of players) {
      if (attacker.eliminated || attacker.respawnTimer > 0) continue;

      const noseX = attacker.x + Math.cos(attacker.heading) * 1.45;
      const noseY = attacker.y + Math.sin(attacker.heading) * 1.45;

      const probes: readonly [number, number][] = [
        [attacker.x, attacker.y],
        [noseX, noseY],
      ];
      for (const [px, py] of probes) {
        const col = clamp(Math.floor(px), 0, GRID_COLS - 1);
        const row = clamp(Math.floor(py), 0, GRID_ROWS - 1);
        const trailOwner = trailGrid[row * GRID_COLS + col];
        if (trailOwner !== 0 && trailOwner !== attacker.numId) {
          const victim = players.find((p) => p.numId === trailOwner);
          if (
            victim &&
            !victim.eliminated &&
            victim.respawnTimer <= 0 &&
            victim.invulnTimer <= 0 &&
            !deaths.has(victim)
          ) {
            deaths.set(victim, { killer: attacker, reason: 'trail-cut' });
          }
        }
      }

      for (const victim of players) {
        if (
          victim.id === attacker.id ||
          victim.eliminated ||
          victim.respawnTimer > 0 ||
          victim.invulnTimer > 0 ||
          !victim.hasTrail ||
          deaths.has(victim)
        ) {
          continue;
        }
        const pts = victim.trailPoints;
        for (let i = 0; i < pts.length; i += 1) {
          const a = pts[i];
          const b = i + 1 < pts.length ? pts[i + 1] : { x: victim.x, y: victim.y };
          if (
            distToSegmentSq(attacker.x, attacker.y, a.x, a.y, b.x, b.y) <= oppHitSq ||
            distToSegmentSq(noseX, noseY, a.x, a.y, b.x, b.y) <= oppHitSq
          ) {
            deaths.set(victim, { killer: attacker, reason: 'trail-cut' });
            break;
          }
        }
      }
    }

    // 3. Self-trail collision (hitting own older trail segments outside immediate rear grace arc)
    for (const player of players) {
      if (
        player.eliminated ||
        player.respawnTimer > 0 ||
        player.invulnTimer > 0 ||
        !player.hasTrail ||
        deaths.has(player)
      ) {
        continue;
      }

      const movedDist = Math.hypot(player.x - player.prevX, player.y - player.prevY);
      if (movedDist < 1e-4) continue;

      const pts = player.trailPoints;
      if (pts.length < 4) continue;

      let arcBehind = Math.hypot(
        player.x - pts[pts.length - 1].x,
        player.y - pts[pts.length - 1].y,
      );

      for (let i = pts.length - 2; i >= 0; i -= 1) {
        const a = pts[i];
        const b = pts[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.y - a.y);
        arcBehind += segLen;
        if (arcBehind < SELF_TRAIL_GRACE_ARC) continue;

        if (distToSegmentSq(player.x, player.y, a.x, a.y, b.x, b.y) <= selfHitSq) {
          deaths.set(player, { killer: null, reason: 'self-trail' });
          break;
        }
      }
    }

    for (const [victim, info] of deaths.entries()) {
      this.killPlayer(victim, info.killer, info.reason);
    }
  }

  private killPlayer(victim: Player, killer: Player | null, reason: DeathReason): void {
    if (killer && killer.id !== victim.id && reason === 'trail-cut') {
      killer.kills += 1;
    }

    // Shatter active trail particles
    for (let i = 0; i < victim.trailPoints.length; i += 2) {
      const pt = victim.trailPoints[i];
      this.pushParticle({
        kind: 'burst',
        x: pt.x,
        y: pt.y,
        vx: randomRange(-3.5, 3.5),
        vy: randomRange(-3.5, 3.5),
        life: 0.35 + Math.random() * 0.25,
        size: 0.34,
        color: victim.color,
        drag: 3.8,
      });
    }

    this.clearPlayerTrail(victim);

    victim.respawnTimer = RESPAWN_SECONDS;
    victim.vx = 0;
    victim.vy = 0;
    victim.frozenTimer = 0;
    victim.boostTimer = 0;
    victim.invulnTimer = 0;

    this.spawnExplosion(victim.x, victim.y, victim.color, victim.outline, victim.glowColor, 22);

    this.pendingEvents.push({
      type: 'death',
      playerId: victim.id,
      killerId: killer?.id ?? null,
      reason,
    });
  }

  private clearPlayerTrail(player: Player): void {
    const { trailGrid } = this.state;
    const id = player.numId;
    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      if (trailGrid[i] === id) {
        trailGrid[i] = 0;
      }
    }
    player.hasTrail = false;
    player.trailPoints = [];
  }

  private updateTrailsAndCaptures(): void {
    const { ownerGrid } = this.state;

    for (const player of this.state.players) {
      if (player.eliminated || player.respawnTimer > 0) continue;

      const dist = Math.hypot(player.x - player.prevX, player.y - player.prevY);
      if (dist < 1e-4) continue;

      const steps = Math.max(1, Math.ceil(dist / 0.25));
      let lastCol = clamp(Math.floor(player.prevX), 0, GRID_COLS - 1);
      let lastRow = clamp(Math.floor(player.prevY), 0, GRID_ROWS - 1);

      const visitCell = (col: number, row: number, wx: number, wy: number): void => {
        const idx = row * GRID_COLS + col;
        if (ownerGrid[idx] === player.numId) {
          if (player.hasTrail) {
            this.captureEnclosedTerritory(player);
          }
        } else {
          if (!player.hasTrail) {
            player.hasTrail = true;
            player.trailPoints = [{ x: player.prevX, y: player.prevY }];
          }
          this.state.trailGrid[idx] = player.numId;
          const lastPt = player.trailPoints[player.trailPoints.length - 1];
          if (!lastPt || Math.hypot(wx - lastPt.x, wy - lastPt.y) >= 0.34) {
            player.trailPoints.push({ x: wx, y: wy });
          }
        }
      };

      visitCell(lastCol, lastRow, player.prevX, player.prevY);

      for (let s = 1; s <= steps; s += 1) {
        const t = s / steps;
        const wx = player.prevX + (player.x - player.prevX) * t;
        const wy = player.prevY + (player.y - player.prevY) * t;
        const col = clamp(Math.floor(wx), 0, GRID_COLS - 1);
        const row = clamp(Math.floor(wy), 0, GRID_ROWS - 1);

        if (col !== lastCol && row !== lastRow) {
          // Orthogonal bridge cell keeps trailGrid strictly 4-connected for flood-fill.
          visitCell(col, lastRow, wx, player.prevY);
        }
        if (col !== lastCol || row !== lastRow || s === steps) {
          visitCell(col, row, wx, wy);
        }
        lastCol = col;
        lastRow = row;
      }
    }
  }

  private captureEnclosedTerritory(player: Player): void {
    const { ownerGrid, trailGrid } = this.state;
    const numId = player.numId;
    let newlyClaimed = 0;

    for (let i = 0; i < TOTAL_CELLS; i += 1) {
      if (trailGrid[i] === numId) {
        trailGrid[i] = 0;
        if (ownerGrid[i] !== numId) {
          ownerGrid[i] = numId;
          newlyClaimed += 1;
        }
      }
    }

    // 4-connected exterior BFS on (GRID_COLS + 2) x (GRID_ROWS + 2) virtual padded grid
    const extW = GRID_COLS + 2;
    const extH = GRID_ROWS + 2;
    const visited = this.bfsVisited;
    const queue = this.bfsQueue;
    visited.fill(0);

    let head = 0;
    let tail = 0;
    visited[0] = 1;
    queue[tail] = 0;
    tail += 1;

    while (head < tail) {
      const curr = queue[head];
      head += 1;
      const er = Math.floor(curr / extW);
      const ec = curr - er * extW;

      if (ec > 0) {
        const next = curr - 1;
        if (visited[next] === 0 && !this.isOwnedInExtGrid(ec - 1, er, numId)) {
          visited[next] = 1;
          queue[tail] = next;
          tail += 1;
        }
      }
      if (ec + 1 < extW) {
        const next = curr + 1;
        if (visited[next] === 0 && !this.isOwnedInExtGrid(ec + 1, er, numId)) {
          visited[next] = 1;
          queue[tail] = next;
          tail += 1;
        }
      }
      if (er > 0) {
        const next = curr - extW;
        if (visited[next] === 0 && !this.isOwnedInExtGrid(ec, er - 1, numId)) {
          visited[next] = 1;
          queue[tail] = next;
          tail += 1;
        }
      }
      if (er + 1 < extH) {
        const next = curr + extW;
        if (visited[next] === 0 && !this.isOwnedInExtGrid(ec, er + 1, numId)) {
          visited[next] = 1;
          queue[tail] = next;
          tail += 1;
        }
      }
    }

    let sumX = 0;
    let sumY = 0;
    let enclosedCount = 0;

    for (let r = 0; r < GRID_ROWS; r += 1) {
      const extRowOffset = (r + 1) * extW;
      const rowOffset = r * GRID_COLS;
      for (let c = 0; c < GRID_COLS; c += 1) {
        if (visited[extRowOffset + (c + 1)] === 0) {
          const idx = rowOffset + c;
          if (ownerGrid[idx] !== numId) {
            ownerGrid[idx] = numId;
            newlyClaimed += 1;
            enclosedCount += 1;
            sumX += c + 0.5;
            sumY += r + 0.5;
          }
        }
      }
    }

    player.hasTrail = false;
    player.trailPoints = [];

    if (newlyClaimed > 0) {
      this.state.gridVersion += 1;
      this.recalculateOwnership();
      this.checkPermanentEliminations();
    }

    if (newlyClaimed >= 3) {
      player.captureFlash = 0.65;
      const fxX = enclosedCount > 0 ? sumX / enclosedCount : player.x;
      const fxY = enclosedCount > 0 ? sumY / enclosedCount : player.y;
      this.spawnCaptureCelebration(fxX, fxY, player.color, player.outline, newlyClaimed);
      this.pendingEvents.push({
        type: 'capture',
        playerId: player.id,
        cellsGained: newlyClaimed,
      });
    }
  }

  private isOwnedInExtGrid(ec: number, er: number, numId: number): boolean {
    if (ec <= 0 || ec > GRID_COLS || er <= 0 || er > GRID_ROWS) {
      return false;
    }
    return this.state.ownerGrid[(er - 1) * GRID_COLS + (ec - 1)] === numId;
  }

  /**
   * Respawns a non-eliminated player at their home spawn point (or nearest owned cell
   * to home if home was conquered while they still hold territory elsewhere).
   */
  private respawnPlayer(player: Player): void {
    if (player.eliminated || player.ownedCells <= 0) {
      player.eliminated = true;
      player.respawnTimer = 0;
      return;
    }

    const { ownerGrid } = this.state;
    const homeCol = clamp(Math.floor(player.homeX), 0, GRID_COLS - 1);
    const homeRow = clamp(Math.floor(player.homeY), 0, GRID_ROWS - 1);

    if (ownerGrid[homeRow * GRID_COLS + homeCol] === player.numId) {
      player.x = player.homeX;
      player.y = player.homeY;
    } else {
      // Home corner was overwritten, pick the owned cell closest to homeX/homeY
      let bestDistSq = Number.POSITIVE_INFINITY;
      let bestX = player.homeX;
      let bestY = player.homeY;
      for (let r = 0; r < GRID_ROWS; r += 1) {
        for (let c = 0; c < GRID_COLS; c += 1) {
          if (ownerGrid[r * GRID_COLS + c] !== player.numId) continue;
          const cx = c + 0.5;
          const cy = r + 0.5;
          const dSq = (cx - player.homeX) ** 2 + (cy - player.homeY) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestX = cx;
            bestY = cy;
          }
        }
      }
      player.x = bestX;
      player.y = bestY;
    }

    player.prevX = player.x;
    player.prevY = player.y;
    player.vx = 0;
    player.vy = 0;
    player.heading = player.homeHeading;
    player.hasTrail = false;
    player.trailPoints = [];
    player.invulnTimer = INVULN_SECONDS;
    player.frozenTimer = 0;
    player.boostTimer = 0;

    this.pushParticle({
      kind: 'ring',
      x: player.x,
      y: player.y,
      vx: 0,
      vy: 0,
      life: 0.5,
      size: 0.7,
      color: player.outline,
      drag: 0,
    });
    this.pendingEvents.push({ type: 'respawn', playerId: player.id });
  }

  private checkPowerUpPickups(): void {
    const items = this.state.powerUps;
    if (items.length === 0) return;

    for (let i = items.length - 1; i >= 0; i -= 1) {
      const item = items[i];
      let collector: Player | null = null;
      let bestDist = POWERUP_PICKUP_RADIUS;

      for (const player of this.state.players) {
        if (player.eliminated || player.respawnTimer > 0) continue;
        const d = Math.hypot(player.x - item.x, player.y - item.y);
        if (d <= bestDist) {
          bestDist = d;
          collector = player;
        }
      }

      if (!collector) continue;
      items.splice(i, 1);
      this.applyPowerUp(collector, item);
    }
  }

  private applyPowerUp(collector: Player, item: PowerUpItem): void {
    if (item.kind === 'freeze') {
      for (const other of this.state.players) {
        if (other.id === collector.id || other.eliminated || other.respawnTimer > 0) continue;
        other.frozenTimer = FREEZE_SECONDS;
        this.pushParticle({
          kind: 'ring',
          x: other.x,
          y: other.y,
          vx: 0,
          vy: 0,
          life: 0.55,
          size: 0.85,
          color: '#7DD3FC',
          drag: 0,
        });
        for (let k = 0; k < 12; k += 1) {
          const angle = (k / 12) * TAU;
          const speed = randomRange(1.5, 4.5);
          this.pushParticle({
            kind: 'frost',
            x: other.x,
            y: other.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0.5,
            size: 0.3,
            color: k % 2 === 0 ? '#E0F2FE' : '#38BDF8',
            drag: 3.0,
          });
        }
      }
      this.pendingEvents.push({ type: 'powerup-freeze', playerId: collector.id });
    } else {
      collector.boostTimer = BOOST_SECONDS;
      this.pushParticle({
        kind: 'ring',
        x: collector.x,
        y: collector.y,
        vx: 0,
        vy: 0,
        life: 0.5,
        size: 0.85,
        color: '#FDE047',
        drag: 0,
      });
      this.pendingEvents.push({ type: 'powerup-boost', playerId: collector.id });
    }
  }

  private finishMatch(): void {
    this.state.phase = 'FINISHED';
    this.recalculateOwnership();

    // Deterministic ranking: 1) non-eliminated first, 2) ownedCells (%), 3) kills, 4) player ID
    const sorted = [...this.state.players].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (b.ownedCells !== a.ownedCells) return b.ownedCells - a.ownedCells;
      if (b.kills !== a.kills) return b.kills - a.kills;
      return a.id.localeCompare(b.id);
    });

    const winner = sorted[0];
    this.state.winnerId = winner.id;
    this.state.standings = sorted.map((p, index) => ({
      id: p.id,
      name: p.name,
      shortName: p.shortName,
      color: p.color,
      outline: p.outline,
      percentage: p.percentage,
      ownedCells: p.ownedCells,
      kills: p.kills,
      eliminated: p.eliminated,
      rank: index + 1,
      isWinner: p.id === winner.id,
    }));

    this.spawnCaptureCelebration(winner.x, winner.y, winner.color, winner.outline, 240);
    this.pendingEvents.push({ type: 'finish', winnerId: winner.id });
  }

  private spawnExplosion(
    x: number,
    y: number,
    color: string,
    outline: string,
    glowColor: string,
    count: number,
  ): void {
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.55,
      size: 0.8,
      color: glowColor,
      drag: 0,
    });
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + Math.random() * 0.25;
      const speed = randomRange(2.5, 9.5);
      this.pushParticle({
        kind: i % 3 === 0 ? 'spark' : 'burst',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.42 + Math.random() * 0.32,
        size: 0.28 + Math.random() * 0.22,
        color: i % 4 === 0 ? '#FFFFFF' : i % 2 === 0 ? outline : color,
        drag: 3.4,
      });
    }
  }

  private spawnCaptureCelebration(
    x: number,
    y: number,
    color: string,
    outline: string,
    cellsGained: number,
  ): void {
    const count = Math.min(28, 6 + Math.floor(cellsGained / 14));
    this.pushParticle({
      kind: 'ring',
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.5,
      size: 0.8 + Math.min(2.2, cellsGained / 120),
      color: outline,
      drag: 0,
    });
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + Math.random() * 0.3;
      const speed = randomRange(1.8, 6.5);
      this.pushParticle({
        kind: i % 2 === 0 ? 'spark' : 'burst',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.38 + Math.random() * 0.28,
        size: 0.24 + Math.random() * 0.18,
        color: i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? outline : color,
        drag: 3.2,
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
}



