import { ARENA_CENTER_X, ARENA_CENTER_Y, PIRATE_SUMO_CONFIG } from './config';
import type { PirateSumoConfig } from './config';
import { seatFor, withPlayerSetup } from '../../src/utils/playerSetup';
import type {
  AimPreview,
  CornerSlot,
  GameEvent,
  PirateSumoState,
  PirateSumoUiState,
  PlayerId,
  PushImpulse,
  RoundSummary,
  SumoFighter,
} from './types';

interface FighterBlueprint {
  id: PlayerId;
  colorName: string;
  color: string;
  deepColor: string;
  outline: string;
  corner: CornerSlot;
  uiRotationDeg: number;
  spawnAngleRad: number;
}

/**
 * Warna & posisi pad sudut sesuai referensi map:
 * - P1 Hijau  : kiri atas   (UI diputar 180° menghadap pemain sisi atas)
 * - P2 Kuning : kanan atas  (UI diputar 180° menghadap pemain sisi atas)
 * - P3 Biru   : kiri bawah  (UI 0°)
 * - P4 Merah  : kanan bawah (UI 0°)
 */
const ALL_BLUEPRINTS: readonly FighterBlueprint[] = [
  {
    id: 'p1',
    colorName: 'Hijau',
    color: '#22C55E',
    deepColor: '#15803D',
    outline: '#DCFCE7',
    corner: 'top-left',
    uiRotationDeg: 180,
    spawnAngleRad: (-3 * Math.PI) / 4,
  },
  {
    id: 'p2',
    colorName: 'Kuning',
    color: '#FACC15',
    deepColor: '#B45309',
    outline: '#FEF9C3',
    corner: 'top-right',
    uiRotationDeg: 180,
    spawnAngleRad: -Math.PI / 4,
  },
  {
    id: 'p3',
    colorName: 'Biru',
    color: '#3B82F6',
    deepColor: '#1D4ED8',
    outline: '#DBEAFE',
    corner: 'bottom-left',
    uiRotationDeg: 0,
    spawnAngleRad: (3 * Math.PI) / 4,
  },
  {
    id: 'p4',
    colorName: 'Merah',
    color: '#EF4444',
    deepColor: '#B91C1C',
    outline: '#FEE2E2',
    corner: 'bottom-right',
    uiRotationDeg: 0,
    spawnAngleRad: Math.PI / 4,
  },
];

const COUNTDOWN_STEP_SECONDS = 0.72;
const FALL_DURATION_SECONDS = 0.75;
const MAX_PARTICLES = 64;

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const emptyAims = (): Record<PlayerId, AimPreview> => ({
  p1: { active: false, dirX: 0, dirY: 0, power: 0 },
  p2: { active: false, dirX: 0, dirY: 0, power: 0 },
  p3: { active: false, dirX: 0, dirY: 0, power: 0 },
  p4: { active: false, dirX: 0, dirY: 0, power: 0 },
});

/**
 * Memilih slot pemain sesuai jumlah yang dipilih:
 * - 2 pemain: kiri atas (Hijau) & kanan bawah (Merah) — berhadapan diagonal.
 * - 3 pemain: kiri atas (Hijau), kanan atas (Kuning), kiri bawah (Biru).
 * - 4 pemain: keempat sudut penuh.
 */
function selectBlueprints(playerCount: number): readonly FighterBlueprint[] {
  const count = clamp(Math.round(playerCount), 2, 4);
  return withPlayerSetup(ALL_BLUEPRINTS).slice(0, count);
}

const SPAWN_ANGLE_BY_SEAT: Record<CornerSlot, number> = {
  'top-left': (-3 * Math.PI) / 4,
  'top-right': -Math.PI / 4,
  'bottom-left': (3 * Math.PI) / 4,
  'bottom-right': Math.PI / 4,
};

/**
 * Engine simulasi murni Pirate Sumo (bebas DOM/Canvas, dapat diuji secara headless).
 */
export class PirateSumoEngine {
  readonly config: PirateSumoConfig;
  readonly playerCount: number;
  private readonly blueprints: readonly FighterBlueprint[];
  state: PirateSumoState;
  private pendingEvents: GameEvent[] = [];
  private nextPowerUpId = 1;
  private collideFxCooldown = 0;

  constructor(playerCount?: number, overrides?: Partial<PirateSumoConfig>) {
    this.config = { ...PIRATE_SUMO_CONFIG, ...overrides };
    this.playerCount = clamp(Math.round(playerCount ?? this.config.defaultPlayers), 2, 4);
    this.blueprints = selectBlueprints(this.playerCount);
    this.state = this.createMatchState();
  }

  restart(): void {
    this.pendingEvents = [];
    this.nextPowerUpId = 1;
    this.state = this.createMatchState();
  }

  setPaused(paused: boolean): void {
    if (this.state.phase === 'FINISHED') return;
    if (paused && this.state.phase !== 'PAUSED') {
      this.state.phase = 'PAUSED';
    } else if (!paused && this.state.phase === 'PAUSED') {
      if (this.state.roundSummary) this.state.phase = 'ROUND_END';
      else if (this.state.countdown > 0) this.state.phase = 'COUNTDOWN';
      else this.state.phase = 'PLAYING';
    }
  }

  /** Memperbarui pratinjau arah panah saat jari pemain sedang menggeser pad. */
  setAim(playerId: PlayerId, aim: AimPreview): void {
    const fighter = this.state.fighters.find((f) => f.id === playerId);
    if (!fighter || !fighter.alive || this.state.phase !== 'PLAYING') {
      this.state.aims[playerId] = { active: false, dirX: 0, dirY: 0, power: 0 };
      return;
    }
    this.state.aims[playerId] = aim;
    if (aim.active && aim.power > 0.05) {
      fighter.facingAngle = Math.atan2(aim.dirY, aim.dirX);
    }
  }

  /** Menerapkan dorongan (push impulse) ke sumo saat jari dilepas dari pad. */
  applyPush(playerId: PlayerId, impulse: PushImpulse): boolean {
    if (this.state.phase !== 'PLAYING') return false;
    const fighter = this.state.fighters.find((f) => f.id === playerId);
    if (!fighter || !fighter.alive) return false;
    if (fighter.pushCooldown > 0) return false;

    const len = Math.hypot(impulse.dirX, impulse.dirY);
    const power = clamp(impulse.power, 0, 1);
    if (len < 0.001 || power <= 0) return false;

    const nx = impulse.dirX / len;
    const ny = impulse.dirY / len;
    const boost = fighter.hasPowerUp ? this.config.powerUpBoostMultiplier : 1;
    const force = this.config.maxPushForce * power * boost;

    fighter.vx += (nx * force) / fighter.mass;
    fighter.vy += (ny * force) / fighter.mass;
    fighter.facingAngle = Math.atan2(ny, nx);
    fighter.hasPowerUp = false;
    fighter.pushCooldown = 0.14;
    this.state.aims[playerId] = { active: false, dirX: 0, dirY: 0, power: 0 };

    // Partikel debu kayu di belakang kaki sumo saat mendorong
    for (let i = 0; i < 6; i += 1) {
      const spread = (Math.random() - 0.5) * 0.8;
      const a = Math.atan2(-ny, -nx) + spread;
      const spd = 45 + Math.random() * 85 * power;
      this.spawnParticle({
        x: fighter.x - nx * fighter.radius * 0.7,
        y: fighter.y - ny * fighter.radius * 0.7,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 5 + Math.random() * 5,
        maxSize: 16,
        life: 0.34,
        maxLife: 0.34,
        color: '#FDE68A',
        kind: 'dust',
      });
    }

    this.pendingEvents.push({ type: 'push', playerId, power });
    return true;
  }

  drainEvents(): GameEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents;
    this.pendingEvents = [];
    return copy;
  }

  getUiState(): PirateSumoUiState {
    const aliveCount = this.state.fighters.filter((f) => f.alive).length;
    const finalWinners = this.state.finalWinnerIds
      .map((id) => this.state.fighters.find((f) => f.id === id))
      .filter((f): f is SumoFighter => f !== undefined)
      .map((f) => ({ id: f.id, colorName: f.colorName, color: f.color, score: f.score }));

    const showHint =
      this.state.phase === 'PLAYING' &&
      this.state.round === 1 &&
      this.state.roundElapsed < 5;

    const activeTotal = this.state.tieBreakerIds
      ? this.state.tieBreakerIds.length
      : this.playerCount;
    const rematchNames = this.state.tieBreakerIds
      ? this.state.fighters
          .filter((f) => this.state.tieBreakerIds?.includes(f.id))
          .map((f) => f.colorName)
      : null;

    return {
      phase: this.state.phase,
      round: this.state.round,
      totalRounds: this.config.totalRounds,
      isTieBreaker: this.state.isTieBreaker,
      rematchNames,
      countdown: this.state.countdown,
      goFlash: this.state.goFlash,
      roundTimeLeft: Math.max(0, Math.ceil(this.state.roundTimeLeft)),
      aliveCount,
      totalPlayers: activeTotal,
      showHint,
      fighters: this.state.fighters.map((f) => ({
        id: f.id,
        colorName: f.colorName,
        color: f.color,
        deepColor: f.deepColor,
        outline: f.outline,
        corner: f.corner,
        uiRotationDeg: f.uiRotationDeg,
        alive: f.alive,
        score: f.score,
        hasPowerUp: f.hasPowerUp,
      })),
      roundSummary: this.state.roundSummary,
      finalWinners,
    };
  }

  step(rawDt: number): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    if (dt <= 0 || this.state.phase === 'PAUSED') return;

    this.state.elapsed += dt;
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);
    this.collideFxCooldown = Math.max(0, this.collideFxCooldown - dt);
    if (this.state.shakeTime > 0) {
      this.state.shakeTime = Math.max(0, this.state.shakeTime - dt);
    }

    this.updateParticles(dt);

    if (this.state.phase === 'COUNTDOWN') {
      this.state.countdownTimer -= dt;
      if (this.state.countdownTimer <= 0) {
        this.state.countdown -= 1;
        if (this.state.countdown > 0) {
          this.state.countdownTimer = COUNTDOWN_STEP_SECONDS;
          this.pendingEvents.push({ type: 'countdown', value: this.state.countdown });
        } else {
          this.state.phase = 'PLAYING';
          this.state.goFlash = 0.72;
          this.pendingEvents.push({ type: 'go' });
        }
      }
      return;
    }

    if (this.state.phase === 'ROUND_END') {
      this.updateFallingFighters(dt);
      this.state.roundEndTimer -= dt;
      if (this.state.roundEndTimer <= 0) {
        if (this.state.round >= this.config.totalRounds) {
          this.resolveMatchOrTieBreaker();
        } else {
          this.startNextRound(null);
        }
      }
      return;
    }

    if (this.state.phase === 'FINISHED') {
      this.updateFallingFighters(dt);
      return;
    }

    // Fase PLAYING
    this.state.roundElapsed += dt;
    this.state.roundTimeLeft = Math.max(0, this.state.roundTimeLeft - dt);

    // Variasi opsional: arena menyusut
    if (this.config.enableShrinkingArena) {
      this.state.currentArenaRadius = Math.max(
        this.config.minArenaRadius,
        this.state.currentArenaRadius - this.config.shrinkRatePerSecond * dt,
      );
    }

    // Variasi opsional: power-up
    if (this.config.enablePowerUps) {
      this.updatePowerUps(dt);
    }

    this.updateFighters(dt);
    this.resolveFighterCollisions();
    if (this.config.enableCenterObstacle) {
      this.resolveCenterObstacle();
    }
    this.checkRingOut();
    this.checkRoundEnd();
  }

  private createMatchState(): PirateSumoState {
    const fighters = this.createFighters(null, null);
    return {
      phase: 'COUNTDOWN',
      elapsed: 0,
      round: 1,
      isTieBreaker: false,
      tieBreakerIds: null,
      roundElapsed: 0,
      roundTimeLeft: this.config.roundDurationSeconds,
      countdown: this.config.countdownSeconds,
      countdownTimer: COUNTDOWN_STEP_SECONDS,
      goFlash: 0,
      roundEndTimer: 0,
      currentArenaRadius: this.config.arenaRadius,
      earlyKoBonusClaimed: false,
      earlyKoBonusWinnerId: null,
      shakeTime: 0,
      shakeIntensity: 0,
      fighters,
      aims: emptyAims(),
      powerUps: [],
      powerUpSpawnTimer: this.config.powerUpSpawnInterval * 0.6,
      particles: [],
      roundSummary: null,
      finalWinnerIds: [],
    };
  }

  private createFighters(
    previousScores: Map<PlayerId, number> | null,
    activeIds: PlayerId[] | null,
  ): SumoFighter[] {
    const spawnDist = this.config.arenaRadius * 0.56;
    return this.blueprints.map((bp) => {
      const seat: CornerSlot =
        seatFor(bp.id, this.playerCount) ??
        (this.playerCount === 2 && bp.id === 'p2' ? 'bottom-right' : bp.corner);
      const spawnAngle = SPAWN_ANGLE_BY_SEAT[seat];
      const uiRotationDeg = seat.startsWith('top') ? 180 : 0;
      const x = ARENA_CENTER_X + Math.cos(spawnAngle) * spawnDist;
      const y = ARENA_CENTER_Y + Math.sin(spawnAngle) * spawnDist;
      const participates = activeIds === null || activeIds.includes(bp.id);
      return {
        id: bp.id,
        colorName: bp.colorName,
        color: bp.color,
        deepColor: bp.deepColor,
        outline: bp.outline,
        corner: seat,
        uiRotationDeg,
        x,
        y,
        vx: 0,
        vy: 0,
        radius: this.config.sumoRadius,
        mass: this.config.sumoMass,
        facingAngle: Math.atan2(ARENA_CENTER_Y - y, ARENA_CENTER_X - x),
        alive: participates,
        falling: false,
        fallProgress: participates ? 0 : 1,
        score: previousScores?.get(bp.id) ?? 0,
        hasPowerUp: false,
        hitFlash: 0,
        pushCooldown: 0,
        lastHitBy: null,
        lastHitTimer: 0,
      };
    });
  }

  private startNextRound(tieBreakerIds: PlayerId[] | null): void {
    const scoreMap = new Map<PlayerId, number>();
    for (const f of this.state.fighters) {
      scoreMap.set(f.id, f.score);
    }
    this.state.round += 1;
    this.state.isTieBreaker = tieBreakerIds !== null;
    this.state.tieBreakerIds = tieBreakerIds;
    this.state.phase = 'COUNTDOWN';
    this.state.countdown = this.config.countdownSeconds;
    this.state.countdownTimer = COUNTDOWN_STEP_SECONDS;
    this.state.roundElapsed = 0;
    this.state.roundTimeLeft = this.config.roundDurationSeconds;
    this.state.currentArenaRadius = this.config.arenaRadius;
    this.state.earlyKoBonusClaimed = false;
    this.state.earlyKoBonusWinnerId = null;
    this.state.roundSummary = null;
    this.state.fighters = this.createFighters(scoreMap, tieBreakerIds);
    this.state.aims = emptyAims();
    this.state.powerUps = [];
    this.state.powerUpSpawnTimer = this.config.powerUpSpawnInterval * 0.6;
  }

  private updateFighters(dt: number): void {
    const dragFactor = Math.exp(-this.config.damping * dt);
    for (const f of this.state.fighters) {
      f.hitFlash = Math.max(0, f.hitFlash - dt * 4);
      f.pushCooldown = Math.max(0, f.pushCooldown - dt);
      if (f.lastHitTimer > 0) {
        f.lastHitTimer = Math.max(0, f.lastHitTimer - dt);
        if (f.lastHitTimer === 0) f.lastHitBy = null;
      }

      if (!f.alive) {
        if (f.falling && f.fallProgress < 1) {
          f.fallProgress = Math.min(1, f.fallProgress + dt / FALL_DURATION_SECONDS);
          f.x += f.vx * dt * 0.45;
          f.y += f.vy * dt * 0.45;
        }
        continue;
      }

      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vx *= dragFactor;
      f.vy *= dragFactor;

      if (Math.hypot(f.vx, f.vy) < 4) {
        f.vx = 0;
        f.vy = 0;
      }
    }
  }

  private updateFallingFighters(dt: number): void {
    for (const f of this.state.fighters) {
      if (!f.alive && f.falling && f.fallProgress < 1) {
        f.fallProgress = Math.min(1, f.fallProgress + dt / FALL_DURATION_SECONDS);
        f.x += f.vx * dt * 0.35;
        f.y += f.vy * dt * 0.35;
      }
    }
  }

  private resolveFighterCollisions(): void {
    const alive = this.state.fighters.filter((f) => f.alive);
    for (let i = 0; i < alive.length; i += 1) {
      for (let j = i + 1; j < alive.length; j += 1) {
        const a = alive[i];
        const b = alive[j];
        if (!a || !b) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;
        if (dist >= minDist) continue;

        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;
        const overlap = minDist - dist;

        // Pisahkan tumpang tindih proporsional terhadap massa
        const invMassA = 1 / a.mass;
        const invMassB = 1 / b.mass;
        const totalInvMass = invMassA + invMassB;
        a.x -= nx * overlap * (invMassA / totalInvMass);
        a.y -= ny * overlap * (invMassA / totalInvMass);
        b.x += nx * overlap * (invMassB / totalInvMass);
        b.y += ny * overlap * (invMassB / totalInvMass);

        // Hitung impuls tabrakan elastis 2D (restitution)
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal > 0) continue;

        const impulseMag =
          (-(1 + this.config.restitution) * velAlongNormal) / totalInvMass;
        const ix = impulseMag * nx;
        const iy = impulseMag * ny;

        a.vx -= ix * invMassA;
        a.vy -= iy * invMassA;
        b.vx += ix * invMassB;
        b.vy += iy * invMassB;

        // Catat pendorong terakhir untuk sistem bonus KO
        a.lastHitBy = b.id;
        a.lastHitTimer = 4.0;
        b.lastHitBy = a.id;
        b.lastHitTimer = 4.0;

        const impactSpeed = Math.abs(velAlongNormal);
        const intensity = clamp(impactSpeed / 520, 0.2, 1);
        a.hitFlash = Math.max(a.hitFlash, intensity * 0.8);
        b.hitFlash = Math.max(b.hitFlash, intensity * 0.8);

        if (impactSpeed > 150 && this.collideFxCooldown <= 0) {
          this.collideFxCooldown = 0.16;
          this.state.shakeTime = Math.max(this.state.shakeTime, 0.12);
          this.state.shakeIntensity = Math.max(this.state.shakeIntensity, 5.5 * intensity);
          const midX = (a.x + b.x) * 0.5;
          const midY = (a.y + b.y) * 0.5;
          for (let k = 0; k < 4; k += 1) {
            const ang = (Math.PI * 2 * k) / 4 + Math.random() * 0.5;
            const spd = 75 + Math.random() * 100 * intensity;
            this.spawnParticle({
              x: midX,
              y: midY,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 4 + Math.random() * 3,
              maxSize: 8,
              life: 0.22,
              maxLife: 0.22,
              color: k % 2 === 0 ? '#FEF08A' : '#FFFFFF',
              kind: 'spark',
            });
          }
          this.pendingEvents.push({ type: 'collide', intensity });
        }
      }
    }
  }

  private resolveCenterObstacle(): void {
    const obsR = this.config.centerObstacleRadius;
    for (const f of this.state.fighters) {
      if (!f.alive) continue;
      const dx = f.x - ARENA_CENTER_X;
      const dy = f.y - ARENA_CENTER_Y;
      const dist = Math.hypot(dx, dy);
      const minDist = f.radius + obsR;
      if (dist < minDist) {
        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;
        f.x = ARENA_CENTER_X + nx * minDist;
        f.y = ARENA_CENTER_Y + ny * minDist;
        const vn = f.vx * nx + f.vy * ny;
        if (vn < 0) {
          f.vx -= (1 + 0.6) * vn * nx;
          f.vy -= (1 + 0.6) * vn * ny;
        }
      }
    }
  }

  private checkRingOut(): void {
    const limit = this.state.currentArenaRadius;
    for (const f of this.state.fighters) {
      if (!f.alive) continue;
      const dist = Math.hypot(f.x - ARENA_CENTER_X, f.y - ARENA_CENTER_Y);
      if (dist > limit) {
        f.alive = false;
        f.falling = true;
        f.fallProgress = 0;
        this.state.aims[f.id] = { active: false, dirX: 0, dirY: 0, power: 0 };

        // Bonus +1 poin untuk pengeluar pertama dalam jendela waktu bonus
        if (
          !this.state.earlyKoBonusClaimed &&
          this.state.roundElapsed <= this.config.earlyKoWindowSeconds &&
          f.lastHitBy &&
          f.lastHitBy !== f.id
        ) {
          const pusher = this.state.fighters.find((p) => p.id === f.lastHitBy);
          if (pusher) {
            pusher.score += this.config.earlyKoBonusPoints;
            this.state.earlyKoBonusClaimed = true;
            this.state.earlyKoBonusWinnerId = pusher.id;
          }
        }

        // Efek cipratan air laut
        this.spawnParticle({
          x: f.x,
          y: f.y,
          vx: 0,
          vy: 0,
          size: 16,
          maxSize: 64,
          life: 0.55,
          maxLife: 0.55,
          color: '#E0F7FF',
          kind: 'ring',
        });
        for (let i = 0; i < 14; i += 1) {
          const a = (Math.PI * 2 * i) / 14 + Math.random() * 0.25;
          const spd = 65 + Math.random() * 110;
          this.spawnParticle({
            x: f.x,
            y: f.y,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            size: 5 + Math.random() * 5,
            maxSize: 10,
            life: 0.45 + Math.random() * 0.2,
            maxLife: 0.65,
            color: '#FFFFFF',
            kind: 'splash',
          });
        }

        this.state.shakeTime = Math.max(this.state.shakeTime, 0.22);
        this.state.shakeIntensity = Math.max(this.state.shakeIntensity, 9);
        this.pendingEvents.push({ type: 'fall', victimId: f.id });
      }
    }
  }

  private checkRoundEnd(): void {
    const alive = this.state.fighters.filter((f) => f.alive);
    const timeUp = this.state.roundTimeLeft <= 0;

    if (alive.length > 1 && !timeUp) return;

    let winner: SumoFighter | null = null;
    let reason: RoundSummary['reason'] = 'draw';

    if (alive.length === 1) {
      winner = alive[0];
      reason = 'last-standing';
    } else if (alive.length === 0) {
      // Semua keluar di saat bersamaan -> seri
      winner = null;
      reason = 'draw';
    } else if (timeUp) {
      // Waktu habis -> cari yang paling dekat dengan pusat arena
      const withDist = alive
        .map((f) => ({
          fighter: f,
          dist: Math.hypot(f.x - ARENA_CENTER_X, f.y - ARENA_CENTER_Y),
        }))
        .sort((a, b) => a.dist - b.dist);

      if (withDist.length >= 2 && Math.abs(withDist[0].dist - withDist[1].dist) < 0.5) {
        winner = null;
        reason = 'draw';
      } else {
        winner = withDist[0]?.fighter ?? null;
        reason = winner ? 'closest-center' : 'draw';
      }
    }

    if (winner) {
      winner.score += this.config.winPoints;
    }

    const bonusFighter = this.state.earlyKoBonusWinnerId
      ? this.state.fighters.find((f) => f.id === this.state.earlyKoBonusWinnerId) ?? null
      : null;

    const summary: RoundSummary = {
      round: this.state.round,
      winnerId: winner?.id ?? null,
      winnerColorName: winner?.colorName ?? null,
      winnerColor: winner?.color ?? null,
      reason,
      bonusWinnerName: bonusFighter ? bonusFighter.colorName : null,
    };

    this.state.roundSummary = summary;
    this.state.phase = 'ROUND_END';
    this.state.roundEndTimer = this.config.roundBannerSeconds;
    this.state.aims = emptyAims();
    this.pendingEvents.push({ type: 'round-end', summary });
  }

  private resolveMatchOrTieBreaker(): void {
    const maxScore = Math.max(...this.state.fighters.map((f) => f.score));
    const leaders = this.state.fighters.filter((f) => f.score === maxScore);

    // Jika skor tertinggi masih seri, tambah ronde penentuan hanya untuk pemain yang seri!
    if (leaders.length > 1) {
      this.startNextRound(leaders.map((l) => l.id));
      return;
    }

    this.state.finalWinnerIds = leaders.map((w) => w.id);
    this.state.phase = 'FINISHED';
    this.pendingEvents.push({ type: 'victory', winnerIds: this.state.finalWinnerIds });
  }

  private updatePowerUps(dt: number): void {
    for (const p of this.state.powerUps) {
      p.pulse += dt * 4;
    }

    this.state.powerUpSpawnTimer -= dt;
    if (this.state.powerUpSpawnTimer <= 0 && this.state.powerUps.length < 2) {
      this.state.powerUpSpawnTimer = this.config.powerUpSpawnInterval;
      const maxR = Math.max(40, this.state.currentArenaRadius * 0.65);
      const minR = this.config.enableCenterObstacle ? this.config.centerObstacleRadius + 34 : 20;
      const r = minR + Math.random() * Math.max(10, maxR - minR);
      const a = Math.random() * Math.PI * 2;
      this.state.powerUps.push({
        id: this.nextPowerUpId++,
        x: ARENA_CENTER_X + Math.cos(a) * r,
        y: ARENA_CENTER_Y + Math.sin(a) * r,
        radius: this.config.powerUpRadius,
        pulse: 0,
      });
    }

    const remaining = [];
    for (const item of this.state.powerUps) {
      let picked = false;
      for (const f of this.state.fighters) {
        if (!f.alive) continue;
        if (Math.hypot(f.x - item.x, f.y - item.y) <= f.radius + item.radius) {
          f.hasPowerUp = true;
          picked = true;
          this.pendingEvents.push({ type: 'powerup', playerId: f.id });
          break;
        }
      }
      if (!picked) remaining.push(item);
    }
    this.state.powerUps = remaining;
  }

  private spawnParticle(p: PirateSumoState['particles'][number]): void {
    if (this.state.particles.length >= MAX_PARTICLES) {
      this.state.particles.shift();
    }
    this.state.particles.push(p);
  }

  private updateParticles(dt: number): void {
    const next: PirateSumoState['particles'] = [];
    for (const p of this.state.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-3.2 * dt);
      p.vy *= Math.exp(-3.2 * dt);
      next.push(p);
    }
    this.state.particles = next;
  }
}
