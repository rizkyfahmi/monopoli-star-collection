import {
  ARENA_H,
  ARENA_W,
  BOMB_ARM_SECONDS,
  BOMB_BURST,
  BOMB_FLASH_SECONDS,
  BOMB_INTERVAL,
  BOMB_KNOCKBACK,
  BOMB_LIFE,
  BOMB_MAX_ON_BOARD,
  BOMB_PENALTY,
  BOMB_PLAYER_CLEARANCE,
  COIN_PLAYER_CLEARANCE,
  BOMB_RADIUS,
  BOMB_RESPAWN,
  COIN_ARM_SECONDS,
  COIN_BURST,
  COIN_INTERVAL,
  COIN_LIFE,
  COIN_MAX_ON_BOARD,
  COIN_MIN_ON_BOARD,
  COIN_RADIUS,
  COIN_RESPAWN,
  COIN_VALUE,
  COUNTDOWN_SECONDS,
  FINISH_DELAY,
  GOLD_CHANCE,
  GOLD_LIFE,
  GOLD_MAX_ON_BOARD,
  GOLD_RADIUS,
  GOLD_VALUE,
  INITIAL_BOMBS,
  INITIAL_COINS,
  ITEM_GAP,
  MAX_OVERTIMES,
  OVERTIME_BANNER_SECONDS,
  OVERTIME_SECONDS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  ROUND_SECONDS,
  SPAWN_MARGIN,
  TICK_FROM_SECONDS,
} from './config';
import type {
  GameEvent,
  GameState,
  Item,
  ItemKind,
  MatchResult,
  Player,
  PlayerId,
  PlayerLook,
  PlayerMoveMap,
  Standing,
  UiState,
  Vec2,
} from './types';
import { START_GO_SECONDS } from '../startSequence';
import { paintSlot, type SlotColors } from '../slotColors';

const TAU = Math.PI * 2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Angka acak di dalam rentang [min, maks]. */
const between = (range: readonly [number, number]): number =>
  range[0] + Math.random() * (range[1] - range[0]);

/** Bilangan bulat acak di dalam rentang [min, maks] (keduanya ikut). */
const integerBetween = (range: readonly [number, number]): number =>
  Math.floor(range[0] + Math.random() * (range[1] - range[0] + 1));

export const PLAYER_IDS: readonly PlayerId[] = ['player-1', 'player-2', 'player-3', 'player-4'];

export const createDefaultMoves = (): PlayerMoveMap => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});

interface PlayerBlueprint extends PlayerLook {
  id: PlayerId;
  name: string;
  shortName: string;
  outline: string;
  spawn: Vec2;
}

const SPAWN_INSET = 1.1;

/** Warna dan desain karakter sama dengan minigame 1 & 2; posisi awal searah letak analognya. */
const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = [
  { id: 'player-1', name: 'Player 1', shortName: 'P1', color: '#FACC15', deepColor: '#A16207', outline: '#FEF9C3', spawn: { x: SPAWN_INSET, y: SPAWN_INSET } },
  { id: 'player-2', name: 'Player 2', shortName: 'P2', color: '#3B82F6', deepColor: '#1D4ED8', outline: '#DBEAFE', spawn: { x: ARENA_W - SPAWN_INSET, y: SPAWN_INSET } },
  { id: 'player-3', name: 'Player 3', shortName: 'P3', color: '#EF4444', deepColor: '#B91C1C', outline: '#FEE2E2', spawn: { x: SPAWN_INSET, y: ARENA_H - SPAWN_INSET } },
  { id: 'player-4', name: 'Player 4', shortName: 'P4', color: '#22C55E', deepColor: '#15803D', outline: '#DCFCE7', spawn: { x: ARENA_W - SPAWN_INSET, y: ARENA_H - SPAWN_INSET } },
];

/** 2 pemain berhadapan diagonal (P2 di kanan bawah); selebihnya urut per pojok. */
const lineup = (playerCount: number, colors?: SlotColors): PlayerBlueprint[] => {
  const count = clamp(Math.round(playerCount), 2, 4);
  const list = PLAYER_BLUEPRINTS.slice(0, count).map((blueprint, index) => paintSlot(blueprint, colors, index));
  if (count === 2) list[1] = { ...list[1], spawn: PLAYER_BLUEPRINTS[3].spawn };
  return list;
};

const createPlayers = (playerCount: number, colors?: SlotColors): Player[] =>
  lineup(playerCount, colors).map(({ spawn, ...info }) => ({
    ...info,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    facing: Math.atan2(ARENA_H / 2 - spawn.y, ARENA_W / 2 - spawn.x),
    walkPhase: 0,
    score: 0,
    spawnX: spawn.x,
    spawnY: spawn.y,
    hitFlash: 0,
    bumpAge: 99,
  }));

const createState = (playerCount: number, colors?: SlotColors): GameState => ({
  phase: 'COUNTDOWN',
  countdown: COUNTDOWN_SECONDS,
  goFlash: 0,
  clock: 0,
  timeLeft: ROUND_SECONDS,
  overtimes: 0,
  banner: null,
  players: createPlayers(playerCount, colors),
  items: [],
  particles: [],
  popups: [],
  result: null,
  finishTimer: 0,
  shake: 0,
});

/** Seluruh aturan permainan. Tidak menyentuh DOM, canvas, ataupun audio. */
export class CoinCollectorEngine {
  state: GameState;

  private events: GameEvent[] = [];
  private readonly playerCount: number;
  private nextItemId = 1;
  private lastCountdown = 0;
  private lastTickSecond = -1;
  private coinTimer = 0;
  private bombTimer = 0;

  constructor(playerCount = 4, private readonly colors?: SlotColors) {
    this.playerCount = clamp(Math.round(playerCount), 2, 4);
    this.state = createState(this.playerCount, colors);
  }

  restart(): void {
    this.state = createState(this.playerCount, this.colors);
    this.events = [];
    this.nextItemId = 1;
    this.lastCountdown = 0;
    this.lastTickSecond = -1;
    this.coinTimer = 0;
    this.bombTimer = 0;
  }

  update(deltaSeconds: number, moves: PlayerMoveMap): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    const { state } = this;
    this.events = [];

    state.clock += dt;
    state.goFlash = Math.max(0, state.goFlash - dt);
    state.shake *= Math.exp(-7 * dt);

    if (state.phase === 'FINISHED') {
      this.updateEffects(dt);
      return this.events;
    }

    // Hitung mundur: semua karakter diam. Analog baru berfungsi setelah permainan dimulai.
    if (state.phase === 'COUNTDOWN') {
      this.holdPlayers();
    } else {
      this.movePlayers(dt, moves);
      this.separatePlayers();
    }

    if (state.phase === 'COUNTDOWN') {
      state.countdown = Math.max(0, state.countdown - dt);
      const shown = Math.ceil(state.countdown);
      if (shown > 0 && shown !== this.lastCountdown) {
        this.lastCountdown = shown;
        this.events.push({ type: 'countdown', value: shown });
      }
      if (state.countdown <= 0) this.startPlaying();
    } else if (!state.result) {
      this.updatePlaying(dt);
    } else {
      state.finishTimer -= dt;
      if (state.finishTimer <= 0) {
        state.phase = 'FINISHED';
        this.events.push({ type: 'victory' });
      }
    }

    this.updateEffects(dt);
    return this.events;
  }

  getUiState(): UiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      timeLeft: state.timeLeft,
      overtimes: state.overtimes,
      timeUp: state.result !== null && state.phase !== 'FINISHED',
      banner: state.banner ? state.banner.names : null,
      players: state.players.map(({ id, name, shortName, color, outline, score }) => ({
        id,
        name,
        shortName,
        color,
        outline,
        score,
      })),
      result: state.phase === 'FINISHED' ? state.result : null,
    };
  }

  /* ------------------------------------------------------------ Alur ronde */

  private startPlaying(): void {
    const { state } = this;
    state.phase = 'PLAYING';
    state.goFlash = START_GO_SECONDS;
    this.events.push({ type: 'go' });

    this.coinTimer = between(COIN_INTERVAL);
    this.bombTimer = between(BOMB_INTERVAL);
    const coins = integerBetween(INITIAL_COINS);
    for (let i = 0; i < coins; i += 1) this.spawnItem(this.pickCoinKind());
    for (let i = 0; i < INITIAL_BOMBS; i += 1) this.spawnItem('bomb');
    if (state.items.length > 0) this.events.push({ type: 'spawn', kind: 'coin', count: state.items.length });
  }

  private updatePlaying(dt: number): void {
    const { state } = this;
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    if (state.banner) {
      state.banner.timer -= dt;
      if (state.banner.timer <= 0) state.banner = null;
    }

    this.updateSpawner(dt);
    this.updateItems(dt);
    this.collectItems();

    const second = Math.ceil(state.timeLeft);
    if (second !== this.lastTickSecond) {
      this.lastTickSecond = second;
      if (second > 0 && second <= TICK_FROM_SECONDS) {
        this.events.push({ type: 'tick', secondsLeft: second });
      }
    }

    if (state.timeLeft <= 0) this.endRoundOrOvertime();
  }

  private endRoundOrOvertime(): void {
    const { state } = this;
    const top = Math.max(...state.players.map((player) => player.score));
    const leaders = state.players.filter((player) => player.score === top);

    // Skor teratas seri: perpanjang ronde.
    if (leaders.length > 1 && state.overtimes < MAX_OVERTIMES) {
      state.overtimes += 1;
      state.timeLeft = OVERTIME_SECONDS;
      state.banner = {
        names: leaders.map((player) => player.shortName),
        timer: OVERTIME_BANNER_SECONDS,
      };
      this.lastTickSecond = -1;
      this.events.push({ type: 'overtime' });
      return;
    }

    state.result = this.buildResult(leaders.map((player) => player.id));
    state.finishTimer = FINISH_DELAY;
    state.banner = null;
    state.shake = Math.max(state.shake, 4);
    // Sisa objek di papan lenyap bersamaan saat waktu habis.
    for (const item of state.items) this.puff(item);
    state.items = [];
    this.events.push({ type: 'time-up' });
  }

  private buildResult(winnerIds: PlayerId[]): MatchResult {
    const sorted = [...this.state.players].sort((a, b) => b.score - a.score);
    let rank = 0;
    let lastScore = Number.NaN;
    const standings: Standing[] = sorted.map((player, index) => {
      if (player.score !== lastScore) {
        rank = index + 1;
        lastScore = player.score;
      }
      return {
        id: player.id,
        name: player.name,
        shortName: player.shortName,
        color: player.color,
        outline: player.outline,
        score: player.score,
        rank,
        isWinner: winnerIds.includes(player.id),
      };
    });
    return { winnerIds, standings };
  }

  /* ------------------------------------------------------------ Pemain */

  /** Mengunci semua karakter di tempat (dipakai selama hitung mundur). */
  private holdPlayers(): void {
    for (const player of this.state.players) {
      player.vx = 0;
      player.vy = 0;
    }
  }

  private movePlayers(dt: number, moves: PlayerMoveMap): void {
    for (const player of this.state.players) {
      const move = moves[player.id] ?? { x: 0, y: 0 };
      const length = Math.hypot(move.x, move.y);
      const scale = length > 1 ? 1 / length : 1;
      const blend = 1 - Math.exp(-(length > 0.02 ? 9 : 11) * dt);
      player.vx += (move.x * scale * PLAYER_SPEED - player.vx) * blend;
      player.vy += (move.y * scale * PLAYER_SPEED - player.vy) * blend;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      this.keepInside(player);

      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 0.12) {
        let delta = (Math.atan2(player.vy, player.vx) - player.facing) % TAU;
        if (delta > Math.PI) delta -= TAU;
        if (delta < -Math.PI) delta += TAU;
        player.facing += delta * (1 - Math.exp(-12 * dt));
        player.walkPhase += speed * dt * 5.6;
      }
      player.hitFlash = Math.max(0, player.hitFlash - dt);
      player.bumpAge += dt;
    }
  }

  /** Arena berdinding jelas: karakter tidak bisa keluar. */
  private keepInside(player: Player): void {
    const minX = PLAYER_RADIUS;
    const maxX = ARENA_W - PLAYER_RADIUS;
    const minY = PLAYER_RADIUS;
    const maxY = ARENA_H - PLAYER_RADIUS;
    if (player.x < minX) {
      player.x = minX;
      player.vx = Math.max(0, player.vx);
    } else if (player.x > maxX) {
      player.x = maxX;
      player.vx = Math.min(0, player.vx);
    }
    if (player.y < minY) {
      player.y = minY;
      player.vy = Math.max(0, player.vy);
    } else if (player.y > maxY) {
      player.y = maxY;
      player.vy = Math.min(0, player.vy);
    }
  }

  private separatePlayers(): void {
    const { players } = this.state;
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i];
        const b = players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy);
        const overlap = PLAYER_RADIUS * 1.8 - distance;
        if (overlap <= 0 || distance < 0.0001) continue;
        const push = overlap / 2 / distance;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
        this.keepInside(a);
        this.keepInside(b);
      }
    }
  }

  /* ------------------------------------------------------------ Spawn */

  private countOf(...kinds: ItemKind[]): number {
    return this.state.items.filter((item) => kinds.includes(item.kind)).length;
  }

  private pickCoinKind(): ItemKind {
    return this.countOf('gold') < GOLD_MAX_ON_BOARD && Math.random() < GOLD_CHANCE ? 'gold' : 'coin';
  }

  private updateSpawner(dt: number): void {
    this.coinTimer -= dt;
    this.bombTimer -= dt;

    // Papan tidak boleh sepi: kalau koin menipis, spawn berikutnya dipercepat.
    if (this.countOf('coin', 'gold') < COIN_MIN_ON_BOARD) {
      this.coinTimer = Math.min(this.coinTimer, between(COIN_RESPAWN));
    }
    if (this.countOf('bomb') === 0) {
      this.bombTimer = Math.min(this.bombTimer, between(BOMB_RESPAWN));
    }

    if (this.coinTimer <= 0) {
      this.spawnBurst('coin');
      this.coinTimer = between(COIN_INTERVAL);
    }
    if (this.bombTimer <= 0) {
      this.spawnBurst('bomb');
      this.bombTimer = between(BOMB_INTERVAL);
    }
  }

  /** Satu gelombang spawn dengan jumlah acak. */
  private spawnBurst(group: 'coin' | 'bomb'): void {
    const isBomb = group === 'bomb';
    const room = isBomb
      ? BOMB_MAX_ON_BOARD - this.countOf('bomb')
      : COIN_MAX_ON_BOARD - this.countOf('coin', 'gold');
    const count = Math.min(integerBetween(isBomb ? BOMB_BURST : COIN_BURST), room);
    let spawned = 0;
    let firstKind: ItemKind = group;
    for (let i = 0; i < count; i += 1) {
      const kind: ItemKind = isBomb ? 'bomb' : this.pickCoinKind();
      if (!this.spawnItem(kind)) continue;
      if (spawned === 0) firstKind = kind;
      spawned += 1;
    }
    if (spawned > 0) this.events.push({ type: 'spawn', kind: firstKind, count: spawned });
  }

  private spawnItem(kind: ItemKind): Item | null {
    const spot = this.findSpot(kind);
    if (!spot) return null;
    const life =
      kind === 'bomb' ? between(BOMB_LIFE) : kind === 'gold' ? between(GOLD_LIFE) : between(COIN_LIFE);
    const item: Item = {
      id: this.nextItemId,
      kind,
      x: spot.x,
      y: spot.y,
      radius: kind === 'bomb' ? BOMB_RADIUS : kind === 'gold' ? GOLD_RADIUS : COIN_RADIUS,
      age: 0,
      life,
      maxLife: life,
      arm: kind === 'bomb' ? BOMB_ARM_SECONDS : COIN_ARM_SECONDS,
      seed: Math.random() * 100,
    };
    this.nextItemId += 1;
    this.state.items.push(item);
    this.ring(item.x, item.y, kind === 'bomb' ? '#ff5a4a' : kind === 'gold' ? '#f0abfc' : '#ffd36e', 0.5, 0.4);
    return item;
  }

  private findSpot(kind: ItemKind): Vec2 | null {
    const { items, players } = this.state;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const x = SPAWN_MARGIN + Math.random() * (ARENA_W - SPAWN_MARGIN * 2);
      const y = SPAWN_MARGIN + Math.random() * (ARENA_H - SPAWN_MARGIN * 2);
      if (items.some((item) => Math.hypot(item.x - x, item.y - y) < ITEM_GAP)) continue;
      const clearance = kind === 'bomb' ? BOMB_PLAYER_CLEARANCE : COIN_PLAYER_CLEARANCE;
      if (players.some((p) => Math.hypot(p.x - x, p.y - y) < clearance)) continue;
      return { x, y };
    }
    return null;
  }

  /** Setelah ada yang diambil atau hilang, jenis yang sama muncul lagi tak lama kemudian. */
  private scheduleRespawn(kind: ItemKind): void {
    if (kind === 'bomb') this.bombTimer = Math.min(this.bombTimer, between(BOMB_RESPAWN));
    else this.coinTimer = Math.min(this.coinTimer, between(COIN_RESPAWN));
  }

  private updateItems(dt: number): void {
    const { state } = this;
    const alive: Item[] = [];
    for (const item of state.items) {
      item.age += dt;
      item.life -= dt;
      if (item.life > 0) {
        alive.push(item);
        continue;
      }
      this.puff(item);
      this.events.push({ type: 'despawn', kind: item.kind });
      this.scheduleRespawn(item.kind);
    }
    state.items = alive;
  }

  /* ------------------------------------------------------------ Pengambilan */

  private collectItems(): void {
    const { state } = this;
    const remaining: Item[] = [];
    for (const item of state.items) {
      if (item.age < item.arm) {
        remaining.push(item);
        continue;
      }
      let taker: Player | null = null;
      let best = Number.POSITIVE_INFINITY;
      for (const player of state.players) {
        const distance = Math.hypot(player.x - item.x, player.y - item.y);
        if (distance < PLAYER_RADIUS + item.radius * 0.9 && distance < best) {
          taker = player;
          best = distance;
        }
      }
      if (!taker) {
        remaining.push(item);
        continue;
      }
      if (item.kind === 'bomb') this.detonate(taker, item);
      else this.collect(taker, item);
      this.scheduleRespawn(item.kind);
    }
    state.items = remaining;
  }

  private collect(player: Player, item: Item): void {
    const isGold = item.kind === 'gold';
    const value = isGold ? GOLD_VALUE : COIN_VALUE;
    player.score += value;
    player.bumpAge = 0;
    const color = isGold ? '#f0abfc' : '#ffd36e';
    this.burst(item.x, item.y, color, isGold ? 22 : 10, isGold ? 3.2 : 2.2);
    this.ring(item.x, item.y, isGold ? '#fdf4ff' : '#fff3c4', isGold ? 1.1 : 0.7, 0.45);
    this.popup(item.x, item.y - 0.25, `+${value}`, isGold ? '#f5d0fe' : '#fde68a', isGold);
    if (isGold) this.state.shake = Math.max(this.state.shake, 2);
    this.events.push({ type: 'collect', kind: isGold ? 'gold' : 'coin', playerId: player.id });
  }

  private detonate(player: Player, item: Item): void {
    const lost = Math.min(player.score, BOMB_PENALTY);
    player.score -= lost;
    player.bumpAge = 0;
    player.hitFlash = BOMB_FLASH_SECONDS;

    const dx = player.x - item.x;
    const dy = player.y - item.y;
    const distance = Math.hypot(dx, dy);
    const angle = distance > 0.001 ? Math.atan2(dy, dx) : Math.random() * TAU;
    player.vx += Math.cos(angle) * BOMB_KNOCKBACK;
    player.vy += Math.sin(angle) * BOMB_KNOCKBACK;

    for (const color of ['#ff7a2f', '#ffd27a', '#f2541b', '#3a3040']) {
      this.burst(item.x, item.y, color, 9, 4.2, 0.7, 0.07);
    }
    this.ring(item.x, item.y, '#ffb13d', 1.8, 0.5);
    this.ring(item.x, item.y, '#ff5a4a', 1.2, 0.35);
    this.popup(player.x, player.y - 0.45, lost > 0 ? `-${lost}` : '0', '#fb7185', true);
    this.state.shake = Math.max(this.state.shake, 9);
    this.events.push({ type: 'bomb', playerId: player.id, lost });
  }

  /* ------------------------------------------------------------ Efek visual */

  private puff(item: Item): void {
    const color = item.kind === 'bomb' ? '#9a8fb0' : item.kind === 'gold' ? '#f0abfc' : '#ffd36e';
    this.burst(item.x, item.y, color, 7, 1.1, 0.5, 0.045);
  }

  private burst(x: number, y: number, color: string, count: number, speed: number, life = 0.6, size = 0.05): void {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * TAU;
      const velocity = speed * (0.35 + Math.random() * 0.65);
      this.state.particles.push({
        kind: 'dot',
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: life * (0.7 + Math.random() * 0.5),
        maxLife: life,
        size: size * (0.7 + Math.random() * 0.8),
        color,
      });
    }
  }

  private ring(x: number, y: number, color: string, size: number, life: number): void {
    this.state.particles.push({ kind: 'ring', x, y, vx: 0, vy: 0, life, maxLife: life, size, color });
  }

  private popup(x: number, y: number, text: string, color: string, big: boolean): void {
    this.state.popups.push({ x, y, text, color, age: 0, life: big ? 1.1 : 0.8, big });
  }

  private updateEffects(dt: number): void {
    const { state } = this;
    for (const particle of state.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.exp(-3.2 * dt);
      particle.vy *= Math.exp(-3.2 * dt);
    }
    state.particles = state.particles.filter((particle) => particle.life > 0);
    for (const popup of state.popups) popup.age += dt;
    state.popups = state.popups.filter((popup) => popup.age < popup.life);
  }
}



