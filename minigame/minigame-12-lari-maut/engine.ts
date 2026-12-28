import { START_GO_SECONDS } from '../startSequence';
import { defaultSeats, seatFor, type Seat } from '../../src/utils/playerSetup';
import type {
  Cause, GameEvent, GameState, MatchResult, MoveMap, Obstacle, Particle, Player, PlayerId, UiState,
} from './types';
import {
  CAMERA_LEAD, CATCHUP_FULL_BEHIND, CATCHUP_MAX_BONUS,
  CATCHUP_MIN_BEHIND, CATCHUP_RECOVER, COUNTDOWN_MAX_X, COUNTDOWN_SECONDS, FIRST_OBSTACLE_AHEAD, 
  LEFT_EDGE_MARGIN, MONSTER_FOLLOW_Y, MONSTER_HALF_H, MONSTER_OFFSET, MONSTER_REACH, PIXELS_PER_METER,
  PLAYER_BLUEPRINTS, PLAYER_RADIUS, SPAWN_AHEAD, SPAWN_STAGGER, TRACK_BOTTOM, TRACK_TOP, WORLD_H,
  monsterSpeedAt,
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

/** Satu jalur aman: lurus melewati dinding gerbang (`flat`), miring, lalu lurus lagi ke gerbang berikutnya. */
interface Corridor {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  half: number;
  flat: number;
}

/** Rencana satu potongan: letak celah (1 atau 2 jalur pelarian) dan jenis dindingnya. */
interface Plan {
  gaps: number[];
  gate: boolean;
  columns: number;
  pitWall: boolean;
}

/** Jarak antarkolom dinding dan sisa jarak lurus di sekitar dinding (px). */
const COLUMN_SPACING = 34;
const FLAT_AFTER_WALL = 40;
/** Jalur sudah lurus lagi sekian px sebelum dinding berikutnya (setengah tebal dinding + jari-jari pemain + sisa). */
const FLAT_BEFORE_WALL = 46;
/** Kemiringan jalur aman paling curam (tinggi/panjang), sekitar 38 derajat. */
const MAX_SLOPE = 0.8;
/** Celah tersempit (px). Hitbox kapal 26 px. */
const MIN_GAP = 42;
/** Lama melayang setelah menyentuh papan lompat (detik), dan tambahan bila masih di atas rintangan. */
const JUMP_TIME = 1.5;
const JUMP_GRACE = 1;
/** Jarak (px) sampai kepadatan rintangan mencapai puncaknya, sekitar 200 m. */
const DENSITY_DISTANCE = 8000;
/** Panjang dinding pemisah di antara dua celah (px). */
const MIN_WALL = 34;
/** Peluang dinding bercelah dua. */
const TWO_GAP_CHANCE = 0.82;

/**
 * Seluruh aturan Lari Maut: kamera menggulung ke kanan makin cepat, raksasa terkunci di tepi
 * kiri layar (hanya animasi berjalan, 80% badannya terlihat), rintangan padat dan jebakan duri
 * muncul tanpa henti. Pemain terakhir yang hidup menang.
 * Tidak menyentuh DOM, canvas, ataupun audio.
 */
export class RunEngine {
  state: GameState;

  private events: GameEvent[] = [];
  private lastCountdown = 0;
  private nextGenX = 0;
  private nextId = 1;
  private nextRampX = 0;
  private startX = 0;
  private rematch: PlayerId[] | null = null;
  private readonly playerCount: number;
  private readonly rng: () => number;
  /** Jarak terdekat (pusat pemain ke jangkauan raksasa) yang pernah dialami tiap pemain; tidak bisa melebar lagi. */
  private tether = new Map<PlayerId, number>();
  /** Jalur-jalur aman potongan terakhir (satu atau dua) yang selalu bisa dilewati. */
  private corridors: Corridor[] = [];
  /** Rencana potongan berikutnya (ditentukan lebih dulu agar jalur bisa menuju celahnya). */
  private plan: Plan | null = null;

  constructor(playerCount = 4, rng: () => number = Math.random) {
    this.playerCount = playerCount;
    this.rng = rng;
    this.state = this.createState(lineup(playerCount));
  }

  restart(): void {
    this.rematch = null;
    this.state = this.createState(lineup(this.playerCount));
  }

  private rand(min: number, max: number): number {
    return min + this.rng() * (max - min);
  }

  private createState(list: PlayerBlueprint[]): GameState {
    this.lastCountdown = 0;
    this.nextId = 1;
    this.tether = new Map();
    this.corridors = [];
    this.plan = null;
    this.nextRampX = FIRST_OBSTACLE_AHEAD + 700;
    const cameraX = 0;
    this.startX = cameraX;
    const defaults = defaultSeats(list.length);
    const laneRank = (idx: number): number => {
      const seat: Seat = seatFor(list[idx].id, list.length) ?? defaults[idx];
      return (seat.startsWith('bottom') ? 2 : 0) + (seat.endsWith('right') ? 1 : 0);
    };
    const laneIndices = list.map((_, idx) => idx).sort((a, b) => laneRank(a) - laneRank(b) || a - b);
    const laneOf = new Array<number>(list.length);
    laneIndices.forEach((playerIdx, lane) => {
      laneOf[playerIdx] = lane;
    });
    const players: Player[] = list.map((info, i) => {
      const slots = list.length;
      const lane = laneOf[i];
      const y = TRACK_TOP + 36 + (slots === 1 ? 0 : (lane / (slots - 1)) * (TRACK_BOTTOM - TRACK_TOP - 72));
      return {
        ...info,
        x: cameraX + SPAWN_AHEAD + (i % 2) * SPAWN_STAGGER,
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
        jump: 0,
      };
    });
    const state: GameState = {
      ramps: [],
      phase: 'COUNTDOWN',
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      elapsedMs: 0,
      cameraX,
      // Raksasa sudah terkunci di tepi kiri sejak hitung mundur: 80% badannya terlihat.
      monster: { x: cameraX + MONSTER_OFFSET, y: WORLD_H / 2, speed: 0, stepPhase: 0, roar: 0 },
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
      // Selama hitung mundur pemain bebas berjalan di area start, mentok di garis 10 m.
      this.movePlayers(dt, moves, viewW);
      state.countdown = Math.max(0, state.countdown - dt);
      const shown = Math.ceil(state.countdown);
      if (shown > 0 && shown !== this.lastCountdown) {
        this.lastCountdown = shown;
        this.events.push({ type: 'countdown', value: shown });
      }
      if (state.countdown <= 0) {
        state.phase = 'PLAYING';
        state.goFlash = START_GO_SECONDS;
        state.monster.roar = 0.9;
        this.events.push({ type: 'go' });
      }
      return this.events;
    }

    state.goFlash = Math.max(0, state.goFlash - dt);
    if (state.phase !== 'PLAYING') return this.events;

    state.elapsedMs += dt * 1000;
    this.movePlayers(dt, moves, viewW);
    const cameraDelta = this.updateCamera(dt, viewW);
    this.updateMonster(dt, cameraDelta);
    this.applyTether(dt);
    this.checkDeaths();
    this.cleanup();

    const left = state.players.filter((p) => p.alive);
    if (left.length <= 1) this.finishRound(left);
    return this.events;
  }

  /* ---------- gerak ---------- */

  private movePlayers(dt: number, moves: MoveMap, viewW: number): void {
    const { state } = this;
    const countdown = state.phase === 'COUNTDOWN';
    const leaderX = state.players.reduce((max, p) => (p.alive ? Math.max(max, p.x) : max), -Infinity);
    for (const player of state.players) {
      if (!player.alive) continue;
      player.bumpCooldown = Math.max(0, player.bumpCooldown - dt);
      const move = moves[player.id];
      const length = Math.hypot(move.x, move.y);
      // Pemain yang tertinggal jauh dari yang terdepan mendapat tambahan kecepatan (mengejar).
      const behind = countdown ? 0 : leaderX - player.x;
      const boost = 1 + CATCHUP_MAX_BONUS * clamp((behind - CATCHUP_MIN_BEHIND) / CATCHUP_FULL_BEHIND, 0, 1);

      // Kecepatan kapal = laju permainan (ikut bertambah cepat). Belok tidak mengurangi laju maju:
      // sumbu x dan y dihitung terpisah, tanpa jeda akselerasi.
      const pace = monsterSpeedAt(state.elapsedMs / 1000) * boost;
      const axis = (v: number): number => clamp(v * 1.6, -1, 1);
      if (length > 0.02) {
        // Saat bermain, analog ke mana pun selain ke belakang tetap melaju penuh ke depan.
        player.vx = (countdown ? axis(move.x) : move.x < -0.35 ? -1 : 1) * pace;
        player.vy = axis(move.y) * pace;
      } else {
        const damp = Math.exp(-11 * dt);
        player.vx *= damp;
        player.vy *= damp;
      }

      const beforeX = player.x;
      const beforeY = player.y;
      player.x += player.vx * dt;
      player.y += player.vy * dt;

      player.y = clamp(player.y, TRACK_TOP + PLAYER_RADIUS, TRACK_BOTTOM - PLAYER_RADIUS);
      const screenRight = state.cameraX + viewW - PLAYER_RADIUS - 6;
      player.x = Math.min(player.x, countdown ? Math.min(screenRight, COUNTDOWN_MAX_X) : screenRight);
      if (countdown) player.x = Math.max(player.x, state.cameraX + PLAYER_RADIUS + 6);

      this.updateJump(player, dt);
      let bumped = false;
      for (const obstacle of player.jump > 0 ? [] : state.obstacles) {
        if (Math.abs(obstacle.x - player.x) > obstacle.w / 2 + PLAYER_RADIUS + 4) continue;
        if (this.pushOut(player, obstacle)) bumped = true;
      }
      if (bumped && player.bumpCooldown <= 0 && Math.hypot(player.vx, player.vy) > 30) {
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
    const list = state.players.filter((p) => p.alive && p.jump <= 0);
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

  /** Papan lompat: selama melayang, kapal melewati rintangan, pusaran, dan kapal lain. */
  private updateJump(player: Player, dt: number): void {
    if (player.jump > 0) {
      player.jump -= dt;
      if (player.jump > 0) return;
      const r = PLAYER_RADIUS;
      const over = (o: Rect): boolean => Math.abs(player.x - o.x) < o.w / 2 + r && Math.abs(player.y - o.y) < o.h / 2 + r;
      // Jangan mendarat di dalam rintangan atau pusaran (ada batas tambahan waktunya).
      if (player.jump > -JUMP_GRACE && (this.state.obstacles.some(over) || this.state.hazards.some(over))) {
        player.jump = 0.001;
        return;
      }
      player.jump = 0;
      this.burst(player.x, player.y, '#e4f8ff', 10, 90);
    } else if (this.state.ramps.some((p) => Math.abs(player.x - p.x) < 24 && Math.abs(player.y - p.y) < 24)) {
      player.jump = JUMP_TIME;
      this.burst(player.x, player.y, '#e4f8ff', 10, 90);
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
    player.x = qx + nx * PLAYER_RADIUS;
    player.y = qy + ny * PLAYER_RADIUS;
    const into = player.vx * nx + player.vy * ny;
    if (into < 0) {
      player.vx -= nx * into;
      player.vy -= ny * into;
    }
    return true;
  }

  /**
   * Kamera selalu bergerak: minimal secepat kecepatan raksasa x CAMERA_MIN_FACTOR, atau lebih
   * cepat bila pemain terdepan menariknya. Mengembalikan jarak yang ditempuh pada langkah ini.
   */
  private updateCamera(dt: number, viewW: number): number {
    const { state } = this;
    const alive = state.players.filter((p) => p.alive);
    if (alive.length === 0) return 0;
    const leader = alive.reduce((max, p) => Math.max(max, p.x), -Infinity);
    const target = leader - viewW * CAMERA_LEAD;
    const pull = clamp((target - state.cameraX) * 3, 0, monsterSpeedAt(state.elapsedMs / 1000));
    // Layar bergulir secepat kapal, jadi kapal yang tidak menabrak tidak pernah tertinggal.
    const forced = monsterSpeedAt(state.elapsedMs / 1000);
    const delta = Math.max(pull, forced) * dt;
    state.cameraX += delta;
    return delta;
  }

  /**
   * Raksasa terkunci pada kamera: posisinya selalu `kamera + MONSTER_OFFSET`, jadi 80% badannya
   * terlihat di tepi kiri dan ia tidak pernah bisa maju lebih jauh. Langkah kakinya mengikuti
   * gerak tanah (kamera) agar terlihat seolah-olah raksasa yang berjalan.
   */
  private updateMonster(dt: number, cameraDelta: number): void {
    const { state } = this;
    const monster = state.monster;
    const before = monster.x;
    monster.x = state.cameraX + MONSTER_OFFSET;
    const moved = monster.x - before;
    monster.speed = dt > 0 ? moved / dt : 0;

    const alive = state.players.filter((p) => p.alive);
    let nearest: Player | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const player of alive) {
      const d = player.x - monster.x;
      if (d < best) {
        best = d;
        nearest = player;
      }
    }
    if (nearest) monster.y += clamp(nearest.y - monster.y, -MONSTER_FOLLOW_Y * dt, MONSTER_FOLLOW_Y * dt);
    monster.y = clamp(monster.y, TRACK_TOP + 40, TRACK_BOTTOM - 40);

    // Satu langkah = 64 px tanah yang bergeser di bawah kaki.
    const stepBefore = Math.floor(monster.stepPhase);
    monster.stepPhase += cameraDelta / 64;
    if (Math.floor(monster.stepPhase) !== stepBefore && nearest) {
      const proximity = clamp(1 - (best - 130) / 300, 0, 1);
      this.events.push({ type: 'monster-step', proximity });
      state.shake = Math.max(state.shake, 0.4 + 1.1 * proximity);
      this.burst(monster.x + MONSTER_REACH * 0.3, monster.y + this.rand(-50, 50), '#c9a26a', 3, 50);
    }
  }

  /**
   * Jarak pemain ke jangkauan raksasa hanya bisa mengecil. Setiap kali jaraknya berkurang
   * (menabrak, berhenti, melambat), jarak terkecil itu menjadi batas baru: pemain tidak bisa
   * menjauh lebih dari itu, sehingga kesalahan dihukum permanen dan permainan tidak berlarut.
   * Pemain yang tertinggal boleh memulihkan batasnya pelan-pelan, paling jauh sampai batas
   * pemain tepat di depannya (bisa menyusul, tidak bisa melampaui).
   */
  private applyTether(dt: number): void {
    const { state } = this;
    const front = state.monster.x + MONSTER_REACH;
    const order = state.players.filter((p) => p.alive).sort((a, b) => b.x - a.x);
    order.forEach((player, index) => {
      const ahead = order[index - 1];
      if (!ahead || ahead.x - player.x <= CATCHUP_MIN_BEHIND) return;
      const own = this.tether.get(player.id);
      const cap = this.tether.get(ahead.id);
      if (own === undefined || cap === undefined || own >= cap) return;
      this.tether.set(player.id, Math.min(cap, own + CATCHUP_RECOVER * dt));
    });
    for (const player of state.players) {
      if (!player.alive) continue;
      const gap = player.x - front;
      const limit = this.tether.get(player.id) ?? Infinity;
      if (gap < limit) this.tether.set(player.id, gap);
      else if (gap > limit) player.x = front + limit;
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

      for (const hazard of player.jump > 0 ? [] : state.hazards) {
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
    this.ensureWorld(this.state.cameraX + viewW + 520);
  }

  private difficultyAt(x: number): number {
    return clamp(0.45 + (x - FIRST_OBSTACLE_AHEAD) / 2800, 0, 1);
  }

  /** Lebar celah: 50 px di awal, 42 px saat tersulit. */
  private gapFor(difficulty: number, pitWall: boolean): number {
    return MIN_GAP + (1 - difficulty) * 8 + (pitWall ? 6 : 0);
  }

  /**
   * Menentukan letak celah potongan di jarak `x`. Kadang (acak) dinding punya DUA celah,
   * yaitu dua jalur pelarian; letak keduanya acak dan dipisahkan dinding.
   */
  private planAt(x: number, prevY: number): Plan {
    const difficulty = this.difficultyAt(x);
    const pitWall = this.rng() < 0.1 + difficulty * 0.2;
    const gap = this.gapFor(difficulty, pitWall);
    const lo = TRACK_TOP + gap / 2 + 4;
    const hi = TRACK_BOTTOM - gap / 2 - 4;
    const gate = this.rng() < 0.94;
    const columns = gate ? (pitWall ? 1 : this.rng() < 0.3 + difficulty * 0.35 ? 2 : 1) : 0;

    // Mayoritas dinding punya dua celah; hanya sebagian kecil yang satu celah.
    const twoRoutes = gate && this.rng() < TWO_GAP_CHANCE;
    const gaps: number[] = [];
    if (twoRoutes) {
      const sep = gap + MIN_WALL;
      const first = this.rand(lo, hi - sep);
      gaps.push(first, this.rand(first + sep, hi));
    } else {
      const swing = 64 + difficulty * 36;
      let y = clamp(prevY + this.rand(-swing, swing), lo, hi);
      if (Math.abs(y - prevY) < 36) {
        y = clamp(prevY + (prevY > (lo + hi) / 2 ? -1 : 1) * this.rand(40, swing), lo, hi);
      }
      gaps.push(y);
    }
    gaps.sort((a, b) => a - b);
    return { gaps, gate, columns, pitWall };
  }

  /** Memasangkan tiap jalur sekarang ke celah berikutnya tanpa saling menyilang. */
  private pairRoutes(from: number[], to: number[]): Array<[number, number]> {
    if (from.length === to.length) return from.map((y, i) => [y, to[i]]);
    if (from.length === 1) return to.map((y) => [from[0], y]);
    return from.map((y) => [y, to[0]]);
  }

  /**
   * Membuat rintangan secara acak sampai jarak `untilX`. Setiap potongan punya satu atau dua
   * "jalur aman" (garis dari celah gerbang ke celah gerbang berikutnya, selebar celah). Semua
   * rintangan dan jebakan hanya boleh diletakkan di luar jalur-jalur itu, sehingga selalu ada
   * jalan yang cukup lebar, dan bila ada dua celah keduanya benar-benar bisa dilewati.
   */
  private ensureWorld(untilX: number): void {
    if (!this.plan) {
      this.plan = this.planAt(this.nextGenX, (TRACK_TOP + TRACK_BOTTOM) / 2);
      this.plan.pitWall = false;
    }
    let guard = 0;
    while (this.nextGenX < untilX && guard < 40) {
      guard += 1;
      const x = this.nextGenX;
      const difficulty = this.difficultyAt(x);
      const cur = this.plan as Plan;
      const gap = this.gapFor(difficulty, cur.pitWall);

      const flat = cur.gate ? (cur.columns - 1) * COLUMN_SPACING + FLAT_AFTER_WALL : 20;
      const mean = cur.gaps.reduce((s, v) => s + v, 0) / cur.gaps.length;
      const next = this.planAt(x + flat + 180, mean);
      // Bagian miring dibuat cukup panjang agar kemiringannya tidak lebih dari ~38 derajat
      // (kecepatan maju pemain tetap wajar dan jarak rintangan ke jalur tetap cukup).
      const routes = this.pairRoutes(cur.gaps, next.gaps);
      const maxDy = routes.reduce((m, [a, b]) => Math.max(m, Math.abs(b - a)), 0);
      // Makin jauh, jarak antar-dinding makin rapat.
      const density = clamp((x - FIRST_OBSTACLE_AHEAD) / DENSITY_DISTANCE, 0, 1);
      const ramp = Math.max(220 - 150 * density + this.rand(0, 40 - 20 * density), maxDy / (MAX_SLOPE - 0.1 + 0.3 * density));
      const span = flat + FLAT_BEFORE_WALL + ramp;

      if (cur.gate) this.spawnGate(x, cur.gaps, gap, cur.columns, cur.pitWall);
      // Di bagian miring koridor dilebarkan tegak lurus, agar lebar efektifnya tidak menyusut.
      this.corridors = routes.map(([y0, y1]) => ({
        x0: x, y0, x1: x + span, y1, half: (gap / 2) * Math.hypot(1, (y1 - y0) / ramp), flat,
      }));
      if (x + span >= this.nextRampX) this.spawnRamp(x + span - 48);
      this.spawnScatter(x + cur.columns * COLUMN_SPACING + 32, x + span - 36, density);

      this.plan = next;
      this.nextGenX += span;
    }
  }

  private addObstacle(kind: Obstacle['kind'], x: number, y: number, w: number, h: number): void {
    this.state.obstacles.push({ id: this.nextId++, kind, x, y, w, h, seed: this.rng() });
  }

  private addHazard(x: number, y: number, w: number, h: number): void {
    this.state.hazards.push({ id: this.nextId++, x, y, w, h, seed: this.rng(), hitAge: -1 });
  }

  /** Dinding melintang jalur dengan satu atau dua celah (jalur pelarian): balok kayu, tumpukan peti/batu, atau duri. */
  private spawnGate(x: number, gaps: number[], gap: number, columns: number, pitWall: boolean): void {
    const useLog = this.rng() < 0.5;
    const segments: Array<[number, number]> = [];
    let from = TRACK_TOP;
    for (const y of gaps) {
      segments.push([from, y - gap / 2]);
      from = y + gap / 2;
    }
    segments.push([from, TRACK_BOTTOM]);
    for (const [start, end] of segments) {
      const length = end - start;
      if (length < 16) continue;
      if (pitWall) {
        const count = Math.max(1, Math.round(length / 52));
        const h = length / count;
        for (let i = 0; i < count; i += 1) this.addHazard(x, start + h * (i + 0.5), 54, h);
        continue;
      }
      for (let c = 0; c < columns; c += 1) {
        const cx = x + c * COLUMN_SPACING;
        if (useLog) {
          this.addObstacle('log', cx, start + length / 2, 28, length);
        } else {
          const count = Math.max(1, Math.round(length / 36));
          const size = length / count;
          for (let i = 0; i < count; i += 1) this.addObstacle(i % 2 ? 'crate' : 'rock', cx, start + size * (i + 0.5), 32, size);
        }
      }
    }
  }

  /** Rintangan lepas dan jebakan duri di luar jalur aman. */
  private spawnScatter(fromX: number, toX: number, density: number): void {
    if (toX - fromX < 32) return;
    const pits = Math.floor(this.rand(1, 2.5 + density * 3));
    for (let i = 0; i < pits; i += 1) {
      const spot = this.findSpot(fromX, toX, 54, 54, 12);
      if (spot) this.addHazard(spot.x, spot.y, 54, 54);
    }
    const singles = Math.floor(this.rand(2 + density * 3, 4 + density * 7));
    for (let i = 0; i < singles; i += 1) {
      const roll = this.rng();
      const size =
        roll < 0.4
          ? { kind: 'crate' as const, w: 38, h: 38 }
          : roll < 0.75
            ? { kind: 'rock' as const, w: 48, h: 38 }
            : { kind: 'log' as const, w: 34, h: 88 };
      const spot = this.findSpot(fromX, toX, size.w, size.h, 6);
      if (spot) this.addObstacle(size.kind, spot.x, spot.y, size.w, size.h);
    }
  }

  /** Papan lompat jarang muncul (tiap 35-60 m), tepat sebelum dinding. */
  private spawnRamp(x: number): void {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const y = this.rand(TRACK_TOP + 28, TRACK_BOTTOM - 28);
      if (!this.isFree(x, y, 40, 40, 4)) continue;
      this.state.ramps.push({ id: this.nextId++, x, y });
      this.nextRampX = x + this.rand(1400, 2400);
      return;
    }
  }

  /** Mencari titik acak yang tidak menyentuh koridor aman maupun rintangan lain. */
  private findSpot(fromX: number, toX: number, w: number, h: number, margin: number): { x: number; y: number } | null {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const x = this.rand(fromX + w / 2, Math.max(fromX + w / 2, toX - w / 2));
      const y = this.rand(TRACK_TOP + h / 2 + 4, TRACK_BOTTOM - h / 2 - 4);
      if (!this.clearOfCorridor(x, y, w, h, margin)) continue;
      if (!this.isFree(x, y, w, h, 12)) continue;
      return { x, y };
    }
    return null;
  }

  private corridorY(c: Corridor, x: number): number {
    const rampEnd = c.x1 - FLAT_BEFORE_WALL;
    const t = clamp((x - c.x0 - c.flat) / Math.max(0.001, rampEnd - c.x0 - c.flat), 0, 1);
    return c.y0 + (c.y1 - c.y0) * t;
  }

  private clearOfCorridor(x: number, y: number, w: number, h: number, margin: number): boolean {
    for (const c of this.corridors) {
      for (let i = 0; i <= 4; i += 1) {
        const sx = x - w / 2 + (w * i) / 4;
        const cy = this.corridorY(c, sx);
        if (y + h / 2 > cy - c.half - margin && y - h / 2 < cy + c.half + margin) return false;
      }
    }
    return true;
  }

  private isFree(x: number, y: number, w: number, h: number, pad: number): boolean {
    const hits = (o: Rect): boolean => Math.abs(x - o.x) < (w + o.w) / 2 + pad && Math.abs(y - o.y) < (h + o.h) / 2 + pad;
    for (const o of this.state.obstacles) if (hits(o)) return false;
    for (const o of this.state.hazards) if (hits(o)) return false;
    for (const p of this.state.ramps) if (hits({ x: p.x, y: p.y, w: 40, h: 40 })) return false;
    return true;
  }

  private cleanup(): void {
    const { state } = this;
    const cutoff = state.cameraX - 300;
    state.obstacles = state.obstacles.filter((o) => o.x + o.w / 2 > cutoff);
    state.hazards = state.hazards.filter((h) => h.x + h.w / 2 > cutoff);
    state.ramps = state.ramps.filter((p) => p.x + 20 > cutoff);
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



