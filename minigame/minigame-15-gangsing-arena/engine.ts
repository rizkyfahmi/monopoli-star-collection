import type {
  GameEvent,
  GameInput,
  GameState,
  GangsingArenaUiState,
  GangsingStanding,
  GangsingTop,
  ParticleKind,
  PlayerId,
  PlayerMoveMap,
} from './types';
import { START_GO_SECONDS } from '../startSequence';
import { seatFor, withPlayerSetup } from '../../src/utils/playerSetup';

/** Radius pulau pasir utama (satuan dunia). Di luar radius ini adalah air laut. */
export const ISLAND_RADIUS = 5.55;
/** Batas luar air laut agar gangsing yang terpental tetap terlihat di layar. */
export const MAX_WATER_RADIUS = 7.1;
/** Radius batu & pangkal pohon kelapa di tengah pulau. */
export const CENTER_OBSTACLE_RADIUS = 0.72;

export const MAX_SPIN_POWER = 100;
export const COUNTDOWN_SECONDS = 3;

const TAU = Math.PI * 2;
const TOP_RADIUS = 0.56;
const MOVE_ACCEL = 16.5;
const MAX_CONTROL_SPEED = 6.35;
const LINEAR_DRAG = 1.38;
const WATER_EXTRA_DRAG = 1.85;
const ROCK_BOUNCE = 0.82;
const BASE_SPIN_SPEED = 18.5;
const MAX_PARTICLES = 460;

/** Pengurangan kekuatan putaran (% per detik) saat menyentuh air. */
const WATER_DRAIN_MIN = 22;
const WATER_DRAIN_EXTRA = 24;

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
 * 4 Gangsing berwarna yang ditempatkan di 4 kuadran pulau pasir:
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
    spawnX: -2.55,
    spawnY: 2.25,
  },
  {
    id: 'player-2',
    name: 'Pemain 2',
    shortName: 'P2',
    color: '#29B6F6',
    deepColor: '#0277BD',
    lightColor: '#B3E5FC',
    glowColor: '#38BDF8',
    spawnX: 2.55,
    spawnY: -2.25,
  },
  {
    id: 'player-3',
    name: 'Pemain 3',
    shortName: 'P3',
    color: '#FACC15',
    deepColor: '#A16207',
    lightColor: '#FEF08A',
    glowColor: '#FDE047',
    spawnX: -2.55,
    spawnY: -2.25,
  },
  {
    id: 'player-4',
    name: 'Pemain 4',
    shortName: 'P4',
    color: '#22C55E',
    deepColor: '#15803D',
    lightColor: '#BBF7D0',
    glowColor: '#4ADE80',
    spawnX: 2.55,
    spawnY: 2.25,
  },
];

export const createDefaultMoves = (): PlayerMoveMap => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});

export class GangsingArenaEngine {
  state: GameState;

  private readonly playerCount: number;
  private pendingEvents: GameEvent[] = [];
  private nextParticleId = 1;
  private eliminationCounter = 0;
  private lastCountdownNumber = COUNTDOWN_SECONDS + 1;

  constructor(playerCount: number) {
    this.playerCount = clamp(Math.round(playerCount) || 2, 2, 4);
    this.state = this.createInitialState(null);
  }

  restart(rematchNames: string[] | null = null): void {
    this.pendingEvents = [];
    this.nextParticleId = 1;
    this.eliminationCounter = 0;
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

  getUiState(): GangsingArenaUiState {
    const { state } = this;

    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      elapsed: state.elapsed,
      players: state.players.map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        deepColor: p.deepColor,
        lightColor: p.lightColor,
        spinPower: p.spinPower,
        maxSpinPower: p.maxSpinPower,
        inWater: p.inWater,
        alive: p.alive,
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

    // Gangsing terus berputar sesuai kekuatan putaran saat ini
    for (const p of this.state.players) {
      if (!p.alive) continue;
      const ratio = clamp(p.spinPower / p.maxSpinPower, 0, 1);
      const targetSpin = BASE_SPIN_SPEED * (0.28 + 0.72 * ratio);
      p.spinAngle = (p.spinAngle + p.spinSpeed * dt) % TAU;
      p.spinSpeed += (targetSpin - p.spinSpeed) * Math.min(1, dt * 4);
      if (p.spinPower <= 35 || p.inWater) {
        const wobbleRate = p.spinPower <= 18 ? 26 : 18;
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
      for (const p of this.state.players) {
        if (!p.alive) continue;
        p.vx *= Math.exp(-2.2 * dt);
        p.vy *= Math.exp(-2.2 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        this.resolveCenterObstacle(p);
        this.clampToOuterWater(p);
      }
      this.updateParticles(dt);
      return this.pendingEvents;
    }

    // PLAYING phase
    this.state.elapsed += dt;
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);
    this.state.screenShake = Math.max(0, this.state.screenShake - dt * 3.0);

    const aliveBeforeTick = this.state.players.filter((p) => p.alive);
    this.updateGangsingMovement(dt, input, aliveBeforeTick);
    this.resolveGangsingClashes();

    const eliminatedThisTick: GangsingTop[] = [];
    for (const p of this.state.players) {
      if (!p.alive) continue;
      this.resolveCenterObstacle(p);
      this.clampToOuterWater(p);
      const died = this.updateWaterDrain(p, dt);
      if (died) {
        eliminatedThisTick.push(p);
      }
    }

    this.updateParticles(dt);
    this.checkRoundOutcome(eliminatedThisTick);

    return this.pendingEvents;
  }

  private createInitialState(rematch: string[] | null): GameState {
    const bps = withPlayerSetup(PLAYER_BLUEPRINTS);
    const activeBlueprints = bps.slice(0, this.playerCount);
    const spawnBySeat = {
      'top-left': { x: -2.55, y: -2.25 },
      'top-right': { x: 2.55, y: -2.25 },
      'bottom-left': { x: -2.55, y: 2.25 },
      'bottom-right': { x: 2.55, y: 2.25 },
    } as const;

    const players: GangsingTop[] = activeBlueprints.map((bp, idx) => {
      const seat = seatFor(bp.id, this.playerCount);
      const spawn = seat ? spawnBySeat[seat] : { x: bp.spawnX, y: bp.spawnY };
      return {
        id: bp.id,
        slotIndex: idx,
        name: bp.name,
        shortName: bp.shortName,
        color: bp.color,
        deepColor: bp.deepColor,
        lightColor: bp.lightColor,
        glowColor: bp.glowColor,
        x: spawn.x,
        y: spawn.y,
      vx: 0,
      vy: 0,
      radius: TOP_RADIUS,
      spinPower: MAX_SPIN_POWER,
      maxSpinPower: MAX_SPIN_POWER,
      inWater: false,
      alive: true,
      spinAngle: idx * 0.9,
      spinSpeed: BASE_SPIN_SPEED,
      wobblePhase: idx * 1.4,
      hitFlash: 0,
      trailTimer: 0,
      splashTimer: 0,
      eliminatedOrder: 0,
      knockouts: 0,
      lastClashedBy: null,
      lastClashedTimer: 0,
    };
    });

    return {
      phase: 'COUNTDOWN',
      phaseBeforePause: null,
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      elapsed: 0,
      screenShake: 0,
      islandRadius: ISLAND_RADIUS,
      centerObstacleRadius: CENTER_OBSTACLE_RADIUS,
      players,
      particles: [],
      winnerId: null,
      rematch,
      standings: [],
    };
  }

  private updateGangsingMovement(
    dt: number,
    input: GameInput,
    alivePlayers: readonly GangsingTop[],
  ): void {
    for (const top of alivePlayers) {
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

      // Akselerasi sedikit berkurang bila di dalam air
      const accel = top.inWater ? MOVE_ACCEL * 0.78 : MOVE_ACCEL;
      top.vx += ux * clampedMag * accel * dt;
      top.vy += uy * clampedMag * accel * dt;

      // Getaran saat kekuatan putaran rendah (<= 30%)
      if (top.spinPower <= 30) {
        const wobbleStrength = top.spinPower <= 15 ? 1.85 : 0.95;
        top.vx += Math.cos(top.wobblePhase) * wobbleStrength * dt;
        top.vy += Math.sin(top.wobblePhase) * wobbleStrength * dt;
      }

      const totalDrag = LINEAR_DRAG + (top.inWater ? WATER_EXTRA_DRAG : 0);
      const dragFactor = Math.exp(-totalDrag * dt);
      top.vx *= dragFactor;
      top.vy *= dragFactor;

      const speed = Math.hypot(top.vx, top.vy);
      if (speed > MAX_CONTROL_SPEED && speed < MAX_CONTROL_SPEED + 1.2) {
        const soft = Math.exp(-0.9 * dt);
        top.vx *= soft;
        top.vy *= soft;
      }

      top.x += top.vx * dt;
      top.y += top.vy * dt;

      // Jejak debu pasir / percikan energi saat melaju di pulau
      top.trailTimer -= dt * (0.75 + Math.min(2.5, speed * 0.44));
      if (top.trailTimer <= 0 && speed > 0.45 && !top.inWater) {
        top.trailTimer = 0.035;
        const moveAng = Math.atan2(top.vy, top.vx);
        for (const side of [-1, 1]) {
          const offsetAng = moveAng + Math.PI + side * 0.58;
          const px = top.x + Math.cos(offsetAng) * top.radius * 0.72;
          const py = top.y + Math.sin(offsetAng) * top.radius * 0.72;
          const tangSpd = 0.8 + Math.random() * 1.2;
          this.spawnParticle(
            Math.random() < 0.4 ? 'spark' : 'trail',
            px,
            py,
            -top.vx * 0.2 + Math.cos(offsetAng + side * 0.7) * tangSpd,
            -top.vy * 0.2 + Math.sin(offsetAng + side * 0.7) * tangSpd,
            0.24 + Math.random() * 0.16,
            0.06 + Math.random() * 0.04,
            side === -1 ? top.color : '#FEF3C7',
          );
        }
      }
    }
  }

  /**
   * Benturan antar gangsing: dorongan pantulan kuat + percikan api logam!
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

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;

        const impactSpeed = Math.max(0, -velAlongNormal);
        const clashImpulse = Math.max(5.1, impactSpeed * 1.22 + 2.55);

        const tx = -ny;
        const ty = nx;
        const spinKick = 1.1;

        a.vx -= nx * clashImpulse + tx * spinKick;
        a.vy -= ny * clashImpulse + ty * spinKick;
        b.vx += nx * clashImpulse + tx * spinKick;
        b.vy += ny * clashImpulse + ty * spinKick;

        a.spinSpeed = Math.max(a.spinSpeed, BASE_SPIN_SPEED * 1.35);
        b.spinSpeed = Math.max(b.spinSpeed, BASE_SPIN_SPEED * 1.35);
        a.hitFlash = 0.16;
        b.hitFlash = 0.16;
        a.lastClashedBy = b.id;
        a.lastClashedTimer = 3.2;
        b.lastClashedBy = a.id;
        b.lastClashedTimer = 3.2;

        const cx = (a.x + b.x) * 0.5;
        const cy = (a.y + b.y) * 0.5;
        const intensity = clamp(clashImpulse / 8.5, 0.45, 1);
        this.state.screenShake = Math.max(this.state.screenShake, 0.22 * intensity);

        this.spawnClashSparks(cx, cy, nx, ny, intensity);
        this.pendingEvents.push({ type: 'clash', intensity });
      }
    }
  }

  /** Pantulan terhadap batu & pangkal pohon kelapa di tengah pulau. */
  private resolveCenterObstacle(top: GangsingTop): void {
    const minDist = CENTER_OBSTACLE_RADIUS + top.radius;
    const dist = Math.hypot(top.x, top.y);
    if (dist >= minDist) return;

    const nx = dist > 1e-5 ? top.x / dist : 1;
    const ny = dist > 1e-5 ? top.y / dist : 0;
    top.x = nx * minDist;
    top.y = ny * minDist;

    const vDotN = top.vx * nx + top.vy * ny;
    if (vDotN < 0) {
      top.vx -= (1 + ROCK_BOUNCE) * vDotN * nx;
      top.vy -= (1 + ROCK_BOUNCE) * vDotN * ny;
      if (-vDotN > 2.0) {
        const cx = nx * CENTER_OBSTACLE_RADIUS;
        const cy = ny * CENTER_OBSTACLE_RADIUS;
        for (let s = 0; s < 5; s += 1) {
          const ang = Math.atan2(ny, nx) + (Math.random() - 0.5) * 1.4;
          const spd = 1.5 + Math.random() * 2.2;
          this.spawnParticle('spark', cx, cy, Math.cos(ang) * spd, Math.sin(ang) * spd, 0.24, 0.06, '#FEF08A');
        }
        this.pendingEvents.push({ type: 'wall-bounce' });
      }
    }
  }

  /** Menjaga gangsing agar tidak keluar jauh dari batas layar lautan. */
  private clampToOuterWater(top: GangsingTop): void {
    const maxDist = MAX_WATER_RADIUS - top.radius;
    const dist = Math.hypot(top.x, top.y);
    if (dist <= maxDist) return;

    const nx = top.x / dist;
    const ny = top.y / dist;
    top.x = nx * maxDist;
    top.y = ny * maxDist;

    const vDotN = top.vx * nx + top.vy * ny;
    if (vDotN > 0) {
      top.vx -= 1.35 * vDotN * nx;
      top.vy -= 1.35 * vDotN * ny;
    }
  }

  /**
   * Mengecek apakah gangsing menyentuh air laut di luar tepi pulau.
   * Jika menyentuh air, kekuatan putaran berkurang terus-menerus hingga 0% (gugur).
   */
  private updateWaterDrain(top: GangsingTop, dt: number): boolean {
    const dist = Math.hypot(top.x, top.y);
    const waterEdge = ISLAND_RADIUS - top.radius * 0.22;
    const wasInWater = top.inWater;
    top.inWater = dist > waterEdge;

    if (!top.inWater) {
      top.splashTimer = 0;
      return false;
    }

    const depthRatio = clamp((dist - waterEdge) / 1.35, 0, 1);
    const drainRate = WATER_DRAIN_MIN + depthRatio * WATER_DRAIN_EXTRA;
    top.spinPower = Math.max(0, top.spinPower - drainRate * dt);

    if (!wasInWater) {
      this.spawnWaterSplash(top.x, top.y, 10);
      this.pendingEvents.push({ type: 'water-splash', playerId: top.id });
    }

    top.splashTimer -= dt;
    if (top.splashTimer <= 0) {
      top.splashTimer = 0.085;
      this.spawnWaterSplash(top.x, top.y, 4);
    }

    if (top.spinPower <= 0) {
      top.alive = false;
      this.eliminationCounter += 1;
      top.eliminatedOrder = this.eliminationCounter;

      if (top.lastClashedBy) {
        const attacker = this.state.players.find((p) => p.id === top.lastClashedBy);
        if (attacker) attacker.knockouts += 1;
      }

      this.spawnEliminationSplash(top);
      this.pendingEvents.push({ type: 'eliminate', playerId: top.id });
      return true;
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

    const sorted = [...this.state.players].sort((a, b) => {
      if (a.id === winner.id) return -1;
      if (b.id === winner.id) return 1;
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.eliminatedOrder - a.eliminatedOrder;
    });

    this.state.standings = sorted.map((p, idx): GangsingStanding => ({
      id: p.id,
      rank: idx + 1,
      name: p.name,
      shortName: p.shortName,
      color: p.color,
      lightColor: p.lightColor,
      spinPower: Math.round(p.spinPower),
      maxSpinPower: p.maxSpinPower,
      knockouts: p.knockouts,
      isWinner: p.id === winner.id,
    }));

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

  private spawnWaterSplash(x: number, y: number, count: number): void {
    this.spawnParticle('ring', x, y, 0, 0, 0.36, 0.32, '#E0F7FA');
    for (let i = 0; i < count; i += 1) {
      const ang = Math.random() * TAU;
      const spd = 1.2 + Math.random() * 2.8;
      this.spawnParticle(
        'splash',
        x + (Math.random() - 0.5) * 0.22,
        y + (Math.random() - 0.5) * 0.22,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.3 + Math.random() * 0.22,
        0.08 + Math.random() * 0.08,
        i % 2 === 0 ? '#FFFFFF' : '#7DD3FC',
      );
    }
  }

  private spawnEliminationSplash(top: GangsingTop): void {
    this.state.screenShake = Math.max(this.state.screenShake, 0.55);
    this.spawnParticle('ring', top.x, top.y, 0, 0, 0.55, 0.55, '#E0F7FA');
    this.spawnParticle('ring', top.x, top.y, 0, 0, 0.42, 0.38, top.lightColor);

    for (let i = 0; i < 22; i += 1) {
      const ang = Math.random() * TAU;
      const spd = 1.6 + Math.random() * 4.4;
      this.spawnParticle(
        'splash',
        top.x,
        top.y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        0.45 + Math.random() * 0.3,
        0.12 + Math.random() * 0.1,
        i % 3 === 0 ? '#FFFFFF' : i % 3 === 1 ? '#67E8F9' : top.lightColor,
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
    const list = this.state.particles;
    if (list.length >= MAX_PARTICLES) {
      list.splice(0, list.length - MAX_PARTICLES + 1);
    }
    list.push({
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
      spin: (Math.random() - 0.5) * 14,
    });
  }

  private updateParticles(dt: number): void {
    const list = this.state.particles;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const pt = list[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      const drag = pt.kind === 'confetti' ? 1.8 : pt.kind === 'splash' ? 3.2 : 2.6;
      const factor = Math.exp(-drag * dt);
      pt.vx *= factor;
      pt.vy *= factor;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.rotation += pt.spin * dt;
    }
  }
}
