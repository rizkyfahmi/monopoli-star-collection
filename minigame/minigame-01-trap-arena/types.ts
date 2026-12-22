/**
 * Shared domain types for the Trap Arena mini-game.
 *
 * World space is expressed in tiles: x/y 0..gridSize. The renderer maps those
 * units to canvas pixels, which keeps simulation completely resolution-free.
 */

export type Difficulty = 'easy' | 'normal' | 'hard';

export type TileState = 'SAFE' | 'WARNING' | 'EXPLODING' | 'BROKEN';

export type GamePhase = 'MENU' | 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

/** 'blast' meledak (mematikan), 'collapse' runtuh (jatuh bila pijakan kurang). */
export type TileHazard = 'blast' | 'collapse';

export type EliminationCause = 'explosion' | 'pit';

export type AiMode = 'settle' | 'roam' | 'flee';

export type ParticleKind = 'trail' | 'ember' | 'fire' | 'smoke' | 'shard' | 'spark';

export interface Vec2 {
  x: number;
  y: number;
}

export interface DifficultySettings {
  id: Difficulty;
  label: string;
  tagline: string;
  description: string;
  botSpeed: number;
  reactionMin: number;
  reactionMax: number;
  mistakeChance: number;
  waveInterval: number;
  waveVariance: number;
  stepTrapChance: number;
  warningMin: number;
  warningMax: number;
  regenMin: number;
  regenMax: number;
}

export interface Tile {
  /** Stable index: row * gridSize + col. */
  id: number;
  row: number;
  col: number;
  state: TileState;
  hazard: TileHazard;
  /** Seconds since the slab started falling (BROKEN tiles only). */
  collapseAge: number;
  /** Seconds left in the current WARNING / EXPLODING phase. */
  timer: number;
  /** Duration used to normalise warning visuals. */
  warningDuration: number;
  /** Seconds until a BROKEN tile regenerates. Infinity means it stays open. */
  regenTimer: number;
  /** 0..1 scale-in animation after regenerating. */
  appearProgress: number;
  /** True for the four randomly placed trap tiles (skull engravings, chain explosions). */
  cursed: boolean;
  /** Deterministic visual seed for cracks and chipped edges. */
  visualSeed: number;
  /** How many chain explosions reached this tile (0 = direct trigger). */
  chainDepth: number;
}

export interface AiController {
  thinkTimer: number;
  panicTimer: number;
  path: Tile['id'][];
  waypoint: number;
  mode: AiMode;
  idleTimer: number;
  phaseOffset: number;
  targetTile: Tile['id'];
  lastTile: Tile['id'];
  /** Slight speed variation per bot so movement does not look synchronised. */
  speedScale: number;
}

export interface Player {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  isHuman: boolean;
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  speed: number;
  facing: number;
  eliminatedAt: number | null;
  /** Seconds since death; keeps running after the round clock stops. */
  deathAge: number;
  /** Walk cycle phase, advanced by distance travelled. */
  walkPhase: number;
  /** Centre of the hole a falling player is pulled into (tile units). */
  fallTarget: Vec2 | null;
  cause: EliminationCause | null;
  trailTimer: number;
  stepTrapCooldown: number;
  /** Last tile the player's centre occupied; used for footstep trap triggers. */
  lastTile: number;
  ai: AiController | null;
}

export interface Particle {
  id: number;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  gravity: number;
  drag: number;
}

export interface GameStats {
  /** Match duration in seconds. */
  survivalSeconds: number;
  eliminations: number;
  explosions: number;
  warnings: number;
  winnerId: PlayerId | null;
}

export interface GameState {
  phase: GamePhase;
  phaseBeforePause: GamePhase | null;
  difficulty: Difficulty;
  gridSize: number;
  tiles: Tile[];
  players: Player[];
  particles: Particle[];
  /** Simulation time for the current round. Frozen while paused. */
  elapsed: number;
  countdown: number;
  goFlash: number;
  shake: number;
  waveTimer: number;
  waveIndex: number;
  winnerId: PlayerId | null;
  /** Pemain yang jatuh bersamaan dan menunggu rematch. */
  tied: PlayerId[] | null;
  /** Diisi saat ronde ini adalah rematch. */
  rematch: PlayerId[] | null;
  /** Lama sejak tersisa satu pemain, untuk mendeteksi jatuh bersamaan. */
  tieWait: number;
  /** True once the last duel has resolved; lets the death FX play before GAME_OVER. */
  roundEnding: boolean;
  finishTimer: number;
  stats: GameStats;
  round: number;
}

export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  alive: boolean;
  cause: EliminationCause | null;
  isHuman: boolean;
}

export interface TrapArenaUiState {
  phase: GamePhase;
  difficulty: Difficulty;
  countdown: number;
  elapsed: number;
  goFlash: number;
  winnerId: PlayerId | null;
  /** Nama pendek peserta rematch, null di ronde biasa. */
  rematch: string[] | null;
  players: PlayerHudInfo[];
  stats: GameStats;
  waveIndex: number;
  dangerLevel: number;
  round: number;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'warning'; chainDepth: number }
  | { type: 'explosion'; chainDepth: number }
  | { type: 'collapse' }
  | { type: 'elimination'; playerId: PlayerId; cause: EliminationCause }
  | { type: 'victory'; winnerId: PlayerId | null };

export type PlayerMoveMap = Record<PlayerId, Vec2>;

export interface GameInput {
  /** One analog vector per player, all sampled in the same frame. */
  moves: PlayerMoveMap;
}

export interface BoardGeometry {
  boardX: number;
  boardY: number;
  boardSize: number;
  tileSize: number;
}

