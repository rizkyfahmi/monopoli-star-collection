import type {
  Cause, GameEvent, GameState, MatchResult, MoveMap, Obstacle, Particle, Player, PlayerId, UiState,
} from './types';
import {
  CAMERA_ACCEL, CAMERA_MAX_SPEED, CAMERA_START_SPEED, COUNTDOWN_SECONDS, FIRST_OBSTACLE_AHEAD, LEFT_EDGE_MARGIN,
  MONSTER_HALF_H, MONSTER_OFFSET, MONSTER_REACH, PIXELS_PER_METER, PLAYER_BLUEPRINTS, PLAYER_RADIUS, PLAYER_SPEED,
  SPAWN_AHEAD, TRACK_BOTTOM, TRACK_TOP, WORLD_H,
} from './config';
import type { PlayerBlueprint } from './config';

const TAU = Math.PI * 2;
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const lineup = (playerCount: number): PlayerBlueprint[] =>
  PLAYER_BLUEPRINTS.slice(0, clamp(playerCount, 2, 4));

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Seluruh aturan Lari Maut: kamera menggulung ke kanan makin cepat, raksasa mengejar dari kiri,
 * rintangan padat dan jebakan duri muncul tanpa henti. Pemain terakhir yang hidup menang.
 * Tidak menyentuh DOM, canvas, ataupun audio.
 */
export class RunEngine {
  state: GameState;

  private events: GameEvent[] = [];
  private lastCountdown = 0;
  private monsterTimer = 0;
  private nextGenX = 0;
  private nextId = 1;
  private startX = 0;
  private rematch: PlayerId[] | null = null;
  private readonly playerCount: number;
  private readonly rng: () => number;

  constructor(playerCount = 4, rng: () => number = Math.random) {
    this.playerCount = playerCount;
    this.rng = rng;
    this.state = this.createState(lineup(playerCount));
  }

  restart(): void {
    this.rematch = null;
    this.state = this.createState(lineup(this.playerCount));
  }

  private createState(list: PlayerBlueprint[]): GameState {
    this.lastCountdown = 0;
    this.monsterTimer = 0;
    this.nextId = 1;
    const cameraX = 0;
    this.startX = cameraX;
    const players: Player[] = list.map((info, i) => {
      const slots = list.length;
      const y = TRACK_TOP + 36 + (slots === 1 ? 0 : (i / (slots - 1)) * (TRACK_BOTTOM - TRACK_TOP - 72));
      return {
        ...info,
        x: cameraX + SPAWN_AHEAD + (i % 2) * 18,
        y,
        vx: 0,
        vy: 0,
        facing: 0,
        walkPhase: 0,
        stepAccum: 0,
        bumpCooldown: 0,
        alive: true,
        survivedMs: null,
        cause: null,
        deathAge: 0,
        trap: null,
      };
    });
    const state: GameState = {
      phase: 'COUNTDOWN',
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      elapsedMs: 0,
      cameraX,
      monster: { x: cameraX - MONSTER_OFFSET, y: WORLD_H / 2, speed: CAMERA_START_SPEED, stepPhase: 0, roar: 0 },
      players,
      obstacles: [],
      hazards: [],
      particles: [],
      result: null,
      shake: 0,
    };
    this.state = state;
    this.nextGenX = cameraX + FIRST_OBSTACLE_AHEAD;
    return state;
  }

  getUiState(): UiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      distance: Math.max(0, Math.floor((state.cameraX - this.startX) / PIXELS_PER_METER)),
      aliveCount: state.players.filter((p) => p.alive).length,
      result: state.result,
      rematch: this.rematch ? state.players.map((p) => p.shortName) : null,
      players: state.players.map(({ id, name, shortName, color, outline, alive }) => ({
        id, name, shortName, color, outline, alive,
      })),
    };
  }

  update(deltaSeconds: number, moves: MoveMap, viewW: number): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    const { state } = this;
    this.events = [];
    state.shake *= Math.exp(-7 * dt);
    this.updateParticles(dt);
    state.monster.roar = Math.max(0, state.monster.roar - dt);
    for (const player of state.players) if (!player.alive) player.deathAge += dt;
    for (const hazard of state.hazards) if (hazard.hitAge >= 0) hazard.hitAge += dt;

    this.generate(viewW);

    if (state.phase === 'COUNTDOWN') {
      state.countdown = Math.max(0, state.countdown - dt);
      const shown = Math.ceil(state.countdown);
      if (shown > 0 && shown !== this.lastCountdown) {
        this.lastCountdown = shown;
        this.events.push({ type: 'countdown', value: shown });
      }
      if (state.countdown <= 0) {
        state.phase = 'PLAYING';
        state.goFlash = 0.8;
        state.monster.roar = 0.9;
        this.events.push({ type: 'go' });
      }
      return this.events;
    }

    state.goFlash = Math.max(0, state.goFlash - dt);
    if (state.phase !== 'PLAYING') return this.events;

    state.elapsedMs += dt * 1000;
    const speed = Math.min(CAMERA_MAX_SPEED, CAMERA_START_SPEED + (state.elapsedMs / 1000) * CAMERA_ACCEL);
    state.monster.speed = speed;
    state.cameraX += speed * dt;

    const alive = state.players.filter((p) => p.alive);
    this.movePlayers(dt, moves, viewW);
    this.updateMonster(dt, alive);
    this.checkDeaths();
    this.cleanup();

    const left = state.players.filter((p) => p.alive);
    if (left.length <= 1) this.finishRound(left);
    return this.events;
  }

  /* ---------- gerak ---------- */

  private movePlayers(dt: number, moves: MoveMap, viewW: number): void {
    const { state } = this;
    for (const player of state.players) {
      if (!player.alive) continue;
      player.bumpCooldown = Math.max(0, player.bumpCooldown - dt);
      const move = moves[player.id];
      const length = Math.hypot(move.x, move.y);
      const scale = length > 1 ? 1 / length : 1;
      const blend = Math.min(1, dt * 14);
      player.vx += (move.x * scale * PLAYER_SPEED - player.vx) * blend;
      player.vy += (move.y * scale * PLAYER_SPEED - player.vy) * blend;
      const beforeX = player.x;
      const beforeY = player.y;
      player.x += player.vx * dt;
      player.y += player.vy * dt;

      player.y = clamp(player.y, TRACK_TOP + PLAYER_RADIUS, TRACK_BOTTOM - PLAYER_RADIUS);
      player.x = Math.min(player.x, state.cameraX + viewW - PLAYER_RADIUS - 6);

      let bumped = false;
      for (const obstacle of state.obstacles) {
        if (Math.abs(obstacle.x - player.x) > obstacle.w / 2 + PLAYER_RADIUS + 4) continue;
        if (this.pushOut(player, obstacle)) bumped = true;
      }
      if (bumped && player.bumpCooldown <= 0 && Math.hypot(player.vx, player.vy) > 60) {
        player.bumpCooldown = 0.25;
        this.events.push({ type: 'bump' });
      }

      const moved = Math.hypot(player.x - beforeX, player.y - beforeY);
      const velocity = Math.hypot(player.vx, player.vy);
      if (velocity > 12) {
        player.facing += (Math.atan2(player.vy, player.vx) - player.facing) * Math.min(1, dt * 12);
        player.walkPhase += moved * 0.075;
        player.stepAccum += moved;
        if (player.stepAccum > 34) {
          player.stepAccum = 0;
          this.events.push({ type: 'step', id: player.id });
        }
      }
    }

    // Tabrakan antarpemain.
    const list = state.players.filter((p) => p.alive);
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i];
        const b = list[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);
        const minimum = PLAYER_RADIUS * 2;
        if (distance > 0.001 && distance < minimum) {
          const push = (minimum - distance) / 2 / distance;
          a.x -= dx * push;
          a.y -= dy * push;
          b.x += dx * push;
          b.y += dy * push;
        }
      }
    }
  }

  /** Mendorong pemain keluar dari kotak penghalang. Mengembalikan true bila bertabrakan. */
  private pushOut(player: Player, box: Rect): boolean {
    const halfW = box.w / 2;
    const halfH = box.h / 2;
    const qx = clamp(player.x, box.x - halfW, box.x + halfW);
    const qy = clamp(player.y, box.y - halfH, box.y + halfH);
    let ox = player.x - qx;
    let oy = player.y - qy;
    let distance = Math.hypot(ox, oy);
    if (distance >= PLAYER_RADIUS) return false;
    if (distance < 0.001) {
      // Pusat pemain di dalam kotak: keluar lewat sisi terdekat.
      const left = player.x - (box.x - halfW);
      const right = box.x + halfW - player.x;
      const up = player.y - (box.y - halfH);
      const down = box.y + halfH - player.y;
      const min = Math.min(left, right, up, down);
      if (min === left) ox = -1;
      else if (min === right) ox = 1;
      else if (min === up) oy = -1;
      else oy = 1;
      distance = 1;
    }
    const nx = ox / distance;
    const ny = oy / distance;
    player.x = qx + nx * PLAYER_RADIUS + (distance === 1 && Math.hypot(ox, oy) === 1 ? nx * 0 : 0);
    player.y = qy + ny * PLAYER_RADIUS;
    const into = player.vx * nx + player.vy * ny;
    if (into < 0) {
      player.vx -= nx * into;
      player.vy -= ny * into;
    }
    return true;
  }

  private updateMonster(dt: number, alive: Player[]): void {
    const { state } = this;
    const monster = state.monster;
    monster.x = state.cameraX - MONSTER_OFFSET;
    monster.stepPhase += dt * (monster.speed / 26);
    let nearest: Player | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const player of alive) {
      if (!player.alive) continue;
      const d = player.x - monster.x;
      if (d < best) {
        best = d;
        nearest = player;
      }
    }
    if (nearest) monster.y += (nearest.y - monster.y) * Math.min(1, dt * 3.2);
    monster.y = clamp(monster.y, TRACK_TOP + 40, TRACK_BOTTOM - 40);

    this.monsterTimer -= dt;
    if (this.monsterTimer <= 0 && nearest) {
      this.monsterTimer = 0.46 - (monster.speed - CAMERA_START_SPEED) / 900;
      const proximity = clamp(1 - (best - 40) / 300, 0, 1);
      this.events.push({ type: 'monster-step', proximity });
    }
  }

  /* ---------- gugur ---------- */

  private checkDeaths(): void {
    const { state } = this;
    const monster = state.monster;
    for (const player of state.players) {
      if (!player.alive) continue;
      let cause: Cause | null = null;
      let trap: Rect | null = null;

      for (const hazard of state.hazards) {
        const hx = hazard.w / 2 - 5;
        const hy = hazard.h / 2 - 5;
        if (Math.abs(player.x - hazard.x) < hx + PLAYER_RADIUS * 0.6 && Math.abs(player.y - hazard.y) < hy + PLAYER_RADIUS * 0.6) {
          cause = 'hazard';
          trap = { x: hazard.x, y: hazard.y, w: hazard.w, h: hazard.h };
          if (hazard.hitAge < 0) hazard.hitAge = 0;
          break;
        }
      }
      if (!cause) {
        const inBand = Math.abs(player.y - monster.y) < MONSTER_HALF_H;
        if (inBand && player.x - PLAYER_RADIUS < monster.x + MONSTER_REACH) cause = 'caught';
        else if (player.x < state.cameraX - LEFT_EDGE_MARGIN) cause = 'left-behind';
      }
      if (cause) this.eliminate(player, cause, trap);
    }
  }

  private eliminate(player: Player, cause: Cause, trap: Rect | null): void {
    const { state } = this;
    player.alive = false;
    player.cause = cause;
    player.survivedMs = Math.round(state.elapsedMs);
    player.deathAge = 0;
    player.trap = trap;
    player.vx = 0;
    player.vy = 0;
    state.shake = cause === 'caught' ? 10 : 5;
    if (cause === 'caught') {
      state.monster.roar = 0.7;
      this.burst(player.x, player.y, player.color, 18, 200);
      this.burst(player.x, player.y, '#7f1d1d', 10, 140);
      this.events.push({ type: 'smash' });
    } else {
      this.burst(player.x, player.y, player.color, 12, 150);
    }
    this.events.push({ type: 'eliminate', cause });
  }

  private finishRound(survivors: Player[]): void {
    const { state } = this;
    if (state.players.length < 2) return;
    let winner: Player | null = null;
    if (survivors.length === 1) {
      winner = survivors[0];
    } else {
      // Semua gugur: yang bertahan paling lama menang. Bila seimbang -> rematch hanya antara yang seri.
      const best = Math.max(...state.players.map((p) => p.survivedMs ?? 0));
      const tied = state.players.filter((p) => (p.survivedMs ?? 0) === best);
      if (tied.length > 1) {
        const ids = tied.map((p) => p.id);
        this.rematch = ids;
        this.createState(PLAYER_BLUEPRINTS.filter((p) => ids.includes(p.id)));
        return;
      }
      winner = tied[0];
    }
    const elapsed = Math.round(state.elapsedMs);
    const standings = [...state.players]
      .sort((a, b) => {
        if (a === winner) return -1;
        if (b === winner) return 1;
        return (b.survivedMs ?? elapsed) - (a.survivedMs ?? elapsed);
      })
      .map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        survivedMs: p.survivedMs ?? elapsed,
        alive: p.alive,
        cause: p.cause,
      }));
    const result: MatchResult = {
      winnerId: winner.id,
      distance: Math.max(0, Math.floor((state.cameraX - this.startX) / PIXELS_PER_METER)),
      standings,
    };
    state.result = result;
    state.phase = 'FINISHED';
    this.events.push({ type: 'victory' });
  }

  /* ---------- peta tanpa ujung ---------- */

  private generate(viewW: number): void {
    const { state } = this;
    const horizon = state.cameraX + viewW + 520;
    let guard = 0;
    while (this.nextGenX < horizon && guard < 30) {
      guard += 1;
      const x = this.nextGenX;
      const roll = this.rng();
      const difficulty = clamp((x - this.startX) / 6000, 0, 1);
      if (roll < 0.42) this.makeGate(x, difficulty);
      else if (roll < 0.72) this.makeHazards(x, difficulty);
      else this.makeScatter(x);
      this.nextGenX += 230 + this.rng() * 120 - difficulty * 50;
    }
  }

  private addObstacle(kind: Obstacle['kind'], x: number, y: number, w: number, h: number): void {
    this.state.obstacles.push({ id: this.nextId++, kind, x, y, w, h, seed: this.rng() });
  }

  private addHazard(x: number, y: number, w: number, h: number): void {
    this.state.hazards.push({ id: this.nextId++, x, y, w, h, seed: this.rng(), hitAge: -1 });
  }

  /** Dinding dengan satu celah: balok kayu panjang atau tumpukan peti, atau duri di salah satu sisi. */
  private makeGate(x: number, difficulty: number): void {
    const gapHalf = 52 - difficulty * 8 + this.rng() * 10;
    const gapCenter = TRACK_TOP + gapHalf + 14 + this.rng() * (TRACK_BOTTOM - TRACK_TOP - gapHalf * 2 - 28);
    const spans: Array<[number, number]> = [
      [TRACK_TOP, gapCenter - gapHalf],
      [gapCenter + gapHalf, TRACK_BOTTOM],
    ];
    for (const [from, to] of spans) {
      const span = to - from;
      if (span < 26) continue;
      const style = this.rng();
      if (style < 0.5) {
        this.addObstacle('log', x, from + span / 2, 28, span);
      } else if (style < 0.85) {
        const count = Math.max(1, Math.round(span / 38));
        const size = span / count;
        for (let i = 0; i < count; i += 1) this.addObstacle(i % 2 ? 'crate' : 'rock', x + (i % 2) * 6, from + size * (i + 0.5), size - 2, size - 2);
      } else {
        this.addHazard(x, from + span / 2, 58, span);
      }
    }
  }

  /** Jebakan duri tersebar dengan jalan lewat yang jelas. */
  private makeHazards(x: number, difficulty: number): void {
    const count = this.rng() < 0.4 + difficulty * 0.3 ? 2 : 1;
    const lanes = [TRACK_TOP + 50, (TRACK_TOP + TRACK_BOTTOM) / 2, TRACK_BOTTOM - 50];
    const first = Math.floor(this.rng() * 3);
    for (let i = 0; i < count; i += 1) {
      const lane = lanes[(first + i * (1 + Math.floor(this.rng() * 2))) % 3];
      this.addHazard(x + i * 70, lane + (this.rng() - 0.5) * 30, 62, 66 + this.rng() * 24);
    }
    if (this.rng() < 0.5) this.addObstacle('rock', x + 130, lanes[Math.floor(this.rng() * 3)], 42, 38);
  }

  private makeScatter(x: number): void {
    const count = 2 + Math.floor(this.rng() * 3);
    const used: number[] = [];
    for (let i = 0; i < count; i += 1) {
      let y = TRACK_TOP + 30 + this.rng() * (TRACK_BOTTOM - TRACK_TOP - 60);
      let tries = 0;
      while (used.some((u) => Math.abs(u - y) < 84) && tries < 8) {
        y = TRACK_TOP + 30 + this.rng() * (TRACK_BOTTOM - TRACK_TOP - 60);
        tries += 1;
      }
      used.push(y);
      const kind = this.rng() < 0.5 ? 'crate' : 'rock';
      const size = 34 + this.rng() * 14;
      this.addObstacle(kind, x + i * 44, y, size, size);
    }
  }

  private cleanup(): void {
    const { state } = this;
    const cutoff = state.cameraX - 300;
    state.obstacles = state.obstacles.filter((o) => o.x + o.w / 2 > cutoff);
    state.hazards = state.hazards.filter((h) => h.x + h.w / 2 > cutoff);
  }

  /* ---------- partikel ---------- */

  private burst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i += 1) {
      const angle = this.rng() * TAU;
      const v = speed * (0.4 + this.rng() * 0.8);
      const life = 0.35 + this.rng() * 0.4;
      const particle: Particle = {
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, life, maxLife: life, size: 2 + this.rng() * 3.5, color,
      };
      this.state.particles.push(particle);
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
