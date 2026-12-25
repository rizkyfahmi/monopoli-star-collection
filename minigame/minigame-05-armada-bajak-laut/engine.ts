import { ARMADA_MAP, SHIP_BLUEPRINTS, WORLD_HEIGHT, WORLD_WIDTH } from './map';
import { seatFor, withPlayerSetup } from '../../src/utils/playerSetup';
import type {
  ArmadaGameState,
  ArmadaUiState,
  Cannonball,
  GameEvent,
  GameMap,
  JoystickInput,
  PlayerId,
  Ship,
} from './types';

export const SHIP_RADIUS = 30;
export const SHIP_MAX_HP = 3;
export const STICK_DEAD_ZONE = 0.15;
export const STICK_FIRE_THRESHOLD = 0.3;
export const FIRE_COOLDOWN_SECONDS = 0.8;

const FORWARD_MAX_SPEED = 252;
const TURN_LERP_RATE = 10; // smooth directional turn toward joystick angle
const WATER_DRAG = 5.2;
const CANNONBALL_SPEED = 540;
const CANNONBALL_RADIUS = 8;
const CANNONBALL_MAX_DISTANCE = 640;
const HINT_DURATION_SECONDS = 5;
const COUNTDOWN_STEP_SECONDS = 0.72;
const SINK_DURATION_SECONDS = 1.45;
const MAX_PARTICLES = 360;

export type InputMap = Record<PlayerId, JoystickInput>;

export const createEmptyInputs = (): InputMap => ({
  p1: { x: 0, y: 0, active: false },
  p2: { x: 0, y: 0, active: false },
  p3: { x: 0, y: 0, active: false },
  p4: { x: 0, y: 0, active: false },
});

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const normalizeAngle = (angle: number): number => {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/**
 * Pure simulation engine for Armada Bajak Laut (zero DOM / Canvas dependencies).
 * Can be stepped and unit-tested headlessly.
 */
export class ArmadaEngine {
  readonly map: GameMap;
  readonly playerCount: number;
  state: ArmadaGameState;
  private nextBallId = 1;
  private pendingEvents: GameEvent[] = [];
  private bounds = { minX: 0, minY: 0, maxX: WORLD_WIDTH, maxY: WORLD_HEIGHT };

  constructor(playerCount = 4, map: GameMap = ARMADA_MAP) {
    this.map = map;
    this.playerCount = clamp(Math.round(playerCount), 2, 4);
    this.state = this.createInitialState();
  }

  restart(): void {
    this.nextBallId = 1;
    this.pendingEvents = [];
    this.state = this.createInitialState();
  }

  setVisibleBounds(minX: number, minY: number, maxX: number, maxY: number): void {
    const safeMinX = clamp(minX, 0, WORLD_WIDTH * 0.35);
    const safeMaxX = clamp(maxX, WORLD_WIDTH * 0.65, WORLD_WIDTH);
    const safeMinY = clamp(minY, 0, WORLD_HEIGHT * 0.35);
    const safeMaxY = clamp(maxY, WORLD_HEIGHT * 0.65, WORLD_HEIGHT);
    this.bounds = {
      minX: safeMinX,
      minY: safeMinY,
      maxX: safeMaxX,
      maxY: safeMaxY,
    };
  }

  setPaused(paused: boolean): void {
    if (this.state.phase === 'FINISHED') return;
    if (paused && this.state.phase !== 'PAUSED') {
      this.state.phase = 'PAUSED';
    } else if (!paused && this.state.phase === 'PAUSED') {
      this.state.phase = this.state.countdown > 0 ? 'COUNTDOWN' : 'PLAYING';
    }
  }

  drainEvents(): GameEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents;
    this.pendingEvents = [];
    return copy;
  }

  getUiState(): ArmadaUiState {
    const aliveCount = this.state.ships.filter((s) => s.alive).length;
    const winnerShip = this.state.winnerId
      ? this.state.ships.find((s) => s.id === this.state.winnerId) ?? null
      : null;

    const showHint =
      this.state.phase === 'PLAYING' &&
      !this.state.firstShotFired &&
      this.state.playElapsed < HINT_DURATION_SECONDS;

    return {
      phase: this.state.phase,
      countdown: this.state.countdown,
      goFlash: this.state.goFlash,
      aliveCount,
      totalPlayers: this.playerCount,
      showHint,
      winner: winnerShip
        ? {
            id: winnerShip.id,
            colorName: winnerShip.colorName,
            color: winnerShip.color,
          }
        : null,
      ships: this.state.ships.map((s) => ({
        id: s.id,
        colorName: s.colorName,
        color: s.color,
        deepColor: s.deepColor,
        outline: s.outline,
        corner: s.corner,
        hp: s.hp,
        maxHp: s.maxHp,
        alive: s.alive,
        cooldownRatio: clamp(s.cooldown / s.maxCooldown, 0, 1),
      })),
    };
  }

  step(rawDt: number, inputs: InputMap): void {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    if (dt <= 0) return;
    if (this.state.phase === 'PAUSED') return;

    this.state.elapsed += dt;
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);

    if (this.state.shakeTime > 0) {
      this.state.shakeTime = Math.max(0, this.state.shakeTime - dt);
    }

    this.updateParticles(dt);
    this.updateFloatingTexts(dt);

    if (this.state.phase === 'COUNTDOWN') {
      this.state.countdownTimer -= dt;
      if (this.state.countdownTimer <= 0) {
        this.state.countdown -= 1;
        if (this.state.countdown > 0) {
          this.state.countdownTimer = COUNTDOWN_STEP_SECONDS;
          this.pendingEvents.push({ type: 'countdown', value: this.state.countdown });
        } else {
          this.state.phase = 'PLAYING';
          this.state.goFlash = 0.75;
          this.pendingEvents.push({ type: 'go' });
        }
      }
      return;
    }

    if (this.state.phase === 'PLAYING') {
      this.state.playElapsed += dt;
    }

    this.updateShips(dt, inputs);
    this.resolveShipCollisions();
    this.updateCannonballs(dt);

    if (this.state.phase === 'PLAYING') {
      this.checkWinCondition();
    }
  }

  private createInitialState(): ArmadaGameState {
    const bps = withPlayerSetup(SHIP_BLUEPRINTS);
    const ships: Ship[] = bps.slice(0, this.playerCount).map((bp) => {
      const seat = seatFor(bp.id, this.playerCount);
      const spot = seat ? (bps.find((s) => s.corner === seat) ?? bp) : bp;
      return {
        id: bp.id,
        colorName: bp.colorName,
        color: bp.color,
        deepColor: bp.deepColor,
        outline: bp.outline,
        corner: spot.corner,
        x: spot.spawnX,
        y: spot.spawnY,
        vx: 0,
        vy: 0,
        angle: spot.spawnAngle,
      radius: SHIP_RADIUS,
      hp: SHIP_MAX_HP,
      maxHp: SHIP_MAX_HP,
      alive: true,
      sinking: false,
      sinkProgress: 0,
      cooldown: 0,
      maxCooldown: FIRE_COOLDOWN_SECONDS,
      hitFlash: 0,
      recoil: 0,
      wakeTimer: 0,
      peakPull: 0,
      wasActive: false,
      shotsFired: 0,
      hitsDealt: 0,
    };
    });

    return {
      phase: 'COUNTDOWN',
      elapsed: 0,
      playElapsed: 0,
      countdown: 3,
      countdownTimer: COUNTDOWN_STEP_SECONDS,
      goFlash: 0,
      firstShotFired: false,
      shakeTime: 0,
      shakeIntensity: 0,
      ships,
      cannonballs: [],
      particles: [],
      floatingTexts: [],
      winnerId: null,
    };
  }

  private updateShips(dt: number, inputs: InputMap): void {
    const canControl = this.state.phase === 'PLAYING';

    for (const ship of this.state.ships) {
      ship.hitFlash = Math.max(0, ship.hitFlash - dt * 3.5);
      ship.recoil = Math.max(0, ship.recoil - dt * 4.5);
      ship.cooldown = Math.max(0, ship.cooldown - dt);

      if (!ship.alive) {
        if (ship.sinking && ship.sinkProgress < 1) {
          ship.sinkProgress = Math.min(1, ship.sinkProgress + dt / SINK_DURATION_SECONDS);
          ship.vx *= Math.exp(-3.2 * dt);
          ship.vy *= Math.exp(-3.2 * dt);
          ship.x += ship.vx * dt;
          ship.y += ship.vy * dt;

          // Rising bubbles while sinking
          if (Math.random() < dt * 16) {
            this.spawnParticle({
              x: ship.x + (Math.random() - 0.5) * 44,
              y: ship.y + (Math.random() - 0.5) * 32,
              vx: (Math.random() - 0.5) * 18,
              vy: -18 - Math.random() * 24,
              size: 3 + Math.random() * 5,
              maxSize: 9,
              life: 0.75 + Math.random() * 0.45,
              maxLife: 1.2,
              color: '#E0F7FF',
              kind: 'bubble',
              angle: 0,
              spin: 0,
            });
          }
        }
        ship.wasActive = false;
        ship.peakPull = 0;
        continue;
      }

      const rawInput = canControl ? inputs[ship.id] : { x: 0, y: 0, active: false };
      const mag = Math.hypot(rawInput.x, rawInput.y);
      const clampedMag = Math.min(1, mag);

      // Track peak pull during hold and trigger fire on release beyond 30% threshold
      if (canControl && rawInput.active) {
        ship.wasActive = true;
        if (clampedMag > ship.peakPull) {
          ship.peakPull = clampedMag;
        }
      } else if (ship.wasActive) {
        const shouldFire =
          canControl && ship.peakPull > STICK_FIRE_THRESHOLD && ship.cooldown <= 0;
        ship.wasActive = false;
        ship.peakPull = 0;
        if (shouldFire) {
          this.fireCannon(ship);
        }
      }

      // Standard 360-degree directional analog with 15% dead zone
      let targetVx = 0;
      let targetVy = 0;
      if (canControl && clampedMag >= STICK_DEAD_ZONE) {
        const scaledMag = (clampedMag - STICK_DEAD_ZONE) / (1 - STICK_DEAD_ZONE);
        const nx = rawInput.x / Math.max(0.0001, mag);
        const ny = rawInput.y / Math.max(0.0001, mag);

        const targetAngle = Math.atan2(ny, nx);
        const angleDiff = normalizeAngle(targetAngle - ship.angle);
        const turnBlend = 1 - Math.exp(-TURN_LERP_RATE * dt);
        ship.angle = normalizeAngle(ship.angle + angleDiff * turnBlend);

        const targetSpeed = scaledMag * FORWARD_MAX_SPEED;
        targetVx = nx * targetSpeed;
        targetVy = ny * targetSpeed;
      }

      const blend = 1 - Math.exp(-WATER_DRAG * dt);
      ship.vx += (targetVx - ship.vx) * blend;
      ship.vy += (targetVy - ship.vy) * blend;

      // Apply whirlpool gentle inward pull (non-damaging)
      for (const wp of this.map.whirlpools) {
        const dx = wp.x - ship.x;
        const dy = wp.y - ship.y;
        const dist = Math.hypot(dx, dy);
        if (dist < wp.outerRadius && dist > wp.coreRadius * 0.5) {
          const factor = 1 - dist / wp.outerRadius;
          const pull = wp.pullStrength * factor;
          const nx = dx / dist;
          const ny = dy / dist;
          // Gentle inward pull + subtle tangential swirl
          const tx = -ny * wp.direction;
          const ty = nx * wp.direction;
          ship.vx += (nx * pull + tx * pull * 0.35) * dt;
          ship.vy += (ny * pull + ty * pull * 0.35) * dt;
        }
      }

      ship.x += ship.vx * dt;
      ship.y += ship.vy * dt;

      // Resolve obstacle & map edge collisions
      this.resolveShipWorldCollision(ship);

      // Spawn water wake behind moving ships
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > 45) {
        ship.wakeTimer += dt;
        if (ship.wakeTimer >= 0.065) {
          ship.wakeTimer = 0;
          const sternX = ship.x - Math.cos(ship.angle) * 28;
          const sternY = ship.y - Math.sin(ship.angle) * 28;
          this.spawnParticle({
            x: sternX + (Math.random() - 0.5) * 10,
            y: sternY + (Math.random() - 0.5) * 10,
            vx: -ship.vx * 0.12,
            vy: -ship.vy * 0.12,
            size: 10,
            maxSize: 24,
            life: 0.45,
            maxLife: 0.45,
            color: 'rgba(255,255,255,0.65)',
            kind: 'wake',
            angle: ship.angle,
            spin: 0,
          });
        }
      }
    }
  }

  fireByPlayer(playerId: PlayerId): boolean {
    if (this.state.phase !== 'PLAYING') return false;
    const ship = this.state.ships.find((s) => s.id === playerId);
    if (!ship || !ship.alive || ship.cooldown > 0) return false;
    this.fireCannon(ship);
    return true;
  }

  private fireCannon(ship: Ship): void {
    const bowDist = ship.radius + 14;
    const bx = ship.x + Math.cos(ship.angle) * bowDist;
    const by = ship.y + Math.sin(ship.angle) * bowDist;

    const ball: Cannonball = {
      id: this.nextBallId++,
      ownerId: ship.id,
      x: bx,
      y: by,
      vx: Math.cos(ship.angle) * CANNONBALL_SPEED,
      vy: Math.sin(ship.angle) * CANNONBALL_SPEED,
      radius: CANNONBALL_RADIUS,
      distanceTraveled: 0,
      maxDistance: CANNONBALL_MAX_DISTANCE,
      color: ship.color,
    };

    this.state.cannonballs.push(ball);
    ship.cooldown = ship.maxCooldown;
    ship.recoil = 1;
    ship.shotsFired += 1;
    this.state.firstShotFired = true;

    // Slight recoil pushback
    ship.vx -= Math.cos(ship.angle) * 42;
    ship.vy -= Math.sin(ship.angle) * 42;

    // Muzzle flash & smoke puffs
    for (let i = 0; i < 6; i += 1) {
      const spread = (Math.random() - 0.5) * 0.7;
      const spd = 45 + Math.random() * 80;
      const a = ship.angle + spread;
      this.spawnParticle({
        x: bx,
        y: by,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 7 + Math.random() * 6,
        maxSize: 22,
        life: 0.4 + Math.random() * 0.25,
        maxLife: 0.65,
        color: i < 2 ? '#FDBA74' : '#E2E8F0',
        kind: i < 2 ? 'fire' : 'smoke',
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 3,
      });
    }

    this.pendingEvents.push({ type: 'fire', playerId: ship.id });
  }

  private resolveShipWorldCollision(ship: Ship): void {
    // Visible map boundaries (push back cleanly inside visible ocean)
    const pad = ship.radius + 8;
    const minX = this.bounds.minX + pad;
    const maxX = this.bounds.maxX - pad;
    const minY = this.bounds.minY + pad;
    const maxY = this.bounds.maxY - pad;
    if (ship.x < minX) {
      ship.x = minX;
      if (ship.vx < 0) ship.vx *= -0.35;
    } else if (ship.x > maxX) {
      ship.x = maxX;
      if (ship.vx > 0) ship.vx *= -0.35;
    }
    if (ship.y < minY) {
      ship.y = minY;
      if (ship.vy < 0) ship.vy *= -0.35;
    } else if (ship.y > maxY) {
      ship.y = maxY;
      if (ship.vy > 0) ship.vy *= -0.35;
    }

    // Solid islands
    for (const island of this.map.islands) {
      for (const c of island.colliders) {
        this.pushOutOfCircle(ship, c.x, c.y, c.r);
      }
    }

    // Solid rocks
    for (const rock of this.map.rocks) {
      this.pushOutOfCircle(ship, rock.x, rock.y, rock.r);
    }

    // Solid wrecked ship
    for (const c of this.map.wreck.colliders) {
      this.pushOutOfCircle(ship, c.x, c.y, c.r);
    }
  }

  private pushOutOfCircle(ship: Ship, cx: number, cy: number, cr: number): void {
    const dx = ship.x - cx;
    const dy = ship.y - cy;
    const dist = Math.hypot(dx, dy);
    const minDist = ship.radius + cr;
    if (dist < minDist) {
      const nx = dist > 0.0001 ? dx / dist : 1;
      const ny = dist > 0.0001 ? dy / dist : 0;
      const overlap = minDist - dist;
      ship.x += nx * overlap;
      ship.y += ny * overlap;

      const inward = ship.vx * nx + ship.vy * ny;
      if (inward < 0) {
        ship.vx -= nx * inward * 1.25;
        ship.vy -= ny * inward * 1.25;
      }
    }
  }

  private resolveShipCollisions(): void {
    const alive = this.state.ships.filter((s) => s.alive);
    for (let i = 0; i < alive.length; i += 1) {
      for (let j = i + 1; j < alive.length; j += 1) {
        const a = alive[i];
        const b = alive[j];
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius + 4;
        if (dist >= minDist) continue;

        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;
        const overlap = (minDist - dist) * 0.5;

        // Push both ships apart, NO damage
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        const pushImpulse = 95;
        a.vx -= nx * pushImpulse;
        a.vy -= ny * pushImpulse;
        b.vx += nx * pushImpulse;
        b.vy += ny * pushImpulse;
      }
    }
  }

  private updateCannonballs(dt: number): void {
    const remaining: Cannonball[] = [];

    for (const ball of this.state.cannonballs) {
      const stepDist = Math.hypot(ball.vx * dt, ball.vy * dt);
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.distanceTraveled += stepDist;

      // Smoke trail behind cannonball
      if (Math.random() < dt * 26) {
        this.spawnParticle({
          x: ball.x,
          y: ball.y,
          vx: (Math.random() - 0.5) * 14,
          vy: (Math.random() - 0.5) * 14,
          size: 5,
          maxSize: 13,
          life: 0.28,
          maxLife: 0.28,
          color: 'rgba(241, 245, 249, 0.72)',
          kind: 'smoke',
          angle: 0,
          spin: 0,
        });
      }

      // Check ship impact (friendly fire ON, never hits own shooter)
      let hitShip: Ship | null = null;
      for (const ship of this.state.ships) {
        if (!ship.alive || ship.id === ball.ownerId) continue;
        const d = Math.hypot(ball.x - ship.x, ball.y - ship.y);
        if (d <= ship.radius + ball.radius) {
          hitShip = ship;
          break;
        }
      }

      if (hitShip) {
        this.applyShipHit(hitShip, ball);
        continue;
      }

      // Check solid obstacle impact (islands, rocks, wrecked ship)
      if (this.hitsSolidObstacle(ball.x, ball.y, ball.radius)) {
        this.spawnExplosion(ball.x, ball.y, 0.75);
        this.pendingEvents.push({ type: 'obstacle-hit' });
        continue;
      }

      // Out of bounds or max travel distance -> water splash
      const outOfBounds =
        ball.x < -10 ||
        ball.x > WORLD_WIDTH + 10 ||
        ball.y < -10 ||
        ball.y > WORLD_HEIGHT + 10;

      if (outOfBounds || ball.distanceTraveled >= ball.maxDistance) {
        if (!outOfBounds) {
          this.spawnSplash(ball.x, ball.y);
          this.pendingEvents.push({ type: 'splash' });
        }
        continue;
      }

      remaining.push(ball);
    }

    this.state.cannonballs = remaining;
  }

  private applyShipHit(victim: Ship, ball: Cannonball): void {
    victim.hp = Math.max(0, victim.hp - 1);
    victim.hitFlash = 1;

    const shooter = this.state.ships.find((s) => s.id === ball.ownerId);
    if (shooter) shooter.hitsDealt += 1;

    // Knockback from cannonball
    const spd = Math.hypot(ball.vx, ball.vy) || 1;
    victim.vx += (ball.vx / spd) * 115;
    victim.vy += (ball.vy / spd) * 115;

    this.spawnExplosion(ball.x, ball.y, victim.hp === 0 ? 1.35 : 1);
    this.triggerShake(victim.hp === 0 ? 0.34 : 0.2, victim.hp === 0 ? 11 : 6.5);

    this.pendingEvents.push({
      type: 'hit',
      victimId: victim.id,
      shooterId: ball.ownerId,
      remainingHp: victim.hp,
    });

    if (victim.hp <= 0) {
      victim.alive = false;
      victim.sinking = true;
      victim.sinkProgress = 0;
      victim.wasActive = false;
      victim.peakPull = 0;

      this.state.floatingTexts.push({
        x: victim.x,
        y: victim.y - 38,
        vy: -28,
        text: 'Tenggelam!',
        color: '#FEF08A',
        life: 2.1,
        maxLife: 2.1,
      });

      // Burst of sinking bubbles
      for (let i = 0; i < 14; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * 26;
        this.spawnParticle({
          x: victim.x + Math.cos(a) * r,
          y: victim.y + Math.sin(a) * r,
          vx: Math.cos(a) * 28,
          vy: -14 + Math.sin(a) * 20,
          size: 4 + Math.random() * 5,
          maxSize: 11,
          life: 0.9 + Math.random() * 0.5,
          maxLife: 1.4,
          color: '#E0F7FF',
          kind: 'bubble',
          angle: 0,
          spin: 0,
        });
      }

      this.pendingEvents.push({ type: 'sink', victimId: victim.id });
    }
  }

  private hitsSolidObstacle(x: number, y: number, r: number): boolean {
    for (const island of this.map.islands) {
      for (const c of island.colliders) {
        if (Math.hypot(x - c.x, y - c.y) <= c.r + r) return true;
      }
    }
    for (const rock of this.map.rocks) {
      if (Math.hypot(x - rock.x, y - rock.y) <= rock.r + r) return true;
    }
    for (const c of this.map.wreck.colliders) {
      if (Math.hypot(x - c.x, y - c.y) <= c.r + r) return true;
    }
    return false;
  }

  private checkWinCondition(): void {
    const alive = this.state.ships.filter((s) => s.alive);
    if (alive.length <= 1) {
      this.state.phase = 'FINISHED';
      this.state.winnerId = alive[0]?.id ?? null;
      this.pendingEvents.push({ type: 'victory', winnerId: this.state.winnerId });
    }
  }

  private triggerShake(duration: number, intensity: number): void {
    this.state.shakeTime = Math.max(this.state.shakeTime, duration);
    this.state.shakeIntensity = Math.max(this.state.shakeIntensity, intensity);
  }

  private spawnExplosion(x: number, y: number, scale: number): void {
    const fireCount = Math.round(12 * scale);
    for (let i = 0; i < fireCount; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = (55 + Math.random() * 145) * scale;
      this.spawnParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: (8 + Math.random() * 10) * scale,
        maxSize: 26 * scale,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color: i % 3 === 0 ? '#FEF08A' : i % 3 === 1 ? '#FB923C' : '#EA580C',
        kind: 'fire',
        angle: a,
        spin: 0,
      });
    }

    const woodCount = Math.round(7 * scale);
    for (let i = 0; i < woodCount; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = (70 + Math.random() * 130) * scale;
      this.spawnParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 6 + Math.random() * 5,
        maxSize: 11,
        life: 0.5 + Math.random() * 0.3,
        maxLife: 0.8,
        color: i % 2 === 0 ? '#92400E' : '#B45309',
        kind: 'wood',
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 14,
      });
    }

    for (let i = 0; i < 6; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 55;
      this.spawnParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 10 * scale,
        maxSize: 28 * scale,
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.8,
        color: '#475569',
        kind: 'smoke',
        angle: 0,
        spin: 0,
      });
    }
  }

  private spawnSplash(x: number, y: number): void {
    this.spawnParticle({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 10,
      maxSize: 38,
      life: 0.48,
      maxLife: 0.48,
      color: '#E0F7FF',
      kind: 'splash',
      angle: 0,
      spin: 0,
    });

    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI * 2 * i) / 8 + Math.random() * 0.3;
      const spd = 40 + Math.random() * 65;
      this.spawnParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3 + Math.random() * 3,
        maxSize: 6,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
        color: '#FFFFFF',
        kind: 'bubble',
        angle: 0,
        spin: 0,
      });
    }
  }

  private spawnParticle(p: ArmadaGameState['particles'][number]): void {
    if (this.state.particles.length >= MAX_PARTICLES) {
      this.state.particles.shift();
    }
    this.state.particles.push(p);
  }

  private updateParticles(dt: number): void {
    const next: ArmadaGameState['particles'] = [];
    for (const p of this.state.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-2.8 * dt);
      p.vy *= Math.exp(-2.8 * dt);
      p.angle += p.spin * dt;
      next.push(p);
    }
    this.state.particles = next;
  }

  private updateFloatingTexts(dt: number): void {
    const next: ArmadaGameState['floatingTexts'] = [];
    for (const ft of this.state.floatingTexts) {
      ft.life -= dt;
      if (ft.life <= 0) continue;
      ft.y += ft.vy * dt;
      ft.vy *= Math.exp(-1.5 * dt);
      next.push(ft);
    }
    this.state.floatingTexts = next;
  }
}
