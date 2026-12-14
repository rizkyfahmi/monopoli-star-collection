import type {
  FruitKind,
  GameConfig,
  GameEvent,
  GameInput,
  GameState,
  GridTile,
  MatchEndReason,
  MemoryArenaUiState,
  PadStatus,
  Player,
  PlayerId,
  PlayerStanding,
  TargetItem,
  Vec2,
} from './types';

export const GRID_SIZE = 4;
export const TILE_COUNT = GRID_SIZE * GRID_SIZE;

const TAU = Math.PI * 2;
const MAX_PARTICLES = 620;
const PLAYER_RADIUS = 0.3;
const FALL_ANIMATION_SECONDS = 0.9;
/** Every non-target floor drops at this same moment of the reveal phase. */
const COLLAPSE_DELAY_SECONDS = 0.55;

/** Fruits used across the board and the safe-fruit announcement board. */
export const FRUIT_POOL: readonly FruitKind[] = [
  'watermelon',
  'orange',
  'banana',
  'kiwi',
  'grape',
  'mango',
  'strawberry',
  'pineapple',
  'apple',
  'cherry',
];

export const DEFAULT_CONFIG: GameConfig = {
  gridSize: GRID_SIZE,
  playerSpeed: 1.45,
  countdownSeconds: 3,
  roundIntroSeconds: 1.6,
  memorizeSeconds: 15,
  announceSeconds: 1,
  chooseSeconds: 3,
  tileRevealSeconds: 2.1,
  maxOpenTiles: 6,
  fruitStartCount: 3,
  fruitMaxCount: FRUIT_POOL.length,
};

export interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  spawnX: number;
  spawnY: number;
}

export const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = [
  {
    id: 'player-1',
    name: 'Player 1',
    shortName: 'P1',
    color: '#EF4444',
    deepColor: '#A61B1B',
    outline: '#FFE1DC',
    spawnX: 0.5,
    spawnY: 0.5,
  },
  {
    id: 'player-2',
    name: 'Player 2',
    shortName: 'P2',
    color: '#EAB308',
    deepColor: '#9A6A00',
    outline: '#FFF4C4',
    spawnX: GRID_SIZE - 0.5,
    spawnY: 0.5,
  },
  {
    id: 'player-3',
    name: 'Player 3',
    shortName: 'P3',
    color: '#3B82F6',
    deepColor: '#1D4ED8',
    outline: '#DBEAFE',
    spawnX: 0.5,
    spawnY: GRID_SIZE - 0.5,
  },
  {
    id: 'player-4',
    name: 'Player 4',
    shortName: 'P4',
    color: '#22C55E',
    deepColor: '#15803D',
    outline: '#DCFCE7',
    spawnX: GRID_SIZE - 0.5,
    spawnY: GRID_SIZE - 0.5,
  },
];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const randomRange = (min: number, max: number): number =>
  min + Math.random() * (max - min);

const angleLerp = (from: number, to: number, amount: number): number => {
  let delta = ((to - from + Math.PI) % TAU) - Math.PI;
  if (delta < -Math.PI) delta += TAU;
  return from + delta * amount;
};

const shuffleInPlace = <T>(items: T[]): T[] => {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const current = items[i];
    const swap = items[j];
    if (current === undefined || swap === undefined) continue;
    items[i] = swap;
    items[j] = current;
  }
  return items;
};

const nowMs = (): number =>
  typeof performance !== 'undefined' ? performance.now() : Date.now();

const createEmptyMoves = (): Record<PlayerId, Vec2> => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});

export class MemoryArenaEngine {
  readonly config: GameConfig;

  state: GameState;

  private pendingEvents: GameEvent[] = [];

  private nextParticleId = 1;

  private fruitOrder: FruitKind[] = [];

  private revealQueue: number[] = [];

  private lastTickSecond = 0;

  private countdownLastNumber = 0;

  private bumpCooldown = 0;

  /** Susunan pemain sesuai jumlah yang dipilih (2 pemain: berseberangan). */
  private readonly lineup: readonly PlayerBlueprint[];

  constructor(playerCount = 4) {
    const count = Math.min(PLAYER_BLUEPRINTS.length, Math.max(2, playerCount));
    this.lineup = PLAYER_BLUEPRINTS.slice(0, count).map((blueprint, index) =>
      count === 2 && index === 1
        ? { ...blueprint, spawnX: GRID_SIZE - 0.5, spawnY: GRID_SIZE - 0.5 }
        : blueprint,
    );
    this.config = { ...DEFAULT_CONFIG };
    this.state = this.createInitialState();
    this.startMatch();
  }

  restart(): void {
    this.startMatch();
  }

  getUiState(): MemoryArenaUiState {
    const alive = this.state.players.filter((player) => player.alive);
    const winnerId = this.state.result?.winnerId ?? null;
    return {
      phase: this.state.phase,
      round: this.state.round,
      phaseTimeLeft: this.state.phaseTimeLeft,
      countdown: this.state.countdown,
      targets: this.state.targets.map((target) => ({ ...target })),
      players: this.state.players.map((player) => ({
        id: player.id,
        name: player.name,
        shortName: player.shortName,
        color: player.color,
        deepColor: player.deepColor,
        outline: player.outline,
        alive: player.alive,
        status: this.getPadStatus(player, winnerId),
      })),
      aliveCount: alive.length,
      winnerId,
      endReason: this.state.endReason,
      result: this.state.result
        ? {
            ...this.state.result,
            standings: this.state.result.standings.map((row) => ({ ...row })),
          }
        : null,
      stats: { ...this.state.stats },
      config: { ...this.config },
    };
  }

  update(delta: number, input: GameInput): GameEvent[] {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    const dt = clamp(delta, 0, 0.05);

    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);

    if (this.state.phase === 'FINISHED') {
      this.updateParticles(dt);
      return events;
    }

    this.state.elapsed += dt;

    switch (this.state.phase) {
      case 'COUNTDOWN': {
        this.state.countdown = Math.max(0, this.state.countdown - dt);
        this.state.phaseTimeLeft = this.state.countdown;
        const number = Math.ceil(this.state.countdown);
        if (number !== this.countdownLastNumber && number >= 1) {
          this.countdownLastNumber = number;
          events.push({ type: 'countdown', value: number });
        }
        this.updateParticles(dt);
        if (this.state.countdown <= 0) {
          this.beginRoundIntro(events);
        }
        break;
      }
      case 'ROUND_INTRO': {
        this.state.phaseTimeLeft = Math.max(0, this.state.phaseTimeLeft - dt);
        this.updateParticles(dt);
        if (this.state.phaseTimeLeft <= 0) {
          this.beginMemorize(events);
        }
        break;
      }
      case 'MEMORIZE': {
        this.updateMemorize(dt, events);
        this.updatePlayers(dt, input);
        this.resolveCollisions(events);
        this.state.phaseTimeLeft = Math.max(0, this.state.phaseTimeLeft - dt);
        this.emitTick(events, 5);
        this.updateParticles(dt);
        if (this.state.phaseTimeLeft <= 0) {
          this.beginAnnounce(events);
        }
        break;
      }
      case 'ANNOUNCE': {
        // Players keep moving while the TVs reveal the safe fruit.
        this.updatePlayers(dt, input);
        this.resolveCollisions(events);
        this.state.phaseTimeLeft = Math.max(0, this.state.phaseTimeLeft - dt);
        this.updateParticles(dt);
        if (this.state.phaseTimeLeft <= 0) {
          this.beginChoose(events);
        }
        break;
      }
      case 'CHOOSE': {
        this.state.phaseTimeLeft = Math.max(0, this.state.phaseTimeLeft - dt);
        this.emitTick(events, 3);
        this.updatePlayers(dt, input);
        this.resolveCollisions(events);
        this.updateParticles(dt);
        if (this.state.phaseTimeLeft <= 0) {
          this.beginReveal(events);
        }
        break;
      }
      case 'REVEAL': {
        this.updateReveal(dt, events);
        this.updateParticles(dt);
        break;
      }
      default:
        break;
    }

    return events;
  }

  private createInitialState(): GameState {
    return {
      phase: 'COUNTDOWN',
      config: this.config,
      gridSize: this.config.gridSize,
      tiles: [],
      targets: [],
      players: this.createPlayers(),
      particles: [],
      round: 1,
      phaseTimeLeft: this.config.countdownSeconds,
      countdown: this.config.countdownSeconds,
      elapsed: 0,
      revealElapsed: 0,
      revealDuration: 0,
      roundStartedAtMs: 0,
      winnerId: null,
      endReason: null,
      result: null,
      stats: { roundsPlayed: 0, eliminations: 0, bumps: 0 },
    };
  }

  private startMatch(): void {
    this.pendingEvents = [];
    this.nextParticleId = 1;
    this.bumpCooldown = 0;
    this.lastTickSecond = 0;
    this.fruitOrder = shuffleInPlace([...FRUIT_POOL]);
    this.state.players = this.createPlayers();
    this.state.particles = [];
    this.state.round = 1;
    this.state.winnerId = null;
    this.state.endReason = null;
    this.state.result = null;
    this.state.elapsed = 0;
    this.state.revealElapsed = 0;
    this.state.revealDuration = 0;
    this.state.stats = { roundsPlayed: 0, eliminations: 0, bumps: 0 };
    this.state.phase = 'COUNTDOWN';
    this.state.countdown = this.config.countdownSeconds;
    this.state.phaseTimeLeft = this.config.countdownSeconds;
    this.countdownLastNumber = Math.ceil(this.config.countdownSeconds);
    this.prepareRound(1);
    this.placeAlivePlayersAtSpawns();
    this.pendingEvents.push({ type: 'countdown', value: this.countdownLastNumber });
  }

  private beginRoundIntro(events: GameEvent[]): void {
    this.state.phase = 'ROUND_INTRO';
    this.state.phaseTimeLeft = this.config.roundIntroSeconds;
    this.lastTickSecond = 0;
    events.push({ type: 'round-intro', round: this.state.round });
  }

  private beginMemorize(events: GameEvent[]): void {
    this.state.phase = 'MEMORIZE';
    this.state.phaseTimeLeft = this.config.memorizeSeconds;
    this.state.roundStartedAtMs = nowMs();
    this.lastTickSecond = 0;
    this.revealQueue = shuffleInPlace(
      Array.from({ length: this.state.tiles.length }, (_, index) => index),
    );
    for (const tile of this.state.tiles) {
      tile.state = 'hidden';
      tile.revealTimer = 0;
      tile.cooldown = 0;
      tile.memorySeen = false;
      tile.collapseDelay = 0;
    }
    for (const player of this.state.players) {
      player.vx = 0;
      player.vy = 0;
      player.safeFlash = 0;
      player.fallRevealAt = null;
      player.lockedTileId = null;
      player.distanceToTarget = null;
    }
    events.push({ type: 'memorize-start', round: this.state.round });
  }

  private beginAnnounce(events: GameEvent[]): void {
    for (const tile of this.state.tiles) {
      tile.state = 'hidden';
      tile.revealTimer = 0;
      tile.cooldown = 0;
    }
    this.state.phase = 'ANNOUNCE';
    this.state.phaseTimeLeft = this.config.announceSeconds;
    this.lastTickSecond = 0;
    events.push({ type: 'announce-start', round: this.state.round });
  }

  private beginChoose(events: GameEvent[]): void {
    for (const tile of this.state.tiles) {
      tile.state = 'hidden';
      tile.revealTimer = 0;
      tile.cooldown = 0;
    }
    this.state.phase = 'CHOOSE';
    this.state.phaseTimeLeft = this.config.chooseSeconds;
    this.lastTickSecond = 0;
    events.push({ type: 'choose-start', round: this.state.round });
  }

  private beginReveal(events: GameEvent[]): void {
    this.state.phase = 'REVEAL';
    this.state.revealElapsed = 0;
    this.state.phaseTimeLeft = 0;

    for (const tile of this.state.tiles) {
      if (tile.isTarget) continue;
      tile.collapseDelay = COLLAPSE_DELAY_SECONDS;
      tile.state = 'collapsing';
    }

    for (const tile of this.state.tiles) {
      if (tile.isTarget) {
        tile.state = 'safe';
        tile.collapseDelay = 0;
      }
    }

    for (const player of this.state.players) {
      if (!player.alive) continue;
      player.vx = 0;
      player.vy = 0;
      player.lockedTileId = this.getTileIdAt(player.x, player.y);
      player.distanceToTarget = this.nearestTargetDistance(player.x, player.y);
      const lockedTile =
        player.lockedTileId >= 0 ? this.state.tiles[player.lockedTileId] : undefined;
      if (lockedTile?.isTarget) {
        player.safeFlash = 1;
        events.push({ type: 'safe', playerId: player.id });
      }
    }

    this.state.revealDuration =
      COLLAPSE_DELAY_SECONDS + FALL_ANIMATION_SECONDS + 0.35;
    events.push({ type: 'evaluate' });
  }

  private updateMemorize(dt: number, events: GameEvent[]): void {
    for (const tile of this.state.tiles) {
      tile.cooldown = Math.max(0, tile.cooldown - dt);
      if (tile.state === 'revealed') {
        tile.revealTimer -= dt;
        if (tile.revealTimer <= 0) {
          tile.state = 'hidden';
          tile.revealTimer = 0;
          // Small gap prevents the same tile from instantly flipping again.
          tile.cooldown = 0.35;
        }
      }
    }

    const openCount = this.state.tiles.filter(
      (tile) => tile.state === 'revealed',
    ).length;
    let slots = this.config.maxOpenTiles - openCount;
    let opened = false;

    while (slots > 0) {
      const tile = this.takeNextRevealTile();
      if (!tile) break;
      tile.state = 'revealed';
      tile.revealTimer = this.config.tileRevealSeconds;
      tile.memorySeen = true;
      slots -= 1;
      opened = true;
    }

    if (opened) events.push({ type: 'tile-open' });
  }

  private takeNextRevealTile(): GridTile | null {
    while (this.revealQueue.length > 0) {
      const id = this.revealQueue.shift();
      if (id === undefined) break;
      const tile = this.state.tiles[id];
      if (tile && tile.state === 'hidden' && tile.cooldown <= 0) return tile;
    }

    const candidates = this.state.tiles.filter(
      (tile) => tile.state === 'hidden' && tile.cooldown <= 0,
    );
    if (candidates.length === 0) return null;
    return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
  }

  private updateReveal(dt: number, events: GameEvent[]): void {
    this.state.revealElapsed += dt;
    this.state.phaseTimeLeft = Math.max(
      0,
      this.state.revealDuration - this.state.revealElapsed,
    );

    for (const tile of this.state.tiles) {
      if (
        tile.state === 'collapsing' &&
        this.state.revealElapsed >= tile.collapseDelay
      ) {
        tile.state = 'collapsed';
        this.eliminatePlayersOnTile(tile, events);
      }
    }

    if (this.state.revealElapsed >= this.state.revealDuration) {
      this.resolveRound(events);
    }
  }

  private eliminatePlayersOnTile(tile: GridTile, events: GameEvent[]): void {
    const timestamp = nowMs();
    for (const player of this.state.players) {
      if (!player.alive) continue;
      if (player.lockedTileId !== tile.id) continue;
      player.alive = false;
      player.fallenAtMs = timestamp;
      player.survivedMs = Math.max(0, timestamp - this.state.roundStartedAtMs);
      player.eliminatedRound = this.state.round;
      player.fallRevealAt = this.state.revealElapsed;
      player.safeFlash = 0;
      this.state.stats.eliminations += 1;
      events.push({ type: 'fall', playerId: player.id, tileId: tile.id });
    }
  }

  private resolveRound(events: GameEvent[]): void {
    const alive = this.state.players.filter((player) => player.alive);

    if (alive.length === 1) {
      const winner = alive[0];
      if (winner) this.finishMatch(winner, 'last-survivor', null, events);
      return;
    }

    if (alive.length === 0) {
      const fallen = this.state.players.filter(
        (player) => player.eliminatedRound === this.state.round,
      );
      const sorted = [...fallen].sort((a, b) => {
        const timeDelta = (b.fallenAtMs ?? 0) - (a.fallenAtMs ?? 0);
        if (timeDelta !== 0) return timeDelta;
        const distanceDelta =
          (a.distanceToTarget ?? Number.POSITIVE_INFINITY) -
          (b.distanceToTarget ?? Number.POSITIVE_INFINITY);
        if (distanceDelta !== 0) return distanceDelta;
        return a.id.localeCompare(b.id);
      });
      const winner = sorted[0];
      if (!winner) return;

      const runnerUp = sorted[1];
      let reason: MatchEndReason = 'all-fall-time';
      let tieBreak: 'time' | 'distance' | 'seat' | null = null;
      if (runnerUp && runnerUp.fallenAtMs === winner.fallenAtMs) {
        const winnerDistance = winner.distanceToTarget ?? Number.POSITIVE_INFINITY;
        const runnerDistance = runnerUp.distanceToTarget ?? Number.POSITIVE_INFINITY;
        if (winnerDistance < runnerDistance) {
          reason = 'all-fall-distance';
          tieBreak = 'distance';
        } else {
          reason = 'all-fall-seat';
          tieBreak = 'seat';
        }
      }
      winner.isTiebreakWinner = true;
      this.finishMatch(winner, reason, tieBreak, events);
      return;
    }

    this.state.stats.roundsPlayed = this.state.round;
    events.push({ type: 'round-clear', round: this.state.round });
    this.startNextRound(events);
  }

  private startNextRound(events: GameEvent[]): void {
    this.state.round += 1;
    this.prepareRound(this.state.round);
    this.placeAlivePlayersAtSpawns();
    this.state.phase = 'ROUND_INTRO';
    this.state.phaseTimeLeft = this.config.roundIntroSeconds;
    this.state.revealElapsed = 0;
    this.state.revealDuration = 0;
    this.lastTickSecond = 0;
    events.push({ type: 'round-intro', round: this.state.round });
  }

  private finishMatch(
    winner: Player,
    reason: MatchEndReason,
    tieBreak: 'time' | 'distance' | 'seat' | null,
    events: GameEvent[],
  ): void {
    this.state.phase = 'FINISHED';
    this.state.phaseTimeLeft = 0;
    this.state.winnerId = winner.id;
    this.state.endReason = reason;
    this.state.stats.roundsPlayed = this.state.round;
    if (winner.survivedMs === null) {
      winner.survivedMs = Math.max(0, nowMs() - this.state.roundStartedAtMs);
    }
    const standings = this.computeStandings(winner.id);
    this.state.result = {
      winnerId: winner.id,
      reason,
      standings,
      roundsPlayed: this.state.round,
      tieBreak,
      detail: this.describeResult(winner, reason),
    };
    this.spawnVictoryConfetti(winner);
    events.push({ type: 'victory', winnerId: winner.id, reason });
  }

  private describeResult(winner: Player, reason: MatchEndReason): string {
    const seconds = ((winner.survivedMs ?? 0) / 1000).toFixed(2);
    const distance = (winner.distanceToTarget ?? 0).toFixed(2);
    switch (reason) {
      case 'last-survivor': {
        const rounds = this.state.round === 1 ? 'round' : 'rounds';
        return `${winner.shortName} is the last player standing after ${this.state.round} ${rounds}.`;
      }
      case 'all-fall-time':
        return `Everyone fell in round ${this.state.round}. ${winner.shortName} survived longest (${seconds}s).`;
      case 'all-fall-distance':
        return `Fall times were identical. ${winner.shortName} was closest to a target tile (${distance} tiles).`;
      case 'all-fall-seat':
      default:
        return `A perfect tie in round ${this.state.round} — seat order settled it.`;
    }
  }

  private computeStandings(winnerId: PlayerId): PlayerStanding[] {
    const sorted = [...this.state.players].sort((a, b) => {
      if (a.id === winnerId) return -1;
      if (b.id === winnerId) return 1;
      const timeDelta = (b.fallenAtMs ?? 0) - (a.fallenAtMs ?? 0);
      if (timeDelta !== 0) return timeDelta;
      const distanceDelta =
        (a.distanceToTarget ?? Number.POSITIVE_INFINITY) -
        (b.distanceToTarget ?? Number.POSITIVE_INFINITY);
      if (distanceDelta !== 0) return distanceDelta;
      return a.id.localeCompare(b.id);
    });

    return sorted.map((player, index) => ({
      id: player.id,
      name: player.name,
      shortName: player.shortName,
      color: player.color,
      outline: player.outline,
      rank: index + 1,
      alive: player.alive,
      eliminatedRound: player.eliminatedRound,
      survivedMs: player.survivedMs,
      distanceToTarget: player.distanceToTarget,
      isWinner: player.id === winnerId,
    }));
  }

  private getPadStatus(player: Player, winnerId: PlayerId | null): PadStatus {
    if (winnerId === player.id) return 'winner';
    if (!player.alive) return 'out';
    if (this.state.phase === 'CHOOSE') return 'choose';
    if (this.state.phase === 'REVEAL') return 'safe';
    if (
      this.state.phase === 'MEMORIZE' ||
      this.state.phase === 'ANNOUNCE' ||
      this.state.phase === 'ROUND_INTRO' ||
      this.state.phase === 'COUNTDOWN'
    ) {
      return 'watching';
    }
    return 'ready';
  }

  private createPlayers(): Player[] {
    return this.lineup.map((blueprint) => ({
      id: blueprint.id,
      name: blueprint.name,
      shortName: blueprint.shortName,
      color: blueprint.color,
      deepColor: blueprint.deepColor,
      outline: blueprint.outline,
      x: blueprint.spawnX,
      y: blueprint.spawnY,
      vx: 0,
      vy: 0,
      radius: PLAYER_RADIUS,
      speed: this.config.playerSpeed,
      facing: blueprint.spawnX < 2 ? 0.35 : Math.PI - 0.35,
      walkPhase: randomRange(0, TAU),
      trailTimer: randomRange(0, 0.08),
      alive: true,
      fallenAtMs: null,
      survivedMs: null,
      eliminatedRound: null,
      lockedTileId: null,
      distanceToTarget: null,
      fallRevealAt: null,
      safeFlash: 0,
      isTiebreakWinner: false,
    }));
  }

  private placeAlivePlayersAtSpawns(): void {
    for (const player of this.state.players) {
      if (!player.alive) {
        player.vx = 0;
        player.vy = 0;
        player.safeFlash = 0;
        continue;
      }
      const blueprint = this.lineup.find((item) => item.id === player.id);
      if (!blueprint) continue;
      player.x = blueprint.spawnX;
      player.y = blueprint.spawnY;
      player.vx = 0;
      player.vy = 0;
      player.facing = blueprint.spawnX < 2 ? 0.35 : Math.PI - 0.35;
      player.lockedTileId = null;
      player.distanceToTarget = null;
      player.fallRevealAt = null;
      player.safeFlash = 0;
    }
  }

  private prepareRound(round: number): void {
    // The board starts with 3 fruit types and gains one type every round.
    const fruitTypeCount = Math.min(
      this.config.fruitStartCount + (round - 1),
      this.config.fruitMaxCount,
      FRUIT_POOL.length,
    );
    const roundFruits = this.fruitOrder.slice(0, fruitTypeCount);
    const safeFruit =
      roundFruits[Math.floor(Math.random() * roundFruits.length)] ??
      roundFruits[0] ??
      'orange';

    // Every fruit type appears at least once. Only one fruit type is safe, and
    // every tile showing that fruit survives the fall.
    const cells: FruitKind[] = [...roundFruits];
    while (cells.length < TILE_COUNT) {
      const fruit = roundFruits[Math.floor(Math.random() * roundFruits.length)];
      cells.push(fruit ?? safeFruit);
    }
    shuffleInPlace(cells);

    const tiles: GridTile[] = [];
    for (let row = 0; row < GRID_SIZE; row += 1) {
      for (let col = 0; col < GRID_SIZE; col += 1) {
        const id = row * GRID_SIZE + col;
        const fruit = cells[id] ?? 'orange';
        tiles.push({
          id,
          row,
          col,
          fruit,
          isTarget: fruit === safeFruit,
          state: 'hidden',
          revealTimer: 0,
          cooldown: 0,
          memorySeen: false,
          collapseDelay: 0,
          visualSeed: Math.random() * 1000,
        });
      }
    }

    this.state.round = round;
    this.state.tiles = tiles;
    this.state.targets = [{ fruit: safeFruit }] satisfies TargetItem[];
  }

  private updatePlayers(dt: number, input: GameInput): void {
    for (const player of this.state.players) {
      if (!player.alive) continue;

      player.safeFlash = Math.max(0, player.safeFlash - dt * 1.6);
      let move = input.moves[player.id] ?? { x: 0, y: 0 };
      const magnitude = Math.hypot(move.x, move.y);
      if (magnitude > 1) {
        move = { x: move.x / magnitude, y: move.y / magnitude };
      }

      const targetVx = move.x * player.speed;
      const targetVy = move.y * player.speed;
      const inputStrength = Math.min(1, Math.hypot(move.x, move.y));
      const blend = 1 - Math.exp(-(inputStrength > 0.02 ? 9 : 11) * dt);
      player.vx += (targetVx - player.vx) * blend;
      player.vy += (targetVy - player.vy) * blend;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      this.clampPlayerToArena(player);

      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 0.12) {
        player.facing = angleLerp(
          player.facing,
          Math.atan2(player.vy, player.vx),
          1 - Math.exp(-dt * 12),
        );
        player.walkPhase += speed * dt * 7.4;
      }
    }
  }

  private clampPlayerToArena(player: Player): void {
    const margin = PLAYER_RADIUS * 0.45;
    const max = this.config.gridSize - margin;
    player.x = clamp(player.x, margin, max);
    player.y = clamp(player.y, margin, max);
  }

  private resolveCollisions(events: GameEvent[]): void {
    const active = this.state.players.filter((player) => player.alive);
    for (let i = 0; i < active.length; i += 1) {
      for (let j = i + 1; j < active.length; j += 1) {
        const a = active[i];
        const b = active[j];
        if (!a || !b) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        const minDistance = a.radius + b.radius;
        if (distance >= minDistance) continue;

        if (distance < 0.0001) {
          const angle = Math.random() * TAU;
          dx = Math.cos(angle) * 0.0001;
          dy = Math.sin(angle) * 0.0001;
          distance = 0.0001;
        }

        const nx = dx / distance;
        const ny = dy / distance;
        const overlap = minDistance - distance;
        const push = overlap * 0.5;

        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;

        const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (relative < 0) {
          const impulse = relative * 0.32;
          a.vx += nx * impulse;
          a.vy += ny * impulse;
          b.vx -= nx * impulse;
          b.vy -= ny * impulse;
        }

        this.clampPlayerToArena(a);
        this.clampPlayerToArena(b);
        this.state.stats.bumps += 1;
        if (this.state.stats.bumps % 5 === 0 && this.bumpCooldown === 0) {
          this.bumpCooldown = 0.35;
          events.push({ type: 'bump' });
        }
      }
    }
  }

  private emitTick(events: GameEvent[], threshold: number): void {
    const secondsLeft = Math.ceil(this.state.phaseTimeLeft);
    if (
      secondsLeft > 0 &&
      secondsLeft <= threshold &&
      secondsLeft !== this.lastTickSecond
    ) {
      this.lastTickSecond = secondsLeft;
      events.push({ type: 'tick', secondsLeft, phase: this.state.phase });
    }
  }

  private getTileIdAt(x: number, y: number): number {
    const gridSize = this.config.gridSize;
    if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return -1;
    return Math.floor(y) * gridSize + Math.floor(x);
  }

  private nearestTargetDistance(x: number, y: number): number {
    let best = Number.POSITIVE_INFINITY;
    for (const tile of this.state.tiles) {
      if (!tile.isTarget) continue;
      const dx = tile.col + 0.5 - x;
      const dy = tile.row + 0.5 - y;
      const distance = Math.hypot(dx, dy);
      if (distance < best) best = distance;
    }
    return Number.isFinite(best) ? best : 0;
  }

  private spawnVictoryConfetti(winner: Player): void {
    const palette = [
      '#FF6B57',
      '#FFC02F',
      '#34C2AD',
      '#FFF8E6',
      winner.color,
      winner.outline,
    ];
    for (let i = 0; i < 90; i += 1) {
      this.state.particles.push({
        id: this.nextParticleId++,
        kind: 'confetti',
        x: randomRange(-0.3, this.config.gridSize + 0.3),
        y: randomRange(-0.6, 0.6),
        vx: randomRange(-1.4, 1.4),
        vy: randomRange(0.1, 1.8),
        life: randomRange(1.2, 2.4),
        maxLife: 2.4,
        size: randomRange(0.06, 0.13),
        color: palette[i % palette.length] ?? '#FFC02F',
        rotation: randomRange(0, TAU),
        rotationSpeed: randomRange(-10, 10),
        gravity: 1.1,
        drag: 0.45,
      });
    }
  }

  private updateParticles(dt: number): void {
    const particles = this.state.particles;
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const particle = particles[i];
      if (!particle) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      const damping = Math.exp(-particle.drag * dt);
      particle.vx *= damping;
      particle.vy = particle.vy * damping + particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.rotation += particle.rotationSpeed * dt;
    }
    if (particles.length > MAX_PARTICLES) {
      particles.splice(0, particles.length - MAX_PARTICLES);
    }
  }
}

export const createDefaultMoves = createEmptyMoves;
