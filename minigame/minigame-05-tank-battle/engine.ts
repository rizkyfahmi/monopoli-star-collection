import { paintSlot, type SlotColors } from '../slotColors';
import { COLS, ROWS, cellAt, cellAtPoint, cellIndex, createMap } from './map';
import { CELL_VOID, CELL_WALL } from './types';
import type {
  EliminationCause,
  GameEvent,
  GameInput,
  GameState,
  Particle,
  ParticleKind,
  PlayerHudInfo,
  PlayerId,
  PlayerStanding,
  Tank,
  TankBattleUiState,
} from './types';
import { START_GO_SECONDS } from '../startSequence';

/* ------------------------------------------------------------------ */
/* Konstanta permainan                                                 */
/* ------------------------------------------------------------------ */

const TANK_RADIUS = 0.42;
/** Putaran otomatis di tempat (radian per detik). */
const ROTATION_SPEED = 2.5;
/** Kecepatan maju saat tombol ditahan (sel per detik). Sedikit di atas kecepatan karakter minigame lain. */
const DRIVE_SPEED = 2.5;
/** Tombol harus ditahan selama ini sebelum tank mulai melaju. */
const HOLD_DRIVE_DELAY = 0.12;

export const MAX_AMMO = 5;
/** Waktu isi ulang untuk SATU peluru. Peluru terisi satu per satu. */
export const RELOAD_SECONDS = 1.4;
const FIRE_COOLDOWN = 0.09;

const MAX_HP = 3;
const HIT_INVULN = 0.18;

const BULLET_SPEED = 10.5;
const BULLET_RADIUS = 0.1;
const BULLET_LIFE = 2.4;
const MAX_BOUNCES = 1;
/** Peluru yang sudah memantul baru bisa mengenai penembaknya setelah menempuh total jarak ini. */
const SELF_HIT_TRAVEL = 3.2;

const RECOIL_KICK = 1.9;
const RECOIL_DECAY = 9;

const COUNTDOWN_SECONDS = 3;
const TIE_WINDOW = 0.15;

/** Arena mulai menyusut setelah detik ini. */
const SUDDEN_START = 40;
const SHRINK_START_THRESHOLD = 0.95;
const SHRINK_RATE = 0.022;
const SHRINK_MIN_THRESHOLD = 0.02;
const SHRINK_WARN_BAND = 0.07;

export const PLAYER_IDS: readonly PlayerId[] = ['player-1', 'player-2', 'player-3', 'player-4'];

interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
}

/** Warna sama dengan minigame lain: P1 merah, P2 kuning, P3 biru, P4 hijau. */
const PLAYER_PRESETS: readonly PlayerBlueprint[] = [
  { id: 'player-1', name: 'Player 1', shortName: 'P1', color: '#EF4444', deepColor: '#A61B1B', outline: '#FFE1DC' },
  { id: 'player-2', name: 'Player 2', shortName: 'P2', color: '#EAB308', deepColor: '#9A6A00', outline: '#FFF4C4' },
  { id: 'player-3', name: 'Player 3', shortName: 'P3', color: '#3B82F6', deepColor: '#1D4ED8', outline: '#DBEAFE' },
  { id: 'player-4', name: 'Player 4', shortName: 'P4', color: '#22C55E', deepColor: '#15803D', outline: '#DCFCE7' },
];

/* ------------------------------------------------------------------ */
/* Util                                                                */
/* ------------------------------------------------------------------ */

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const rand = (min: number, max: number): number => min + Math.random() * (max - min);
const TAU = Math.PI * 2;
const wrapAngle = (a: number): number => {
  const m = a % TAU;
  return m < 0 ? m + TAU : m;
};

export const createDefaultInput = (): GameInput => ({
  held: { 'player-1': false, 'player-2': false, 'player-3': false, 'player-4': false },
  presses: { 'player-1': 0, 'player-2': 0, 'player-3': 0, 'player-4': 0 },
});

/** Indeks pangkalan (sudut) untuk tiap pemain. Mode 2 pemain: berhadapan secara diagonal. */
export const spawnIndexFor = (id: PlayerId, playerCount: number): number => {
  if (playerCount === 2) return id === 'player-1' ? 0 : 3;
  return PLAYER_IDS.indexOf(id);
};

function createTank(blueprint: PlayerBlueprint, x: number, y: number): Tank {
  return {
    id: blueprint.id,
    name: blueprint.name,
    shortName: blueprint.shortName,
    color: blueprint.color,
    deepColor: blueprint.deepColor,
    outline: blueprint.outline,
    alive: true,
    x,
    y,
    vx: 0,
    vy: 0,
    radius: TANK_RADIUS,
    heading: Math.atan2(ROWS / 2 - y, COLS / 2 - x),
    spinDir: Math.random() < 0.5 ? 1 : -1,
    hp: MAX_HP,
    maxHp: MAX_HP,
    ammo: MAX_AMMO,
    maxAmmo: MAX_AMMO,
    reloadTimer: 0,
    fireCooldown: 0,
    holdTime: 0,
    driving: false,
    pendingPresses: 0,
    // -1 = belum disinkronkan dengan penghitung input (tap saat countdown diabaikan).
    lastPressSeq: -1,
    barrelRecoil: 0,
    hitFlash: 0,
    invuln: 0,
    treadPhase: 0,
    dustTimer: 0,
    driveSoundTimer: 0,
    drySoundTimer: 0,
    eliminatedAt: null,
    cause: null,
    deathAge: 0,
  };
}

function createGameState(playerCount: number, round: number, colors?: SlotColors): GameState {
  const map = createMap();
  const count = clamp(Math.round(playerCount), 2, 4);
  const tanks = PLAYER_PRESETS.slice(0, count).map((preset, index) => {
    const blueprint = paintSlot(preset, colors, index);
    const spawn = map.spawns[spawnIndexFor(blueprint.id, count)] ?? { x: COLS / 2, y: ROWS / 2 };
    return createTank(blueprint, spawn.x, spawn.y);
  });
  const pads = tanks.map((tank) => ({ x: tank.x, y: tank.y, color: tank.color, shortName: tank.shortName }));
  return {
    phase: 'COUNTDOWN',
    phaseBeforePause: null,
    map,
    pads,
    mapVersion: 0,
    tanks,
    bullets: [],
    particles: [],
    elapsed: 0,
    countdown: COUNTDOWN_SECONDS,
    goFlash: 0,
    shake: 0,
    winnerId: null,
    tied: null,
    rematch: null,
    tieWait: 0,
    roundEnding: false,
    finishTimer: 0,
    suddenDeath: false,
    suddenDeathThreshold: SHRINK_START_THRESHOLD,
    standings: [],
    stats: { survivalSeconds: 0, eliminations: 0, shotsFired: 0 },
    round,
  };
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export class TankBattleEngine {
  state: GameState;

  private events: GameEvent[] = [];

  private nextId = 1;

  private lastCountdownShown = COUNTDOWN_SECONDS + 1;

  constructor(private readonly playerCount: number, private readonly colors?: SlotColors) {
    this.state = createGameState(playerCount, 1, colors);
    this.lastCountdownShown = COUNTDOWN_SECONDS + 1;
  }

  /** Mulai ronde baru. `only` diisi saat rematch: hanya tank yang seri yang ikut. */
  startRound(only: PlayerId[] | null = null): void {
    const round = this.state.round + 1;
    this.state = createGameState(this.playerCount, round, this.colors);
    if (only) {
      this.state.rematch = only;
      this.state.tanks = this.state.tanks.filter((tank) => only.includes(tank.id));
    }
    this.state.phase = 'COUNTDOWN';
    this.state.countdown = COUNTDOWN_SECONDS;
    this.lastCountdownShown = COUNTDOWN_SECONDS + 1;
  }

  /** Pertandingan baru dari awal ("Main lagi"). */
  restart(): void {
    this.state.round = 0;
    this.startRound(null);
  }

  pause(): void {
    const { phase } = this.state;
    if ((phase !== 'PLAYING' && phase !== 'COUNTDOWN') || this.state.roundEnding) return;
    this.state.phaseBeforePause = phase;
    this.state.phase = 'PAUSED';
  }

  resume(): void {
    if (this.state.phase !== 'PAUSED') return;
    this.state.phase = this.state.phaseBeforePause ?? 'PLAYING';
    this.state.phaseBeforePause = null;
  }

  update(deltaSeconds: number, input: GameInput): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    this.events = [];

    switch (this.state.phase) {
      case 'COUNTDOWN':
        this.updateCountdown(dt);
        break;
      case 'PLAYING':
        this.updatePlaying(dt, input);
        break;
      case 'GAME_OVER':
        this.updateBullets(dt);
        this.advanceAnimations(dt);
        this.updateParticles(dt);
        this.state.shake *= Math.exp(-7 * dt);
        this.state.goFlash = Math.max(0, this.state.goFlash - dt);
        break;
      case 'PAUSED':
      default:
        break;
    }
    return this.events;
  }

  getUiState(): TankBattleUiState {
    const { state } = this;
    const players: PlayerHudInfo[] = state.tanks.map((tank) => ({
      id: tank.id,
      name: tank.name,
      shortName: tank.shortName,
      color: tank.color,
      deepColor: tank.deepColor,
      outline: tank.outline,
      alive: tank.alive,
      hp: tank.hp,
      maxHp: tank.maxHp,
      ammo: tank.ammo,
      maxAmmo: tank.maxAmmo,
      reload: tank.ammo >= tank.maxAmmo ? 1 : clamp(tank.reloadTimer / RELOAD_SECONDS, 0, 1),
    }));
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      elapsed: state.elapsed,
      round: state.round,
      winnerId: state.winnerId,
      rematch: state.rematch ? state.tanks.map((tank) => tank.shortName) : null,
      suddenDeath: state.suddenDeath,
      players,
      standings: state.standings.map((row) => ({ ...row })),
      stats: { ...state.stats },
    };
  }

  /* ---------------------------- fase ---------------------------- */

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
    if (this.state.countdown <= 0) {
      this.state.phase = 'PLAYING';
      this.state.goFlash = START_GO_SECONDS;
      this.emit({ type: 'go' });
    }
  }

  private updatePlaying(dt: number, input: GameInput): void {
    const { state } = this;
    state.goFlash = Math.max(0, state.goFlash - dt);

    if (state.roundEnding) {
      state.finishTimer -= dt;
      this.updateBullets(dt);
      this.advanceAnimations(dt);
      this.updateParticles(dt);
      state.shake *= Math.exp(-6 * dt);
      if (state.finishTimer <= 0 && state.tied) {
        this.startRound(state.tied);
      } else if (state.finishTimer <= 0) {
        state.phase = 'GAME_OVER';
        this.emit({ type: 'victory', winnerId: state.winnerId });
      }
      return;
    }

    state.elapsed += dt;
    this.updateSuddenDeath();
    for (const tank of state.tanks) {
      if (tank.alive) this.updateTank(tank, dt, input);
    }
    this.updateBullets(dt);
    this.resolveTankCollisions();
    this.checkFalls();
    this.advanceAnimations(dt);
    this.updateParticles(dt);
    state.shake *= Math.exp(-7.5 * dt);
    this.checkRoundEnd(dt);
  }

  private advanceAnimations(dt: number): void {
    for (const tank of this.state.tanks) {
      if (!tank.alive) tank.deathAge += dt;
    }
  }

  /* ----------------------------- tank ---------------------------- */

  private updateTank(tank: Tank, dt: number, input: GameInput): void {
    const held = input.held[tank.id];
    const seq = input.presses[tank.id];

    if (tank.lastPressSeq < 0) {
      tank.lastPressSeq = seq;
    } else if (seq > tank.lastPressSeq) {
      tank.pendingPresses = Math.min(3, tank.pendingPresses + (seq - tank.lastPressSeq));
      tank.lastPressSeq = seq;
    }

    tank.fireCooldown = Math.max(0, tank.fireCooldown - dt);
    tank.barrelRecoil = Math.max(0, tank.barrelRecoil - dt * 5);
    tank.hitFlash = Math.max(0, tank.hitFlash - dt * 4);
    tank.invuln = Math.max(0, tank.invuln - dt);
    tank.drySoundTimer = Math.max(0, tank.drySoundTimer - dt);
    tank.holdTime = held ? tank.holdTime + dt : 0;

    // Isi ulang: satu peluru setiap RELOAD_SECONDS selama stok belum penuh.
    if (tank.ammo < tank.maxAmmo) {
      tank.reloadTimer += dt;
      while (tank.reloadTimer >= RELOAD_SECONDS && tank.ammo < tank.maxAmmo) {
        tank.reloadTimer -= RELOAD_SECONDS;
        tank.ammo += 1;
        this.emit({ type: 'reload', playerId: tank.id });
      }
      if (tank.ammo >= tank.maxAmmo) tank.reloadTimer = 0;
    } else {
      tank.reloadTimer = 0;
    }

    // Tap: satu tembakan per tekan, selama masih ada peluru.
    if (tank.pendingPresses > 0 && tank.fireCooldown <= 0) {
      tank.pendingPresses -= 1;
      if (tank.ammo > 0) {
        this.fire(tank);
      } else if (tank.drySoundTimer <= 0) {
        tank.drySoundTimer = 0.18;
        this.emit({ type: 'dry', playerId: tank.id });
      }
    }

    // Berputar terus di tempat; berhenti berputar selama tombol ditahan agar arah maju terkunci.
    if (!held) tank.heading = wrapAngle(tank.heading + tank.spinDir * ROTATION_SPEED * dt);

    tank.driving = held && tank.holdTime >= HOLD_DRIVE_DELAY;
    if (tank.driving) {
      const step = DRIVE_SPEED * dt;
      this.moveTank(tank, Math.cos(tank.heading) * step, Math.sin(tank.heading) * step);
      tank.treadPhase += step;
      tank.dustTimer -= dt;
      if (tank.dustTimer <= 0) {
        tank.dustTimer = 0.07;
        this.spawnDust(tank);
      }
      tank.driveSoundTimer -= dt;
      if (tank.driveSoundTimer <= 0) {
        tank.driveSoundTimer = 0.26;
        this.emit({ type: 'drive', playerId: tank.id });
      }
    } else {
      tank.driveSoundTimer = 0;
    }

    if (Math.abs(tank.vx) + Math.abs(tank.vy) > 0.01) {
      this.moveTank(tank, tank.vx * dt, tank.vy * dt);
      const decay = Math.exp(-RECOIL_DECAY * dt);
      tank.vx *= decay;
      tank.vy *= decay;
    } else {
      tank.vx = 0;
      tank.vy = 0;
    }
  }

  private fire(tank: Tank): void {
    const dirX = Math.cos(tank.heading);
    const dirY = Math.sin(tank.heading);
    const muzzle = tank.radius + 0.14;
    let x = tank.x + dirX * muzzle;
    let y = tank.y + dirY * muzzle;
    let vx = dirX * BULLET_SPEED;
    let vy = dirY * BULLET_SPEED;
    let bounces = 0;

    // Laras menempel ke dinding: peluru langsung memantul balik, bukan menembus.
    if (cellAtPoint(this.state.map, x, y) === CELL_WALL) {
      x = tank.x;
      y = tank.y;
      vx = -vx;
      vy = -vy;
      bounces = 1;
      this.emit({ type: 'ricochet' });
    }

    this.state.bullets.push({
      id: this.nextId++,
      ownerId: tank.id,
      x,
      y,
      vx,
      vy,
      radius: BULLET_RADIUS,
      life: BULLET_LIFE,
      bounces,
      travel: 0,
      trailTimer: 0,
      color: tank.color,
    });

    if (tank.ammo >= tank.maxAmmo) tank.reloadTimer = 0;
    tank.ammo -= 1;
    // Setiap tembakan membalik arah putar.
    tank.spinDir = tank.spinDir === 1 ? -1 : 1;
    tank.vx -= dirX * RECOIL_KICK;
    tank.vy -= dirY * RECOIL_KICK;
    tank.barrelRecoil = 1;
    tank.fireCooldown = FIRE_COOLDOWN;
    this.state.shake = Math.max(this.state.shake, 1.8);
    this.state.stats.shotsFired += 1;
    this.spawnMuzzleFlash(tank, dirX, dirY);
    this.emit({ type: 'shoot', playerId: tank.id });
  }

  /** Gerak dengan tabrakan dinding (lingkaran vs kotak sel). */
  private moveTank(tank: Tank, dx: number, dy: number): void {
    tank.x += dx;
    tank.y += dy;
    this.resolveWalls(tank);
  }

  private resolveWalls(tank: Tank): void {
    const { map } = this.state;
    const r = tank.radius;
    for (let pass = 0; pass < 3; pass += 1) {
      let moved = false;
      const c0 = Math.floor(tank.x - r);
      const c1 = Math.floor(tank.x + r);
      const r0 = Math.floor(tank.y - r);
      const r1 = Math.floor(tank.y + r);
      for (let row = r0; row <= r1; row += 1) {
        for (let col = c0; col <= c1; col += 1) {
          if (cellAt(map, col, row) !== CELL_WALL) continue;
          const nearestX = clamp(tank.x, col, col + 1);
          const nearestY = clamp(tank.y, row, row + 1);
          const dx = tank.x - nearestX;
          const dy = tank.y - nearestY;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r * r) continue;
          moved = true;
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2);
            const push = r - d;
            tank.x += (dx / d) * push;
            tank.y += (dy / d) * push;
          } else {
            // Pusat tank berada di dalam sel dinding: dorong keluar lewat sisi terdekat.
            const left = tank.x - col;
            const right = col + 1 - tank.x;
            const top = tank.y - row;
            const bottom = row + 1 - tank.y;
            const m = Math.min(left, right, top, bottom);
            if (m === left) tank.x = col - r;
            else if (m === right) tank.x = col + 1 + r;
            else if (m === top) tank.y = row - r;
            else tank.y = row + 1 + r;
          }
        }
      }
      if (!moved) break;
    }
  }

  private resolveTankCollisions(): void {
    const { tanks } = this.state;
    for (let i = 0; i < tanks.length; i += 1) {
      const a = tanks[i];
      if (!a?.alive) continue;
      for (let j = i + 1; j < tanks.length; j += 1) {
        const b = tanks[j];
        if (!b?.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minDist * minDist) continue;
        const d = Math.sqrt(d2);
        const nx = d > 1e-6 ? dx / d : 1;
        const ny = d > 1e-6 ? dy / d : 0;
        const push = (minDist - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        this.resolveWalls(a);
        this.resolveWalls(b);
      }
    }
  }

  private checkFalls(): void {
    for (const tank of this.state.tanks) {
      if (!tank.alive) continue;
      if (cellAtPoint(this.state.map, tank.x, tank.y) === CELL_VOID) {
        this.eliminate(tank, 'fell');
      }
    }
  }

  private eliminate(tank: Tank, cause: EliminationCause): void {
    if (!tank.alive) return;
    tank.alive = false;
    tank.cause = cause;
    tank.eliminatedAt = this.state.elapsed;
    tank.deathAge = 0;
    tank.driving = false;
    tank.pendingPresses = 0;
    tank.vx = 0;
    tank.vy = 0;
    this.state.stats.eliminations = this.state.tanks.filter((entry) => !entry.alive).length;
    if (cause === 'destroyed') {
      this.state.shake = Math.max(this.state.shake, 8);
      this.spawnExplosion(tank.x, tank.y, tank.color, 1);
      this.emit({ type: 'explode', playerId: tank.id });
    } else {
      this.state.shake = Math.max(this.state.shake, 3.5);
      this.spawnFallDust(tank);
      this.emit({ type: 'fall', playerId: tank.id });
    }
  }

  private applyHit(tank: Tank, x: number, y: number): void {
    if (tank.invuln > 0) return;
    tank.hp -= 1;
    tank.hitFlash = 1;
    tank.invuln = HIT_INVULN;
    this.state.shake = Math.max(this.state.shake, 4);
    this.spawnSparks(x, y, '#FFD27A', 10, 4.5);
    this.spawnParticle('ring', x, y, 0, 0, 0.3, 0.9, '#FFE8B0', 0, 0);
    if (tank.hp <= 0) {
      tank.hp = 0;
      this.eliminate(tank, 'destroyed');
    } else {
      this.emit({ type: 'hit', playerId: tank.id });
    }
  }

  /* ---------------------------- peluru --------------------------- */

  private updateBullets(dt: number): void {
    const { state } = this;
    const { map } = state;

    for (const bullet of state.bullets) {
      const speed = Math.hypot(bullet.vx, bullet.vy);
      const steps = Math.max(1, Math.ceil((speed * dt) / 0.16));
      const sdt = dt / steps;

      for (let s = 0; s < steps && bullet.life > 0; s += 1) {
        bullet.life -= sdt;
        const nx = bullet.x + bullet.vx * sdt;
        const ny = bullet.y + bullet.vy * sdt;

        if (cellAtPoint(map, nx, ny) === CELL_WALL) {
          const hitX = cellAtPoint(map, nx, bullet.y) === CELL_WALL;
          const hitY = cellAtPoint(map, bullet.x, ny) === CELL_WALL;
          if (hitX && !hitY) bullet.vx = -bullet.vx;
          else if (hitY && !hitX) bullet.vy = -bullet.vy;
          else {
            bullet.vx = -bullet.vx;
            bullet.vy = -bullet.vy;
          }
          bullet.bounces += 1;
          this.spawnSparks(bullet.x, bullet.y, '#FFE2A8', 6, 3.2);
          this.emit({ type: 'ricochet' });
          if (bullet.bounces > MAX_BOUNCES) {
            bullet.life = -1;
          }
          continue;
        }

        bullet.x = nx;
        bullet.y = ny;
        bullet.travel += speed * sdt;

        if (bullet.x < -3 || bullet.y < -3 || bullet.x > COLS + 3 || bullet.y > ROWS + 3) {
          bullet.life = -1;
          break;
        }

        for (const tank of state.tanks) {
          if (!tank.alive) continue;
          if (tank.id === bullet.ownerId && (bullet.bounces === 0 || bullet.travel < SELF_HIT_TRAVEL)) continue;
          const reach = tank.radius + bullet.radius;
          const dx = tank.x - bullet.x;
          const dy = tank.y - bullet.y;
          if (dx * dx + dy * dy <= reach * reach) {
            this.applyHit(tank, bullet.x, bullet.y);
            bullet.life = -1;
            break;
          }
        }
      }

      if (bullet.life > 0) {
        bullet.trailTimer -= dt;
        if (bullet.trailTimer <= 0) {
          bullet.trailTimer = 0.03;
          this.spawnParticle('spark', bullet.x, bullet.y, rand(-0.2, 0.2), rand(-0.2, 0.2), rand(0.12, 0.2), 0.1, bullet.color, 0, 4);
        }
      }
    }

    // Dua peluru lawan yang bertemu saling membatalkan.
    const bullets = state.bullets;
    for (let i = 0; i < bullets.length; i += 1) {
      const a = bullets[i];
      if (!a || a.life <= 0) continue;
      for (let j = i + 1; j < bullets.length; j += 1) {
        const b = bullets[j];
        if (!b || b.life <= 0 || a.ownerId === b.ownerId) continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const reach = (a.radius + b.radius) * 1.4;
        if (dx * dx + dy * dy <= reach * reach) {
          a.life = -1;
          b.life = -1;
          this.spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#FFFFFF', 8, 3.4);
          this.emit({ type: 'ricochet' });
          break;
        }
      }
    }

    state.bullets = state.bullets.filter((bullet) => bullet.life > 0);
  }

  /* ------------------------ arena menyusut ----------------------- */

  private updateSuddenDeath(): void {
    const { state } = this;
    if (!state.suddenDeath && state.elapsed >= SUDDEN_START) {
      state.suddenDeath = true;
      this.emit({ type: 'sudden-death' });
    }
    if (!state.suddenDeath) return;

    const t = state.elapsed - SUDDEN_START;
    const threshold = Math.max(SHRINK_MIN_THRESHOLD, SHRINK_START_THRESHOLD - t * SHRINK_RATE);
    state.suddenDeathThreshold = threshold;
    const { map } = state;
    let crumbled = false;
    for (let row = 0; row < map.rows; row += 1) {
      for (let col = 0; col < map.cols; col += 1) {
        const idx = cellIndex(col, row);
        const kind = map.cells[idx];
        if (kind === CELL_VOID) continue;
        const score = map.edgeScore[idx] ?? 0;
        if (score > threshold) {
          map.cells[idx] = CELL_VOID;
          map.warning[idx] = 0;
          crumbled = true;
          this.spawnCrumble(col + 0.5, row + 0.5);
        } else if (score > threshold - SHRINK_WARN_BAND) {
          map.warning[idx] = clamp(1 - (threshold - score) / SHRINK_WARN_BAND, 0, 1);
        } else {
          map.warning[idx] = 0;
        }
      }
    }
    if (crumbled) {
      state.mapVersion += 1;
      this.emit({ type: 'crumble' });
    }
  }

  /* --------------------------- akhir ronde ----------------------- */

  private checkRoundEnd(dt: number): void {
    const { state } = this;
    const survivors = state.tanks.filter((tank) => tank.alive);
    if (survivors.length > 1) return;

    // Tunggu sebentar: kalau tank terakhir ikut tumbang, hasilnya seri.
    state.tieWait += dt;
    if (survivors.length === 1 && state.tieWait < TIE_WINDOW) return;

    let winnerId: PlayerId | null = survivors[0]?.id ?? null;
    if (!winnerId) {
      const lastOut = Math.max(...state.tanks.map((tank) => tank.eliminatedAt ?? 0));
      const together = state.tanks.filter((tank) => (tank.eliminatedAt ?? 0) >= lastOut - TIE_WINDOW);
      if (together.length > 1) state.tied = together.map((tank) => tank.id);
      else winnerId = together[0]?.id ?? null;
    }

    state.roundEnding = true;
    state.finishTimer = state.tied ? 1.6 : 2.1;
    state.winnerId = winnerId;
    state.stats.survivalSeconds = state.elapsed;
    state.stats.eliminations = state.tanks.filter((tank) => !tank.alive).length;
    state.shake = Math.max(state.shake, 3);
    if (!state.tied) state.standings = this.computeStandings(winnerId);
  }

  /** Urutan: pemenang dulu, lalu yang bertahan paling lama. */
  private computeStandings(winnerId: PlayerId | null): PlayerStanding[] {
    const { elapsed } = this.state;
    const sorted = [...this.state.tanks].sort((a, b) => {
      if (a.id === winnerId) return -1;
      if (b.id === winnerId) return 1;
      const delta = (b.eliminatedAt ?? 0) - (a.eliminatedAt ?? 0);
      return delta !== 0 ? delta : a.id.localeCompare(b.id);
    });
    return sorted.map((tank, index) => ({
      id: tank.id,
      name: tank.name,
      shortName: tank.shortName,
      color: tank.color,
      outline: tank.outline,
      rank: index + 1,
      survivedSeconds: tank.eliminatedAt ?? elapsed,
      isWinner: tank.id === winnerId,
      cause: tank.cause,
    }));
  }

  /* ---------------------------- partikel -------------------------- */

  private spawnParticle(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: string,
    rotationSpeed: number,
    drag: number,
  ): void {
    const { particles } = this.state;
    if (particles.length > 420) particles.shift();
    const particle: Particle = {
      id: this.nextId++,
      kind,
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      size,
      color,
      rotation: rand(0, TAU),
      rotationSpeed,
      drag,
    };
    particles.push(particle);
  }

  private updateParticles(dt: number): void {
    const { state } = this;
    for (const p of state.particles) {
      p.life -= dt;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.rotationSpeed * dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
  }

  private spawnSparks(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i += 1) {
      const angle = rand(0, TAU);
      const v = rand(speed * 0.35, speed);
      this.spawnParticle('spark', x, y, Math.cos(angle) * v, Math.sin(angle) * v, rand(0.18, 0.42), rand(0.04, 0.09), color, 0, 5);
    }
  }

  private spawnMuzzleFlash(tank: Tank, dirX: number, dirY: number): void {
    const mx = tank.x + dirX * (tank.radius + 0.18);
    const my = tank.y + dirY * (tank.radius + 0.18);
    this.spawnParticle('flash', mx, my, 0, 0, 0.09, 0.34, '#FFF2B8', 0, 0);
    for (let i = 0; i < 4; i += 1) {
      const spread = rand(-0.5, 0.5);
      const v = rand(2, 5);
      this.spawnParticle('spark', mx, my, Math.cos(tank.heading + spread) * v, Math.sin(tank.heading + spread) * v, rand(0.12, 0.26), rand(0.04, 0.08), '#FFD27A', 0, 6);
    }
    for (let i = 0; i < 3; i += 1) {
      this.spawnParticle('smoke', mx, my, dirX * rand(0.3, 1.1) + rand(-0.3, 0.3), dirY * rand(0.3, 1.1) + rand(-0.3, 0.3), rand(0.35, 0.65), rand(0.12, 0.2), '#E7E0D4', 0, 2.4);
    }
  }

  private spawnDust(tank: Tank): void {
    const bx = tank.x - Math.cos(tank.heading) * tank.radius * 0.9;
    const by = tank.y - Math.sin(tank.heading) * tank.radius * 0.9;
    this.spawnParticle('dust', bx + rand(-0.12, 0.12), by + rand(-0.12, 0.12), rand(-0.3, 0.3), rand(-0.3, 0.3), rand(0.3, 0.5), rand(0.1, 0.17), '#D8C39A', 0, 2.6);
  }

  private spawnExplosion(x: number, y: number, color: string, scale: number): void {
    this.spawnParticle('flash', x, y, 0, 0, 0.22, 1.3 * scale, '#FFF2B8', 0, 0);
    this.spawnParticle('ring', x, y, 0, 0, 0.5, 1.8 * scale, '#FFB13D', 0, 0);
    for (let i = 0; i < 22; i += 1) {
      const angle = rand(0, TAU);
      const v = rand(0.8, 4.4);
      this.spawnParticle('fire', x, y, Math.cos(angle) * v, Math.sin(angle) * v, rand(0.35, 0.8), rand(0.14, 0.3) * scale, i % 3 === 0 ? '#FF7A2F' : '#FFD27A', 0, 3);
    }
    for (let i = 0; i < 14; i += 1) {
      const angle = rand(0, TAU);
      const v = rand(0.3, 1.6);
      this.spawnParticle('smoke', x, y, Math.cos(angle) * v, Math.sin(angle) * v - 0.2, rand(0.9, 1.7), rand(0.2, 0.36) * scale, '#2E2A2D', 0, 1.4);
    }
    for (let i = 0; i < 12; i += 1) {
      const angle = rand(0, TAU);
      const v = rand(2, 6);
      this.spawnParticle('debris', x, y, Math.cos(angle) * v, Math.sin(angle) * v, rand(0.5, 1.0), rand(0.06, 0.13), i % 2 === 0 ? color : '#3A3438', rand(-14, 14), 3.2);
    }
  }

  private spawnFallDust(tank: Tank): void {
    for (let i = 0; i < 12; i += 1) {
      const angle = rand(0, TAU);
      const v = rand(0.4, 1.6);
      this.spawnParticle('dust', tank.x, tank.y, Math.cos(angle) * v, Math.sin(angle) * v, rand(0.4, 0.8), rand(0.1, 0.2), '#C9B48C', 0, 2.8);
    }
  }

  private spawnCrumble(x: number, y: number): void {
    for (let i = 0; i < 5; i += 1) {
      this.spawnParticle('debris', x + rand(-0.4, 0.4), y + rand(-0.4, 0.4), rand(-0.8, 0.8), rand(-0.2, 1.2), rand(0.5, 0.9), rand(0.06, 0.12), '#B89A6B', rand(-8, 8), 2.2);
    }
    for (let i = 0; i < 3; i += 1) {
      this.spawnParticle('dust', x + rand(-0.4, 0.4), y + rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4), rand(0.5, 0.9), rand(0.15, 0.26), '#CDB88E', 0, 2);
    }
  }
}


