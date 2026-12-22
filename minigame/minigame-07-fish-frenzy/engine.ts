import { paintSlot, type SlotColors } from '../slotColors';
import { START_GO_SECONDS } from '../startSequence';
import type { Fish, GameEvent, GameState, MatchResult, MoveMap, Player, PlayerId, UiState, Zone } from './types';
import {
  ARENA_RADIUS,
  CARRY_MULTIPLIER,
  COUNTDOWN_SECONDS,
  FISH_COUNT,
  FISH_SPEED,
  FISH_RADIUS,
  FISH_RECOVER_SECONDS,
  FISH_TURN_BURST_SECONDS,
  FISH_TURN_COOLDOWN_SECONDS,
  FLEE_RADIUS,
  PANIC_SECONDS,
  WALL_MARGIN,
  PLAYER_BLUEPRINTS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  ROUND_SECONDS,
  ZONE_HALF,
  zoneCenter,
} from './config';
import type { PlayerBlueprint } from './config';

const TAU = Math.PI * 2;
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const lineup = (playerCount: number, colors?: SlotColors): PlayerBlueprint[] =>
  PLAYER_BLUEPRINTS.slice(0, clamp(playerCount, 2, 4)).map((blueprint, index) => paintSlot(blueprint, colors, index));

/** Seluruh aturan Fish Frenzy. Tidak menyentuh DOM, canvas, ataupun audio. */
export class FishEngine {
  state: GameState;

  private events: GameEvent[] = [];
  private lastCountdown = 0;
  private lastTick = 0;
  private clock = 0;
  private lastSplashEvent = -1;
  private readonly playerWater = new Map<PlayerId, boolean>();
  private readonly playerCount: number;
  private readonly rng: () => number;

  constructor(playerCount = 4, rng: () => number = Math.random, private readonly colors?: SlotColors) {
    this.playerCount = playerCount;
    this.rng = rng;
    this.state = this.createState(lineup(playerCount, colors), null);
  }

  restart(): void {
    this.state = this.createState(lineup(this.playerCount, this.colors), null);
  }

  private createState(list: PlayerBlueprint[], rematch: PlayerId[] | null): GameState {
    this.lastCountdown = 0;
    this.lastTick = 0;
    this.clock = 0;
    this.lastSplashEvent = -1;
    this.playerWater.clear();
    const zones: Zone[] = list.map((p) => ({
      playerId: p.id,
      ...zoneCenter(p.id, this.playerCount),
      half: ZONE_HALF,
    }));
    const players: Player[] = list.map((info) => {
      const zone = zones.find((z) => z.playerId === info.id)!;
      this.playerWater.set(info.id, false);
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
      ripples: [],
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
      fish.push({
        id: i + 1,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: wander,
        wander,
        status: 'free',
        carrier: null,
        owner: null,
        flap: this.rng() * TAU,
        lock: 0,
        tx: x,
        ty: y,
        retarget: 0,
        panic: 0,
        mul: 0.92 + this.rng() * 0.14,
        stuck: 0,
        slide: this.rng() > 0.5 ? 1 : -1,
        inWater: true,
        corner: 0,
        cornerCooldown: this.rng() * 0.6,
        recover: 0,
        flopSpin: 0,
        flopTimer: 0,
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
    this.updateRipples(dt);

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
        player.walkPhase += speed * dt * 0.075;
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
    const wasInWater = player.inWater;
    let inWater = false;
    if (!this.insideAnyPen(player.x, player.y, PLAYER_RADIUS)) {
      const distance = Math.hypot(player.x, player.y);
      const limit = ARENA_RADIUS - PLAYER_RADIUS;
      if (distance > limit && distance > 0.001) {
        player.x = (player.x / distance) * limit;
        player.y = (player.y / distance) * limit;
      }
      inWater = !this.state.zones.some(
        (z) => Math.abs(player.x - z.x) <= z.half && Math.abs(player.y - z.y) <= z.half,
      );
    }
    player.inWater = inWater;
    const previous = this.playerWater.get(player.id) ?? wasInWater;
    this.playerWater.set(player.id, inWater);
    if (previous !== inWater) {
      this.splashAt(player.x, player.y, inWater ? PLAYER_RADIUS * 1.05 : PLAYER_RADIUS * 0.85, inWater);
    }
  }

  /** Percikan + riak saat karakter pemain masuk/keluar air. */
  private splashAt(x: number, y: number, size: number, big: boolean): void {
    const { state } = this;
    state.ripples.push({ x, y, age: 0, life: big ? 0.95 : 0.7, size });
    state.ripples.push({ x, y, age: 0, life: big ? 0.65 : 0.5, size: size * 0.55 });
    const drops = big ? 8 : 5;
    for (let i = 0; i < drops; i += 1) {
      const angle = this.rng() * TAU;
      const v = (big ? 55 : 35) + this.rng() * 95;
      const life = 0.28 + this.rng() * 0.32;
      state.particles.push({
        x: x + Math.cos(angle) * size * 0.35,
        y: y + Math.sin(angle) * size * 0.2,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v * 0.65 - 22,
        life,
        maxLife: life,
        size: 1.4 + this.rng() * 2.1,
        color: '#E6F7FF',
      });
    }
    if (state.phase === 'PLAYING' && this.clock - this.lastSplashEvent > 0.14) {
      this.lastSplashEvent = this.clock;
      this.events.push({ type: 'splash' });
    }
  }

  private updateFish(dt: number): void {
    const { state } = this;
    for (const fish of state.fish) {
      const flapRate =
        fish.status === 'free'
          ? 9
          : fish.status === 'deposited'
            ? 25 + 9 * Math.abs(Math.sin(this.clock * 4.2 + fish.id * 1.7))
            : 16;
      fish.flap += dt * flapRate;
      fish.lock = Math.max(0, fish.lock - dt);
      if (fish.status === 'carried' && fish.carrier) {
        const carrier = state.players.find((p) => p.id === fish.carrier);
        fish.inWater = false;
        if (carrier) {
          const attach = PLAYER_RADIUS + FISH_RADIUS - 2;
          fish.x = carrier.x + Math.cos(carrier.facing) * attach;
          fish.y = carrier.y + Math.sin(carrier.facing) * attach;
          fish.angle = carrier.facing;
          fish.vx = carrier.vx;
          fish.vy = carrier.vy;
        }
        continue;
      }

      if (fish.status === 'deposited' && fish.owner) {
        const zone = state.zones.find((z) => z.playerId === fish.owner);
        if (zone) this.updateDepositedFish(fish, zone, dt);
        continue;
      }

      this.swimFree(fish, dt);
    }
  }

  /**
   * Ikan di kandang/keramba menggelepar cepat: lompatan & putaran tidak beraturan dan memantul
   * di dalam pagar, tanpa efek air.
   */
  private updateDepositedFish(fish: Fish, zone: Zone, dt: number): void {
    fish.inWater = false;
    fish.corner = 0;
    fish.recover = 0;
    const pad = zone.half - FISH_RADIUS - 8;
    fish.flopTimer -= dt;
    if (fish.flopTimer <= 0) {
      fish.flopTimer = 0.1 + this.rng() * 0.24;
      fish.flopSpin = (this.rng() > 0.5 ? 1 : -1) * (6 + this.rng() * 12);
      const angle = this.rng() * TAU;
      const kick = 24 + this.rng() * 48;
      fish.vx = Math.cos(angle) * kick;
      fish.vy = Math.sin(angle) * kick;
      fish.flap += 1.4 + this.rng() * 2.6;
    }

    fish.x += fish.vx * dt;
    fish.y += fish.vy * dt;
    const damping = Math.exp(-5.5 * dt);
    fish.vx *= damping;
    fish.vy *= damping;

    if (fish.x < zone.x - pad) {
      fish.x = zone.x - pad;
      fish.vx = Math.abs(fish.vx) * 0.75 + 8;
      fish.flopSpin = -fish.flopSpin * (0.85 + this.rng() * 0.4);
    } else if (fish.x > zone.x + pad) {
      fish.x = zone.x + pad;
      fish.vx = -Math.abs(fish.vx) * 0.75 - 8;
      fish.flopSpin = -fish.flopSpin * (0.85 + this.rng() * 0.4);
    }
    if (fish.y < zone.y - pad) {
      fish.y = zone.y - pad;
      fish.vy = Math.abs(fish.vy) * 0.75 + 8;
      fish.flopSpin = fish.flopSpin * (0.85 + this.rng() * 0.4) + (this.rng() - 0.5) * 8;
    } else if (fish.y > zone.y + pad) {
      fish.y = zone.y + pad;
      fish.vy = -Math.abs(fish.vy) * 0.75 - 8;
      fish.flopSpin = fish.flopSpin * (0.85 + this.rng() * 0.4) + (this.rng() - 0.5) * 8;
    }

    // Putaran cepat tidak beraturan (kadang berbalik arah).
    fish.angle =
      (fish.angle +
        fish.flopSpin * dt +
        Math.sin(this.clock * 21 + fish.id * 2.7) * 2.2 * dt) %
      TAU;
    fish.wander = fish.angle;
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
   * Ikan berenang bebas ke titik-titik acak. Saat lurus kecepatannya setara karakter (mudah dipotong),
   * tapi saat menggok/belok mendadak ia dapat burst kecepatan jauh lebih tinggi sehingga sulit ditangkap
   * kecuali pemain memotong jalur atau menunggu momen ikan menggok/melambat.
   * Di dekat dinding ia menyelinap menyusuri dinding, tidak menempel atau nyangkut.
   */
  private startCornerBurst(fish: Fish): void {
    fish.corner = FISH_TURN_BURST_SECONDS * (0.85 + this.rng() * 0.3);
    fish.cornerCooldown = FISH_TURN_COOLDOWN_SECONDS;
    fish.recover = 0;
  }

  private swimFree(fish: Fish, dt: number): void {
    const { state } = this;
    fish.inWater = true;
    fish.retarget -= dt;
    const wasPanicking = fish.panic > 0;
    fish.panic = Math.max(0, fish.panic - dt);
    fish.cornerCooldown = Math.max(0, fish.cornerCooldown - dt);
    const hadCorner = fish.corner > 0;
    fish.corner = Math.max(0, fish.corner - dt);
    if (hadCorner && fish.corner <= 0) {
      // Baru selesai burst belok: melambat sebentar.
      fish.recover = FISH_RECOVER_SECONDS;
    } else if (fish.corner <= 0) {
      fish.recover = Math.max(0, fish.recover - dt);
    }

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

    // Arah target dasar (sebelum burst belok diterapkan).
    let baseDirX: number;
    let baseDirY: number;
    if (fleeing) {
      const length = fleeLength > 0.001 ? fleeLength : 1;
      baseDirX = fleeLength > 0.001 ? fleeX / length : fish.vx / (Math.hypot(fish.vx, fish.vy) || 1);
      baseDirY = fleeLength > 0.001 ? fleeY / length : fish.vy / (Math.hypot(fish.vx, fish.vy) || 1);
    } else {
      const dx = fish.tx - fish.x;
      const dy = fish.ty - fish.y;
      const distance = Math.hypot(dx, dy) || 1;
      // Sway kecil agar gerak alami, tapi jangan jadi belokan tajam terus-menerus.
      const sway = Math.sin(this.clock * 1.6 + fish.id * 1.9) * 0.25;
      baseDirX = dx / distance - (dy / distance) * sway;
      baseDirY = dy / distance + (dx / distance) * sway;
    }
    const baseLen = Math.hypot(baseDirX, baseDirY) || 1;
    baseDirX /= baseLen;
    baseDirY /= baseLen;

    // Deteksi menggok: beda sudut besar antara arah sekarang dan arah target memicu corner burst.
    const curSpeed = Math.hypot(fish.vx, fish.vy);
    const curDirX = curSpeed > 8 ? fish.vx / curSpeed : baseDirX;
    const curDirY = curSpeed > 8 ? fish.vy / curSpeed : baseDirY;
    const dot = clamp(curDirX * baseDirX + curDirY * baseDirY, -1, 1);
    const turnAngle = Math.acos(dot); // 0 lurus, PI balik arah
    const newPanic = fleeing && !wasPanicking;
    if (
      fish.corner <= 0 &&
      fish.cornerCooldown <= 0 &&
      fish.recover <= 0 &&
      (newPanic || (curSpeed > 20 && turnAngle > 0.55))
    ) {
      this.startCornerBurst(fish);
    }
    const bursting = fish.corner > 0;
    const recovering = !bursting && fish.recover > 0;

    // Kecepatan ikan selalu 1,1 x kecepatan pemain (lurus, kabur, maupun menggok).
    // Saat menggok hanya kelincahannya yang naik (lihat `agility`), bukan kecepatannya.
    const targetSpeed = FISH_SPEED;

    let desiredX = baseDirX * targetSpeed;
    let desiredY = baseDirY * targetSpeed;

    // Dinding kolam: jangan menempel, geser menyusuri dinding menjauhi pengancam, dan dorong ke dalam.
    const fromCenter = Math.hypot(fish.x, fish.y);
    const safe = ARENA_RADIUS - FISH_RADIUS - WALL_MARGIN;
    if (fromCenter > safe - 20 && fromCenter > 0.001) {
      const nx = fish.x / fromCenter;
      const ny = fish.y / fromCenter;
      const depth = Math.min(1, (fromCenter - (safe - 20)) / 30);
      const radialOut = desiredX * nx + desiredY * ny;
      if (radialOut > 0) {
        desiredX -= nx * radialOut * (0.6 + depth * 0.7);
        desiredY -= ny * radialOut * (0.6 + depth * 0.7);
      }
      if (fleeing) {
        // Geser ke sisi tepi yang menjauhi pemain.
        const tx = -ny;
        const ty = nx;
        const side = Math.abs(fleeX * tx + fleeY * ty) > 0.05 ? Math.sign(fleeX * tx + fleeY * ty) : fish.slide;
        fish.slide = side;
        const slideSpeed = FISH_SPEED * 0.95;
        desiredX += tx * side * slideSpeed * depth * 0.9;
        desiredY += ty * side * slideSpeed * depth * 0.9;
      }
      desiredX -= nx * (30 + depth * 80);
      desiredY -= ny * (30 + depth * 80);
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
        desiredX += tx * along * 55 * depth + nx * (40 + depth * 120);
        desiredY += ty * along * 55 * depth + ny * (40 + depth * 120);
      }
    }

    // Kelincahan: saat corner burst ikan berbelok sangat tajam, saat lurus/recovery lebih halus.
    const agility = bursting ? 18 : fleeing ? 8 : recovering ? 3.2 : 4.5;
    const blend = Math.min(1, dt * agility);
    const beforeX = fish.x;
    const beforeY = fish.y;
    fish.vx += (desiredX - fish.vx) * blend;
    fish.vy += (desiredY - fish.vy) * blend;
    // Jepit: dorongan dinding/pagar tidak boleh membuat ikan lebih cepat dari 1,1 x pemain.
    const swimSpeed = Math.hypot(fish.vx, fish.vy);
    if (swimSpeed > FISH_SPEED) {
      fish.vx *= FISH_SPEED / swimSpeed;
      fish.vy *= FISH_SPEED / swimSpeed;
    }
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
    const trying = Math.hypot(desiredX, desiredY) > 40;
    fish.stuck = trying && moved < 14 ? fish.stuck + dt : Math.max(0, fish.stuck - dt * 2);
    if (fish.stuck > 0.35) {
      fish.stuck = 0;
      fish.tx = (this.rng() - 0.5) * 80;
      fish.ty = (this.rng() - 0.5) * 80;
      fish.retarget = 3;
      const len = Math.hypot(fish.x, fish.y) || 1;
      fish.vx = (-fish.x / len) * FISH_SPEED;
      fish.vy = (-fish.y / len) * FISH_SPEED;
      fish.slide = -fish.slide;
      fish.panic = 0;
      fish.recover = 0;
    }

    if (Math.hypot(fish.vx, fish.vy) > 6) {
      let delta = (Math.atan2(fish.vy, fish.vx) - fish.angle) % TAU;
      if (delta > Math.PI) delta -= TAU;
      if (delta < -Math.PI) delta += TAU;
      fish.angle += delta * Math.min(1, dt * (bursting ? 17 : 10));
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
        fish.inWater = false;
        fish.corner = 0;
        fish.recover = 0;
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
        fish.inWater = false;
        fish.corner = 0;
        fish.recover = 0;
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
        const pad = zone.half - FISH_RADIUS - 14;
        fish.status = 'deposited';
        fish.carrier = null;
        fish.owner = player.id;
        fish.inWater = false;
        fish.corner = 0;
        fish.recover = 0;
        fish.lock = 1;
        // Jatuh di dalam kandang lalu langsung menggelepar.
        fish.x = zone.x + (this.rng() - 0.5) * pad * 1.1;
        fish.y = zone.y + (this.rng() - 0.5) * pad * 1.1;
        fish.vx = (this.rng() - 0.5) * 46;
        fish.vy = (this.rng() - 0.5) * 46;
        fish.angle = this.rng() * TAU;
        fish.wander = fish.angle;
        fish.flap = this.rng() * TAU;
        fish.flopSpin = (this.rng() > 0.5 ? 1 : -1) * (7 + this.rng() * 10);
        fish.flopTimer = 0;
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
      this.state = this.createState(lineup(PLAYER_BLUEPRINTS.length, this.colors).filter((p) => ids.includes(p.id)), ids);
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

  private rippleTimer = 0;

  private updateRipples(dt: number): void {
    const { state } = this;
    this.rippleTimer -= dt;
    const spawn = this.rippleTimer <= 0;
    if (spawn) this.rippleTimer = 0.13;
    let splashed = false;
    for (const player of state.players) {
      if (!spawn || !player.inWater || Math.hypot(player.vx, player.vy) < 35) continue;
      // Riak berkala yang mengembang dari badan pemain.
      state.ripples.push({ x: player.x, y: player.y + PLAYER_RADIUS * 0.5, age: 0, life: 1.1, size: PLAYER_RADIUS });
      for (let i = 0; i < 3; i += 1) {
        const angle = this.rng() * TAU;
        const v = 30 + this.rng() * 60;
        const life = 0.25 + this.rng() * 0.25;
        state.particles.push({
          x: player.x + Math.cos(angle) * PLAYER_RADIUS * 0.8, y: player.y + PLAYER_RADIUS * 0.4 + Math.sin(angle) * 6,
          vx: Math.cos(angle) * v, vy: Math.sin(angle) * v * 0.6 - 10, life, maxLife: life, size: 1.3 + this.rng() * 1.6, color: '#E6F7FF',
        });
      }
      splashed = true;
    }
    if (splashed && state.phase === 'PLAYING') this.events.push({ type: 'splash' });
    for (const ripple of state.ripples) ripple.age += dt;
    state.ripples = state.ripples.filter((r) => r.age < r.life);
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





