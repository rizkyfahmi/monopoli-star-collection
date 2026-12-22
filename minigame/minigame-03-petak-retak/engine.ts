import { paintSlot, type SlotColors } from '../slotColors';
import type {
  CrackLevel,
  GameEvent,
  GameState,
  MatchResult,
  MoveMap,
  Player,
  PlayerId,
  Tile,
  UiState,
  Vec2,
} from './types';
import {
  CONTACT_SLACK,
  COUNTDOWN_SECONDS,
  CRUMBLE_DELAY,
  DWELL_SECONDS,
  FINISH_DELAY,
  FOOT_RADIUS,
  GRID_COLS,
  GRID_ROWS,
  MIN_SUPPORT,
  PLAYER_BLUEPRINTS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  PLAY_UNTIL_ALL_FALL,
  TIE_WINDOW,
} from './config';
import type { PlayerBlueprint } from './config';
import { START_GO_SECONDS } from '../startSequence';

const TAU = Math.PI * 2;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Titik-titik merata dalam lingkaran, untuk mengukur badan di atas lantai. */
const BODY_SAMPLES: readonly Vec2[] = Array.from({ length: 120 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 120);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
});

export const tileIndex = (col: number, row: number): number => row * GRID_COLS + col;

/** Jarak titik ke sisi terdekat sebuah petak (0 bila titik di dalam petak). */
const distanceToTile = (x: number, y: number, col: number, row: number): number =>
  Math.hypot(x - clamp(x, col, col + 1), y - clamp(y, row, row + 1));

/** 2 pemain berhadapan diagonal (P2 di kanan bawah), selain itu urut per pojok. */
const lineup = (playerCount: number, colors?: SlotColors): PlayerBlueprint[] => {
  const count = clamp(playerCount, 2, 4);
  const list = PLAYER_BLUEPRINTS.slice(0, count);
  if (count === 2) list[1] = { ...list[1], spawn: PLAYER_BLUEPRINTS[3].spawn };
  return list.map((blueprint, index) => paintSlot(blueprint, colors, index));
};

const createState = (playerCount: number, colors?: SlotColors): GameState => ({
  phase: 'COUNTDOWN',
  countdown: COUNTDOWN_SECONDS,
  goFlash: 0,
  clockMs: 0,
  tiles: Array.from({ length: GRID_COLS * GRID_ROWS }, (_, i) => ({
    col: i % GRID_COLS,
    row: Math.floor(i / GRID_COLS),
    crack: 0,
    state: 'solid',
    timer: 0,
    hitAge: 99,
    seed: Math.random() * 1000,
  })),
  players: lineup(playerCount, colors).map(({ spawn, ...info }) => ({
    ...info,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    facing: Math.atan2(GRID_ROWS / 2 - spawn.y, GRID_COLS / 2 - spawn.x),
    walkPhase: 0,
    alive: true,
    survivedMs: null,
    fallAge: 0,
    contacts: new Map<number, number>(),
  })),
  particles: [],
  result: null,
  finishTimer: 0,
  shake: 0,
  tied: null,
  rematch: null,
  tieWait: 0,
});

/** Seluruh aturan permainan. Tidak menyentuh DOM, canvas, ataupun audio. */
export class ArenaEngine {
  state: GameState;

  private events: GameEvent[] = [];
  private lastCountdown = 0;
  private readonly playerCount: number;

  constructor(playerCount = 4, private readonly colors?: SlotColors) {
    this.playerCount = playerCount;
    this.state = createState(playerCount, colors);
  }

  restart(): void {
    this.state = createState(this.playerCount, this.colors);
    this.lastCountdown = 0;
  }

  /** Lantai baru, hanya untuk pemain yang seri. */
  private startRematch(tied: PlayerId[]): void {
    this.restart();
    this.state.rematch = tied;
    this.state.players = this.state.players.filter((player) => tied.includes(player.id));
  }

  update(deltaSeconds: number, moves: MoveMap): GameEvent[] {
    const dt = clamp(deltaSeconds, 0, 0.05);
    const { state } = this;
    this.events = [];

    if (state.phase === 'COUNTDOWN') {
      state.countdown = Math.max(0, state.countdown - dt);
      const shown = Math.ceil(state.countdown);
      if (shown > 0 && shown !== this.lastCountdown) {
        this.lastCountdown = shown;
        this.events.push({ type: 'countdown', value: shown });
      }
      if (state.countdown <= 0) this.startPlaying();
      return this.events;
    }

    state.goFlash = Math.max(0, state.goFlash - dt);
    state.shake *= Math.exp(-7 * dt);

    if (state.phase === 'PLAYING' && !state.result && !state.tied) {
      state.clockMs += dt * 1000;
      this.movePlayers(dt, moves);
      this.separatePlayers();
      for (const player of state.players) this.stepOnTiles(player, dt);
    }

    this.updateTiles(dt);
    this.updateEffects(dt);

    if (state.phase === 'PLAYING') {
      if (!state.result && !state.tied) {
        this.checkFalls();
        this.checkFinish(dt);
      } else {
        state.finishTimer -= dt;
        if (state.finishTimer <= 0 && state.tied) {
          this.startRematch(state.tied);
        } else if (state.finishTimer <= 0) {
          state.phase = 'FINISHED';
          this.events.push({ type: 'victory' });
        }
      }
    }
    return this.events;
  }

  getUiState(): UiState {
    const { state } = this;
    return {
      phase: state.phase,
      countdown: state.countdown,
      goFlash: state.goFlash,
      result: state.result,
      rematch: state.rematch ? state.players.map((p) => p.shortName) : null,
      players: state.players.map(({ id, name, color, outline, alive }) => ({
        id,
        name,
        color,
        outline,
        alive,
      })),
    };
  }

  private startPlaying(): void {
    this.state.phase = 'PLAYING';
    this.state.goFlash = START_GO_SECONDS;
    // Petak tempat start dianggap sudah dipijak: retak baru mulai setelah 1 detik.
    for (const player of this.state.players) {
      for (const index of this.tilesUnder(player, FOOT_RADIUS)) player.contacts.set(index, 0);
    }
    this.events.push({ type: 'go' });
  }

  private movePlayers(dt: number, moves: MoveMap): void {
    for (const player of this.state.players) {
      if (!player.alive) continue;
      const move = moves[player.id];
      const length = Math.hypot(move.x, move.y);
      const scale = length > 1 ? 1 / length : 1;
      const blend = 1 - Math.exp(-(length > 0.02 ? 9 : 11) * dt);
      player.vx += (move.x * scale * PLAYER_SPEED - player.vx) * blend;
      player.vy += (move.y * scale * PLAYER_SPEED - player.vy) * blend;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      // Tidak ada pembatas di tepi arena: berjalan terus berarti jatuh ke jurang.

      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 0.12) {
        let delta = (Math.atan2(player.vy, player.vx) - player.facing) % TAU;
        if (delta > Math.PI) delta -= TAU;
        if (delta < -Math.PI) delta += TAU;
        player.facing += delta * (1 - Math.exp(-12 * dt));
        player.walkPhase += speed * dt * 5.6;
      }
    }
  }

  private separatePlayers(): void {
    const alive = this.state.players.filter((p) => p.alive);
    for (let i = 0; i < alive.length; i += 1) {
      for (let j = i + 1; j < alive.length; j += 1) {
        const a = alive[i];
        const b = alive[j];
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
      }
    }
  }

  /** Indeks semua petak yang tersentuh lingkaran di posisi pemain (maksimal 4). */
  private tilesUnder(player: Player, radius: number): number[] {
    const found: number[] = [];
    const fromCol = Math.max(0, Math.floor(player.x - radius));
    const toCol = Math.min(GRID_COLS - 1, Math.floor(player.x + radius));
    const fromRow = Math.max(0, Math.floor(player.y - radius));
    const toRow = Math.min(GRID_ROWS - 1, Math.floor(player.y + radius));
    for (let row = fromRow; row <= toRow; row += 1) {
      for (let col = fromCol; col <= toCol; col += 1) {
        if (distanceToTile(player.x, player.y, col, row) < radius) {
          found.push(tileIndex(col, row));
        }
      }
    }
    return found;
  }

  private stepOnTiles(player: Player, dt: number): void {
    if (!player.alive) return;

    for (const [index, dwell] of player.contacts) {
      const tile = this.state.tiles[index];
      if (distanceToTile(player.x, player.y, tile.col, tile.row) > FOOT_RADIUS + CONTACT_SLACK) {
        player.contacts.delete(index);
      } else if (dwell + dt >= DWELL_SECONDS) {
        player.contacts.set(index, dwell + dt - DWELL_SECONDS);
        this.crackTile(tile);
      } else {
        player.contacts.set(index, dwell + dt);
      }
    }

    for (const index of this.tilesUnder(player, FOOT_RADIUS)) {
      if (player.contacts.has(index)) continue;
      player.contacts.set(index, 0);
      this.crackTile(this.state.tiles[index]);
    }
  }

  /** Normal -> agak -> setengah -> retak banget -> runtuh. */
  private crackTile(tile: Tile): void {
    if (tile.state !== 'solid') return;
    tile.hitAge = 0;
    if (tile.crack < 3) {
      tile.crack = (tile.crack + 1) as CrackLevel;
      this.spawnDebris(tile, 3);
      this.events.push({ type: 'crack', level: tile.crack });
    } else {
      tile.state = 'crumbling';
      tile.timer = CRUMBLE_DELAY;
    }
  }

  private updateTiles(dt: number): void {
    for (const tile of this.state.tiles) {
      tile.hitAge += dt;
      if (tile.state === 'crumbling') {
        tile.timer -= dt;
        if (tile.timer <= 0) {
          tile.state = 'hole';
          tile.timer = 0;
          this.state.shake = Math.max(this.state.shake, 3);
          this.spawnDebris(tile, 8);
          this.events.push({ type: 'collapse' });
        }
      } else if (tile.state === 'hole') {
        tile.timer += dt;
      }
    }
  }

  private checkFalls(): void {
    for (const player of this.state.players) {
      if (!player.alive || this.supportOf(player) >= MIN_SUPPORT) continue;
      player.alive = false;
      player.survivedMs = this.state.clockMs;
      player.fallAge = 0;
      player.vx = 0;
      player.vy = 0;
      player.contacts.clear();
      this.state.shake = Math.max(this.state.shake, 4);
      this.events.push({ type: 'fall' });
    }
  }

  private supportOf(player: Player): number {
    let supported = 0;
    for (const sample of BODY_SAMPLES) {
      const col = Math.floor(player.x + sample.x * PLAYER_RADIUS);
      const row = Math.floor(player.y + sample.y * PLAYER_RADIUS);
      // Di luar arena tidak ada lantai sama sekali.
      if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) continue;
      if (this.state.tiles[tileIndex(col, row)].state !== 'hole') supported += 1;
    }
    return supported / BODY_SAMPLES.length;
  }

  private checkFinish(dt: number): void {
    const { state } = this;
    const alive = state.players.filter((p) => p.alive);
    if (alive.length > (PLAY_UNTIL_ALL_FALL ? 0 : 1)) return;

    // Tunggu sebentar: kalau pemain terakhir ikut jatuh, hasilnya seri.
    state.tieWait += dt;
    if (alive.length === 1 && state.tieWait < TIE_WINDOW) return;

    let winner = alive[0];
    if (!winner) {
      const lastFall = Math.max(...state.players.map((p) => p.survivedMs ?? 0));
      const together = state.players.filter(
        (p) => (p.survivedMs ?? 0) >= lastFall - TIE_WINDOW * 1000,
      );
      if (together.length > 1) state.tied = together.map((p) => p.id);
      else winner = together[0];
    }
    if (winner) state.result = this.buildResult(winner.id);
    state.finishTimer = FINISH_DELAY;
  }

  private buildResult(winnerId: PlayerId): MatchResult {
    const standings = this.state.players
      .map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        outline: p.outline,
        survivedMs: p.survivedMs ?? this.state.clockMs,
        alive: p.alive,
      }))
      .sort(
        (a, b) =>
          Number(b.id === winnerId) - Number(a.id === winnerId) || b.survivedMs - a.survivedMs,
      );
    return { winnerId, standings };
  }

  private spawnDebris(tile: Tile, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 0.3 + Math.random() * 1.1;
      this.state.particles.push({
        x: tile.col + 0.2 + Math.random() * 0.6,
        y: tile.row + 0.2 + Math.random() * 0.6,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.5,
        maxLife: 0.5,
        size: 0.025 + Math.random() * 0.035,
        color: Math.random() < 0.5 ? '#c99162' : '#7a4a2a',
      });
    }
  }

  private updateEffects(dt: number): void {
    const { state } = this;
    for (const player of state.players) if (!player.alive) player.fallAge += dt;
    for (const particle of state.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.exp(-3 * dt);
      particle.vy *= Math.exp(-3 * dt);
    }
    state.particles = state.particles.filter((p) => p.life > 0);
  }
}


