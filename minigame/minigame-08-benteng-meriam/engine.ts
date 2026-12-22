import type { PlayerDef } from './types';
import {
  BALL_RADIUS,
  BALL_SPEED,
  CASTLE_HALF,
  CASTLE_HP,
  castleXsFor,
  CASTLE_Y,
  COUNTDOWN_SECONDS,
  FINISH_DELAY,
  FIRE_COOLDOWN,
  MATCH_SECONDS,
  MUZZLE_DIST,
  NORMAL_HP,
  NORMAL_MAX_ACTIVE,
  NORMAL_RADIUS,
  PENDING_TTL,
  playersFor,
  SPECIAL_HP,
  SPECIAL_MAX_ACTIVE,
  SPECIAL_RADIUS,
  SPECIAL_SCORE,
  SPECIAL_SPEED,
  TURN_RATE,
  WORLD_H,
  WORLD_W,
  normalInterval,
  normalSpeed,
} from './config';
import { START_GO_SECONDS } from '../startSequence';
import type { PlayerColorInfo } from '../../src/utils/playerColors';
import { RIVER_W, pathY, riverY } from './scene';
import type {
  Castle,
  FinishReason,
  GameEvent,
  GameState,
  MatchResult,
  Monster,
  Particle,
  ParticleKind,
  PlayerUi,
  Standing,
  UiState,
  Vec2,
} from './types';

const TAU = Math.PI * 2;
const MAX_PARTICLES = 720;

const rand = (min: number, max: number): number => min + Math.random() * (max - min);
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const angleDiff = (from: number, to: number): number => {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

const createCastle = (def: PlayerDef, index: number, x: number): Castle => ({
  def,
  id: def.id,
  index,
  x,
  y: CASTLE_Y,
  hp: CASTLE_HP,
  alive: true,
  angle: -Math.PI / 2,
  aimAngle: -Math.PI / 2,
  holding: false,
  hasAim: false,
  cooldown: 0,
  recoil: 0,
  flash: 0,
  shake: 0,
  pendingAngle: null,
  pendingTtl: 0,
  tickAcc: 0,
  score: 0,
  kills: 0,
  specials: 0,
  shots: 0,
  diedAt: null,
  smokeT: 0,
});

const createState = (playerCount: number, players: readonly PlayerDef[]): GameState => ({
  phase: 'COUNTDOWN',
  resumePhase: 'COUNTDOWN',
  time: 0,
  countdown: COUNTDOWN_SECONDS,
  lastTick: 99,
  goFlash: 0,
  finishing: null,
  finishTimer: 0,
  castles: castleXsFor(playerCount).map((x, index) => createCastle(players[index], index, x)),
  monsters: [],
  balls: [],
  particles: [],
  normalTimer: 0.8,
  specialTimer: 6,
  specialSide: Math.random() < 0.5 ? 1 : -1,
  targetBag: [],
  nextId: 1,
  result: null,
  quake: 0,
});

export class BentengMeriamEngine {
  state: GameState;
  private readonly playerCount: number;

  private readonly players: readonly PlayerDef[];

  constructor(playerCount = 4, colors?: readonly PlayerColorInfo[]) {
    this.playerCount = clamp(Math.round(playerCount), 2, 4);
    this.players = playersFor(colors);
    this.state = createState(this.playerCount, this.players);
  }

  restart(): void {
    this.state = createState(this.playerCount, this.players);
    this.pendingEvents = [];
  }

  // ---------------------------------------------------------------- input

  /** Analog sedang digerakkan: meriam berputar mengikuti arah bidikan. */
  aim(index: number, vector: Vec2): void {
    const s = this.state;
    const castle = s.castles[index];
    if (!castle || !castle.alive || s.phase !== 'PLAYING' || s.finishing) return;
    if (Math.hypot(vector.x, vector.y) < 0.05) return;
    castle.holding = true;
    castle.hasAim = true;
    castle.aimAngle = Math.atan2(vector.y, vector.x);
  }

  /** Analog dilepas: tembakkan peluru ke arah bidikan terakhir. */
  release(index: number): void {
    const s = this.state;
    const castle = s.castles[index];
    if (!castle) return;
    const canShoot = castle.alive && s.phase === 'PLAYING' && !s.finishing;
    if (canShoot && castle.holding && castle.hasAim) {
      if (castle.cooldown <= 0) {
        this.fire(castle, castle.aimAngle);
      } else {
        castle.pendingAngle = castle.aimAngle;
        castle.pendingTtl = PENDING_TTL;
      }
    }
    castle.holding = false;
    castle.hasAim = false;
  }

  /** Batalkan bidikan tanpa menembak (pause, tab tersembunyi, dsb.). */
  cancelAim(index: number): void {
    const castle = this.state.castles[index];
    if (!castle) return;
    castle.holding = false;
    castle.hasAim = false;
  }

  cancelAllAim(): void {
    for (const castle of this.state.castles) {
      castle.holding = false;
      castle.hasAim = false;
      castle.pendingAngle = null;
      castle.pendingTtl = 0;
    }
  }

  pause(): void {
    const s = this.state;
    if (s.phase !== 'PLAYING' && s.phase !== 'COUNTDOWN') return;
    s.resumePhase = s.phase;
    s.phase = 'PAUSED';
    this.cancelAllAim();
  }

  resume(): void {
    const s = this.state;
    if (s.phase !== 'PAUSED') return;
    s.phase = s.resumePhase;
  }

  // --------------------------------------------------------------- update

  update(dt: number): GameEvent[] {
    const s = this.state;
    const events: GameEvent[] = [];
    if (s.phase === 'PAUSED') return events;

    if (s.phase === 'COUNTDOWN') {
      s.countdown -= dt;
      if (s.countdown <= 0) {
        s.phase = 'PLAYING';
        s.goFlash = START_GO_SECONDS;
        events.push({ type: 'go' });
      } else {
        const tick = Math.ceil(s.countdown);
        if (tick !== s.lastTick) {
          s.lastTick = tick;
          events.push({ type: 'countdown', value: tick });
        }
      }
      this.updateParticles(dt);
      return events;
    }

    if (s.goFlash > 0) s.goFlash = Math.max(0, s.goFlash - dt);
    s.quake = Math.max(0, s.quake - dt * 2.4);

    if (s.phase === 'FINISHED') {
      this.updateParticles(dt);
      this.updateRuinSmoke(dt);
      return events;
    }

    // PLAYING
    if (s.finishing) {
      s.finishTimer -= dt;
      if (s.finishTimer <= 0) {
        s.phase = 'FINISHED';
        events.push({ type: 'victory' });
      }
      this.updateCastleVisuals(dt);
      this.updateParticles(dt);
      this.updateRuinSmoke(dt);
      return events;
    }

    s.time += dt;
    if (s.time >= MATCH_SECONDS) {
      s.time = MATCH_SECONDS;
      this.beginFinish('time', events);
      return events;
    }

    this.updateCastles(dt, events);
    this.updateSpawns(dt);
    this.updateMonsters(dt, events);
    this.updateBalls(dt, events);
    this.updateRuinSmoke(dt);
    this.updateParticles(dt);

    if (!s.finishing) {
      const aliveCount = s.castles.reduce((sum, castle) => sum + (castle.alive ? 1 : 0), 0);
      if (aliveCount === 1) {
        this.beginFinish('survivor', events);
      } else if (aliveCount === 0) {
        this.beginFinish('wipe', events);
      }
    }
    return events;
  }

  // -------------------------------------------------------------- castles

  private updateCastleVisuals(dt: number): void {
    for (const castle of this.state.castles) {
      castle.recoil = Math.max(0, castle.recoil - dt * 3.2);
      castle.flash = Math.max(0, castle.flash - dt * 3);
      castle.shake = Math.max(0, castle.shake - dt * 4);
    }
  }

  private updateCastles(dt: number, events: GameEvent[]): void {
    for (const castle of this.state.castles) {
      castle.recoil = Math.max(0, castle.recoil - dt * 3.2);
      castle.flash = Math.max(0, castle.flash - dt * 3);
      castle.shake = Math.max(0, castle.shake - dt * 4);
      if (!castle.alive) continue;
      castle.cooldown = Math.max(0, castle.cooldown - dt);

      if (castle.holding && castle.hasAim) {
        const diff = angleDiff(castle.angle, castle.aimAngle);
        const step = TURN_RATE * dt;
        const applied = clamp(diff, -step, step);
        castle.angle += applied;
        castle.tickAcc += Math.abs(applied);
        if (castle.tickAcc > 0.16) {
          castle.tickAcc = 0;
          events.push({ type: 'aim-tick', player: castle.index });
        }
      }

      if (castle.pendingAngle !== null) {
        castle.pendingTtl -= dt;
        if (castle.cooldown <= 0) {
          const angle = castle.pendingAngle;
          castle.pendingAngle = null;
          this.fire(castle, angle, events);
        } else if (castle.pendingTtl <= 0) {
          castle.pendingAngle = null;
        }
      }
    }
  }

  private fire(castle: Castle, angle: number, events?: GameEvent[]): void {
    const s = this.state;
    castle.angle = angle;
    castle.cooldown = FIRE_COOLDOWN;
    castle.recoil = 1;
    castle.shots += 1;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const mx = castle.x + dx * MUZZLE_DIST;
    const my = castle.y + dy * MUZZLE_DIST;
    s.balls.push({
      id: s.nextId++,
      x: mx,
      y: my,
      vx: dx * BALL_SPEED,
      vy: dy * BALL_SPEED,
      owner: castle.index,
      travel: 0,
      trailT: 0,
      spin: rand(0, TAU),
    });
    this.muzzleEffects(mx, my, dx, dy);
    const event: GameEvent = { type: 'shot', player: castle.index };
    if (events) events.push(event);
    else this.pendingEvents.push(event);
  }

  /** Event dari tembakan tertunda (dilepas saat cooldown) tetap diteruskan ke audio. */
  private pendingEvents: GameEvent[] = [];

  drainPendingEvents(): GameEvent[] {
    if (this.pendingEvents.length === 0) return this.pendingEvents;
    const out = this.pendingEvents;
    this.pendingEvents = [];
    return out;
  }

  private destroyCastle(castle: Castle, events: GameEvent[]): void {
    const s = this.state;
    castle.alive = false;
    castle.hp = 0;
    castle.diedAt = s.time;
    castle.holding = false;
    castle.hasAim = false;
    castle.pendingAngle = null;
    castle.flash = 1;
    s.quake = 1;
    for (let i = 0; i < 34; i += 1) {
      const a = rand(0, TAU);
      const v = rand(60, 360);
      this.emit('debris', castle.x + rand(-50, 50), castle.y + rand(-50, 50), Math.cos(a) * v, Math.sin(a) * v - 40, rand(0.8, 1.6), rand(5, 13), {
        color: Math.random() < 0.5 ? '#8f8a80' : '#625e57',
        color2: '#2f2c28',
        rot: rand(0, TAU),
        vr: rand(-8, 8),
        drag: 1.6,
      });
    }
    for (let i = 0; i < 16; i += 1) {
      this.emit('smoke', castle.x + rand(-44, 44), castle.y + rand(-44, 44), rand(-26, 26), rand(-50, -10), rand(1.4, 2.6), rand(26, 48), {
        color: '#4a4540',
        growth: rand(30, 52),
        drag: 0.8,
      });
    }
    this.emit('shock', castle.x, castle.y, 0, 0, 0.6, 40, { color: '#ffd27a', growth: 430 });
    events.push({ type: 'castle-destroyed', player: castle.index });
  }

  private updateRuinSmoke(dt: number): void {
    for (const castle of this.state.castles) {
      if (castle.alive) continue;
      castle.smokeT -= dt;
      if (castle.smokeT <= 0) {
        castle.smokeT = rand(0.22, 0.4);
        this.emit('smoke', castle.x + rand(-40, 40), castle.y + rand(-36, 36), rand(-8, 8), rand(-34, -16), rand(1.6, 2.6), rand(16, 26), {
          color: '#3f3a36',
          growth: rand(14, 26),
          drag: 0.4,
        });
        if (Math.random() < 0.4) {
          this.emit('ember', castle.x + rand(-34, 34), castle.y + rand(-30, 30), rand(-10, 10), rand(-60, -25), rand(0.7, 1.3), rand(2, 3.4), {
            color: '#ffb13d',
            drag: 0.3,
          });
        }
      }
    }
  }

  // ---------------------------------------------------------------- spawn

  private nextTarget(): number {
    const s = this.state;
    const alive = s.castles.filter((c) => c.alive).map((c) => c.index);
    if (alive.length === 0) return 0;
    while (s.targetBag.length > 0) {
      const candidate = s.targetBag.pop() as number;
      if (s.castles[candidate].alive) return candidate;
    }
    s.targetBag = [...alive].sort(() => Math.random() - 0.5);
    return s.targetBag.pop() as number;
  }

  private updateSpawns(dt: number): void {
    const s = this.state;
    s.normalTimer -= dt;
    if (s.normalTimer <= 0) {
      const count = s.monsters.filter((m) => m.kind === 'normal').length;
      if (count < NORMAL_MAX_ACTIVE) this.spawnNormal();
      s.normalTimer = normalInterval(s.time) * rand(0.75, 1.25);
    }
    s.specialTimer -= dt;
    if (s.specialTimer <= 0) {
      const count = s.monsters.filter((m) => m.kind === 'special').length;
      if (count < SPECIAL_MAX_ACTIVE) this.spawnSpecial();
      s.specialTimer = rand(8, 11);
    }
  }

  private spawnNormal(): void {
    const s = this.state;
    const x = rand(250, 1350);
    const y = -34;
    const target = this.nextTarget();
    const castle = s.castles[target];
    s.monsters.push({
      id: s.nextId++,
      kind: 'normal',
      x,
      y,
      px: x,
      py: y,
      hp: NORMAL_HP,
      maxHp: NORMAL_HP,
      radius: NORMAL_RADIUS,
      heading: Math.atan2(castle.y - y, castle.x - x),
      speed: normalSpeed(s.time) * rand(0.88, 1.12),
      target,
      dir: 1,
      age: 0,
      flash: 0,
      stun: 0,
      stepPhase: rand(0, TAU),
      wobble: rand(0, TAU),
      rippleT: 0,
      lastHitBy: -1,
    });
  }

  private spawnSpecial(): void {
    const s = this.state;
    const dir = s.specialSide;
    s.specialSide = dir === 1 ? -1 : 1;
    const x = dir === 1 ? -70 : WORLD_W + 70;
    const y = pathY(x);
    s.monsters.push({
      id: s.nextId++,
      kind: 'special',
      x,
      y,
      px: x,
      py: y,
      hp: SPECIAL_HP,
      maxHp: SPECIAL_HP,
      radius: SPECIAL_RADIUS,
      heading: dir === 1 ? 0 : Math.PI,
      speed: SPECIAL_SPEED,
      target: -1,
      dir,
      age: 0,
      flash: 0,
      stun: 0,
      stepPhase: rand(0, TAU),
      wobble: rand(0, TAU),
      rippleT: 0,
      lastHitBy: -1,
    });
  }

  // -------------------------------------------------------------- monsters

  private updateMonsters(dt: number, events: GameEvent[]): void {
    const s = this.state;
    const monsters = s.monsters;
    for (let i = monsters.length - 1; i >= 0; i -= 1) {
      const m = monsters[i];
      m.age += dt;
      m.flash = Math.max(0, m.flash - dt * 6);
      m.stun = Math.max(0, m.stun - dt);
      m.px = m.x;
      m.py = m.y;
      const slow = m.stun > 0 ? 0.25 : 1;

      if (m.kind === 'normal') {
        let castle = s.castles[m.target];
        if (!castle.alive) {
          m.target = this.nearestAlive(m.x, m.y);
          castle = s.castles[m.target];
        }
        const desired = Math.atan2(castle.y - m.y, castle.x - m.x);
        m.heading += angleDiff(m.heading, desired) * Math.min(1, dt * 4);
        const wob = Math.sin(m.age * 3 + m.wobble) * 0.22;
        const dirAngle = m.heading + wob * 0.35;
        m.x += Math.cos(dirAngle) * m.speed * slow * dt;
        m.y += Math.sin(dirAngle) * m.speed * slow * dt;
        m.stepPhase += dt * m.speed * slow * 0.17;

        // Tabrak benteng mana pun yang dilewati.
        let hit: Castle | null = null;
        for (const c of s.castles) {
          if (!c.alive) continue;
          const reach = CASTLE_HALF + m.radius * 0.5;
          if (Math.abs(m.x - c.x) < reach && Math.abs(m.y - c.y) < reach) {
            hit = c;
            break;
          }
        }
        if (hit) {
          this.hitCastle(hit, m, events);
          monsters.splice(i, 1);
          continue;
        }
      } else {
        m.x += m.dir * m.speed * slow * dt;
        const targetY = pathY(m.x) + Math.sin(m.x / 70 + m.wobble) * 12;
        m.y += (targetY - m.y) * Math.min(1, dt * 6);
        m.stepPhase += dt * m.speed * slow * 0.075;
        const mx = m.x - m.px;
        const my = m.y - m.py;
        if (Math.abs(mx) + Math.abs(my) > 0.0001) {
          const desired = Math.atan2(my, mx);
          m.heading += angleDiff(m.heading, desired) * Math.min(1, dt * 8);
        }
        if ((m.dir === 1 && m.x > WORLD_W + 90) || (m.dir === -1 && m.x < -90)) {
          monsters.splice(i, 1);
          continue;
        }
      }

      // Riak saat melewati sungai.
      if (Math.abs(m.y - riverY(m.x)) < RIVER_W / 2 + m.radius * 0.3 && m.x > 0 && m.x < WORLD_W) {
        m.rippleT -= dt;
        if (m.rippleT <= 0) {
          m.rippleT = m.kind === 'special' ? 0.2 : 0.32;
          this.emit('ripple', m.x + rand(-6, 6), m.y + m.radius * 0.4, 0, 0, 1.1, m.radius * 0.5, {
            color: '#d9f3f2',
            growth: m.radius * 1.5,
          });
        }
      }
    }

    // Dorong monster biasa yang saling bertumpuk.
    for (let a = 0; a < monsters.length; a += 1) {
      const ma = monsters[a];
      if (ma.kind !== 'normal') continue;
      for (let b = a + 1; b < monsters.length; b += 1) {
        const mb = monsters[b];
        if (mb.kind !== 'normal') continue;
        const dx = mb.x - ma.x;
        const dy = mb.y - ma.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const min = (ma.radius + mb.radius) * 0.78;
        if (dist < min) {
          const push = (min - dist) * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;
          ma.x -= nx * push;
          ma.y -= ny * push;
          mb.x += nx * push;
          mb.y += ny * push;
        }
      }
    }
  }

  private nearestAlive(x: number, y: number): number {
    let best = 0;
    let bestDist = Infinity;
    for (const c of this.state.castles) {
      if (!c.alive) continue;
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = c.index;
      }
    }
    return best;
  }

  private hitCastle(castle: Castle, monster: Monster, events: GameEvent[]): void {
    const s = this.state;
    castle.hp -= 1;
    castle.flash = 1;
    castle.shake = 1;
    s.quake = Math.max(s.quake, 0.5);
    this.monsterBurst(monster, false);
    for (let i = 0; i < 12; i += 1) {
      const a = rand(0, TAU);
      const v = rand(80, 260);
      this.emit('debris', monster.x, monster.y, Math.cos(a) * v, Math.sin(a) * v, rand(0.5, 1), rand(3, 8), {
        color: Math.random() < 0.5 ? '#a19b90' : '#6d6860',
        color2: '#2f2c28',
        rot: rand(0, TAU),
        vr: rand(-9, 9),
        drag: 2,
      });
    }
    this.emit('shock', monster.x, monster.y, 0, 0, 0.4, 20, { color: '#ff8a5a', growth: 260 });
    if (castle.hp <= 0) {
      this.destroyCastle(castle, events);
    } else {
      events.push({ type: 'castle-hit', player: castle.index, hp: castle.hp });
    }
  }

  // ----------------------------------------------------------------- balls

  private updateBalls(dt: number, events: GameEvent[]): void {
    const s = this.state;
    for (let i = s.balls.length - 1; i >= 0; i -= 1) {
      const ball = s.balls[i];
      const total = BALL_SPEED * dt;
      const steps = Math.max(1, Math.ceil(total / 12));
      const sx = (ball.vx * dt) / steps;
      const sy = (ball.vy * dt) / steps;
      let consumed = false;
      for (let k = 0; k < steps && !consumed; k += 1) {
        ball.x += sx;
        ball.y += sy;
        for (let mi = 0; mi < s.monsters.length; mi += 1) {
          const m = s.monsters[mi];
          // Monster di dalam hutan terlindung kanopi.
          if (m.kind === 'normal' && m.y < 70) continue;
          if (m.kind === 'special' && (m.x < 10 || m.x > WORLD_W - 10)) continue;
          const reach = m.radius * 0.92 + BALL_RADIUS;
          const dx = m.x - ball.x;
          const dy = m.y - ball.y;
          if (dx * dx + dy * dy <= reach * reach) {
            this.hitMonster(m, ball, events);
            consumed = true;
            break;
          }
        }
      }
      ball.travel += total;
      ball.spin += dt * 9;
      ball.trailT -= dt;
      if (ball.trailT <= 0 && !consumed) {
        ball.trailT = 0.028;
        this.emit('smoke', ball.x, ball.y, rand(-8, 8), rand(-8, 8), 0.5, 5, { color: '#6f6a64', growth: 16, drag: 1 });
      }
      const out = ball.x < -140 || ball.x > WORLD_W + 140 || ball.y < -140 || ball.y > WORLD_H + 140;
      if (consumed || out || ball.travel > 2600) s.balls.splice(i, 1);
    }
  }

  private hitMonster(m: Monster, ball: { x: number; y: number; vx: number; vy: number; owner: number }, events: GameEvent[]): void {
    const s = this.state;
    m.hp -= 1;
    m.flash = 1;
    m.stun = m.kind === 'normal' ? 0.12 : 0.05;
    m.lastHitBy = ball.owner;
    const len = Math.hypot(ball.vx, ball.vy) || 1;
    const nx = ball.vx / len;
    const ny = ball.vy / len;
    if (m.kind === 'normal') {
      m.x += nx * 5;
      m.y += ny * 5;
    }
    const special = m.kind === 'special';
    for (let i = 0; i < (special ? 9 : 7); i += 1) {
      const a = Math.atan2(-ny, -nx) + rand(-1.1, 1.1);
      const v = rand(110, 340);
      this.emit('spark', ball.x, ball.y, Math.cos(a) * v, Math.sin(a) * v, rand(0.18, 0.4), rand(2, 3.6), {
        color: '#fff1b0',
        color2: '#ff8a2f',
        drag: 3,
      });
    }
    this.emit('flash', ball.x, ball.y, 0, 0, 0.12, special ? 34 : 26, { color: '#ffe6a8' });
    this.emit('shock', ball.x, ball.y, 0, 0, 0.26, 8, { color: '#ffe0a0', growth: 150 });
    for (let i = 0; i < 4; i += 1) {
      const a = Math.atan2(ny, nx) + rand(-0.7, 0.7);
      const v = rand(40, 150);
      this.emit('goo', m.x + rand(-8, 8), m.y + rand(-8, 8), Math.cos(a) * v, Math.sin(a) * v, rand(0.35, 0.7), rand(3, 6), {
        color: special ? '#ff7a2f' : '#7fbf3f',
        drag: 3,
      });
    }

    const owner = s.castles[ball.owner];
    events.push({ type: 'hit', special, player: ball.owner });
    if (m.hp > 0) return;

    const index = s.monsters.indexOf(m);
    if (index >= 0) s.monsters.splice(index, 1);
    this.monsterBurst(m, special);
    if (special) {
      owner.score += SPECIAL_SCORE;
      owner.specials += 1;
      s.quake = Math.max(s.quake, 0.35);
      this.emit('text', m.x, m.y - 30, 0, -58, 1.6, 30, {
        color: s.castles[owner.index].def.color,
        color2: s.castles[owner.index].def.deep,
        text: `+${SPECIAL_SCORE}`,
        drag: 0.6,
      });
      events.push({ type: 'kill-special', player: owner.index });
    } else {
      owner.kills += 1;
      events.push({ type: 'kill', player: owner.index });
    }
  }

  private monsterBurst(m: Monster, special: boolean): void {
    const count = special ? 34 : 14;
    const radius = m.radius;
    for (let i = 0; i < count; i += 1) {
      const a = rand(0, TAU);
      const v = rand(40, special ? 330 : 220);
      this.emit('goo', m.x + Math.cos(a) * radius * 0.4, m.y + Math.sin(a) * radius * 0.4, Math.cos(a) * v, Math.sin(a) * v, rand(0.5, 1.1), rand(special ? 5 : 3, special ? 12 : 8), {
        color: special ? (Math.random() < 0.5 ? '#ff7a2f' : '#4a4540') : Math.random() < 0.5 ? '#7fbf3f' : '#3f7a2c',
        drag: 2.6,
      });
    }
    for (let i = 0; i < (special ? 12 : 5); i += 1) {
      this.emit('smoke', m.x + rand(-radius, radius) * 0.6, m.y + rand(-radius, radius) * 0.6, rand(-30, 30), rand(-40, -5), rand(0.7, 1.3), radius * rand(0.4, 0.7), {
        color: special ? '#524a44' : '#5d7a46',
        growth: radius * 0.9,
        drag: 1.2,
      });
    }
    if (special) {
      for (let i = 0; i < 22; i += 1) {
        const a = rand(0, TAU);
        const v = rand(120, 420);
        this.emit('spark', m.x, m.y, Math.cos(a) * v, Math.sin(a) * v, rand(0.4, 0.9), rand(2.4, 4.4), {
          color: '#fff1b0',
          color2: '#ff8a2f',
          drag: 2.2,
        });
      }
      this.emit('shock', m.x, m.y, 0, 0, 0.7, 30, { color: '#ffd27a', growth: 470 });
    }
    this.emit('flash', m.x, m.y, 0, 0, special ? 0.3 : 0.16, special ? 90 : 38, { color: special ? '#ffd27a' : '#d8f2a0' });
  }

  // ------------------------------------------------------------- particles

  private muzzleEffects(x: number, y: number, dx: number, dy: number): void {
    this.emit('flash', x, y, 0, 0, 0.1, 46, { color: '#fff0b8' });
    this.emit('shock', x, y, 0, 0, 0.22, 10, { color: '#ffe6a8', growth: 170 });
    for (let i = 0; i < 11; i += 1) {
      const spread = rand(-0.5, 0.5);
      const a = Math.atan2(dy, dx) + spread;
      const v = rand(60, 250);
      this.emit('smoke', x + dx * rand(0, 10), y + dy * rand(0, 10), Math.cos(a) * v * 0.5, Math.sin(a) * v * 0.5, rand(0.7, 1.5), rand(9, 16), {
        color: Math.random() < 0.5 ? '#d9d4cc' : '#8f8982',
        growth: rand(26, 48),
        drag: 1.8,
      });
    }
    for (let i = 0; i < 9; i += 1) {
      const a = Math.atan2(dy, dx) + rand(-0.35, 0.35);
      const v = rand(260, 620);
      this.emit('spark', x, y, Math.cos(a) * v, Math.sin(a) * v, rand(0.15, 0.34), rand(1.6, 3), {
        color: '#fff2b8',
        color2: '#ff9a3a',
        drag: 3.4,
      });
    }
  }

  emit(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    extra: Partial<Particle> = {},
  ): void {
    const particles = this.state.particles;
    if (particles.length >= MAX_PARTICLES) particles.splice(0, particles.length - MAX_PARTICLES + 1);
    particles.push({
      kind,
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      size,
      growth: 0,
      rot: 0,
      vr: 0,
      drag: 1,
      color: '#ffffff',
      ...extra,
    });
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
      const damp = Math.max(0, 1 - p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.growth * dt;
      p.rot += p.vr * dt;
    }
  }

  // ---------------------------------------------------------------- finish

  private beginFinish(reason: FinishReason, events: GameEvent[]): void {
    const s = this.state;
    s.finishing = reason;
    s.finishTimer = FINISH_DELAY;
    this.cancelAllAim();
    s.result = this.buildResult(reason);
    events.push({ type: 'finish', reason });
  }

  private buildResult(reason: FinishReason): MatchResult {
    const s = this.state;
    const durationMs = Math.round(s.time * 1000);
    const rows: Standing[] = s.castles.map((c) => {
      const def = c.def;
      return {
        id: c.id,
        index: c.index,
        name: def.name,
        shortName: def.shortName,
        color: def.color,
        outline: def.outline,
        score: c.score,
        kills: c.kills,
        specials: c.specials,
        survivedMs: Math.round((c.diedAt ?? s.time) * 1000),
        alive: c.alive,
        hp: c.hp,
        isWinner: false,
      };
    });
    if (reason === 'survivor') {
      rows.sort(
        (a, b) =>
          Number(b.alive) - Number(a.alive) ||
          b.score - a.score ||
          b.survivedMs - a.survivedMs ||
          b.hp - a.hp ||
          a.index - b.index,
      );
      const survivor = rows[0];
      survivor.isWinner = true;
      return {
        standings: rows,
        winners: [survivor],
        draw: false,
        reason,
        decidedBy: 'last-standing',
        durationMs,
      };
    }

    const compare = (a: Standing, b: Standing): number =>
      b.score - a.score || b.survivedMs - a.survivedMs || b.hp - a.hp || a.index - b.index;
    rows.sort(compare);
    const top = rows[0];
    const sameTop = (r: Standing): boolean =>
      r.score === top.score && r.survivedMs === top.survivedMs && r.hp === top.hp;
    const winners = rows.filter(sameTop);
    for (const row of winners) row.isWinner = true;
    const runnerUp = rows.find((r) => !r.isWinner) ?? null;
    let decidedBy: MatchResult['decidedBy'] = 'score';
    if (winners.length > 1) decidedBy = 'draw';
    else if (runnerUp && runnerUp.score === top.score) {
      decidedBy = runnerUp.survivedMs !== top.survivedMs ? 'survival' : 'castle';
    }
    return { standings: rows, winners, draw: winners.length > 1, reason, decidedBy, durationMs };
  }

  // -------------------------------------------------------------------- UI

  getUiState(): UiState {
    const s = this.state;
    const players: PlayerUi[] = s.castles.map((c) => {
      const def = c.def;
      return {
        id: c.id,
        index: c.index,
        name: def.name,
        shortName: def.shortName,
        color: def.color,
        deep: def.deep,
        outline: def.outline,
        base: def.base,
        score: c.score,
        hp: c.hp,
        alive: c.alive,
      };
    });
    return {
      phase: s.phase,
      countdown: s.countdown,
      timeLeft: Math.max(0, MATCH_SECONDS - s.time),
      goFlash: s.goFlash,
      finishing: s.finishing,
      players,
      result: s.phase === 'FINISHED' ? s.result : null,
      specialsActive: s.monsters.filter((m) => m.kind === 'special').length,
    };
  }
}





