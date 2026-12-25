import type {
  AiController,
  Difficulty,
  DifficultySettings,
  GameEvent,
  GameInput,
  GameState,
  Particle,
  ParticleKind,
  Player,
  PlayerId,
  Tile,
  TrapArenaUiState,
  Vec2,
} from './types';
import { START_GO_SECONDS } from '../startSequence';
import { seatFor, withPlayerSetup } from '../../src/utils/playerSetup';

export const DEFAULT_GRID_SIZE = 6;
export const HUMAN_SPEED = 1.9;

export const DIFFICULTY_SETTINGS: Record<Difficulty, DifficultySettings> = {
  easy: {
    id: 'easy',
    label: 'Mudah',
    tagline: 'Pemanasan',
    description: 'Bot lambat bereaksi, jebakan lebih jarang.',
    botSpeed: 2.3,
    reactionMin: 0.34,
    reactionMax: 0.52,
    mistakeChance: 0.26,
    waveInterval: 4.9,
    waveVariance: 0.32,
    stepTrapChance: 0.035,
    warningMin: 1.9,
    warningMax: 2.2,
    regenMin: 4.2,
    regenMax: 5.8,
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    tagline: 'Adu insting',
    description: 'Bot waspada dan pola jebakan mulai rapat.',
    botSpeed: 2.78,
    reactionMin: 0.2,
    reactionMax: 0.36,
    mistakeChance: 0.12,
    waveInterval: 4.2,
    waveVariance: 0.28,
    stepTrapChance: 0.06,
    warningMin: 1.68,
    warningMax: 2.02,
    regenMin: 4.5,
    regenMax: 6.2,
  },
  hard: {
    id: 'hard',
    label: 'Brutal',
    tagline: 'Tanpa ampun',
    description: 'Bot nyaris tanpa salah. Lantai tidak menunggu.',
    botSpeed: 3.14,
    reactionMin: 0.1,
    reactionMax: 0.2,
    mistakeChance: 0.035,
    waveInterval: 3.5,
    waveVariance: 0.24,
    stepTrapChance: 0.09,
    warningMin: 1.55,
    warningMax: 1.82,
    regenMin: 4.8,
    regenMax: 6.5,
  },
};

interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  isHuman: boolean;
  xRatio: number;
  yRatio: number;
}

const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = withPlayerSetup([
  {
    id: 'player-1',
    name: 'Player 1',
    shortName: 'P1',
    color: '#FACC15',
    deepColor: '#A16207',
    outline: '#FEF9C3',
    isHuman: true,
    xRatio: 0.68,
    yRatio: 0.68,
  },
  {
    id: 'player-2',
    name: 'Player 2',
    shortName: 'P2',
    color: '#3B82F6',
    deepColor: '#1D4ED8',
    outline: '#DBEAFE',
    isHuman: true,
    xRatio: 5.32,
    yRatio: 0.68,
  },
  {
    id: 'player-3',
    name: 'Player 3',
    shortName: 'P3',
    color: '#EF4444',
    deepColor: '#B91C1C',
    outline: '#FEE2E2',
    isHuman: true,
    xRatio: 0.68,
    yRatio: 5.32,
  },
  {
    id: 'player-4',
    name: 'Player 4',
    shortName: 'P4',
    color: '#22C55E',
    deepColor: '#15803D',
    outline: '#DCFCE7',
    isHuman: true,
    xRatio: 5.32,
    yRatio: 5.32,
  },
]);

const EXPLOSION_LIFETIME = 0.36;
const REGEN_APPEAR_TIME = 0.42;
const PLAYER_RADIUS = 0.33;
/** Pemain tetap bertahan selama minimal sebagian ini dari badannya masih di lantai utuh. */
export const MIN_SUPPORT = 0.3;
/** Terkena ledakan bila minimal sebagian ini dari badannya berada di ubin yang meledak. */
export const BLAST_COVERAGE = 0.3;
/** Peluang ubin biasa meledak (sisanya runtuh). Ubin tengkorak selalu meledak. */
export const BLAST_CHANCE = 0.35;
const MAX_PARTICLES = 520;

/** Evenly spread points inside a unit circle, used to measure body coverage. */
const BODY_SAMPLES: readonly Vec2[] = Array.from({ length: 120 }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / 120);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
});

const tileCenter = (tile: Tile): Vec2 => ({
  x: tile.col + 0.5,
  y: tile.row + 0.5,
});

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const randomRange = (min: number, max: number): number => min + Math.random() * (max - min);

const distance = (ax: number, ay: number, bx: number, by: number): number =>
  Math.hypot(bx - ax, by - ay);

const angleLerp = (from: number, to: number, amount: number): number => {
  let delta = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return from + delta * amount;
};

const CURSED_TILE_COUNT = 4;

const getCursedCells = (gridSize: number): Set<string> => {
  const candidates: { row: number; col: number }[] = [];
  const last = gridSize - 1;

  for (let row = 0; row < gridSize; row += 1) {
    for (let col = 0; col < gridSize; col += 1) {
      // Keep the four player spawn corners clear.
      const isSpawnCorner = (row === 0 || row === last) && (col === 0 || col === last);
      if (!isSpawnCorner) {
        candidates.push({ row, col });
      }
    }
  }

  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const current = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = current;
  }

  const chosen: { row: number; col: number }[] = [];
  const hasGap = (candidate: { row: number; col: number }): boolean =>
    chosen.every(
      (picked) =>
        Math.max(Math.abs(picked.row - candidate.row), Math.abs(picked.col - candidate.col)) >= 2,
    );

  for (const candidate of candidates) {
    if (chosen.length >= CURSED_TILE_COUNT) break;
    if (hasGap(candidate)) {
      chosen.push(candidate);
    }
  }

  // Extremely small grids may not fit four spaced picks; fill the remainder anywhere valid.
  if (chosen.length < CURSED_TILE_COUNT) {
    for (const candidate of candidates) {
      if (chosen.length >= CURSED_TILE_COUNT) break;
      if (chosen.some((picked) => picked.row === candidate.row && picked.col === candidate.col)) {
        continue;
      }
      chosen.push(candidate);
    }
  }

  return new Set(chosen.map((cell) => `${cell.row},${cell.col}`));
};

const getNeighbourIds = (gridSize: number, row: number, col: number): number[] => {
  const ids: number[] = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const nextRow = row + dr;
      const nextCol = col + dc;
      if (nextRow < 0 || nextRow >= gridSize || nextCol < 0 || nextCol >= gridSize) continue;
      ids.push(nextRow * gridSize + nextCol);
    }
  }
  return ids;
};

const createTiles = (gridSize: number): Tile[] => {
  const cursedCells = getCursedCells(gridSize);
  const tiles: Tile[] = [];
  for (let row = 0; row < gridSize; row += 1) {
    for (let col = 0; col < gridSize; col += 1) {
      const id = row * gridSize + col;
      tiles.push({
        id,
        row,
        col,
        state: 'SAFE',
        hazard: 'collapse',
        collapseAge: 0,
        timer: 0,
        warningDuration: 1.8,
        regenTimer: 0,
        appearProgress: 1,
        cursed: cursedCells.has(`${row},${col}`),
        visualSeed: Math.random() * 1000,
        chainDepth: 0,
      });
    }
  }
  return tiles;
};

/** Selisih jatuh sampai sekian detik dianggap bersamaan (seri). */
const TIE_WINDOW = 0.15;

const SEAT_RATIO = {
  'top-left': { xRatio: 0.68, yRatio: 0.68 },
  'top-right': { xRatio: 5.32, yRatio: 0.68 },
  'bottom-left': { xRatio: 0.68, yRatio: 5.32 },
  'bottom-right': { xRatio: 5.32, yRatio: 5.32 },
} as const;

const createPlayers = (difficulty: Difficulty, gridSize: number, playerCount: number): Player[] => {
  const center = gridSize / 2;
  // Dua pemain ditempatkan berseberangan secara diagonal sebagai bawaan, atau mengikuti sudut pilihan pemain.
  const lineup = PLAYER_BLUEPRINTS.slice(0, playerCount).map((blueprint, index) => {
    const seat = seatFor(blueprint.id, playerCount);
    if (seat) {
      return { ...blueprint, ...SEAT_RATIO[seat] };
    }
    return playerCount === 2 && index === 1
      ? { ...blueprint, xRatio: PLAYER_BLUEPRINTS[3].xRatio, yRatio: PLAYER_BLUEPRINTS[3].yRatio }
      : blueprint;
  });
  return lineup.map((blueprint) => {
    const scaleX = gridSize / 6;
    const x = blueprint.xRatio * scaleX;
    const y = blueprint.yRatio * scaleX;
    const spawnTile = clamp(Math.floor(y), 0, gridSize - 1) * gridSize + clamp(Math.floor(x), 0, gridSize - 1);
    const ai: AiController | null = blueprint.isHuman
      ? null
      : {
          thinkTimer: randomRange(0.35, 0.9),
          panicTimer: 0,
          path: [],
          waypoint: 0,
          mode: 'settle',
          idleTimer: randomRange(0.3, 0.8),
          phaseOffset: randomRange(0, Math.PI * 2),
          targetTile: spawnTile,
          lastTile: spawnTile,
          speedScale: randomRange(0.94, 1.05),
        };
    return {
      id: blueprint.id,
      name: blueprint.name,
      shortName: blueprint.shortName,
      color: blueprint.color,
      deepColor: blueprint.deepColor,
      outline: blueprint.outline,
      isHuman: blueprint.isHuman,
      alive: true,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: PLAYER_RADIUS,
      speed: blueprint.isHuman
        ? HUMAN_SPEED
        : DIFFICULTY_SETTINGS[difficulty].botSpeed * randomRange(0.94, 1.06),
      facing: Math.atan2(center - y, center - x),
      eliminatedAt: null,
      deathAge: 0,
      walkPhase: 0,
      fallTarget: null,
      cause: null,
      trailTimer: 0,
      stepTrapCooldown: 0,
      lastTile: spawnTile,
      ai,
    };
  });
};

const createGameState = (
  difficulty: Difficulty,
  gridSize: number,
  round: number,
  playerCount: number,
): GameState => ({
  phase: 'MENU',
  phaseBeforePause: null,
  difficulty,
  gridSize,
  tiles: createTiles(gridSize),
  players: createPlayers(difficulty, gridSize, playerCount),
  particles: [],
  elapsed: 0,
  countdown: 0,
  goFlash: 0,
  shake: 0,
  waveTimer: randomRange(2.8, 3.5),
  waveIndex: 0,
  winnerId: null,
  tied: null,
  rematch: null,
  tieWait: 0,
  roundEnding: false,
  finishTimer: 0,
  stats: {
    survivalSeconds: 0,
    eliminations: 0,
    explosions: 0,
    warnings: 0,
    winnerId: null,
  },
  round,
});

/**
 * Owns the entire simulation. Nothing in here touches the DOM, canvas or audio;
 * the page drains `update()` events and forwards them to sound. This keeps the
 * rules testable and rendering completely independent.
 */
export class TrapArenaEngine {
  state: GameState;
  private events: GameEvent[] = [];
  private lastCountdownShown = 4;

  private readonly playerCount: number;

  constructor(gridSize: number = DEFAULT_GRID_SIZE, playerCount = 4) {
    this.playerCount = clamp(playerCount, 2, PLAYER_BLUEPRINTS.length);
    this.state = createGameState('normal', gridSize, 0, this.playerCount);
  }

  /** `only` diisi saat rematch: hanya pemain yang seri yang hidup lagi, lantai baru. */
  startRound(difficulty: Difficulty, only: PlayerId[] | null = null): void {
    const round = this.state.round + 1;
    this.state = createGameState(difficulty, this.state.gridSize, round, this.playerCount);
    if (only) {
      this.state.rematch = only;
      this.state.players = this.state.players.filter((player) => only.includes(player.id));
    }
    this.state.phase = 'COUNTDOWN';
    this.state.countdown = 3;
    this.lastCountdownShown = 4;
  }

  goToMenu(): void {
    this.state = createGameState(this.state.difficulty, this.state.gridSize, this.state.round, this.playerCount);
  }

  pause(): void {
    if (
      (this.state.phase !== 'PLAYING' && this.state.phase !== 'COUNTDOWN') ||
      this.state.roundEnding
    ) {
      return;
    }
    this.state.phaseBeforePause = this.state.phase;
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
        this.advanceAnimations(dt);
        this.updateParticles(dt);
        this.state.shake *= Math.exp(-7 * dt);
        this.state.goFlash = Math.max(0, this.state.goFlash - dt);
        break;
      case 'MENU':
      case 'PAUSED':
      default:
        break;
    }

    return this.events;
  }

  getUiState(): TrapArenaUiState {
    const { state } = this;
    return {
      phase: state.phase,
      difficulty: state.difficulty,
      countdown: state.countdown,
      elapsed: state.elapsed,
      goFlash: state.goFlash,
      winnerId: state.winnerId,
      rematch: state.rematch
        ? state.players.map((player) => player.shortName)
        : null,
      players: state.players.map((player) => ({
        id: player.id,
        name: player.name,
        shortName: player.shortName,
        color: player.color,
        outline: player.outline,
        alive: player.alive,
        cause: player.cause,
        isHuman: player.isHuman,
      })),
      stats: { ...state.stats },
      waveIndex: state.waveIndex,
      dangerLevel: clamp(1 + Math.floor(state.elapsed / 16), 1, 5),
      round: state.round,
    };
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
      this.state.waveTimer = randomRange(2.5, 3.2);
      this.emit({ type: 'go' });
    }
  }

  private updatePlaying(dt: number, input: GameInput): void {
    this.state.goFlash = Math.max(0, this.state.goFlash - dt);

    if (this.state.roundEnding) {
      this.state.finishTimer -= dt;
      this.advanceAnimations(dt);
      this.updateParticles(dt);
      this.state.shake *= Math.exp(-6 * dt);
      if (this.state.finishTimer <= 0 && this.state.tied) {
        this.startRound(this.state.difficulty, this.state.tied);
      } else if (this.state.finishTimer <= 0) {
        this.state.phase = 'GAME_OVER';
        this.emit({ type: 'victory', winnerId: this.state.winnerId });
      }
      return;
    }

    this.state.elapsed += dt;
    this.advanceAnimations(dt);
    this.updateTiles(dt);
    this.updateWave(dt);
    this.updatePlayers(dt, input);
    this.resolvePlayerCollisions();
    this.updatePlayerTileState();
    this.checkEliminations();
    this.updateParticles(dt);
    this.state.shake *= Math.exp(-7.5 * dt);

    if (!this.state.roundEnding) {
      this.checkRoundEnd(dt);
    }
  }

  private advanceAnimations(dt: number): void {
    for (const tile of this.state.tiles) {
      if (tile.state === 'BROKEN') tile.collapseAge += dt;
    }
    for (const player of this.state.players) {
      if (!player.alive) player.deathAge += dt;
    }
  }

  private updateTiles(dt: number): void {
    for (const tile of this.state.tiles) {
      if (tile.appearProgress < 1) {
        tile.appearProgress = Math.min(1, tile.appearProgress + dt / REGEN_APPEAR_TIME);
      }

      if (tile.state === 'WARNING') {
        tile.timer -= dt;
        if (Math.random() < dt * 5) {
          this.spawnTileEmber(tile);
        }
        if (tile.timer <= 0) {
          if (tile.hazard === 'blast') this.explodeTile(tile);
          else this.breakTile(tile);
        }
      } else if (tile.state === 'EXPLODING') {
        tile.timer -= dt;
        if (Math.random() < dt * 22) {
          this.spawnExplosionParticle(tile, 'fire');
        }
        if (tile.timer <= 0) {
          this.breakTile(tile);
        }
      } else if (tile.state === 'BROKEN' && Number.isFinite(tile.regenTimer)) {
        tile.regenTimer -= dt;
        if (tile.regenTimer <= 0) {
          this.regenerateTile(tile);
        }
      }
    }
  }

  private getPressure(): {
    intervalScale: number;
    maxWarnings: number;
    maxBroken: number;
    baseCount: number;
    durationScale: number;
    permanentChance: number;
  } {
    const elapsed = this.state.elapsed;
    const mid = clamp((elapsed - 20) / 30, 0, 1);
    const late = clamp((elapsed - 50) / 30, 0, 1);
    return {
      intervalScale: clamp(1 - mid * 0.24 - late * 0.32, 0.4, 1),
      maxWarnings: Math.round(4 + mid * 2 + late * 2),
      maxBroken: Math.round(13 + mid * 7 + late * 5),
      baseCount:
        1 + (elapsed > 18 ? 1 : 0) + (elapsed > 38 ? 1 : 0) + (elapsed > 58 ? 1 : 0),
      durationScale: 1 - late * 0.14,
      permanentChance: elapsed > 42 ? 0.22 + late * 0.55 : elapsed > 30 ? 0.1 : 0,
    };
  }

  private updateWave(dt: number): void {
    this.state.waveTimer -= dt;
    if (this.state.waveTimer > 0) return;

    const settings = DIFFICULTY_SETTINGS[this.state.difficulty];
    const pressure = this.getPressure();
    const safeTiles = this.state.tiles.filter((tile) => tile.state === 'SAFE');
    const activeWarnings = this.state.tiles.filter((tile) => tile.state === 'WARNING').length;
    const brokenCount = this.state.tiles.filter((tile) => tile.state === 'BROKEN').length;
    if (
      safeTiles.length > 4 &&
      activeWarnings < pressure.maxWarnings &&
      brokenCount < pressure.maxBroken
    ) {
      this.state.waveIndex += 1;

      const escalation = clamp(this.state.elapsed / 60, 0, 1);
      const count = Math.min(
        6,
        pressure.baseCount + (Math.random() < 0.3 + escalation * 0.35 ? 1 : 0),
      );
      const isPatternWave = this.state.waveIndex % 4 === 3;
      const chosen: Tile[] = [];

      if (isPatternWave) {
        const seed = safeTiles[Math.floor(Math.random() * safeTiles.length)];
        const horizontal = Math.random() < 0.5;
        for (const tile of safeTiles) {
          if (horizontal ? tile.row === seed.row : tile.col === seed.col) {
            chosen.push(tile);
          }
        }
        chosen.sort(() => Math.random() - 0.5);
        chosen.length = Math.min(chosen.length, count + 1);
      } else {
        const pool = [...safeTiles].sort(() => Math.random() - 0.5);
        const wantsCursed = this.state.elapsed > 9 && Math.random() < 0.3;
        if (wantsCursed) {
          const cursed = pool.find((tile) => tile.cursed);
          if (cursed) chosen.push(cursed);
        }
        for (const tile of pool) {
          if (chosen.length >= count) break;
          if (!chosen.includes(tile)) chosen.push(tile);
        }
      }

      for (const tile of chosen) {
        const duration = Math.max(
          1.45,
          (randomRange(settings.warningMin, settings.warningMax) + escalation * 0.12) *
            pressure.durationScale,
        );
        this.triggerTileWarning(tile, duration + Math.random() * 0.18, 0);
      }
      this.state.waveTimer =
        settings.waveInterval *
        (0.86 + Math.random() * settings.waveVariance) *
        pressure.intervalScale;
    } else {
      this.state.waveTimer = 0.9;
    }
  }

  private updatePlayers(dt: number, input: GameInput): void {
    for (const player of this.state.players) {
      if (!player.alive) continue;

      player.stepTrapCooldown = Math.max(0, player.stepTrapCooldown - dt);
      player.trailTimer = Math.max(0, player.trailTimer - dt);

      let direction: Vec2;
      let speedScale = 1;

      if (player.isHuman) {
        direction = input.moves[player.id] ?? { x: 0, y: 0 };
      } else {
        const aiMove = this.getAiMove(player, dt);
        direction = aiMove.direction;
        speedScale = aiMove.speedScale;
      }

      const rawLength = Math.hypot(direction.x, direction.y);
      const inputStrength = clamp(rawLength, 0, 1);
      const dirX = rawLength > 0.001 ? direction.x / rawLength : 0;
      const dirY = rawLength > 0.001 ? direction.y / rawLength : 0;
      const targetVx = dirX * player.speed * speedScale * inputStrength;
      const targetVy = dirY * player.speed * speedScale * inputStrength;
      const responsiveness = inputStrength > 0.02 ? 9 : 11;
      const blend = 1 - Math.exp(-responsiveness * dt);

      player.vx += (targetVx - player.vx) * blend;
      player.vy += (targetVy - player.vy) * blend;

      player.x += player.vx * dt;
      player.y += player.vy * dt;
      player.walkPhase += Math.hypot(player.vx, player.vy) * dt * 5.6;

      // Tidak ada pembatas di tepi arena: berjalan terus berarti jatuh ke jurang.

      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 0.22) {
        player.facing = angleLerp(player.facing, Math.atan2(player.vy, player.vx), 1 - Math.exp(-12 * dt));
      }

      if (player.trailTimer <= 0 && speed > 0.55) {
        // jejak lebih jarang karena langkahnya santai
        player.trailTimer = 0.08;
        this.spawnTrail(player);
      }
    }
  }

  private resolvePlayerCollisions(): void {
    const players = this.state.players;
    for (let i = 0; i < players.length; i += 1) {
      const first = players[i];
      if (!first.alive) continue;
      for (let j = i + 1; j < players.length; j += 1) {
        const second = players[j];
        if (!second.alive) continue;
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const minDistance = first.radius + second.radius;
        const actual = Math.hypot(dx, dy);
        if (actual >= minDistance) continue;

        if (actual < 0.0001) {
          const angle = Math.random() * Math.PI * 2;
          first.x -= Math.cos(angle) * 0.004;
          first.y -= Math.sin(angle) * 0.004;
          continue;
        }

        const nx = dx / actual;
        const ny = dy / actual;
        const overlap = minDistance - actual;
        const push = overlap * 0.52;

        first.x -= nx * push;
        first.y -= ny * push;
        second.x += nx * push;
        second.y += ny * push;

        const relative = (second.vx - first.vx) * nx + (second.vy - first.vy) * ny;
        if (relative < 0) {
          const impulse = relative * 0.22;
          first.vx += nx * impulse;
          first.vy += ny * impulse;
          second.vx -= nx * impulse;
          second.vy -= ny * impulse;
        }
      }
    }
  }

  private updatePlayerTileState(): void {
    const settings = DIFFICULTY_SETTINGS[this.state.difficulty];
    const activeWarnings = this.state.tiles.filter((tile) => tile.state === 'WARNING').length;
    const brokenCount = this.state.tiles.filter((tile) => tile.state === 'BROKEN').length;

    for (const player of this.state.players) {
      if (!player.alive) continue;
      const tile = this.tileAtPosition(player.x, player.y);
      if (tile.id === player.lastTile) continue;
      player.lastTile = tile.id;

      if (
        tile.state === 'SAFE' &&
        player.stepTrapCooldown <= 0 &&
        this.state.elapsed > 1.2 &&
        activeWarnings < 4 &&
        brokenCount < 13 &&
        Math.random() < settings.stepTrapChance
      ) {
        player.stepTrapCooldown = randomRange(0.8, 1.25);
        this.triggerTileWarning(
          tile,
          randomRange(settings.warningMin, settings.warningMax),
          0,
        );
      }
    }
  }

  private checkEliminations(): void {
    for (const player of this.state.players) {
      if (!player.alive) continue;

      if (this.bodyCoverage(player, (tile) => tile.state === 'EXPLODING') >= BLAST_COVERAGE) {
        this.eliminatePlayer(player, 'explosion');
        continue;
      }

      const support = this.bodyCoverage(player, (tile) => tile.state !== 'BROKEN');
      if (support < MIN_SUPPORT) {
        const size = this.state.gridSize;
        const offMap = player.x < 0 || player.y < 0 || player.x >= size || player.y >= size;
        // Melangkah keluar tepi: jatuh langsung di tempat, bukan tersedot ke lubang terdekat.
        player.fallTarget = offMap ? { x: player.x, y: player.y } : this.nearestHole(player);
        this.eliminatePlayer(player, 'pit');
      }
    }
  }

  /** Fraction (0..1) of the player's body lying over tiles that match. */
  private bodyCoverage(player: Player, matches: (tile: Tile) => boolean): number {
    let hits = 0;
    const size = this.state.gridSize;
    for (const sample of BODY_SAMPLES) {
      const sx = player.x + sample.x * player.radius;
      const sy = player.y + sample.y * player.radius;
      // Di luar arena tidak ada lantai: tidak menopang dan tidak terkena ledakan.
      if (sx < 0 || sy < 0 || sx >= size || sy >= size) continue;
      if (matches(this.tileAtPosition(sx, sy))) hits += 1;
    }
    return hits / BODY_SAMPLES.length;
  }

  private nearestHole(player: Player): Vec2 {
    let best: Vec2 = { x: player.x, y: player.y };
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const tile of this.state.tiles) {
      if (tile.state !== 'BROKEN') continue;
      const center = tileCenter(tile);
      const d = distance(player.x, player.y, center.x, center.y);
      if (d < bestDistance) {
        bestDistance = d;
        best = center;
      }
    }
    return best;
  }

  private checkRoundEnd(dt: number): void {
    const survivors = this.state.players.filter((player) => player.alive);
    if (survivors.length > 1) return;

    // Tunggu sebentar: kalau pemain terakhir ikut jatuh, hasilnya seri.
    this.state.tieWait += dt;
    if (survivors.length === 1 && this.state.tieWait < TIE_WINDOW) return;

    let winnerId = survivors[0]?.id ?? null;
    if (!winnerId) {
      const lastFall = Math.max(...this.state.players.map((p) => p.eliminatedAt ?? 0));
      const together = this.state.players.filter(
        (p) => (p.eliminatedAt ?? 0) >= lastFall - TIE_WINDOW,
      );
      if (together.length > 1) this.state.tied = together.map((p) => p.id);
      else winnerId = together[0]?.id ?? null;
    }

    this.state.roundEnding = true;
    this.state.finishTimer = 1.25;
    this.state.winnerId = winnerId;
    this.state.stats.survivalSeconds = this.state.elapsed;
    this.state.stats.eliminations = this.state.players.filter((player) => !player.alive).length;
    this.state.stats.winnerId = this.state.winnerId;
    this.state.shake = Math.max(this.state.shake, 5);
  }

  private eliminatePlayer(player: Player, cause: 'explosion' | 'pit'): void {
    if (!player.alive) return;
    player.alive = false;
    player.cause = cause;
    player.eliminatedAt = this.state.elapsed;
    player.vx = 0;
    player.vy = 0;
    this.state.stats.eliminations = this.state.players.filter((entry) => !entry.alive).length;
    this.state.shake = Math.max(this.state.shake, cause === 'explosion' ? 7 : 4);
    this.spawnPlayerDeath(player, cause);
    this.emit({ type: 'elimination', playerId: player.id, cause });
  }

  private triggerTileWarning(tile: Tile, duration: number, chainDepth: number): void {
    if (tile.state !== 'SAFE') return;
    tile.state = 'WARNING';
    tile.hazard = tile.cursed || Math.random() < BLAST_CHANCE ? 'blast' : 'collapse';
    tile.timer = duration;
    tile.warningDuration = duration;
    tile.chainDepth = chainDepth;
    tile.appearProgress = 1;
    this.state.stats.warnings += 1;
    this.emit({ type: 'warning', chainDepth });
    this.spawnWarningSparks(tile);
  }

  private explodeTile(tile: Tile): void {
    tile.state = 'EXPLODING';
    tile.timer = EXPLOSION_LIFETIME;
    this.state.stats.explosions += 1;
    this.state.shake = Math.max(this.state.shake, tile.cursed ? 9 : 5.5);
    this.spawnExplosion(tile);
    this.emit({ type: 'explosion', chainDepth: tile.chainDepth });

    if (tile.cursed && tile.chainDepth < 2) {
      const neighbours = getNeighbourIds(this.state.gridSize, tile.row, tile.col);
      for (const id of neighbours) {
        const neighbour = this.state.tiles[id];
        if (neighbour.state === 'SAFE') {
          this.triggerTileWarning(neighbour, randomRange(0.95, 1.25), tile.chainDepth + 1);
        }
      }
    }
  }

  private breakTile(tile: Tile): void {
    tile.state = 'BROKEN';
    tile.collapseAge = 0;
    tile.timer = 0;
    if (tile.hazard === 'collapse') {
      this.state.shake = Math.max(this.state.shake, 3);
      this.emit({ type: 'collapse' });
    }
    tile.chainDepth = 0;

    const settings = DIFFICULTY_SETTINGS[this.state.difficulty];
    const elevation = clamp(this.state.elapsed / 72, 0, 1);
    const pressure = this.getPressure();
    const brokenCount = this.state.tiles.filter((entry) => entry.state === 'BROKEN').length;
    const canStayBroken = brokenCount < pressure.maxBroken;
    const staysBroken =
      canStayBroken &&
      this.state.elapsed > 24 &&
      Math.random() < pressure.permanentChance;

    tile.regenTimer = staysBroken
      ? Number.POSITIVE_INFINITY
      : randomRange(settings.regenMin, settings.regenMax) + elevation * 2.4;

    this.spawnBreakDust(tile);

    // Tengkorak ikut hancur, lalu muncul lagi di ubin lain secara acak.
    if (tile.cursed) {
      tile.cursed = false;
      this.refillCursedTiles(tile.id);
    }
  }

  /** Menjaga jumlah ubin tengkorak tetap, dengan posisi baru yang acak. */
  private refillCursedTiles(excludeId = -1): void {
    let missing = CURSED_TILE_COUNT - this.state.tiles.filter((tile) => tile.cursed).length;
    while (missing > 0) {
      // Hanya ubin utuh yang kosong dari pemain, supaya tidak muncul tiba-tiba di bawah kaki.
      const free = this.state.tiles.filter(
        (tile) =>
          tile.state === 'SAFE' &&
          !tile.cursed &&
          tile.id !== excludeId &&
          !this.state.players.some(
            (player) => player.alive && this.tileAtPosition(player.x, player.y).id === tile.id,
          ),
      );
      if (free.length === 0) return;
      // Utamakan yang tidak menempel dengan tengkorak lain.
      const spaced = free.filter((tile) =>
        getNeighbourIds(this.state.gridSize, tile.row, tile.col).every(
          (id) => !this.state.tiles[id].cursed,
        ),
      );
      const pool = spaced.length > 0 ? spaced : free;
      const next = pool[Math.floor(Math.random() * pool.length)];
      next.cursed = true;
      this.spawnRegenSparks(next);
      missing -= 1;
    }
  }

  private regenerateTile(tile: Tile): void {
    tile.state = 'SAFE';
    tile.collapseAge = 0;
    tile.appearProgress = 0;
    tile.regenTimer = 0;
    tile.chainDepth = 0;
    tile.warningDuration = 1.8;
    this.spawnRegenSparks(tile);
    // Kalau tadi tidak ada tempat kosong, tengkorak bisa mengisi sekarang.
    this.refillCursedTiles();
  }

  private getAiMove(player: Player, dt: number): { direction: Vec2; speedScale: number } {
    const ai = player.ai;
    if (!ai) return { direction: { x: 0, y: 0 }, speedScale: 0 };

    const settings = DIFFICULTY_SETTINGS[this.state.difficulty];
    const currentTile = this.tileAtPosition(player.x, player.y);
    ai.thinkTimer -= dt;
    ai.idleTimer = Math.max(0, ai.idleTimer - dt);
    ai.panicTimer = Math.max(0, ai.panicTimer - dt);

    if (currentTile.id !== ai.lastTile) {
      ai.lastTile = currentTile.id;
    }

    const inImmediateDanger =
      currentTile.state === 'WARNING' ||
      this.hasDetonatingNeighbour(player.x, player.y);

    if (inImmediateDanger && ai.mode !== 'flee') {
      ai.mode = 'flee';
      ai.path = [];
      ai.waypoint = 0;
      ai.idleTimer = 0;
      ai.thinkTimer = 0;
      ai.panicTimer = randomRange(settings.reactionMin, settings.reactionMax);
    } else if (!inImmediateDanger && ai.mode === 'flee' && ai.thinkTimer <= 0) {
      ai.mode = 'roam';
      ai.thinkTimer = randomRange(0.1, 0.3);
    }

    const pathHasHazard = ai.path
      .slice(ai.waypoint)
      .some((id) => this.state.tiles[id].state !== 'SAFE');

    if (ai.mode === 'flee') {
      const pathBroken = ai.path.length === 0 || ai.waypoint >= ai.path.length;
      const currentTileChanged = ai.path.length > 0 && ai.path[0] !== currentTile.id;
      if (pathBroken || pathHasHazard || ai.thinkTimer <= 0 || currentTileChanged) {
        this.planAiPath(player, ai, true);
        ai.thinkTimer = 0.22;
      }
    } else {
      if (ai.thinkTimer <= 0 || ai.path.length === 0 || ai.waypoint >= ai.path.length || pathHasHazard) {
        this.planAiPath(player, ai, false);
        ai.thinkTimer = randomRange(1.1, 2.4);
      }
    }

    while (ai.path.length > 0 && ai.waypoint < ai.path.length) {
      const waypointTile = this.state.tiles[ai.path[ai.waypoint]];
      if (!waypointTile) {
        ai.waypoint = ai.path.length;
        break;
      }
      const center = tileCenter(waypointTile);
      if (distance(player.x, player.y, center.x, center.y) < 0.17) {
        ai.waypoint += 1;
      } else {
        break;
      }
    }

    if (ai.waypoint >= ai.path.length) {
      ai.path = [];
      if (ai.mode === 'roam') {
        ai.thinkTimer = 0;
      }
    }

    if (ai.mode === 'flee' && ai.panicTimer > 0) {
      return { direction: { x: 0, y: 0 }, speedScale: 0 };
    }

    if (ai.idleTimer > 0 && ai.mode === 'roam') {
      return { direction: { x: 0, y: 0 }, speedScale: 0 };
    }

    let targetX = player.x;
    let targetY = player.y;

    if (ai.path.length > 0 && ai.waypoint < ai.path.length) {
      const targetTile = this.state.tiles[ai.path[ai.waypoint]];
      const center = tileCenter(targetTile);
      const jitter = ai.mode === 'flee' ? 0.03 : 0.12;
      targetX = center.x + Math.sin(this.state.elapsed * 1.3 + ai.phaseOffset) * jitter;
      targetY = center.y + Math.cos(this.state.elapsed * 1.1 + ai.phaseOffset) * jitter;
    } else if (ai.mode === 'flee') {
      const center = tileCenter(currentTile);
      targetX = player.x + (player.x - center.x) * 2;
      targetY = player.y + (player.y - center.y) * 2;
    } else {
      const center = tileCenter(currentTile);
      targetX = center.x;
      targetY = center.y;
    }

    const dx = targetX - player.x;
    const dy = targetY - player.y;
    const length = Math.hypot(dx, dy);
    let dirX = length > 0.001 ? dx / length : 0;
    let dirY = length > 0.001 ? dy / length : 0;

    // Subtle organic wobble so bots do not travel on perfect rails.
    if (ai.mode === 'roam' && length > 0.1) {
      const wobble = Math.sin(this.state.elapsed * 1.7 + ai.phaseOffset) * 0.09;
      const cos = Math.cos(wobble);
      const sin = Math.sin(wobble);
      const rotatedX = dirX * cos - dirY * sin;
      const rotatedY = dirX * sin + dirY * cos;
      dirX = rotatedX;
      dirY = rotatedY;
    }

    // Local threat repulsion. This is what makes a bot shave away from a tile
    // that is already ticking down, even when its path technically clears it.
    for (const tile of this.state.tiles) {
      if (tile.state !== 'WARNING' && tile.state !== 'EXPLODING') continue;
      const center = tileCenter(tile);
      const awayX = player.x - center.x;
      const awayY = player.y - center.y;
      const dist = Math.hypot(awayX, awayY);
      if (dist > 1.15 || dist < 0.001) continue;
      const force = (1.15 - dist) * (tile.state === 'EXPLODING' ? 2.4 : 0.9);
      dirX += (awayX / dist) * force;
      dirY += (awayY / dist) * force;
    }

    // Avoid clustering with other survivors without hard-locking movement.
    for (const other of this.state.players) {
      if (other.id === player.id || !other.alive) continue;
      const awayX = player.x - other.x;
      const awayY = player.y - other.y;
      const dist = Math.hypot(awayX, awayY);
      if (dist > 0.72 || dist < 0.001) continue;
      const force = (0.72 - dist) * 0.65;
      dirX += (awayX / dist) * force;
      dirY += (awayY / dist) * force;
    }

    const finalLength = Math.hypot(dirX, dirY);
    if (finalLength > 0.001) {
      dirX /= finalLength;
      dirY /= finalLength;
    }

    if (ai.mode === 'flee') {
      return { direction: { x: dirX, y: dirY }, speedScale: 1 };
    }

    const idleRoll = Math.random() < 0.006 ? 0.3 : 1;
    if (idleRoll < 1 && ai.mode === 'roam') {
      ai.idleTimer = randomRange(0.16, 0.46);
      return { direction: { x: 0, y: 0 }, speedScale: 0 };
    }

    return {
      direction: { x: dirX, y: dirY },
      speedScale: (0.72 + clamp(ai.speedScale, 0.9, 1.06) * 0.28) * idleRoll,
    };
  }

  private planAiPath(player: Player, ai: AiController, flee: boolean): void {
    const start = this.tileAtPosition(player.x, player.y);
    const gridSize = this.state.gridSize;
    const parent = new Array<number>(this.state.tiles.length).fill(-1);
    const visited = new Array<boolean>(this.state.tiles.length).fill(false);
    const queue: number[] = [start.id];
    const order: number[] = [];
    visited[start.id] = true;

    while (queue.length > 0) {
      const id = queue.shift();
      if (id === undefined) break;
      order.push(id);
      const tile = this.state.tiles[id];
      const neighbours = [
        id - gridSize,
        id + gridSize,
        tile.col > 0 ? id - 1 : -1,
        tile.col < gridSize - 1 ? id + 1 : -1,
      ];
      for (const neighbourId of neighbours) {
        if (neighbourId < 0 || neighbourId >= this.state.tiles.length) continue;
        if (visited[neighbourId]) continue;
        const neighbour = this.state.tiles[neighbourId];
        if (neighbour.state === 'BROKEN' || neighbour.state === 'WARNING' || neighbour.state === 'EXPLODING') {
          continue;
        }
        visited[neighbourId] = true;
        parent[neighbourId] = id;
        queue.push(neighbourId);
      }
    }

    const candidates = order
      .map((id) => this.state.tiles[id])
      .filter((tile) => tile.state === 'SAFE' && tile.id !== start.id);

    if (candidates.length === 0) {
      ai.path = [];
      return;
    }

    const scored = candidates.map((tile) => {
      let hazard = 0;
      for (const neighbourId of getNeighbourIds(gridSize, tile.row, tile.col)) {
        const neighbour = this.state.tiles[neighbourId];
        if (neighbour.state === 'WARNING') hazard += 4.4;
        if (neighbour.state === 'EXPLODING') hazard += 10;
        if (neighbour.state === 'BROKEN') hazard += 0.65;
      }

      const center = tileCenter(tile);
      let crowd = 0;
      for (const other of this.state.players) {
        if (other.id === player.id || !other.alive) continue;
        if (distance(center.x, center.y, other.x, other.y) < 1.05) crowd += 1;
      }

      let pathLength = 0;
      let cursor = tile.id;
      while (cursor !== start.id && cursor >= 0) {
        pathLength += 1;
        cursor = parent[cursor];
      }

      const edge =
        tile.row === 0 || tile.col === 0 || tile.row === gridSize - 1 || tile.col === gridSize - 1
          ? 0.55
          : 0;
      const roamingBias = flee ? 0 : Math.abs(pathLength - 2.4) * 0.55;
      const score =
        pathLength * (flee ? 3.4 : 1.1) +
        hazard * (flee ? 2.6 : 2.2) +
        crowd * 1.15 +
        edge * 0.5 +
        (tile.cursed ? 0.55 : 0) +
        roamingBias +
        Math.random() * (flee ? 0.9 : 1.8);

      return { tile, score };
    });

    scored.sort((a, b) => a.score - b.score);
    const mistakes = DIFFICULTY_SETTINGS[this.state.difficulty].mistakeChance;
    let pickIndex = 0;
    if (flee && scored.length > 1 && Math.random() < mistakes) {
      pickIndex = 1;
    } else if (!flee && scored.length > 2) {
      pickIndex = Math.random() < 0.45 ? 0 : Math.floor(randomRange(0, Math.min(3, scored.length)));
    }

    const target = scored[Math.min(pickIndex, scored.length - 1)].tile;
    const path: number[] = [];
    let cursor = target.id;
    while (cursor !== -1) {
      path.unshift(cursor);
      if (cursor === start.id) break;
      cursor = parent[cursor];
    }

    ai.mode = flee ? 'flee' : 'roam';
    ai.path = path;
    ai.waypoint = path.length > 1 ? 1 : path.length;
    ai.targetTile = target.id;

    if (!flee && Math.random() < 0.18) {
      ai.idleTimer = randomRange(0.16, 0.5);
    }
  }

  private hasDetonatingNeighbour(x: number, y: number): boolean {
    for (const tile of this.state.tiles) {
      if (tile.state !== 'WARNING') continue;
      const center = tileCenter(tile);
      if (distance(x, y, center.x, center.y) < 0.96 && tile.timer < 0.64) {
        return true;
      }
    }
    return false;
  }

  private tileAtPosition(x: number, y: number): Tile {
    const col = clamp(Math.floor(x), 0, this.state.gridSize - 1);
    const row = clamp(Math.floor(y), 0, this.state.gridSize - 1);
    return this.state.tiles[row * this.state.gridSize + col];
  }

  private emit(event: GameEvent): void {
    this.events.push(event);
  }

  private createParticle(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: string,
    gravity: number,
    drag: number,
    rotation = 0,
    rotationSpeed = 0,
  ): Particle | null {
    if (this.state.particles.length >= MAX_PARTICLES) return null;
    const particle: Particle = {
      id: this.state.particles.length + Math.random(),
      kind,
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      size,
      color,
      rotation,
      rotationSpeed,
      gravity,
      drag,
    };
    this.state.particles.push(particle);
    return particle;
  }

  private spawnTrail(player: Player): void {
    for (let i = 0; i < 2; i += 1) {
      const offset = randomRange(-0.055, 0.055);
      this.createParticle(
        'trail',
        player.x - player.vx * 0.03 + offset,
        player.y - player.vy * 0.03 + offset,
        randomRange(-0.18, 0.18),
        randomRange(-0.18, 0.18),
        randomRange(0.26, 0.48),
        randomRange(0.035, 0.06),
        player.color,
        0,
        1.6,
      );
    }
  }

  private spawnTileEmber(tile: Tile): void {
    const center = tileCenter(tile);
    this.createParticle(
      'ember',
      center.x + randomRange(-0.32, 0.32),
      center.y + randomRange(-0.3, 0.3),
      randomRange(-0.2, 0.2),
      randomRange(-0.8, -0.3),
      randomRange(0.3, 0.6),
      randomRange(0.018, 0.036),
      Math.random() < 0.5 ? '#FFC145' : '#FF7A2F',
      -0.2,
      0.6,
    );
  }

  private spawnWarningSparks(tile: Tile): void {
    const center = tileCenter(tile);
    for (let i = 0; i < 4; i += 1) {
      this.createParticle(
        'spark',
        center.x + randomRange(-0.3, 0.3),
        center.y + randomRange(-0.3, 0.3),
        randomRange(-0.5, 0.5),
        randomRange(-1.1, -0.3),
        randomRange(0.25, 0.5),
        randomRange(0.02, 0.04),
        i % 2 === 0 ? '#FFE8C2' : '#FF8A3D',
        0.4,
        0.8,
      );
    }
  }

  private spawnExplosion(tile: Tile): void {
    const center = tileCenter(tile);
    const intensity = tile.cursed ? 1.5 : 1;
    for (let i = 0; i < Math.round(24 * intensity); i += 1) {
      this.spawnExplosionParticle(tile, i % 3 === 0 ? 'smoke' : 'fire');
    }
    for (let i = 0; i < Math.round(8 * intensity); i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randomRange(1.8, 4.2);
      this.createParticle(
        'spark',
        center.x + randomRange(-0.2, 0.2),
        center.y + randomRange(-0.2, 0.2),
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        randomRange(0.26, 0.58),
        randomRange(0.015, 0.035),
        i % 2 === 0 ? '#FFE8A3' : '#FFB13D',
        1.1,
        1.2,
      );
    }
    for (let i = 0; i < 5; i += 1) {
      this.createParticle(
        'shard',
        center.x + randomRange(-0.3, 0.3),
        center.y + randomRange(-0.3, 0.3),
        randomRange(-1.6, 1.6),
        randomRange(-2.4, -0.6),
        randomRange(0.5, 0.95),
        randomRange(0.035, 0.065),
        i % 2 === 0 ? '#65544A' : '#8A7465',
        5.5,
        0.2,
        Math.random() * Math.PI,
        randomRange(-8, 8),
      );
    }
  }

  private spawnExplosionParticle(tile: Tile, kind: 'fire' | 'smoke'): void {
    const center = tileCenter(tile);
    const angle = Math.random() * Math.PI * 2;
    const speed = kind === 'fire' ? randomRange(0.8, 3.2) : randomRange(0.2, 1.15);
    const colors = ['#FFF3C4', '#FFC145', '#FF7A2F', '#F2541B'];
    this.createParticle(
      kind,
      center.x + randomRange(-0.28, 0.28),
      center.y + randomRange(-0.28, 0.28),
      Math.cos(angle) * speed,
      Math.sin(angle) * speed - (kind === 'smoke' ? 0.5 : 0.15),
      kind === 'fire' ? randomRange(0.25, 0.65) : randomRange(0.6, 1.25),
      kind === 'fire' ? randomRange(0.035, 0.1) : randomRange(0.06, 0.14),
      kind === 'fire' ? colors[Math.floor(Math.random() * colors.length)] : '#3A2B27',
      kind === 'smoke' ? -0.35 : 0.25,
      kind === 'smoke' ? 0.9 : 1.4,
    );
  }

  private spawnBreakDust(tile: Tile): void {
    const center = tileCenter(tile);
    for (let i = 0; i < 8; i += 1) {
      this.createParticle(
        'smoke',
        center.x + randomRange(-0.3, 0.3),
        center.y + randomRange(-0.3, 0.3),
        randomRange(-0.5, 0.5),
        randomRange(-0.9, -0.15),
        randomRange(0.45, 1.1),
        randomRange(0.05, 0.11),
        '#4C3B33',
        -0.2,
        0.7,
      );
    }
  }

  private spawnRegenSparks(tile: Tile): void {
    const center = tileCenter(tile);
    for (let i = 0; i < 6; i += 1) {
      this.createParticle(
        'spark',
        center.x + randomRange(-0.34, 0.34),
        center.y + randomRange(-0.1, 0.3),
        randomRange(-0.25, 0.25),
        randomRange(-0.7, -0.15),
        randomRange(0.3, 0.6),
        randomRange(0.015, 0.03),
        '#FFB13D',
        0.2,
        0.8,
      );
    }
  }

  private spawnPlayerDeath(player: Player, cause: 'explosion' | 'pit'): void {
    // Jatuh ke lubang: tanpa api atau pecahan badan, hanya debu di tepi lubang.
    if (cause === 'pit') {
      for (let i = 0; i < 10; i += 1) {
        this.createParticle(
          'smoke',
          player.x + randomRange(-0.2, 0.2),
          player.y + randomRange(-0.2, 0.2),
          randomRange(-0.5, 0.5),
          randomRange(-0.5, 0.5),
          randomRange(0.3, 0.7),
          randomRange(0.04, 0.08),
          '#8A7465',
          0,
          1.2,
        );
      }
      return;
    }
    const shardCount = 18;
    for (let i = 0; i < shardCount; i += 1) {
      const angle = (i / shardCount) * Math.PI * 2 + Math.random() * 0.5;
      const speed = randomRange(0.9, 3.6);
      this.createParticle(
        'shard',
        player.x,
        player.y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 0.7,
        randomRange(0.5, 1.15),
        randomRange(0.035, 0.085),
        i % 4 === 0 ? player.outline : player.color,
        5.2,
        0.25,
        Math.random() * Math.PI,
        randomRange(-9, 9),
      );
    }
    for (let i = 0; i < 10; i += 1) {
      this.createParticle(
        'fire',
        player.x + randomRange(-0.12, 0.12),
        player.y + randomRange(-0.12, 0.12),
        randomRange(-1.8, 1.8),
        randomRange(-2.2, -0.2),
        randomRange(0.24, 0.6),
        randomRange(0.035, 0.08),
        i % 2 === 0 ? '#FFD27A' : '#FF7A2F',
        1.4,
        1.1,
      );
    }
  }

  private updateParticles(dt: number): void {
    const alive: Particle[] = [];
    for (const particle of this.state.particles) {
      particle.life -= dt;
      if (particle.life <= 0) continue;
      particle.vx -= particle.vx * particle.drag * dt;
      particle.vy -= particle.vy * particle.drag * dt;
      particle.vy += particle.gravity * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.rotation += particle.rotationSpeed * dt;
      alive.push(particle);
    }
    this.state.particles = alive;
  }
}
