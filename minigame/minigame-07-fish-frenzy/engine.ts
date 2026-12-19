import type { Fish, GameEvent, GameState, MatchResult, MoveMap, Player, PlayerId, Swimmer, UiState, WakeBit, Zone } from './types';
import {
  ARENA_RADIUS,
  CARRY_MULTIPLIER,
  COUNTDOWN_SECONDS,
  FISH_COUNT,
  FISH_FLEE_SPEED,
  FISH_RADIUS,
  FISH_WANDER_SPEED,
  FLEE_RADIUS,
  IDLE_SPEED,
  PANIC_SECONDS,
  WAKE_MAX,
  WAKE_RING_STEP,
  WALL_MARGIN,
  PLAYER_BLUEPRINTS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  ROUND_SECONDS,
  ZONE_HALF,
  zoneCenter,
} from './config';
import type { PlayerBlueprint } from './config';
import { START_GO_SECONDS } from '../startSequence';

const TAU = Math.PI * 2;
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const lineup = (playerCount: number): PlayerBlueprint[] =>
  PLAYER_BLUEPRINTS.slice(0, clamp(playerCount, 2, 4));

/** Warna ikan: sprite stickman yang sama dengan karakter, tetapi berwarna ikan hias. */
const FISH_LOOKS = [
  { color: '#FB923C', deepColor: '#C2410C', outline: '#FFEDD5' },
  { color: '#E5E7EB', deepColor: '#9CA3AF', outline: '#FFFFFF' },
  { color: '#F472B6', deepColor: '#BE185D', outline: '#FCE7F3' },
];

const newFx = () => ({ idle: 0, idleFade: 0, wakeDist: 0 });

/** Dorongan dinding/kandang dulu disetel untuk kecepatan kabur 205; diskalakan ke kecepatan sekarang. */
const K = FISH_FLEE_SPEED / 205;

/** Seluruh aturan Fish Frenzy. Tidak menyentuh DOM, canvas, ataupun audio. */
export class FishEngine {
  state: GameState;

  private events: GameEvent[] = [];
  private lastCountdown = 0;
  private lastTick = 0;
  private clock = 0;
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
    this.clock = 0;
    const zones: Zone[] = list.map((p) => ({
      playerId: p.id,
      ...zoneCenter(p.id, this.playerCount),
      half: ZONE_HALF,
    }));
    const players: Player[] = list.map((info) => {
      const zone = zones.find((z) => z.playerId === info.id)!;
      return {
        ...info,
        x: zone.x,
        y: zone.y,
        vx: 0,
        vy: 0,
        facing: Math.atan2(-zone.y, -zone.x),
        walkPhase: 0,
        carrying: null,
        score: 0,
        inWater: false,
        fx: newFx(),
      };
    });
    return {
      phase: 'COUNTDOWN',
      countdown: COUNTDOWN_SECONDS,
      goFlash: 0,
      timeLeft: ROUND_SECONDS,
      players,
      fish: this.spawnFish(zones),
      zones,
      particles: [],
      wake: [],
      result: null,
      rematch,
      finishAge: 0,
    };
  }

  /** Ikan tersebar di dalam arena, jauh dari pemain dan tidak menumpuk. */
  private spawnFish(zones: Zone[]): Fish[] {
    const fish: Fish[] = [];
    for (let i = 0; i < FISH_COUNT; i += 1) {
      let x = 0;
      let y = 0;
      for (let attempt = 0; attempt < 30; attempt += 1) {
        const angle = this.rng() * TAU;
        const dist = Math.sqrt(this.rng()) * (ARENA_RADIUS - 60);
        x = Math.cos(angle) * dist;
        y = Math.sin(angle) * dist;
        if (fish.every((f) => Math.hypot(f.x - x, f.y - y) > FISH_RADIUS * 2.6) && !this.nearPen(zones, x, y, WALL_MARGIN + FISH_RADIUS)) break;
      }
      const wander = this.rng() * TAU;
      const look = FISH_LOOKS[i % FISH_LOOKS.length];
      fish.push({
        id: i + 1,
        ...look,
        x,
        y,
        vx: 0,
        vy: 0,
        facing: wander,
        walkPhase: this.rng() * TAU,
        inWater: true,
        fx: newFx(),
        wander,
        status: 'free',
        carrier: null,
        owner: null,
        lock: 0,
        tx: x,
        ty: y,
        retarget: 0,
        panic: 0,
        mul: 0.92 + this.rng() * 0.16,
        stuck: 0,
        slide: this.rng() > 0.5 ? 1 : -1,
      });
    }
    return fish;
  }

  getUiState(): UiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      timeLeft: state.timeLeft,
      result: state.result,
      rematch: state.rematch ? state.players.map((p) => p.shortName) : null,
      players: state.players.map(({ id, name, color, outline }) => ({ id, name, color, outline })),
    };
  }

  update(deltaSeconds: number, moves: MoveMap): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    const { state } = this;
    this.events = [];
    this.clock += dt;
    this.updateParticles(dt);

    if (state.phase === 'COUNTDOWN') {
      // Hitung mundur: semua karakter diam sampai permainan resmi dimulai.
      this.holdPlayers();
      this.updateFish(dt);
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
      this.updateSwimFx(dt);
      return this.events;
    }

    state.goFlash = Math.max(0, state.goFlash - dt);

    if (state.phase === 'PLAYING') {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      this.movePlayers(dt, moves);
      this.updateFish(dt);
      this.resolveCatchAndDeposit();
      const second = Math.ceil(state.timeLeft);
      if (second <= 5 && second > 0 && second !== this.lastTick) {
        this.lastTick = second;
        this.events.push({ type: 'tick', value: second });
      }
      const deposited = state.fish.filter((f) => f.status === 'deposited').length;
      if (state.timeLeft <= 0 || deposited >= FISH_COUNT) this.finishRound(deposited >= FISH_COUNT);
    } else {
      state.finishAge += dt;
      this.updateFish(dt);
    }
    this.updateSwimFx(dt);
    return this.events;
  }

  /** Mengunci semua karakter di tempat (dipakai selama hitung mundur). */
  private holdPlayers(): void {
    for (const player of this.state.players) {
      player.vx = 0;
      player.vy = 0;
    }
  }

  private movePlayers(dt: number, moves: MoveMap): void {
    const { state } = this;
    for (const player of state.players) {
      const move = moves[player.id];
      const length = Math.hypot(move.x, move.y);
      const scale = length > 1 ? 1 / length : 1;
      const maxSpeed = PLAYER_SPEED * (player.carrying !== null ? CARRY_MULTIPLIER : 1);
      const blend = Math.min(1, dt * 14);
      player.vx += (move.x * scale * maxSpeed - player.vx) * blend;
      player.vy += (move.y * scale * maxSpeed - player.vy) * blend;
      player.x += player.vx * dt;
      player.y += player.vy * dt;

      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 10) {
        let delta = (Math.atan2(player.vy, player.vx) - player.facing) % TAU;
        if (delta > Math.PI) delta -= TAU;
        if (delta < -Math.PI) delta += TAU;
        player.facing += delta * (1 - Math.exp(-14 * dt));
        player.walkPhase += speed * dt * 0.11;
      }
      this.clampToArenaOrOwnZone(player);
    }

    // Tabrakan antarpemain.
    const list = state.players;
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
    for (const player of list) this.clampToArenaOrOwnZone(player);
  }

  /** Pemain bebas di kolam dan boleh masuk ke kandang siapa pun (juga untuk mencuri ikan). */
  private insideAnyPen(x: number, y: number, margin: number): boolean {
    return this.state.zones.some(
      (z) => Math.abs(x - z.x) <= z.half - margin && Math.abs(y - z.y) <= z.half - margin,
    );
  }

  private clampToArenaOrOwnZone(player: Player): void {
    player.inWater = false;
    if (this.insideAnyPen(player.x, player.y, PLAYER_RADIUS)) return;
    const distance = Math.hypot(player.x, player.y);
    const limit = ARENA_RADIUS - PLAYER_RADIUS;
    if (distance > limit && distance > 0.001) {
      player.x = (player.x / distance) * limit;
      player.y = (player.y / distance) * limit;
    }
    player.inWater = !this.state.zones.some(
      (z) => Math.abs(player.x - z.x) <= z.half && Math.abs(player.y - z.y) <= z.half,
    );
  }

  private updateFish(dt: number): void {
    const { state } = this;
    for (const fish of state.fish) {
      fish.lock = Math.max(0, fish.lock - dt);
      if (fish.status === 'carried' && fish.carrier) {
        const carrier = state.players.find((p) => p.id === fish.carrier);
        if (carrier) {
          const attach = PLAYER_RADIUS + FISH_RADIUS - 2;
          fish.x = carrier.x + Math.cos(carrier.facing) * attach;
          fish.y = carrier.y + Math.sin(carrier.facing) * attach;
          fish.facing = carrier.facing;
          fish.vx = carrier.vx;
          fish.vy = carrier.vy;
          fish.inWater = false;
        }
        continue;
      }

      if (fish.status === 'deposited' && fish.owner) {
        const zone = state.zones.find((z) => z.playerId === fish.owner);
        if (zone) {
          fish.wander += Math.sin(this.clock * 2 + fish.id) * 1.4 * dt;
          fish.x += Math.cos(fish.wander) * 20 * dt;
          fish.y += Math.sin(fish.wander) * 20 * dt;
          const pad = zone.half - FISH_RADIUS - 6;
          if (fish.x < zone.x - pad) { fish.x = zone.x - pad; fish.wander = 0; }
          if (fish.x > zone.x + pad) { fish.x = zone.x + pad; fish.wander = Math.PI; }
          if (fish.y < zone.y - pad) { fish.y = zone.y - pad; fish.wander = Math.PI / 2; }
          if (fish.y > zone.y + pad) { fish.y = zone.y + pad; fish.wander = -Math.PI / 2; }
          fish.facing = fish.wander;
          fish.vx = Math.cos(fish.wander) * 20;
          fish.vy = Math.sin(fish.wander) * 20;
          fish.walkPhase += 20 * dt * 0.11;
          fish.inWater = false;
        }
        continue;
      }

      this.swimFree(fish, dt);
    }
  }

  private nearPen(zones: Zone[], x: number, y: number, margin: number): boolean {
    return zones.some((z) => Math.abs(x - z.x) < z.half + margin && Math.abs(y - z.y) < z.half + margin);
  }

  /** Titik tujuan renang: di dalam kolam, jauh dari tepi dan kandang. */
  private pickTarget(fish: Fish): void {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const angle = this.rng() * TAU;
      const dist = Math.sqrt(this.rng()) * (ARENA_RADIUS - WALL_MARGIN - FISH_RADIUS - 24);
      const x = Math.cos(angle) * dist;
      const y = Math.sin(angle) * dist;
      if (this.nearPen(this.state.zones, x, y, WALL_MARGIN + FISH_RADIUS + 14)) continue;
      if (Math.hypot(x - fish.x, y - fish.y) < 70) continue;
      fish.tx = x;
      fish.ty = y;
      break;
    }
    fish.retarget = 2.5 + this.rng() * 4;
  }

  /**
   * Ikan berenang bebas ke titik-titik acak. Saat pemain masuk jarak pemicu ikan panik dan
   * menjauh; di dekat dinding ia menyelinap menyusuri dinding, tidak menempel atau nyangkut.
   */
  private swimFree(fish: Fish, dt: number): void {
    const { state } = this;
    fish.inWater = true;
    fish.retarget -= dt;
    fish.panic = Math.max(0, fish.panic - dt);

    // Pemicu: pemain terlalu dekat.
    let fleeX = 0;
    let fleeY = 0;
    for (const player of state.players) {
      const dx = fish.x - player.x;
      const dy = fish.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 0.001 && distance < FLEE_RADIUS) {
        const weight = ((FLEE_RADIUS - distance) / FLEE_RADIUS) ** 0.7 + 0.15;
        fleeX += (dx / distance) * weight;
        fleeY += (dy / distance) * weight;
        fish.panic = PANIC_SECONDS;
      }
    }
    const fleeing = fish.panic > 0;
    const fleeLength = Math.hypot(fleeX, fleeY);
    if (!fleeing && (fish.retarget <= 0 || Math.hypot(fish.tx - fish.x, fish.ty - fish.y) < 26)) this.pickTarget(fish);

    let desiredX: number;
    let desiredY: number;
    if (fleeing) {
      // Terus menjauh dari arah terakhir pemain; panik hilang perlahan setelah pemain menjauh.
      const length = fleeLength > 0.001 ? fleeLength : 1;
      const keepX = fleeLength > 0.001 ? fleeX / length : fish.vx / (Math.hypot(fish.vx, fish.vy) || 1);
      const keepY = fleeLength > 0.001 ? fleeY / length : fish.vy / (Math.hypot(fish.vx, fish.vy) || 1);
      desiredX = keepX * FISH_FLEE_SPEED * fish.mul;
      desiredY = keepY * FISH_FLEE_SPEED * fish.mul;
    } else {
      const dx = fish.tx - fish.x;
      const dy = fish.ty - fish.y;
      const distance = Math.hypot(dx, dy) || 1;
      const sway = Math.sin(this.clock * 2.2 + fish.id * 1.9) * 0.45;
      const speed = FISH_WANDER_SPEED * fish.mul * (0.8 + 0.3 * Math.sin(this.clock * 0.9 + fish.id));
      desiredX = (dx / distance - (dy / distance) * sway) * speed;
      desiredY = (dy / distance + (dx / distance) * sway) * speed;
    }

    // Dinding kolam: ikan menjauhi dinding sejak dini, lalu berputar menyusuri kolam (menjauhi
    // pengancam) alih-alih terpojok menempel. Hanya jalur potong / kepungan yang bisa menjepitnya.
    const fromCenter = Math.hypot(fish.x, fish.y);
    const hardEdge = ARENA_RADIUS - FISH_RADIUS - WALL_MARGIN;
    const softEdge = 115;
    if (fromCenter > softEdge && fromCenter > 0.001) {
      const nx = fish.x / fromCenter;
      const ny = fish.y / fromCenter;
      const depth = Math.min(1, (fromCenter - softEdge) / (hardEdge - softEdge));
      const radialOut = desiredX * nx + desiredY * ny;
      if (radialOut > 0) {
        const cancel = fleeing ? 0.3 + depth * 0.75 : 0.6 + depth * 0.7;
        desiredX -= nx * radialOut * cancel;
        desiredY -= ny * radialOut * cancel;
      }
      if (fleeing) {
        // Geser ke sisi tepi yang menjauhi pemain.
        const tx = -ny;
        const ty = nx;
        const side = Math.abs(fleeX * tx + fleeY * ty) > 0.05 ? Math.sign(fleeX * tx + fleeY * ty) : fish.slide;
        fish.slide = side;
        const speed = FISH_FLEE_SPEED * fish.mul;
        desiredX += tx * side * speed * depth * 0.9;
        desiredY += ty * side * speed * depth * 0.9;
      }
      const inward = (30 * depth + 80 * depth * depth) * K;
      desiredX -= nx * inward;
      desiredY -= ny * inward;
    }

    // Pagar kandang: hindari sudut dan pagar seperti dinding.
    for (const zone of state.zones) {
      const qx = Math.min(zone.x + zone.half, Math.max(zone.x - zone.half, fish.x));
      const qy = Math.min(zone.y + zone.half, Math.max(zone.y - zone.half, fish.y));
      let ox = fish.x - qx;
      let oy = fish.y - qy;
      let distance = Math.hypot(ox, oy);
      if (distance < 0.001) {
        ox = fish.x - zone.x;
        oy = fish.y - zone.y;
        distance = Math.hypot(ox, oy) || 1;
      }
      const reach = FISH_RADIUS + WALL_MARGIN;
      if (distance < reach) {
        const nx = ox / distance;
        const ny = oy / distance;
        const depth = 1 - distance / reach;
        const toward = desiredX * nx + desiredY * ny;
        if (toward < 0) {
          desiredX -= nx * toward * (0.7 + depth * 0.5);
          desiredY -= ny * toward * (0.7 + depth * 0.5);
        }
        const tx = -ny;
        const ty = nx;
        const along = fleeing ? fish.slide : 1;
        desiredX += (tx * along * 55 * depth + nx * (40 + depth * 120)) * K;
        desiredY += (ty * along * 55 * depth + ny * (40 + depth * 120)) * K;
      }
    }

    // Kelincahan: ikan berbelok cepat saat panik, halus saat santai.
    const blend = Math.min(1, dt * (fleeing ? 11 : 5));
    const beforeX = fish.x;
    const beforeY = fish.y;
    fish.vx += (desiredX - fish.vx) * blend;
    fish.vy += (desiredY - fish.vy) * blend;
    fish.x += fish.vx * dt;
    fish.y += fish.vy * dt;

    // Batas keras: tetap di kolam dan di luar kandang.
    const maxRadius = ARENA_RADIUS - FISH_RADIUS - 4;
    const distance = Math.hypot(fish.x, fish.y);
    if (distance > maxRadius && distance > 0.001) {
      fish.x = (fish.x / distance) * maxRadius;
      fish.y = (fish.y / distance) * maxRadius;
    }
    for (const zone of state.zones) {
      const qx = Math.min(zone.x + zone.half, Math.max(zone.x - zone.half, fish.x));
      const qy = Math.min(zone.y + zone.half, Math.max(zone.y - zone.half, fish.y));
      let ox = fish.x - qx;
      let oy = fish.y - qy;
      let d = Math.hypot(ox, oy);
      if (d < 0.001) {
        ox = fish.x - zone.x;
        oy = fish.y - zone.y;
        d = Math.hypot(ox, oy) || 1;
      }
      if (d < FISH_RADIUS + 5) {
        fish.x = qx + (ox / d) * (FISH_RADIUS + 5);
        fish.y = qy + (oy / d) * (FISH_RADIUS + 5);
      }
    }

    // Anti macet: bila hampir tidak bergerak, ikan melesat ke tengah kolam.
    const moved = Math.hypot(fish.x - beforeX, fish.y - beforeY) / Math.max(dt, 1e-4);
    const trying = Math.hypot(desiredX, desiredY) > 40 * K;
    fish.stuck = trying && moved < 14 * K ? fish.stuck + dt : Math.max(0, fish.stuck - dt * 2);
    if (fish.stuck > 0.35) {
      fish.stuck = 0;
      fish.tx = (this.rng() - 0.5) * 80;
      fish.ty = (this.rng() - 0.5) * 80;
      fish.retarget = 3;
      const len = Math.hypot(fish.x, fish.y) || 1;
      fish.vx = (-fish.x / len) * FISH_FLEE_SPEED * 1.1;
      fish.vy = (-fish.y / len) * FISH_FLEE_SPEED * 1.1;
      fish.slide = -fish.slide;
      fish.panic = 0;
    }

    const swimSpeed = Math.hypot(fish.vx, fish.vy);
    if (swimSpeed > 6) {
      let delta = (Math.atan2(fish.vy, fish.vx) - fish.facing) % TAU;
      if (delta > Math.PI) delta -= TAU;
      if (delta < -Math.PI) delta += TAU;
      fish.facing += delta * (1 - Math.exp(-14 * dt));
      fish.walkPhase += swimSpeed * dt * 0.11;
    }
  }

  private resolveCatchAndDeposit(): void {
    const { state } = this;
    const catchDistance = PLAYER_RADIUS + FISH_RADIUS + 4;

    for (const fish of state.fish) {
      if (fish.status !== 'free') continue;
      let best: Player | null = null;
      let bestDistance = catchDistance;
      for (const player of state.players) {
        if (player.carrying !== null) continue;
        const distance = Math.hypot(fish.x - player.x, fish.y - player.y);
        if (distance <= bestDistance) {
          bestDistance = distance;
          best = player;
        }
      }
      if (best) {
        fish.status = 'carried';
        fish.carrier = best.id;
        best.carrying = fish.id;
        this.burst(fish.x, fish.y, best.color, 8, 90);
        this.events.push({ type: 'catch' });
      }
    }

    // Maling: masuk kandang lawan dan ambil ikan yang sudah disetor.
    for (const player of state.players) {
      if (player.carrying !== null) continue;
      for (const fish of state.fish) {
        if (fish.status !== 'deposited' || fish.owner === player.id || fish.lock > 0) continue;
        if (Math.hypot(fish.x - player.x, fish.y - player.y) > catchDistance) continue;
        const victim = state.players.find((p) => p.id === fish.owner);
        if (victim) victim.score = Math.max(0, victim.score - 1);
        fish.status = 'carried';
        fish.carrier = player.id;
        fish.owner = null;
        fish.lock = 0.6;
        player.carrying = fish.id;
        this.burst(fish.x, fish.y, victim?.color ?? player.color, 10, 120);
        this.events.push({ type: 'steal' });
        break;
      }
    }

    for (const player of state.players) {
      if (player.carrying === null) continue;
      const zone = state.zones.find((z) => z.playerId === player.id);
      if (!zone) continue;
      if (Math.abs(player.x - zone.x) > zone.half || Math.abs(player.y - zone.y) > zone.half) continue;
      const fish = state.fish.find((f) => f.id === player.carrying);
      if (fish) {
        fish.status = 'deposited';
        fish.carrier = null;
        fish.owner = player.id;
        fish.lock = 1;
        fish.x = zone.x;
        fish.y = zone.y;
      }
      player.carrying = null;
      player.score += 1;
      this.burst(zone.x, zone.y, player.color, 16, 150);
      this.events.push({ type: 'deposit' });
    }
  }

  private finishRound(cleared: boolean): void {
    const { state } = this;
    state.timeLeft = Math.max(0, state.timeLeft);
    const best = Math.max(...state.players.map((p) => p.score));
    const leaders = state.players.filter((p) => p.score === best);
    if (leaders.length > 1) {
      // Seri: rematch hanya antara pemain yang skornya sama.
      const ids = leaders.map((p) => p.id);
      this.state = this.createState(PLAYER_BLUEPRINTS.filter((p) => ids.includes(p.id)), ids);
      return;
    }
    const standings = [...state.players]
      .sort((a, b) => b.score - a.score)
      .map(({ id, name, shortName, color, score }) => ({ id, name, shortName, color, score }));
    const result: MatchResult = { winnerId: leaders[0].id, standings, cleared };
    state.result = result;
    state.phase = 'FINISHED';
    state.finishAge = 0;
    for (const player of state.players) {
      player.vx = 0;
      player.vy = 0;
    }
    this.events.push({ type: 'victory' });
  }

  private burst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i += 1) {
      const angle = this.rng() * TAU;
      const v = speed * (0.4 + this.rng() * 0.8);
      const life = 0.3 + this.rng() * 0.35;
      this.state.particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, life, maxLife: life, size: 2 + this.rng() * 3.5, color,
      });
    }
  }

  private splashCooldown = 0;

  /**
   * Efek air untuk SEMUA perenang (pemain dan ikan, aturan yang sama):
   *  - bergerak : riak busur + percikan terlempar ke arah KEBALIKAN vektor gerak (kanan -> ke kiri,
   *               diagonal -> arah berlawanan). Dibuat per jarak tempuh, bukan per waktu, jadi rapat
   *               saat cepat dan jarang saat pelan.
   *  - diam     : hanya menaikkan jam `fx.idle`; gelombang melingkarnya dihitung langsung dari jam itu
   *               saat menggambar (tanpa objek baru), jadi mulus, berulang teratur, dan murah.
   */
  private updateSwimFx(dt: number): void {
    const { state } = this;
    this.splashCooldown -= dt;

    // Gerakkan elemen jejak yang sudah ada (dipadatkan di tempat, tanpa membuat array baru).
    const wake = state.wake;
    let kept = 0;
    for (let i = 0; i < wake.length; i += 1) {
      const bit = wake[i];
      bit.age += dt;
      if (bit.age >= bit.life) continue;
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      const drag = Math.exp((bit.kind === 'drop' ? -3.2 : -2.4) * dt);
      bit.vx *= drag;
      bit.vy *= drag;
      wake[kept] = bit;
      kept += 1;
    }
    wake.length = kept;

    let splashed = false;
    for (const player of state.players) {
      if (this.swimFx(player, PLAYER_RADIUS, dt, 1)) splashed = true;
    }
    for (const fish of state.fish) {
      this.swimFx(fish, FISH_RADIUS, dt, 0.5);
    }
    if (splashed && state.phase === 'PLAYING' && this.splashCooldown <= 0) {
      this.splashCooldown = 0.13;
      this.events.push({ type: 'splash' });
    }
  }

  /** @returns true bila perenang ini memunculkan riak baru pada frame ini. */
  private swimFx(body: Swimmer, radius: number, dt: number, density: number): boolean {
    const fx = body.fx;
    const speed = Math.hypot(body.vx, body.vy);

    if (!body.inWater) {
      fx.idle = 0;
      fx.idleFade = Math.max(0, fx.idleFade - dt * 6);
      fx.wakeDist = 0;
      return false;
    }

    if (speed < IDLE_SPEED) {
      fx.idle += dt;
      fx.idleFade = Math.min(1, fx.idleFade + dt * 3);
      fx.wakeDist = 0;
      return false;
    }

    // Bergerak: gelombang diam padam cepat dan jamnya diulang dari nol.
    fx.idle = 0;
    fx.idleFade = Math.max(0, fx.idleFade - dt * 7);
    if (speed < IDLE_SPEED * 2) return false;

    fx.wakeDist += speed * dt;
    let spawned = false;
    const wake = this.state.wake;
    const budget = density >= 1 ? WAKE_MAX : Math.floor(WAKE_MAX * 0.8);
    while (fx.wakeDist >= WAKE_RING_STEP) {
      fx.wakeDist -= WAKE_RING_STEP;
      if (wake.length >= budget) continue;
      const bx = -body.vx / speed;
      const by = -body.vy / speed;
      const px = -by;
      const py = bx;
      const back = Math.atan2(by, bx);
      const ring: WakeBit = {
        kind: 'ring',
        x: body.x + bx * radius * 0.55,
        y: body.y + by * radius * 0.55,
        vx: bx * 16,
        vy: by * 16,
        age: 0,
        life: 0.85 + this.rng() * 0.2,
        size: radius * 0.9,
        angle: back,
      };
      wake.push(ring);
      const drops = density >= 1 ? 2 : 1;
      for (let i = 0; i < drops; i += 1) {
        if (wake.length >= budget) break;
        const side = (this.rng() - 0.5) * 2;
        const life = 0.28 + this.rng() * 0.25;
        wake.push({
          kind: 'drop',
          x: body.x + bx * radius * 0.8 + px * side * radius * 0.7,
          y: body.y + by * radius * 0.8 + py * side * radius * 0.7,
          vx: bx * (26 + speed * 0.5 * this.rng()) + px * side * (22 + this.rng() * 34),
          vy: by * (26 + speed * 0.5 * this.rng()) + py * side * (22 + this.rng() * 34),
          age: 0,
          life,
          size: 1.2 + this.rng() * 1.5,
          angle: back,
        });
      }
      spawned = true;
    }
    return spawned;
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


