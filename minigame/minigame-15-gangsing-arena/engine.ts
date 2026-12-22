import { COLOR_CHOICES, PLAYER_COLOR_PALETTE } from '../../src/utils/playerColors';
import type { PlayerColor, PlayerColorInfo } from '../../src/utils/playerColors';
import { paintSlot } from '../slotColors';
import type { SlotColors } from '../slotColors';
import type {
  GameEvent,
  GameInput,
  GameState,
  GangsingArenaUiState,
  GangsingStanding,
  GangsingTop,
  OctagonWall,
  ParticleKind,
  PlayerId,
  PlayerMoveMap,
  Vec2,
  WallId,
} from './types';
import { START_GO_SECONDS } from '../startSequence';

export const OCT_HALF_W = 6.2;
export const OCT_HALF_H = 4.5;
export const OCT_TOP_HALF_SPAN = 2.75;
export const OCT_SIDE_HALF_SPAN = 1.65;

export const MAX_HP = 5;
export const COUNTDOWN_SECONDS = 3;
export const SPIKE_LENGTH = 0.62;

const TAU = Math.PI * 2;
const TOP_RADIUS = 0.56;
const MOVE_ACCEL = 16.5;
const MAX_CONTROL_SPEED = 6.35;
const LINEAR_DRAG = 1.38;
const BOWL_GRAVITY = 0.42;
const WALL_BOUNCE = 0.78;
const SPIKE_INVULN_SECONDS = 1.15;
const BASE_SPIN_SPEED = 17.5;
const MAX_PARTICLES = 420;

// Spike wave timing (seconds)
const WAVE_WARNING_SEC = 0.85;
const WAVE_ACTIVE_SEC = 2.45;
const WAVE_RETRACT_SEC = 0.35;
const WAVE_GAP_SEC = 0.45;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  lightColor: string;
  glowColor: string;
  spawnX: number;
  spawnY: number;
}

/**
 * 4 Color-Coded Gangsing matching the 4 diagonal corner walls & heart HUD positions:
 * - P1 Merah  (Bottom-Left)
 * - P2 Biru   (Top-Right)
 * - P3 Kuning (Top-Left)
 * - P4 Hijau  (Bottom-Right)
 */
export const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = [
  {
    id: 'player-1',
    name: 'Pemain 1',
    shortName: 'P1',
    color: '#EF4444',
    deepColor: '#991B1B',
    lightColor: '#FCA5A5',
    glowColor: '#FF4D4D',
    spawnX: -2.2,
    spawnY: 1.75,
  },
  {
    id: 'player-2',
    name: 'Pemain 2',
    shortName: 'P2',
    color: '#29B6F6',
    deepColor: '#0277BD',
    lightColor: '#B3E5FC',
    glowColor: '#38BDF8',
    spawnX: 2.2,
    spawnY: -1.75,
  },
  {
    id: 'player-3',
    name: 'Pemain 3',
    shortName: 'P3',
    color: '#FACC15',
    deepColor: '#A16207',
    lightColor: '#FEF08A',
    glowColor: '#FDE047',
    spawnX: -2.2,
    spawnY: -1.75,
  },
  {
    id: 'player-4',
    name: 'Pemain 4',
    shortName: 'P4',
    color: '#22C55E',
    deepColor: '#15803D',
    lightColor: '#BBF7D0',
    glowColor: '#4ADE80',
    spawnX: 2.2,
    spawnY: 1.75,
  },
];

/** Clockwise vertices of the landscape Octagon Arena. */
export const OCTAGON_VERTICES: readonly Vec2[] = [
  { x: -OCT_TOP_HALF_SPAN, y: -OCT_HALF_H }, // 0: Top-Left joint
  { x: OCT_TOP_HALF_SPAN, y: -OCT_HALF_H },  // 1: Top-Right joint
  { x: OCT_HALF_W, y: -OCT_SIDE_HALF_SPAN }, // 2: Right-Top joint
  { x: OCT_HALF_W, y: OCT_SIDE_HALF_SPAN },  // 3: Right-Bottom joint
  { x: OCT_TOP_HALF_SPAN, y: OCT_HALF_H },   // 4: Bottom-Right joint
  { x: -OCT_TOP_HALF_SPAN, y: OCT_HALF_H },  // 5: Bottom-Left joint
  { x: -OCT_HALF_W, y: OCT_SIDE_HALF_SPAN }, // 6: Left-Bottom joint
  { x: -OCT_HALF_W, y: -OCT_SIDE_HALF_SPAN }, // 7: Left-Top joint
];

const WALL_SPECS: ReadonlyArray<{
  id: WallId;
  vStart: number;
  vEnd: number;
  isDiagonal: boolean;
  accentColor: string | null;
  deepColor: string | null;
  spikeCount: number;
  slot?: number;
}> = [
  {
    id: 'top',
    vStart: 0,
    vEnd: 1,
    isDiagonal: false,
    accentColor: null,
    deepColor: null,
    spikeCount: 7,
  },
  {
    id: 'top-right',
    vStart: 1,
    vEnd: 2,
    isDiagonal: true,
    slot: 1,
    accentColor: '#29B6F6',
    deepColor: '#0284C7',
    spikeCount: 5,
  },
  {
    id: 'right',
    vStart: 2,
    vEnd: 3,
    isDiagonal: false,
    accentColor: null,
    deepColor: null,
    spikeCount: 4,
  },
  {
    id: 'bottom-right',
    vStart: 3,
    vEnd: 4,
    isDiagonal: true,
    slot: 3,
    accentColor: '#22C55E',
    deepColor: '#15803D',
    spikeCount: 5,
  },
  {
    id: 'bottom',
    vStart: 4,
    vEnd: 5,
    isDiagonal: false,
    accentColor: null,
    deepColor: null,
    spikeCount: 7,
  },
  {
    id: 'bottom-left',
    vStart: 5,
    vEnd: 6,
    isDiagonal: true,
    slot: 0,
    accentColor: '#EF4444',
    deepColor: '#B91C1C',
    spikeCount: 5,
  },
  {
    id: 'left',
    vStart: 6,
    vEnd: 7,
    isDiagonal: false,
    accentColor: null,
    deepColor: null,
    spikeCount: 4,
  },
  {
    id: 'top-left',
    vStart: 7,
    vEnd: 0,
    isDiagonal: true,
    slot: 2,
    accentColor: '#FACC15',
    deepColor: '#CA8A04',
    spikeCount: 5,
  },
];

/** Cahaya gangsing per warna pilihan (sama dengan glow bawaan tiap slot: merah, biru, kuning, hijau). */
const GLOW_BY_COLOR_ID: Readonly<Record<PlayerColor, string>> = {
  red: '#FF4D4D',
  blue: '#38BDF8',
  yellow: '#FDE047',
  green: '#4ADE80',
};

/** Blueprint gangsing memakai `lightColor` sebagai warna terang, dipetakan ke `outline` milik paintSlot. */
const paintTop = (bp: PlayerBlueprint, colors: SlotColors, index: number): PlayerBlueprint => {
  const picked = colors?.[index];
  const painted = paintSlot({ ...bp, outline: bp.lightColor }, colors, index);
  return {
    ...bp,
    color: painted.color,
    deepColor: painted.deepColor,
    lightColor: painted.outline,
    glowColor: picked ? GLOW_BY_COLOR_ID[picked.id] : bp.glowColor,
  };
};

export const createDefaultMoves = (): PlayerMoveMap => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});

export class GangsingArenaEngine {
  state: GameState;

  private readonly playerCount: number;
  /** Warna per slot; undefined = warna bawaan game (merah, biru, kuning, hijau menurut pojok). */
  private readonly colors: SlotColors;
  private pendingEvents: GameEvent[] = [];
  private nextParticleId = 1;
  private eliminationCounter = 0;
  private lastCountdownNumber = COUNTDOWN_SECONDS + 1;

  // Spike wave state machine
  private waveIndex = 0;
  private waveTimer = 0.65;
  private waveSubStage: 'GAP' | 'WARNING' | 'ACTIVE' | 'RETRACTING' = 'GAP';
  private activeWaveWallIds: Set<WallId> = new Set();

  constructor(playerCount: number, colors?: SlotColors) {
    this.playerCount = clamp(Math.round(playerCount) || 2, 2, 4);
    // Array warna yang lebih pendek dari jumlah pemain diabaikan seluruhnya agar tidak tercampur dengan warna bawaan.
    this.colors = colors && colors.length >= this.playerCount ? colors : undefined;
    this.state = this.createInitialState(null);
  }

  restart(rematchNames: string[] | null = null): void {
    this.pendingEvents = [];
    this.nextParticleId = 1;
    this.eliminationCounter = 0;
    this.lastCountdownNumber = COUNTDOWN_SECONDS + 1;
    this.waveIndex = 0;
    this.waveTimer = 0.65;
    this.waveSubStage = 'GAP';
    this.activeWaveWallIds.clear();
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

  getUiState(): GangsingArenaUiState {
    const { state } = this;

    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      elapsed: state.elapsed,
      diagonalSpikesUnlocked: state.diagonalSpikesUnlocked,
      players: state.players.map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        deepColor: p.deepColor,
        lightColor: p.lightColor,
        hp: p.hp,
        maxHp: p.maxHp,
        alive: p.alive,
        invulnerable: p.invulnTimer > 0,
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

    // Keep all alive Gangsing spinning continuously even during COUNTDOWN and FINISHED!
    for (const p of this.state.players) {
      if (!p.alive) continue;
      p.spinAngle = (p.spinAngle + p.spinSpeed * dt) % TAU;
      p.spinSpeed += (BASE_SPIN_SPEED - p.spinSpeed) * Math.min(1, dt * 4);
      if (p.hp <= 2) {
        const wobbleRate = p.hp === 1 ? 26 : 18;
        p.wobblePhase = (p.wobblePhase + wobbleRate * dt) % TAU;
      }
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
        this.state.rematch = null;
        this.pendingEvents.push({ type: 'go' });
      }
      return this.pendingEvents;
    }

    if (this.state.phase === 'FINISHED') {
      this.state.goFlash = Math.max(0, this.state.goFlash - dt);
      this.state.screenShake = Math.max(0, this.state.screenShake - dt * 2.5);
      // Let winner glide gently in the arena while celebrating
      for (const p of this.state.players) {
        if (!p.alive) continue;
        p.vx *= Math.exp(-2.2 * dt);
        p.vy *= Math.exp(-2.2 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        this.constrainTopToWalls(p, false);
      }
      this.updateParticles(dt);
      return this.pendingEvents;
    }

    // PLAYING phase
    this.state.elapsed += dt;
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);
    this.state.screenShake = Math.max(0, this.state.screenShake - dt * 3.0);

    const aliveBeforeTick = this.state.players.filter((p) => p.alive);
    if (
      !this.state.diagonalSpikesUnlocked &&
      ((this.playerCount > 2 && aliveBeforeTick.length <= 2) || this.state.elapsed >= 18)
    ) {
      this.state.diagonalSpikesUnlocked = true;
    }

    this.updateSpikeWaves(dt);
    this.updateGangsingMovement(dt, input, aliveBeforeTick);
    this.resolveGangsingClashes();

    const eliminatedThisTick: GangsingTop[] = [];
    for (const p of this.state.players) {
      if (!p.alive) continue;
      const died = this.constrainTopToWalls(p, true);
      if (died) {
        eliminatedThisTick.push(p);
      }
    }

    this.updateParticles(dt);
    this.checkRoundOutcome(eliminatedThisTick);

    return this.pendingEvents;
  }

  /**
   * Warna pojok diagonal milik `slot`. Dengan warna pilihan: slot yang dimainkan memakai warnanya,
   * pojok tanpa pemain memakai warna yang tidak terpakai (agar tidak menyerupai warna pemain mana pun).
   */
  private cornerLook(slot: number): PlayerColorInfo | null {
    const colors = this.colors;
    if (!colors) return null;
    if (slot < this.playerCount) return colors[slot];
    const used = new Set(colors.slice(0, this.playerCount).map((c) => c.id));
    const spare = COLOR_CHOICES.filter((id) => !used.has(id));
    return PLAYER_COLOR_PALETTE[spare[slot - this.playerCount]] ?? null;
  }

  private createInitialState(rematch: string[] | null): GameState {
    const walls: OctagonWall[] = WALL_SPECS.map((spec) => {
      const a = OCTAGON_VERTICES[spec.vStart];
      const b = OCTAGON_VERTICES[spec.vEnd];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      const look = spec.slot == null ? null : this.cornerLook(spec.slot);
      // Vertices are clockwise in Y-down coordinates -> inward normal towards (0,0) is (-dy, dx) / length
      let nx = -dy / length;
      let ny = dx / length;
      // Ensure normal points strictly toward (0,0)
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;
      if (midX * nx + midY * ny > 0) {
        nx = -nx;
        ny = -ny;
      }

      return {
        id: spec.id,
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        nx,
        ny,
        length,
        isDiagonal: spec.isDiagonal,
        accentColor: look ? look.color : spec.accentColor,
        deepColor: look ? look.deepColor : spec.deepColor,
        spikeCount: spec.spikeCount,
        spikeState: 'IDLE',
        spikeExtension: 0,
      };
    });

    const activeBlueprints = PLAYER_BLUEPRINTS.slice(0, this.playerCount).map((bp, i) =>
      paintTop(bp, this.colors, i),
    );

    const players: GangsingTop[] = activeBlueprints.map((bp, idx) => ({
      id: bp.id,
      slotIndex: idx,
      name: bp.name,
      shortName: bp.shortName,
      color: bp.color,
      deepColor: bp.deepColor,
      lightColor: bp.lightColor,
      glowColor: bp.glowColor,
      x: bp.spawnX,
      y: bp.spawnY,
      vx: 0,
      vy: 0,
      radius: TOP_RADIUS,
      hp: MAX_HP,
      maxHp: MAX_HP,
      alive: true,
      spinAngle: idx * 0.9,
      spinSpeed: BASE_SPIN_SPEED,
      wobblePhase: idx * 1.4,
      invulnTimer: 0,
      hitFlash: 0,
      trailTimer: 0,
      eliminatedOrder: 0,
      knockouts: 0,
      lastClashedBy: null,
      lastClashedTimer: 0,
    }));

    return {
      phase: 'COUNTDOWN',
      phaseBeforePause: null,
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      elapsed: 0,
      screenShake: 0,
      diagonalSpikesUnlocked: false,
      walls,
      players,
      particles: [],
      winnerId: null,
      rematch,
      standings: [],
    };
  }

  /**
   * Cycles wall spike waves:
   * - Alternates Top+Bottom and Left+Right.
   * - When few players remain (<= 2) or elapsed >= 18s, diagonal walls join the waves to shrink safe zones!
   */
  private updateSpikeWaves(dt: number): void {
    const tempoMultiplier = this.state.elapsed >= 32 ? 1.24 : this.state.diagonalSpikesUnlocked ? 1.12 : 1;
    this.waveTimer -= dt * tempoMultiplier;

    if (this.waveTimer <= 0) {
      if (this.waveSubStage === 'GAP') {
        this.selectNextWaveWalls();
        this.waveSubStage = 'WARNING';
        this.waveTimer = WAVE_WARNING_SEC;
        this.pendingEvents.push({ type: 'spike-warning' });
      } else if (this.waveSubStage === 'WARNING') {
        this.waveSubStage = 'ACTIVE';
        this.waveTimer = WAVE_ACTIVE_SEC;
        this.pendingEvents.push({ type: 'spike-extend' });
      } else if (this.waveSubStage === 'ACTIVE') {
        this.waveSubStage = 'RETRACTING';
        this.waveTimer = WAVE_RETRACT_SEC;
      } else {
        this.waveSubStage = 'GAP';
        this.waveTimer = WAVE_GAP_SEC;
        this.activeWaveWallIds.clear();
        this.waveIndex += 1;
      }
    }

    for (const wall of this.state.walls) {
      if (!this.activeWaveWallIds.has(wall.id)) {
        wall.spikeState = 'IDLE';
        wall.spikeExtension = Math.max(0, wall.spikeExtension - dt * 5);
        continue;
      }

      if (this.waveSubStage === 'WARNING') {
        wall.spikeState = 'WARNING';
        wall.spikeExtension = Math.min(0.26, wall.spikeExtension + dt * 1.4);
      } else if (this.waveSubStage === 'ACTIVE') {
        wall.spikeState = 'ACTIVE';
        wall.spikeExtension = Math.min(1, wall.spikeExtension + dt * 11);
      } else if (this.waveSubStage === 'RETRACTING') {
        wall.spikeState = 'RETRACTING';
        wall.spikeExtension = Math.max(0, wall.spikeExtension - dt * 4.2);
      } else {
        wall.spikeState = 'IDLE';
        wall.spikeExtension = 0;
      }
    }
  }

  private selectNextWaveWalls(): void {
    this.activeWaveWallIds.clear();
    const even = this.waveIndex % 2 === 0;

    if (even) {
      this.activeWaveWallIds.add('top');
      this.activeWaveWallIds.add('bottom');
    } else {
      this.activeWaveWallIds.add('left');
      this.activeWaveWallIds.add('right');
    }

    // Late round or <= 2 survivors: also arm diagonal corner walls to narrow safe room!
    if (this.state.diagonalSpikesUnlocked) {
      if (this.state.elapsed >= 32) {
        // Climax squeeze: all 4 diagonals activate alongside the cardinal pair!
        this.activeWaveWallIds.add('top-left');
        this.activeWaveWallIds.add('top-right');
        this.activeWaveWallIds.add('bottom-right');
        this.activeWaveWallIds.add('bottom-left');
      } else if (even) {
        this.activeWaveWallIds.add('top-left');
        this.activeWaveWallIds.add('bottom-right');
      } else {
        this.activeWaveWallIds.add('top-right');
        this.activeWaveWallIds.add('bottom-left');
      }
    }
  }

  private updateGangsingMovement(
    dt: number,
    input: GameInput,
    alivePlayers: readonly GangsingTop[],
  ): void {
    for (const top of alivePlayers) {
      top.invulnTimer = Math.max(0, top.invulnTimer - dt);
      top.hitFlash = Math.max(0, top.hitFlash - dt);
      top.lastClashedTimer = Math.max(0, top.lastClashedTimer - dt);
      if (top.lastClashedTimer <= 0) {
        top.lastClashedBy = null;
      }

      const moveVec = input.moves[top.id] ?? { x: 0, y: 0 };

      const mag = Math.hypot(moveVec.x, moveVec.y);
      const clampedMag = Math.min(1, mag);
      const ux = mag > 1e-4 ? moveVec.x / mag : 0;
      const uy = mag > 1e-4 ? moveVec.y / mag : 0;

      // Momentum/inertia acceleration + subtle Beystadium dish pull toward (0,0)
      top.vx += ux * clampedMag * MOVE_ACCEL * dt;
      top.vy += uy * clampedMag * MOVE_ACCEL * dt;

      const distFromCenter = Math.hypot(top.x, top.y);
      if (distFromCenter > 0.35) {
        top.vx -= (top.x / distFromCenter) * BOWL_GRAVITY * dt;
        top.vy -= (top.y / distFromCenter) * BOWL_GRAVITY * dt;
      }

      // Low-HP wobble drift jitter when only 1-2 hearts remain
      if (top.hp <= 2) {
        const wobbleStrength = top.hp === 1 ? 1.85 : 0.95;
        top.vx += Math.cos(top.wobblePhase) * wobbleStrength * dt;
        top.vy += Math.sin(top.wobblePhase) * wobbleStrength * dt;
      }

      // Low-friction gliding drag (preserves high knockback velocities smoothly)
      const dragFactor = Math.exp(-LINEAR_DRAG * dt);
      top.vx *= dragFactor;
      top.vy *= dragFactor;

      // Soft cap on self-driven cruising speed while still allowing faster clash knockback bursts
      const speed = Math.hypot(top.vx, top.vy);
      if (speed > MAX_CONTROL_SPEED && speed < MAX_CONTROL_SPEED + 1.2) {
        // Gentle bleed down only right near cruising threshold
        const soft = Math.exp(-0.9 * dt);
        top.vx *= soft;
        top.vy *= soft;
      }

      top.x += top.vx * dt;
      top.y += top.vy * dt;

      // Emit glowing energy & ember spark particles while gliding
      top.trailTimer -= dt * (0.75 + Math.min(2.5, speed * 0.44));
      if (top.trailTimer <= 0 && speed > 0.45) {
        top.trailTimer = 0.03;
        const moveAng = Math.atan2(top.vy, top.vx);
        for (const side of [-1, 1]) {
          const offsetAng = moveAng + Math.PI + side * 0.58;
          const px = top.x + Math.cos(offsetAng) * top.radius * 0.76;
          const py = top.y + Math.sin(offsetAng) * top.radius * 0.76;
          const tangSpd = 0.9 + Math.random() * 1.4;
          const sparkCol = side === -1 ? top.color : top.lightColor;
          this.spawnParticle(
            Math.random() < 0.48 ? 'spark' : 'trail',
            px,
            py,
            -top.vx * 0.22 + Math.cos(offsetAng + side * 0.7) * tangSpd,
            -top.vy * 0.22 + Math.sin(offsetAng + side * 0.7) * tangSpd,
            0.28 + Math.random() * 0.18,
            0.065 + Math.random() * 0.045,
            sparkCol,
          );
        }
      }
    }
  }

  /**
   * Pairwise Beyblade-style Gangsing collisions:
   * Strong metallic rebound + rotational spin repulsion + fiery clash sparks!
   */
  private resolveGangsingClashes(): void {
    const { players } = this.state;

    for (let i = 0; i < players.length; i += 1) {
      const a = players[i];
      if (!a.alive) continue;

      for (let j = i + 1; j < players.length; j += 1) {
        const b = players[j];
        if (!b.alive) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;

        if (dist >= minDist || dist < 1e-6) continue;

        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) * 0.5 + 0.01;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        // Relative velocity along collision normal
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;

        // Spinning blade repulsion guarantees a fierce knockback even on low-speed contact!
        const impactSpeed = Math.max(0, -velAlongNormal);
        const clashImpulse = Math.max(4.85, impactSpeed * 1.18 + 2.4);

        // Tangential blade grind kick from counter-rotating saw teeth
        const tx = -ny;
        const ty = nx;
        const spinKick = 1.15;

        a.vx -= nx * clashImpulse + tx * spinKick;
        a.vy -= ny * clashImpulse + ty * spinKick;
        b.vx += nx * clashImpulse + tx * spinKick;
        b.vy += ny * clashImpulse + ty * spinKick;

        a.spinSpeed = BASE_SPIN_SPEED * 1.38;
        b.spinSpeed = BASE_SPIN_SPEED * 1.38;
        a.hitFlash = 0.16;
        b.hitFlash = 0.16;
        a.lastClashedBy = b.id;
        a.lastClashedTimer = 2.6;
        b.lastClashedBy = a.id;
        b.lastClashedTimer = 2.6;

        // Contact point fiery clash sparks + shockwave ring!
        const cx = (a.x + b.x) * 0.5;
        const cy = (a.y + b.y) * 0.5;
        const intensity = clamp(clashImpulse / 8.5, 0.45, 1);
        this.state.screenShake = Math.max(this.state.screenShake, 0.24 * intensity);

        this.spawnClashSparks(cx, cy, nx, ny, intensity);
        this.pendingEvents.push({ type: 'clash', intensity });
      }
    }
  }

  /**
   * Constrains a Gangsing inside the 8 convex octagon walls and applies deadly spike hits.
   * Returns `true` if this Gangsing lost its last heart and was eliminated on this frame.
   */
  private constrainTopToWalls(top: GangsingTop, checkSpikes: boolean): boolean {
    for (const wall of this.state.walls) {
      // Signed inward distance from wall line
      const distInward = (top.x - wall.ax) * wall.nx + (top.y - wall.ay) * wall.ny;

      // Longitudinal position t (0..1) along wall segment AB
      const wx = wall.bx - wall.ax;
      const wy = wall.by - wall.ay;
      const t = ((top.x - wall.ax) * wx + (top.y - wall.ay) * wy) / (wall.length * wall.length);
      const inSpikeSpan = t >= 0.08 && t <= 0.92;

      const activeReach =
        checkSpikes && wall.spikeState === 'ACTIVE' && wall.spikeExtension >= 0.6 && inSpikeSpan
          ? SPIKE_LENGTH * wall.spikeExtension
          : 0;

      // 1. Check Active Spike Hit!
      if (activeReach > 0 && distInward < top.radius + activeReach * 0.9) {
        const contactX = top.x - wall.nx * top.radius;
        const contactY = top.y - wall.ny * top.radius;

        // Push outside spike tips & launch away from wall
        top.x += wall.nx * (top.radius + activeReach - distInward + 0.06);
        top.y += wall.ny * (top.radius + activeReach - distInward + 0.06);

        const vDotN = top.vx * wall.nx + top.vy * wall.ny;
        if (vDotN < 0) {
          top.vx -= vDotN * wall.nx;
          top.vy -= vDotN * wall.ny;
        }
        top.vx += wall.nx * 7.4;
        top.vy += wall.ny * 7.4;

        if (top.invulnTimer <= 0) {
          top.hp = Math.max(0, top.hp - 1);
          top.invulnTimer = SPIKE_INVULN_SECONDS;
          top.hitFlash = 0.42;
          this.state.screenShake = Math.max(this.state.screenShake, 0.52);

          // Small fiery explosion burst right at the spike impact (matching Images 1 & 2!)
          this.spawnSpikeExplosion(contactX, contactY, top.color);
          this.pendingEvents.push({ type: 'spike-hit', playerId: top.id, hpLeft: top.hp });

          if (top.hp <= 0) {
            top.alive = false;
            this.eliminationCounter += 1;
            top.eliminatedOrder = this.eliminationCounter;

            // Credit knockout if an opponent clashed this top into the spikes recently
            if (top.lastClashedBy) {
              const attacker = this.state.players.find((p) => p.id === top.lastClashedBy);
              if (attacker) attacker.knockouts += 1;
            }

            this.spawnEliminationExplosion(top);
            this.pendingEvents.push({ type: 'eliminate', playerId: top.id });
            return true;
          }
        }
        continue;
      }

      // 2. Standard Solid Octagon Wall Bounce
      if (distInward < top.radius) {
        const push = top.radius - distInward;
        top.x += wall.nx * push;
        top.y += wall.ny * push;

        const vDotN = top.vx * wall.nx + top.vy * wall.ny;
        if (vDotN < 0) {
          top.vx -= (1 + WALL_BOUNCE) * vDotN * wall.nx;
          top.vy -= (1 + WALL_BOUNCE) * vDotN * wall.ny;

          if (-vDotN > 2.2) {
            const cx = top.x - wall.nx * top.radius;
            const cy = top.y - wall.ny * top.radius;
            for (let s = 0; s < 5; s += 1) {
              const ang = Math.atan2(wall.ny, wall.nx) + (Math.random() - 0.5) * 1.4;
              const spd = 1.6 + Math.random() * 2.5;
              this.spawnParticle(
                'spark',
                cx,
                cy,
                Math.cos(ang) * spd,
                Math.sin(ang) * spd,
                0.24,
                0.07,
                '#FEF08A',
              );
            }
            this.pendingEvents.push({ type: 'wall-bounce' });
          }
        }
      }
    }

    return false;
  }

  private checkRoundOutcome(eliminatedThisTick: readonly GangsingTop[]): void {
    const survivors = this.state.players.filter((p) => p.alive);
    if (survivors.length > 1) return;

    if (survivors.length === 1) {
      this.declareWinner(survivors[0]);
      return;
    }

    // Rare exact-same-frame simultaneous double-KO: trigger automatic RematchBanner!
    const tiedNames =
      eliminatedThisTick.length >= 2
        ? eliminatedThisTick.map((p) => p.name)
        : this.state.players.slice(0, 2).map((p) => p.name);
    this.pendingEvents.push({ type: 'rematch', names: tiedNames });
    const rematchEvents = [...this.pendingEvents];
    this.restart(tiedNames);
    this.pendingEvents = rematchEvents;
  }

  private declareWinner(winner: GangsingTop): void {
    this.state.phase = 'FINISHED';
    this.state.winnerId = winner.id;

    // Retract all spikes cleanly when round finishes
    for (const wall of this.state.walls) {
      wall.spikeState = 'RETRACTING';
    }

    const sorted = [...this.state.players].sort((a, b) => {
      if (a.id === winner.id) return -1;
      if (b.id === winner.id) return 1;
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      // Later elimination ranks higher
      return b.eliminatedOrder - a.eliminatedOrder;
    });

    this.state.standings = sorted.map((p, idx): GangsingStanding => ({
      id: p.id,
      rank: idx + 1,
      name: p.name,
      shortName: p.shortName,
      color: p.color,
      lightColor: p.lightColor,
      hp: p.hp,
      maxHp: p.maxHp,
      knockouts: p.knockouts,
      isWinner: p.id === winner.id,
    }));

    // Celebratory star & confetti burst around the victorious Gangsing!
    const palette = [winner.color, winner.lightColor, '#FACC15', '#38BDF8', '#FFFFFF'];
    for (let i = 0; i < 42; i += 1) {
      const ang = (i / 42) * TAU + Math.random() * 0.2;
      const spd = 2.0 + Math.random() * 5.2;
      this.spawnParticle(
        'confetti',
        winner.x,
        winner.y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        1.35 + Math.random() * 0.7,
        0.13 + Math.random() * 0.08,
        palette[i % palette.length],
      );
    }

    this.pendingEvents.push({ type: 'finish', winnerId: winner.id });
  }

  private spawnClashSparks(
    cx: number,
    cy: number,
    nx: number,
    ny: number,
    intensity: number,
  ): void {
    const tx = -ny;
    const ty = nx;
    const count = Math.round(12 + intensity * 10);

    this.spawnParticle('ring', cx, cy, 0, 0, 0.26, 0.22, '#FEF08A');

    for (let i = 0; i < count; i += 1) {
      // Shoot sparks predominantly along the tangent plane of the clashing blades!
      const side = i % 2 === 0 ? 1 : -1;
      const spread = (Math.random() - 0.5) * 1.15;
      const baseAng = Math.atan2(ty * side, tx * side) + spread;
      const spd = (3.4 + Math.random() * 5.6) * (0.75 + intensity * 0.45);
      const col = i % 3 === 0 ? '#FFFFFF' : i % 3 === 1 ? '#FDE047' : '#FB923C';
      this.spawnParticle(
        'spark',
        cx,
        cy,
        Math.cos(baseAng) * spd,
        Math.sin(baseAng) * spd,
        0.24 + Math.random() * 0.18,
        0.07 + Math.random() * 0.06,
        col,
      );
    }
  }

  private spawnSpikeExplosion(x: number, y: number, playerColor: string): void {
    this.spawnParticle('ring', x, y, 0, 0, 0.36, 0.28, '#FDE047');
    // Fiery puff clouds
    for (let i = 0; i < 8; i += 1) {
      const ang = Math.random() * TAU;
      const spd = 0.8 + Math.random() * 2.4;
      this.spawnParticle(
        'explosion',
        x + (Math.random() - 0.5) * 0.25,
        y + (Math.random() - 0.5) * 0.25,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.38 + Math.random() * 0.16,
        0.34 + Math.random() * 0.22,
        i % 2 === 0 ? '#FEF08A' : '#F97316',
      );
    }
    // High-speed sparks
    for (let i = 0; i < 14; i += 1) {
      const ang = Math.random() * TAU;
      const spd = 2.8 + Math.random() * 5.2;
      this.spawnParticle(
        'spark',
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.3 + Math.random() * 0.2,
        0.08 + Math.random() * 0.05,
        i % 3 === 0 ? playerColor : '#FDE047',
      );
    }
  }

  private spawnEliminationExplosion(top: GangsingTop): void {
    this.state.screenShake = 0.8;
    this.spawnParticle('ring', top.x, top.y, 0, 0, 0.55, 0.35, '#FFFFFF');
    this.spawnParticle('ring', top.x, top.y, 0, 0, 0.68, 0.2, top.color);

    // Fireball core clouds
    for (let i = 0; i < 14; i += 1) {
      const ang = Math.random() * TAU;
      const spd = 1.0 + Math.random() * 3.5;
      this.spawnParticle(
        'explosion',
        top.x,
        top.y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.5 + Math.random() * 0.25,
        0.42 + Math.random() * 0.28,
        i % 2 === 0 ? '#FEF08A' : '#FB923C',
      );
    }

    // Shattered metallic Gangsing blade shards flying outward!
    for (let i = 0; i < 16; i += 1) {
      const ang = (i / 16) * TAU + Math.random() * 0.25;
      const spd = 3.2 + Math.random() * 5.8;
      this.spawnParticle(
        'shard',
        top.x,
        top.y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.65 + Math.random() * 0.3,
        0.16 + Math.random() * 0.08,
        i % 2 === 0 ? top.color : '#E2E8F0',
      );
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
      id: this.nextParticleId++,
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
      spin: (Math.random() - 0.5) * 16,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.state.particles.length - 1; i >= 0; i -= 1) {
      const p = this.state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-2.6 * dt);
      p.vy *= Math.exp(-2.6 * dt);
      p.rotation += p.spin * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.state.particles.splice(i, 1);
      }
    }
  }
}



