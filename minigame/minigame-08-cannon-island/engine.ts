import type { Bullet, Cannon, GameEvent, GameState, MatchResult, MoveMap, PlayerId, UiState } from './types';
import {
  AIM_SPEED_DEG,
  AIM_TOLERANCE_DEG,
  ARENA_H,
  ARENA_W,
  BULLET_DAMAGE,
  BULLET_RADIUS,
  BULLET_SPEED,
  CANNON_RADIUS,
  COUNTDOWN_SECONDS,
  FIRE_INTERVAL,
  INITIAL_MONSTERS,
  MAX_HP,
  MAX_MONSTERS,
  MONSTER_HP,
  MONSTER_RADIUS,
  MONSTER_SPAWN_INTERVAL,
  MONSTER_SPEED,
  PLAYER_BLUEPRINTS,
  ROUND_SECONDS,
  SCORE_PER_KILL,
  cannonSpawn,
} from './config';
import type { PlayerBlueprint } from './config';
import { START_GO_SECONDS } from '../startSequence';

const TAU = Math.PI * 2;
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const angleDiff = (from: number, to: number): number => {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

const lineup = (playerCount: number): PlayerBlueprint[] =>
  PLAYER_BLUEPRINTS.slice(0, clamp(playerCount, 2, 4));

/** Seluruh aturan Cannon Island. Tidak menyentuh DOM, canvas, ataupun audio. */
export class CannonEngine {
  state: GameState;

  private events: GameEvent[] = [];
  private lastCountdown = 0;
  private lastTick = 0;
  private spawnTimer = 0;
  private nextMonsterId = 1;
  private nextBulletId = 1;
  private readonly playerCount: number;
  private readonly rng: () => number;

  constructor(playerCount = 4, rng: () => number = Math.random) {
    this.playerCount = playerCount;
    this.rng = rng;
    this.state = this.createState(lineup(playerCount), null);
  }

  restart(): void {
    this.state = this.createState(lineup(this.playerCount), null);
  }

  private createState(list: PlayerBlueprint[], rematch: PlayerId[] | null): GameState {
    this.lastCountdown = 0;
    this.lastTick = 0;
    this.spawnTimer = 0;
    this.nextMonsterId = 1;
    this.nextBulletId = 1;
    const cannons: Cannon[] = list.map((info) => {
      const spawn = cannonSpawn(info.id, this.playerCount);
      return {
        ...info,
        ...spawn,
        angle: Math.atan2(ARENA_H / 2 - spawn.y, ARENA_W / 2 - spawn.x),
        hp: MAX_HP,
        maxHp: MAX_HP,
        cooldown: 0,
        eliminated: false,
        score: 0,
        hitAge: 9,
        recoil: 0,
      };
    });
    const state: GameState = {
      phase: 'COUNTDOWN',
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      timeLeft: ROUND_SECONDS,
      cannons,
      monsters: [],
      bullets: [],
      particles: [],
      result: null,
      rematch,
      shake: 0,
    };
    this.state = state;
    for (let i = 0; i < INITIAL_MONSTERS; i += 1) this.spawnMonster(i);
    return state;
  }

  getUiState(): UiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      timeLeft: state.timeLeft,
      result: state.result,
      rematch: state.rematch ? state.cannons.map((c) => c.shortName) : null,
      players: state.cannons.map(({ id, name, color, outline }) => ({ id, name, color, outline })),
    };
  }

  update(deltaSeconds: number, moves: MoveMap): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    const { state } = this;
    this.events = [];
    state.shake *= Math.exp(-7 * dt);
    this.updateParticles(dt);
    for (const cannon of state.cannons) {
      cannon.hitAge += dt;
      cannon.recoil = Math.max(0, cannon.recoil - dt * 6);
    }

    if (state.phase === 'COUNTDOWN') {
      this.aimCannons(dt, moves, false, false);
      state.countdown = Math.max(0, state.countdown - dt);
      const shown = Math.ceil(state.countdown);
      if (shown > 0 && shown !== this.lastCountdown) {
        this.lastCountdown = shown;
        this.events.push({ type: 'countdown', value: shown });
      }
      if (state.countdown <= 0) {
        state.phase = 'PLAYING';
        state.goFlash = START_GO_SECONDS;
        this.events.push({ type: 'go' });
      }
      return this.events;
    }

    state.goFlash = Math.max(0, state.goFlash - dt);
    if (state.phase !== 'PLAYING') return this.events;

    state.timeLeft = Math.max(0, state.timeLeft - dt);
    this.aimCannons(dt, moves, true);
    this.spawnTimer += dt;
    while (this.spawnTimer >= MONSTER_SPAWN_INTERVAL) {
      this.spawnTimer -= MONSTER_SPAWN_INTERVAL;
      if (state.monsters.length < MAX_MONSTERS) this.spawnMonster();
    }
    const removed = new Set<number>();
    this.moveMonsters(dt, removed);
    this.moveBullets(dt, removed);
    state.monsters = state.monsters.filter((m) => !removed.has(m.id));

    const second = Math.ceil(state.timeLeft);
    if (second <= 5 && second > 0 && second !== this.lastTick) {
      this.lastTick = second;
      this.events.push({ type: 'tick', value: second });
    }
    const allDead = state.cannons.every((c) => c.eliminated);
    if (state.timeLeft <= 0 || allDead) this.finishRound();
    return this.events;
  }

  /** Satu analog: arahnya membidik, dan selama didorong meriam menembak otomatis. */
  private aimCannons(dt: number, moves: MoveMap, canFire: boolean, canAim = true): void {
    const step = (AIM_SPEED_DEG * Math.PI) / 180 * dt;
    for (const cannon of this.state.cannons) {
      if (cannon.eliminated) continue;
      cannon.cooldown = Math.max(0, cannon.cooldown - dt);
      // Hitung mundur: meriam tidak bisa dibidik sampai permainan resmi dimulai.
      if (!canAim) continue;
      const move = moves[cannon.id];
      if (Math.hypot(move.x, move.y) < 0.14) continue;
      const target = Math.atan2(move.y, move.x);
      const diff = angleDiff(cannon.angle, target);
      cannon.angle += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;
      const aligned = Math.abs(angleDiff(cannon.angle, target)) <= (AIM_TOLERANCE_DEG * Math.PI) / 180;
      if (canFire && aligned && cannon.cooldown <= 0) this.fire(cannon);
    }
  }

  private fire(cannon: Cannon): void {
    const distance = CANNON_RADIUS + BULLET_RADIUS + 8;
    const bullet: Bullet = {
      id: this.nextBulletId++,
      owner: cannon.id,
      color: cannon.color,
      x: cannon.x + Math.cos(cannon.angle) * distance,
      y: cannon.y + Math.sin(cannon.angle) * distance,
      vx: Math.cos(cannon.angle) * BULLET_SPEED,
      vy: Math.sin(cannon.angle) * BULLET_SPEED,
      angle: cannon.angle,
    };
    this.state.bullets.push(bullet);
    cannon.cooldown = FIRE_INTERVAL;
    cannon.recoil = 1;
    this.burst(bullet.x, bullet.y, '#FFE9A8', 5, 90);
    this.events.push({ type: 'shoot' });
  }

  private spawnMonster(slot?: number): void {
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;
    const clearance = CANNON_RADIUS + MONSTER_RADIUS + 46;
    let x = cx;
    let y = cy;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const base = slot !== undefined && attempt === 0 ? (slot * TAU) / INITIAL_MONSTERS + 0.4 : this.rng() * TAU;
      const dist = 24 + this.rng() * 88;
      const px = Math.round(cx + Math.cos(base) * dist * 1.15);
      const py = Math.round(cy + Math.sin(base) * dist * 0.78);
      if (!this.state.cannons.some((c) => Math.hypot(px - c.x, py - c.y) < clearance)) {
        x = px;
        y = py;
        break;
      }
    }
    const id = this.nextMonsterId++;
    this.state.monsters.push({
      id,
      x,
      y,
      vx: 0,
      vy: 0,
      hp: MONSTER_HP,
      maxHp: MONSTER_HP,
      radius: MONSTER_RADIUS,
      variant: id % 2 === 1 ? 'pink' : 'purple',
      walkPhase: this.rng() * TAU,
      hitAge: 9,
    });
  }

  private moveMonsters(dt: number, removed: Set<number>): void {
    const { state } = this;
    const alive = state.cannons.filter((c) => !c.eliminated);
    for (const monster of state.monsters) {
      monster.walkPhase += dt * 7;
      monster.hitAge += dt;
      let nearest: Cannon | null = null;
      let best = Number.POSITIVE_INFINITY;
      for (const cannon of alive) {
        const d = (cannon.x - monster.x) ** 2 + (cannon.y - monster.y) ** 2;
        if (d < best) {
          best = d;
          nearest = cannon;
        }
      }
      if (!nearest) {
        monster.vx = 0;
        monster.vy = 0;
        continue;
      }
      const distance = Math.sqrt(best);
      if (distance > 0.001) {
        monster.vx = ((nearest.x - monster.x) / distance) * MONSTER_SPEED;
        monster.vy = ((nearest.y - monster.y) / distance) * MONSTER_SPEED;
        monster.x += monster.vx * dt;
        monster.y += monster.vy * dt;
      }
      const hit = CANNON_RADIUS + monster.radius;
      if ((nearest.x - monster.x) ** 2 + (nearest.y - monster.y) ** 2 <= hit * hit) {
        removed.add(monster.id);
        nearest.hp = Math.max(0, nearest.hp - 1);
        nearest.hitAge = 0;
        state.shake = Math.max(state.shake, 6);
        this.burst(nearest.x, nearest.y, '#EF4444', 14, 170);
        this.events.push({ type: 'player-hit' });
        if (nearest.hp === 0) {
          nearest.eliminated = true;
          state.shake = 11;
          this.burst(nearest.x, nearest.y, '#F97316', 26, 230);
          this.burst(nearest.x, nearest.y, '#1E293B', 14, 100);
          this.events.push({ type: 'eliminated' });
        }
      }
    }
  }

  private moveBullets(dt: number, removed: Set<number>): void {
    const { state } = this;
    const survivors: Bullet[] = [];
    for (const bullet of state.bullets) {
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      if (
        bullet.x < -BULLET_RADIUS || bullet.x > ARENA_W + BULLET_RADIUS ||
        bullet.y < -BULLET_RADIUS || bullet.y > ARENA_H + BULLET_RADIUS
      ) {
        continue;
      }
      let spent = false;
      for (const monster of state.monsters) {
        if (removed.has(monster.id) || monster.hp <= 0) continue;
        const reach = BULLET_RADIUS + monster.radius;
        if ((bullet.x - monster.x) ** 2 + (bullet.y - monster.y) ** 2 > reach * reach) continue;
        spent = true;
        monster.hp = Math.max(0, monster.hp - BULLET_DAMAGE);
        monster.hitAge = 0;
        this.burst(bullet.x, bullet.y, bullet.color, 6, 120);
        this.events.push({ type: 'monster-hit' });
        if (monster.hp === 0) {
          removed.add(monster.id);
          // Last hit: yang menembak peluru terakhir mendapat poin.
          const owner = state.cannons.find((c) => c.id === bullet.owner);
          if (owner) owner.score += SCORE_PER_KILL;
          this.burst(monster.x, monster.y, '#FDE047', 14, 160);
          this.burst(monster.x, monster.y, bullet.color, 10, 130);
          this.events.push({ type: 'monster-kill' });
        }
        break;
      }
      if (!spent) survivors.push(bullet);
    }
    state.bullets = survivors;
  }

  private finishRound(): void {
    const { state } = this;
    const best = Math.max(...state.cannons.map((c) => c.score));
    const leaders = state.cannons.filter((c) => c.score === best);
    if (leaders.length > 1) {
      // Seri: rematch hanya antara pemain yang skornya sama.
      const ids = leaders.map((c) => c.id);
      this.state = this.createState(PLAYER_BLUEPRINTS.filter((p) => ids.includes(p.id)), ids);
      return;
    }
    const standings = [...state.cannons]
      .sort((a, b) => b.score - a.score || Number(!a.eliminated) - Number(!b.eliminated))
      .map(({ id, name, shortName, color, score, eliminated }) => ({ id, name, shortName, color, score, alive: !eliminated }));
    const result: MatchResult = { winnerId: leaders[0].id, standings };
    state.result = result;
    state.phase = 'FINISHED';
    state.bullets = [];
    this.events.push({ type: 'victory' });
  }

  private burst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i += 1) {
      const angle = this.rng() * TAU;
      const v = speed * (0.4 + this.rng() * 0.8);
      const life = 0.3 + this.rng() * 0.4;
      this.state.particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, life, maxLife: life, size: 2 + this.rng() * 3.5, color,
      });
    }
  }

  private updateParticles(dt: number): void {
    const { state } = this;
    for (const p of state.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-3 * dt);
      p.vy *= Math.exp(-3 * dt);
    }
    state.particles = state.particles.filter((p) => p.life > 0);
  }
}

