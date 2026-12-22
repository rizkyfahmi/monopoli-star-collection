/**
 * Domain types for Fruit Memory Arena.
 *
 * Positions are expressed in tile units (0..gridSize) so the simulation is
 * independent from canvas resolution. Only the renderer maps them to pixels.
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase =
  | 'COUNTDOWN'
  | 'ROUND_INTRO'
  | 'MEMORIZE'
  | 'ANNOUNCE'
  | 'CHOOSE'
  | 'REVEAL'
  | 'FINISHED';

export type FruitKind =
  | 'watermelon'
  | 'orange'
  | 'banana'
  | 'kiwi'
  | 'grape'
  | 'mango'
  | 'strawberry'
  | 'pineapple'
  | 'apple'
  | 'cherry';

export type TileState = 'hidden' | 'revealed' | 'safe' | 'collapsing' | 'collapsed';

export type MatchEndReason = 'last-survivor';

export type PadStatus = 'ready' | 'watching' | 'choose' | 'safe' | 'out' | 'winner';

export type ParticleKind = 'trail' | 'bubble' | 'spark' | 'confetti' | 'score' | 'ring';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Player {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  speed: number;
  facing: number;
  walkPhase: number;
  trailTimer: number;
  alive: boolean;
  /** performance.now() captured the instant the player started falling. */
  fallenAtMs: number | null;
  /** Milliseconds survived since the round began (memorize phase). */
  survivedMs: number | null;
  eliminatedRound: number | null;
  /** Tile the player was standing on when the choose phase ended. */
  lockedTileId: number | null;
  /** Reveal-phase timestamp used by the fall animation. */
  fallRevealAt: number | null;
  /** Detik sejak pemain jatuh (runtuh atau melangkah keluar tepi), untuk animasi jatuh. */
  fallAge: number;
  safeFlash: number;
}

export interface GridTile {
  id: number;
  row: number;
  col: number;
  fruit: FruitKind;
  isTarget: boolean;
  state: TileState;
  revealTimer: number;
  cooldown: number;
  /** True once this tile has flipped at least once during the current watch phase. */
  memorySeen: boolean;
  /** Seconds into the reveal phase before a decoy tile sinks. */
  collapseDelay: number;
  /** Deterministic visual variance. */
  visualSeed: number;
  /** Progres lantai naik dari bawah: 0 = belum muncul (lubang), 1 = sudah utuh. */
  rise: number;
  /** Detik tunggu sebelum lantai ini mulai naik (gelombang dari baris bawah ke atas). */
  riseDelay: number;
}

export interface TargetItem {
  fruit: FruitKind;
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
  label?: string;
}

export interface GameConfig {
  gridSize: number;
  playerSpeed: number;
  countdownSeconds: number;
  roundIntroSeconds: number;
  memorizeSeconds: number;
  announceSeconds: number;
  chooseSeconds: number;
  tileRevealSeconds: number;
  maxOpenTiles: number;
  /** Round 1 starts with this many fruit types on the board. */
  fruitStartCount: number;
  /** Later rounds add one fruit type per round until this cap. */
  fruitMaxCount: number;
}

export interface PlayerStanding {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  rank: number;
  alive: boolean;
  eliminatedRound: number | null;
  survivedMs: number | null;
  isWinner: boolean;
}

export interface MatchResult {
  winnerId: PlayerId;
  reason: MatchEndReason;
  standings: PlayerStanding[];
  roundsPlayed: number;
  /** Human-readable explanation shown on the result card. */
  detail: string;
}

export interface GameState {
  phase: GamePhase;
  /** Peserta rematch ronde ini, null di ronde biasa. */
  rematch: PlayerId[] | null;
  config: GameConfig;
  gridSize: number;
  tiles: GridTile[];
  targets: TargetItem[];
  players: Player[];
  particles: Particle[];
  round: number;
  phaseTimeLeft: number;
  countdown: number;
  /** Sisa detik teks "GO" setelah hitung mundur selesai. */
  goFlash: number;
  elapsed: number;
  revealElapsed: number;
  revealDuration: number;
  roundStartedAtMs: number;
  winnerId: PlayerId | null;
  endReason: MatchEndReason | null;
  result: MatchResult | null;
  stats: {
    roundsPlayed: number;
    eliminations: number;
    bumps: number;
  };
}

export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  alive: boolean;
  status: PadStatus;
}

export interface MemoryArenaUiState {
  /** Nama pendek peserta rematch, null di ronde biasa. */
  rematch: string[] | null;
  phase: GamePhase;
  round: number;
  phaseTimeLeft: number;
  countdown: number;
  /** Sisa detik teks "GO" setelah hitung mundur selesai. */
  goFlash: number;
  targets: TargetItem[];
  players: PlayerHudInfo[];
  aliveCount: number;
  winnerId: PlayerId | null;
  endReason: MatchEndReason | null;
  result: MatchResult | null;
  stats: {
    roundsPlayed: number;
    eliminations: number;
    bumps: number;
  };
  config: GameConfig;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'round-intro'; round: number }
  | { type: 'memorize-start'; round: number }
  | { type: 'announce-start'; round: number }
  | { type: 'choose-start'; round: number }
  | { type: 'tile-open' }
  | { type: 'evaluate' }
  | { type: 'safe'; playerId: PlayerId }
  | { type: 'fall'; playerId: PlayerId; tileId: number }
  | { type: 'round-clear'; round: number }
  | { type: 'tick'; secondsLeft: number; phase: GamePhase }
  | { type: 'victory'; winnerId: PlayerId; reason: MatchEndReason }
  | { type: 'bump' };

export type PlayerMoveMap = Record<PlayerId, Vec2>;

export interface GameInput {
  /** All four analog vectors sampled in the same animation frame. */
  moves: PlayerMoveMap;
}

export interface BoardGeometry {
  boardX: number;
  boardY: number;
  boardSize: number;
  tileSize: number;
}
