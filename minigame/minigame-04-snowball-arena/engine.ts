import { paintSlot, type SlotColors } from '../slotColors';
import type {
  GameEvent,
  GameInput,
  GameState,
  Particle,
  ParticleKind,
  Player,
  PlayerId,
  SnowballUiState,
  ThrownBall,
  Vec2,
} from './types';
import { START_GO_SECONDS } from '../startSequence';

/** Faktor pembesaran papan (+10%). Bola salju, knockback, dan jarak spawn ikut dikalikan agar rasio permainan tetap sama. */
export const ARENA_SCALE = 1.1;
export const WORLD_SIZE = 13 * ARENA_SCALE;
export const ARENA_RADIUS = 5.48 * ARENA_SCALE; // 4.15 x 1.32 (peta diperbesar 20%, +10%, lalu +10% lagi)
const ARENA_CENTER = WORLD_SIZE / 2;
const PLAYER_RADIUS = 0.33;
export const BASE_SPEED = 1.9; // borrowed from minigame 1 feel (fast but readable)

const BALL_MIN_R = 0.264 * ARENA_SCALE;
const BALL_MAX_R = 0.726 * ARENA_SCALE; // bola lebih besar, ikut membesar bersama papan
const GROW_PER_SEC = 0.55; // ~1.8s to full
const MIN_THROW_SIZE = 0.12;
const THROW_SPEED = 8.2;
/** Kecepatan bola salju yang dilempar = 40% dari kecepatan semula. Ubah angka ini untuk menyetel. */
const THROW_SPEED_FACTOR = 0.4;
const STUN_DURATION = 1.35;
/** Peluruhan knockback (harus sama dengan applyKnockback) dipakai juga saat terbang keluar pulau. */
const KNOCK_DECAY = 4.2;
/** Knockback minimal (saat melewati tepi) agar pemain terbang dulu sebelum jatuh. */
const FLY_MIN_SPEED = 1.2;
/** Batas kecepatan terbang supaya tidak keluar terlalu jauh dari layar. */
const FLY_MAX_SPEED = 11.5 * ARENA_SCALE;
/** Kecepatan di mana terbang dianggap selesai dan animasi jatuh dimulai. */
const FLY_END_SPEED = 0.35;
/** Durasi geser halus pemain yang berdiri di atas korban yang bangun. */
const SHOVE_DURATION = 0.2;
const FALL_DURATION = 0.9;
const TIE_WINDOW = 0.15;
const MAX_PARTICLES = 450;
/** Jarak gerak sebelum bola mulai terbentuk (~0.4 detik pada kecepatan dasar). */
const ROLL_START_DISTANCE = 0.75;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const len = (x: number, y: number): number => Math.hypot(x, y);

const randomRange = (min: number, max: number): number => min + Math.random() * (max - min);

/**
 * Bentuk pulau salju yang tidak polos: radius berubah halus mengikuti sudut,
 * dengan beberapa tonjolan seperti gundukan salju di tepi pulau.
 */
export const arenaRadiusAt = (angle: number): number =>
  ARENA_SCALE *
  (5.48 -
  0.264 +
  (Math.sin(angle * 2 + 0.9) * 0.3 +
    Math.sin(angle * 3 - 0.4) * 0.26 +
    Math.sin(angle * 5 + 2.1) * 0.17 +
    Math.sin(angle * 8 + 0.3) * 0.1 +
    Math.sin(angle * 13 + 1.7) * 0.05 +
    Math.sin(angle * 21 + 4.0) * 0.03) *
    1.32);

/** Posisi awal pemain: jarak sama dari pusat, searah sudut tertentu. */
const spawnAt = (angle: number): { x: number; y: number } => {
  const r = 2.9 * ARENA_SCALE; // jarak sama dari pusat supaya adil
  return { x: ARENA_CENTER + Math.cos(angle) * r, y: ARENA_CENTER + Math.sin(angle) * r };
};

interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  x: number;
  y: number;
  facing: number;
}

const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = [
  {
    id: 'player-1',
    name: 'Player 1',
    shortName: 'P1',
    color: '#FACC15',
    deepColor: '#A16207',
    outline: '#FEF9C3',
    ...spawnAt(Math.PI),
    facing: 0,
  },
  {
    id: 'player-2',
    name: 'Player 2',
    shortName: 'P2',
    color: '#3B82F6',
    deepColor: '#1D4ED8',
    outline: '#DBEAFE',
    ...spawnAt(-Math.PI / 2),
    facing: Math.PI / 2,
  },
  {
    id: 'player-3',
    name: 'Player 3',
    shortName: 'P3',
    color: '#EF4444',
    deepColor: '#B91C1C',
    outline: '#FEE2E2',
    ...spawnAt(0),
    facing: Math.PI,
  },
  {
    id: 'player-4',
    name: 'Player 4',
    shortName: 'P4',
    color: '#22C55E',
    deepColor: '#15803D',
    outline: '#DCFCE7',
    ...spawnAt(Math.PI / 2),
    facing: -Math.PI / 2,
  },
];

const createPlayers = (count: number, colors?: SlotColors): Player[] =>
  PLAYER_BLUEPRINTS.slice(0, count).map((blueprint, index) => paintSlot(blueprint, colors, index)).map((bp) => ({
    id: bp.id,
    name: bp.name,
    shortName: bp.shortName,
    color: bp.color,
    deepColor: bp.deepColor,
    outline: bp.outline,
    x: bp.x,
    y: bp.y,
    vx: 0,
    vy: 0,
    radius: PLAYER_RADIUS,
    baseSpeed: BASE_SPEED,
    facing: bp.facing,
    lastAim: { x: Math.cos(bp.facing), y: Math.sin(bp.facing) },
    alive: true,
    eliminatedAt: null,
    stunTimer: 0,
    snowballSize: 0,
    walkPhase: 0,
    flying: false,
    flyElapsed: 0,
    flyDuration: 0,
    falling: false,
    fallProgress: 0,
    knockVx: 0,
    knockVy: 0,
    hitFlash: 0,
    fallDirX: 0,
    fallDirY: 0,
    fallPower: 0,
    fallOvershoot: 0,
    rollMoveDistance: 0,
    runoverBlockedBy: [],
    shoveVx: 0,
    shoveVy: 0,
    shoveTimer: 0,
  }));

const createState = (playerCount: number, round: number, colors?: SlotColors): GameState => ({
  phase: 'COUNTDOWN',
  phaseBeforePause: null,
  worldSize: WORLD_SIZE,
  arenaRadius: ARENA_RADIUS,
  players: createPlayers(playerCount, colors),
  thrownBalls: [],
  particles: [],
  elapsed: 0,
  countdown: 3,
  goFlash: 0,
  shake: 0,
  winnerId: null,
  tied: null,
  rematch: null,
  rematchIds: null,
  tieWait: 0,
  roundEnding: false,
  finishTimer: 0,
  round,
});

export const ballRadiusFor = (sizeRatio: number): number =>
  BALL_MIN_R + (BALL_MAX_R - BALL_MIN_R) * clamp(sizeRatio, 0, 1);

export const getRollingBallPos = (player: Player): Vec2 => {
  const r = ballRadiusFor(player.snowballSize);
  const dist = player.radius + r * 0.75;
  return {
    x: player.x + Math.cos(player.facing) * dist,
    y: player.y + Math.sin(player.facing) * dist,
  };
};

export class SnowballArenaEngine {
  state: GameState;
  private events: GameEvent[] = [];
  private lastCountdownShown = 4;
  private nextBallId = 1;
  private nextParticleId = 1;
  private readonly playerCount: number;

  constructor(playerCount = 4, private readonly colors?: SlotColors) {
    this.playerCount = clamp(playerCount, 2, 4);
    this.state = createState(this.playerCount, 0, this.colors);
  }

  startRound(only: PlayerId[] | null = null): void {
    const round = this.state.round + 1;
    const names = only
      ? this.state.players.filter((p) => only.includes(p.id)).map((p) => p.shortName)
      : null;
    this.state = createState(this.playerCount, round, this.colors);
    if (only) {
      this.state.players = this.state.players.filter((p) => only.includes(p.id));
      this.state.rematchIds = only;
      this.state.rematch = names;
    }
    this.state.phase = 'COUNTDOWN';
    this.state.countdown = 3;
    this.lastCountdownShown = 4;
  }

  pause(): void {
    if ((this.state.phase !== 'PLAYING' && this.state.phase !== 'COUNTDOWN') || this.state.roundEnding) return;
    this.state.phaseBeforePause = this.state.phase;
    this.state.phase = 'PAUSED';
  }

  resume(): void {
    if (this.state.phase !== 'PAUSED') return;
    this.state.phase = this.state.phaseBeforePause ?? 'PLAYING';
    this.state.phaseBeforePause = null;
  }

  update(dtRaw: number, input: GameInput): GameEvent[] {
    const dt = clamp(dtRaw, 0, 0.05);
    this.events = [];

    if (this.state.phase === 'COUNTDOWN') {
      this.updateCountdown(dt);
    } else if (this.state.phase === 'PLAYING') {
      this.updatePlaying(dt, input);
    } else if (this.state.phase === 'GAME_OVER') {
      this.updateParticles(dt);
      this.updateFallAnimations(dt);
      this.state.shake *= Math.exp(-7 * dt);
      this.state.goFlash = Math.max(0, this.state.goFlash - dt);
    }

    return this.events;
  }

  getUiState(): SnowballUiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      elapsed: state.elapsed,
      goFlash: state.goFlash,
      winnerId: state.winnerId,
      rematch: state.rematch,
      players: state.players.map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        outline: p.outline,
        alive: p.alive,
        eliminatedAt: p.eliminatedAt,
      })),
      round: state.round,
    };
  }

  private emit(event: GameEvent): void {
    this.events.push(event);
  }

  private updateCountdown(dt: number): void {
    this.state.countdown = Math.max(0, this.state.countdown - dt);
    const shown = Math.ceil(this.state.countdown);
    if (shown > 0 && shown !== this.lastCountdownShown) {
      this.lastCountdownShown = shown;
      this.emit({ type: 'countdown', value: shown });
    }
    this.updateParticles(dt);
    this.updateFallAnimations(dt);
    if (this.state.countdown <= 0) {
      this.state.phase = 'PLAYING';
      this.state.goFlash = START_GO_SECONDS;
      this.emit({ type: 'go' });
    }
  }

  private updatePlaying(dt: number, input: GameInput): void {
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);

    if (this.state.roundEnding) {
      this.state.finishTimer -= dt;
      this.updatePlayersMovement(dt, input, true);
      this.updateThrownBalls(dt);
      this.updateParticles(dt);
      this.updateFallAnimations(dt);
      this.state.shake *= Math.exp(-6 * dt);
      if (this.state.finishTimer <= 0) {
        if (this.state.tied && this.state.tied.length > 1) {
          this.startRound(this.state.tied);
        } else {
          this.state.phase = 'GAME_OVER';
          this.emit({ type: 'victory', winnerId: this.state.winnerId });
        }
      }
      return;
    }

    this.state.elapsed += dt;
    this.updatePlayersMovement(dt, input, false);
    this.updateThrownBalls(dt);
    this.resolveBallBallCollisions();
    this.resolveRollingBallHits();
    this.resolveThrownBallHits();
    this.checkFalls();
    this.updateParticles(dt);
    this.updateFallAnimations(dt);
    this.state.shake *= Math.exp(-7.5 * dt);
    this.checkRoundEnd(dt);
  }

  private updatePlayersMovement(dt: number, input: GameInput, frozen: boolean): void {
    for (const player of this.state.players) {
      if (player.hitFlash > 0) player.hitFlash = Math.max(0, player.hitFlash - dt);
      if (!player.alive) continue;
      if (frozen) {
        player.vx = 0;
        player.vy = 0;
        continue;
      }

      // Apply stun.
      if (player.stunTimer > 0) {
        const wasStunned = player.stunTimer;
        player.stunTimer = Math.max(0, player.stunTimer - dt);
        // Terlindas: tidak bisa digeser.
        player.knockVx = 0;
        player.knockVy = 0;
        player.vx = 0;
        player.vy = 0;
        if (wasStunned > 0 && player.stunTimer <= 0) {
          this.handleWakeUp(player);
        }
        continue;
      }

      // Geser halus saat ada korban yang bangun di bawah pemain ini.
      if (player.shoveTimer > 0) {
        const step = Math.min(dt, player.shoveTimer);
        player.x += player.shoveVx * step;
        player.y += player.shoveVy * step;
        player.shoveTimer = Math.max(0, player.shoveTimer - dt);
      }

      // Apply knockback sliding (can still be pushed while not stunned but has knock).
      this.applyKnockback(player, dt);

      const move = input.moves[player.id] ?? { x: 0, y: 0 };
      const mag = Math.hypot(move.x, move.y);
      const moving = mag > 0.08;

      if (moving) {
        const nx = move.x / mag;
        const ny = move.y / mag;
        player.lastAim = { x: nx, y: ny };
        player.facing = Math.atan2(ny, nx);

        const weightSlow = 1 - player.snowballSize * 0.22;
        const speed = player.baseSpeed * weightSlow;
        const targetVx = nx * speed * Math.min(1, mag);
        const targetVy = ny * speed * Math.min(1, mag);
        const blend = 1 - Math.exp(-10 * dt);
        player.vx += (targetVx - player.vx) * blend;
        player.vy += (targetVy - player.vy) * blend;

        // Jarak dulu sebelum bola mulai terbentuk (bukan timer).
        const moveDist = Math.hypot(player.vx, player.vy) * dt;
        player.rollMoveDistance += moveDist;
        if (player.rollMoveDistance >= ROLL_START_DISTANCE) {
          const prevSize = player.snowballSize;
          player.snowballSize = clamp(player.snowballSize + GROW_PER_SEC * dt * Math.min(1, mag), 0, 1);
          if (prevSize <= 0.01 && player.snowballSize > 0.01) {
            this.emit({ type: 'roll-start' });
          }
          if (Math.random() < dt * (4 + player.snowballSize * 6)) {
            this.spawnSnowPuff(player.x - nx * 0.25, player.y - ny * 0.25, 1);
          }
        }
      } else {
        // Released: throw if we have a snowball.
        if (player.snowballSize >= MIN_THROW_SIZE) {
          this.throwBall(player);
        } else {
          // Tiny snow just crumbles away.
          if (player.snowballSize > 0.01) {
            this.spawnSnowBurst(player.x + Math.cos(player.facing) * 0.4, player.y + Math.sin(player.facing) * 0.4, 4, 0.2);
          }
          player.snowballSize = 0;
        }
        player.rollMoveDistance = 0;

        const blend = 1 - Math.exp(-12 * dt);
        player.vx += (0 - player.vx) * blend;
        player.vy += (0 - player.vy) * blend;
      }

      player.x += player.vx * dt;
      player.y += player.vy * dt;
      player.walkPhase += Math.hypot(player.vx, player.vy) * dt * 5.6;

      // Soft clamp to world edges (arena fall is handled separately).
      player.x = clamp(player.x, player.radius, WORLD_SIZE - player.radius);
      player.y = clamp(player.y, player.radius, WORLD_SIZE - player.radius);
    }

    this.resolvePlayerCollisions();
  }

  private applyKnockback(player: Player, dt: number): void {
    if (Math.abs(player.knockVx) < 0.01 && Math.abs(player.knockVy) < 0.01) {
      player.knockVx = 0;
      player.knockVy = 0;
      return;
    }
    player.x += player.knockVx * dt;
    player.y += player.knockVy * dt;
    const decay = Math.exp(-KNOCK_DECAY * dt);
    player.knockVx *= decay;
    player.knockVy *= decay;
  }

  private throwBall(player: Player): void {
    const sizeRatio = player.snowballSize;
    const r = ballRadiusFor(sizeRatio);
    const dir = this.safeAim(player.lastAim, player.facing);
    const spawnDist = player.radius + r + 0.05;
    const ball: ThrownBall = {
      id: this.nextBallId++,
      ownerId: player.id,
      x: player.x + dir.x * spawnDist,
      y: player.y + dir.y * spawnDist,
      vx: dir.x * (THROW_SPEED + sizeRatio * 1.5) * THROW_SPEED_FACTOR,
      vy: dir.y * (THROW_SPEED + sizeRatio * 1.5) * THROW_SPEED_FACTOR,
      sizeRatio,
      radius: r,
      alive: true,
    };
    this.state.thrownBalls.push(ball);
    player.snowballSize = 0;
    player.rollMoveDistance = 0;
    this.emit({ type: 'throw', sizeRatio });
    this.spawnSnowBurst(ball.x, ball.y, 6, 0.3);
  }

  private safeAim(aim: Vec2, facing: number): Vec2 {
    const m = Math.hypot(aim.x, aim.y);
    if (m > 0.001) return { x: aim.x / m, y: aim.y / m };
    return { x: Math.cos(facing), y: Math.sin(facing) };
  }

  private resolvePlayerCollisions(): void {
    const players = this.state.players.filter((p) => p.alive && !p.falling);
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i];
        const b = players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        const minDist = a.radius + b.radius;
        if (dist >= minDist) continue;
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        const aStunned = a.stunTimer > 0;
        const bStunned = b.stunTimer > 0;
        // Korban yang jatuh boleh diinjak: jangan dorong pemain yang menimpanya.
        if (aStunned || bStunned) continue;
        // Pemain yang sedang digeser dari atas korban tidak mendorong korban.
        if (a.shoveTimer > 0 || b.shoveTimer > 0) continue;
        const push = overlap * 0.5;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  private updateThrownBalls(dt: number): void {
    for (const ball of this.state.thrownBalls) {
      if (!ball.alive) continue;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      // Leave a light trail.
      if (Math.random() < dt * 18) {
        this.spawnParticle('snow', ball.x, ball.y, randomRange(-0.2, 0.2), randomRange(-0.2, 0.2), randomRange(0.2, 0.45), randomRange(0.03, 0.06), '#F3FAFF', 0, 0.5);
      }
      // Out of world -> destroy.
      const d = len(ball.x - ARENA_CENTER, ball.y - ARENA_CENTER);
      const edge = arenaRadiusAt(Math.atan2(ball.y - ARENA_CENTER, ball.x - ARENA_CENTER)) + 0.9;
      if (d > edge || ball.x < -1 || ball.x > WORLD_SIZE + 1 || ball.y < -1 || ball.y > WORLD_SIZE + 1) {
        ball.alive = false;
        this.spawnSnowBurst(ball.x, ball.y, 6, 0.35);
      }
    }
    this.state.thrownBalls = this.state.thrownBalls.filter((b) => b.alive);
  }

  private resolveBallBallCollisions(): void {
    const thrown = this.state.thrownBalls.filter((b) => b.alive);

    // Thrown vs thrown.
    for (let i = 0; i < thrown.length; i += 1) {
      for (let j = i + 1; j < thrown.length; j += 1) {
        const a = thrown[i];
        const b = thrown[j];
        if (!a.alive || !b.alive) continue;
        if (len(a.x - b.x, a.y - b.y) < a.radius + b.radius) {
          a.alive = false;
          b.alive = false;
          this.spawnSnowBurst((a.x + b.x) / 2, (a.y + b.y) / 2, 14, 0.6);
          this.emit({ type: 'snowball-break' });
        }
      }
    }

    // Rolling vs rolling.
    const rollers = this.state.players.filter((p) => p.alive && !p.falling && p.stunTimer <= 0 && p.snowballSize > 0.08);
    for (let i = 0; i < rollers.length; i += 1) {
      for (let j = i + 1; j < rollers.length; j += 1) {
        const pa = rollers[i];
        const pb = rollers[j];
        if (pa.snowballSize <= 0.08 || pb.snowballSize <= 0.08) continue;
        const ba = getRollingBallPos(pa);
        const bb = getRollingBallPos(pb);
        const ra = ballRadiusFor(pa.snowballSize);
        const rb = ballRadiusFor(pb.snowballSize);
        if (len(ba.x - bb.x, ba.y - bb.y) < ra + rb) {
          pa.snowballSize = 0;
          pb.snowballSize = 0;
          pa.hitFlash = 0.15;
          pb.hitFlash = 0.15;
          this.spawnSnowBurst((ba.x + bb.x) / 2, (ba.y + bb.y) / 2, 16, 0.7);
          this.emit({ type: 'snowball-break' });
        }
      }
    }

    // Rolling vs thrown.
    for (const p of this.state.players) {
      if (!p.alive || p.falling || p.stunTimer > 0 || p.snowballSize <= 0.08) continue;
      const bp = getRollingBallPos(p);
      const rp = ballRadiusFor(p.snowballSize);
      for (const tb of this.state.thrownBalls) {
        if (!tb.alive) continue;
        if (tb.ownerId === p.id) continue;
        if (len(bp.x - tb.x, bp.y - tb.y) < rp + tb.radius) {
          tb.alive = false;
          p.snowballSize = 0;
          p.hitFlash = 0.15;
          this.spawnSnowBurst((bp.x + tb.x) / 2, (bp.y + tb.y) / 2, 14, 0.65);
          this.emit({ type: 'snowball-break' });
        }
      }
    }

    this.state.thrownBalls = this.state.thrownBalls.filter((b) => b.alive);
  }

  private resolveRollingBallHits(): void {
    // Rolling ball runs over another player => stun victim, destroy victim snowball.
    // Anti-spam: bola harus keluar dari range body korban dulu sebelum bisa terlindas lagi.
    const rollers = this.state.players.filter((p) => p.alive && !p.falling && p.stunTimer <= 0 && p.snowballSize > 0.08);
    for (const victim of this.state.players) {
      if (!victim.alive || victim.falling) continue;

      // Lepaskan block kalau bola pemilik sudah keluar range / tidak aktif.
      victim.runoverBlockedBy = victim.runoverBlockedBy.filter((ownerId) => {
        const owner = this.state.players.find((p) => p.id === ownerId);
        if (!owner || !owner.alive || owner.falling || owner.stunTimer > 0 || owner.snowballSize <= 0.08) return false;
        const bp = getRollingBallPos(owner);
        const rr = ballRadiusFor(owner.snowballSize);
        return len(bp.x - victim.x, bp.y - victim.y) < rr + victim.radius * 0.85;
      });

      if (victim.stunTimer > 0) continue; // already down

      for (const roller of rollers) {
        if (roller.id === victim.id) continue;
        if (victim.runoverBlockedBy.includes(roller.id)) continue;
        const ballPos = getRollingBallPos(roller);
        const r = ballRadiusFor(roller.snowballSize);
        const d = len(ballPos.x - victim.x, ballPos.y - victim.y);
        if (d < r + victim.radius * 0.75) {
          victim.stunTimer = STUN_DURATION;
          victim.snowballSize = 0;
          victim.rollMoveDistance = 0;
          victim.vx = 0;
          victim.vy = 0;
          victim.knockVx = 0;
          victim.knockVy = 0;
          victim.hitFlash = 0.2;
          victim.runoverBlockedBy.push(roller.id);
          this.spawnStunStars(victim.x, victim.y);
          this.spawnSnowBurst(victim.x, victim.y, 8, 0.35);
          this.emit({ type: 'stun' });
          break;
        }
      }
    }
  }

  /** Saat korban bangun: bola yang masih menimpa hancur; pemain yang menginjak ikut jatuh (lebih cepat). */
  private handleWakeUp(victim: Player): void {
    // Bola salju yang masih berada di atas tubuh korban saat bangun langsung pecah.
    for (const owner of this.state.players) {
      if (owner.id === victim.id) continue;
      if (!owner.alive || owner.falling || owner.stunTimer > 0 || owner.snowballSize <= 0.08) continue;
      const ballPos = getRollingBallPos(owner);
      const r = ballRadiusFor(owner.snowballSize);
      if (len(ballPos.x - victim.x, ballPos.y - victim.y) < r + victim.radius * 0.95) {
        owner.snowballSize = 0;
        owner.rollMoveDistance = 0;
        owner.hitFlash = 0.15;
        this.spawnSnowBurst(ballPos.x, ballPos.y, 12, 0.55);
        this.emit({ type: 'snowball-break' });
      }
    }

    victim.runoverBlockedBy = [];

    // Pemain yang masih berdiri di atas korban TIDAK jatuh: cukup digeser halus
    // ke samping supaya korban bisa bangun.
    for (const stepper of this.state.players) {
      if (stepper.id === victim.id) continue;
      if (!stepper.alive || stepper.falling || stepper.flying || stepper.stunTimer > 0) continue;
      const d = len(stepper.x - victim.x, stepper.y - victim.y);
      const separation = victim.radius + stepper.radius + 0.06;
      if (d >= separation) continue;

      // Arah utama: menjauh dari korban. Kalau mengarah keluar pulau, coba arah
      // samping lalu arah berlawanan supaya pemain tidak terdorong jatuh.
      const baseAngle =
        d > 0.001
          ? Math.atan2(stepper.y - victim.y, stepper.x - victim.x)
          : victim.facing + Math.PI;
      const tries = [0, Math.PI / 2, -Math.PI / 2, Math.PI];
      let tx = victim.x + Math.cos(baseAngle) * separation;
      let ty = victim.y + Math.sin(baseAngle) * separation;
      for (const turn of tries) {
        const ang = baseAngle + turn;
        const cx = victim.x + Math.cos(ang) * separation;
        const cy = victim.y + Math.sin(ang) * separation;
        const edgeAngle = Math.atan2(cy - ARENA_CENTER, cx - ARENA_CENTER);
        const maxR = arenaRadiusAt(edgeAngle) - stepper.radius * 0.6;
        if (len(cx - ARENA_CENTER, cy - ARENA_CENTER) <= maxR) {
          tx = cx;
          ty = cy;
          break;
        }
      }

      stepper.shoveVx = (tx - stepper.x) / SHOVE_DURATION;
      stepper.shoveVy = (ty - stepper.y) / SHOVE_DURATION;
      stepper.shoveTimer = SHOVE_DURATION;
      this.spawnSnowPuff(victim.x, victim.y, 4);
    }
  }

  private resolveThrownBallHits(): void {
    for (const ball of this.state.thrownBalls) {
      if (!ball.alive) continue;
      for (const victim of this.state.players) {
        if (!victim.alive || victim.falling) continue;
        if (victim.id === ball.ownerId) continue;
        const d = len(ball.x - victim.x, ball.y - victim.y);
        if (d < ball.radius + victim.radius) {
          ball.alive = false;
          // Knockback proportional to size.
          const nx = ball.vx === 0 && ball.vy === 0 ? Math.cos(victim.facing) : ball.vx / Math.hypot(ball.vx, ball.vy);
          const ny = ball.vx === 0 && ball.vy === 0 ? Math.sin(victim.facing) : ball.vy / Math.hypot(ball.vx, ball.vy);
          const force = (6.05 + ball.sizeRatio * 11) * ARENA_SCALE; // knockback ikut skala papan
          victim.knockVx += nx * force;
          victim.knockVy += ny * force;
          victim.hitFlash = 0.18 + ball.sizeRatio * 0.2;
          // A strong hit also interrupts stun-timerless movement naturally via knockback.
          // (We do not stun here per spec; spec defines stun for rolled-over case.)
          this.spawnSnowBurst(ball.x, ball.y, 10, 0.5);
          this.emit({ type: 'knockback', sizeRatio: ball.sizeRatio });
          break;
        }
      }
    }
    this.state.thrownBalls = this.state.thrownBalls.filter((b) => b.alive);
  }

  private checkFalls(): void {
    for (const player of this.state.players) {
      if (!player.alive || player.falling || player.flying) continue;
      const dx = player.x - ARENA_CENTER;
      const dy = player.y - ARENA_CENTER;
      const d = len(dx, dy);
      const angle = Math.atan2(dy, dx);
      // Baru dianggap keluar setelah badan benar-benar melewati tepi pulau.
      const edgeLimit = arenaRadiusAt(angle) + player.radius * 0.5;
      if (d <= edgeLimit) continue;

      const nx = d > 0.001 ? dx / d : Math.cos(player.facing);
      const ny = d > 0.001 ? dy / d : Math.sin(player.facing);
      player.alive = false;
      player.eliminatedAt = this.state.elapsed;
      player.snowballSize = 0;
      player.rollMoveDistance = 0;
      player.vx = 0;
      player.vy = 0;
      player.shoveTimer = 0;
      player.fallDirX = nx;
      player.fallDirY = ny;

      // Sisa knockback menentukan seberapa jauh pemain terbang keluar pulau.
      const speed = Math.hypot(player.knockVx, player.knockVy);
      const outward = speed > 0.001 ? (player.knockVx * nx + player.knockVy * ny) / speed : 0;
      if (speed >= FLY_MIN_SPEED && outward > 0.35) {
        const capped = Math.min(speed, FLY_MAX_SPEED);
        player.knockVx *= capped / speed;
        player.knockVy *= capped / speed;
        player.flying = true;
        player.flyElapsed = 0;
        player.flyDuration = Math.log(capped / FLY_END_SPEED) / KNOCK_DECAY;
        player.fallPower = capped;
        player.fallDirX = player.knockVx / capped;
        player.fallDirY = player.knockVy / capped;
        this.spawnSnowBurst(player.x, player.y, 8, 0.45);
      } else {
        this.startFall(player);
      }
    }
  }

  /** Mulai animasi jatuh ke air (dipanggil saat mendarat di air atau langsung jatuh). */
  private startFall(player: Player): void {
    player.flying = false;
    player.falling = true;
    player.fallProgress = 0;
    player.knockVx = 0;
    player.knockVy = 0;
    this.spawnSplash(player.x, player.y);
    this.emit({ type: 'fall' });
  }

  private updateFallAnimations(dt: number): void {
    for (const player of this.state.players) {
      if (player.flying) {
        // Lanjutkan knockback yang tersisa di udara (peluruhan sama seperti di darat).
        const step = Math.min(dt, Math.max(0, player.flyDuration - player.flyElapsed));
        const decay = Math.exp(-KNOCK_DECAY * step);
        const travel = (1 - decay) / KNOCK_DECAY;
        player.x += player.knockVx * travel;
        player.y += player.knockVy * travel;
        player.knockVx *= decay;
        player.knockVy *= decay;
        player.flyElapsed += dt;
        if (Math.random() < dt * 22) {
          this.spawnParticle('snow', player.x, player.y, randomRange(-0.3, 0.3), randomRange(-0.3, 0.3), randomRange(0.25, 0.5), randomRange(0.03, 0.06), '#FFFFFF', 0, 1.2);
        }
        if (player.flyElapsed >= player.flyDuration) {
          this.startFall(player);
        }
        continue;
      }
      if (!player.falling) continue;
      player.fallProgress = Math.min(1, player.fallProgress + dt / FALL_DURATION);
    }
  }

  private checkRoundEnd(dt: number): void {
    if (this.state.roundEnding) return;
    const alive = this.state.players.filter((p) => p.alive && !p.falling);

    if (alive.length > 1) return;

    this.state.tieWait += dt;
    if (alive.length === 1 && this.state.tieWait < TIE_WINDOW) return;

    let winnerId: PlayerId | null = alive[0]?.id ?? null;

    if (!winnerId) {
      // Everyone left fell - pick who lasted longest.
      const lastFall = Math.max(...this.state.players.map((p) => p.eliminatedAt ?? 0));
      const tied = this.state.players.filter((p) => (p.eliminatedAt ?? 0) >= lastFall - TIE_WINDOW);
      if (tied.length > 1) {
        this.state.tied = tied.map((p) => p.id);
      } else {
        winnerId = tied[0]?.id ?? null;
      }
    }

    this.state.roundEnding = true;
    this.state.finishTimer = 1.25;
    this.state.winnerId = winnerId;
    this.state.shake = Math.max(this.state.shake, 5);
  }

  // --- particles ---
  private spawnParticle(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: string,
    gravity = 0,
    drag = 0,
    text?: string,
  ): void {
    if (this.state.particles.length >= MAX_PARTICLES) this.state.particles.shift();
    const p: Particle = {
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
      rotation: randomRange(0, Math.PI * 2),
      rotationSpeed: randomRange(-4, 4),
      gravity,
      drag,
      text,
    };
    this.state.particles.push(p);
  }

  private spawnSnowPuff(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      this.spawnParticle('snow', x + randomRange(-0.1, 0.1), y + randomRange(-0.1, 0.1), randomRange(-0.4, 0.4), randomRange(-0.4, 0.4), randomRange(0.25, 0.5), randomRange(0.03, 0.07), '#FFFFFF', 0.1, 1.5);
    }
  }

  private spawnSnowBurst(x: number, y: number, count: number, power: number): void {
    for (let i = 0; i < count; i += 1) {
      const a = randomRange(0, Math.PI * 2);
      const sp = randomRange(power * 0.4, power * 2.2);
      const color = i % 3 === 0 ? '#D7EEFF' : i % 3 === 1 ? '#FFFFFF' : '#BFE3FF';
      this.spawnParticle('snow', x, y, Math.cos(a) * sp, Math.sin(a) * sp, randomRange(0.3, 0.8), randomRange(0.03, 0.09), color, 0.4, 1.2);
    }
  }

  private spawnSplash(x: number, y: number): void {
    for (let i = 0; i < 16; i += 1) {
      const a = randomRange(0, Math.PI * 2);
      const sp = randomRange(0.6, 2.4);
      this.spawnParticle('splash', x, y, Math.cos(a) * sp, Math.sin(a) * sp * 0.6 - 0.4, randomRange(0.4, 0.9), randomRange(0.04, 0.1), i % 2 === 0 ? '#E8EEF6' : '#C5D3E4', 1.8, 0.8);
    }
    this.spawnParticle('ring', x, y, 0, 0, 0.7, 0.2, '#DCE6F2', 0, 0);
  }

  private spawnStunStars(x: number, y: number): void {
    const symbols = ['★', '✦', '🐦'];
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      this.spawnParticle('star', x + Math.cos(a) * 0.25, y - 0.5 + Math.sin(a) * 0.1, Math.cos(a) * 0.3, -0.6 - randomRange(0, 0.4), randomRange(0.8, 1.3), 0.18, '#FDE68A', 0.2, 0.6, symbols[i % symbols.length]);
    }
  }

  private updateParticles(dt: number): void {
    const alive: Particle[] = [];
    for (const p of this.state.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vx -= p.vx * p.drag * dt;
      p.vy -= p.vy * p.drag * dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.rotationSpeed * dt;
      if (p.kind === 'ring') p.size += dt * 1.4;
      alive.push(p);
    }
    this.state.particles = alive;
  }
}


