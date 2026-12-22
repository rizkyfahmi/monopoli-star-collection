/**
 * Domain types for Gangsing Arena (gangsing-arena) — Octagon Spinning Top Brawler.
 *
 * Simulation runs in a resolution-independent 2D coordinate space centered at (0, 0).
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED';

export type WallId =
  | 'top'
  | 'top-right'
  | 'right'
  | 'bottom-right'
  | 'bottom'
  | 'bottom-left'
  | 'left'
  | 'top-left';

export type SpikeState = 'IDLE' | 'WARNING' | 'ACTIVE' | 'RETRACTING';

export type ParticleKind = 'trail' | 'spark' | 'explosion' | 'shard' | 'ring' | 'confetti';

export interface Vec2 {
  x: number;
  y: number;
}

export interface OctagonWall {
  id: WallId;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  /** Unit normal pointing INWARD toward arena center (0, 0). */
  nx: number;
  ny: number;
  length: number;
  isDiagonal: boolean;
  /** Color theme for diagonal player bumper walls, or null for metallic cardinal walls. */
  accentColor: string | null;
  deepColor: string | null;
  spikeCount: number;
  spikeState: SpikeState;
  /** 0 = fully retracted, ~0.25 = warning peek, 1 = full deadly extension. */
  spikeExtension: number;
}

export interface GangsingTop {
  id: PlayerId;
  slotIndex: number;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  lightColor: string;
  glowColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Continuous high-speed blade rotation angle in radians. */
  spinAngle: number;
  /** Angular velocity in rad/s. */
  spinSpeed: number;
  /** Phase accumulator for low-HP wobble precession when hp <= 2. */
  wobblePhase: number;
  /** Remaining invulnerability seconds after taking spike damage. */
  invulnTimer: number;
  /** Brief white flash timer on hit/clash. */
  hitFlash: number;
  /** Timer controlling trail particle emission cadence. */
  trailTimer: number;
  eliminatedOrder: number;
  knockouts: number;
  lastClashedBy: PlayerId | null;
  lastClashedTimer: number;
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
  spin: number;
}

export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  lightColor: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  invulnerable: boolean;
}

export interface GangsingStanding {
  id: PlayerId;
  rank: number;
  name: string;
  shortName: string;
  color: string;
  lightColor: string;
  hp: number;
  maxHp: number;
  knockouts: number;
  isWinner: boolean;
}

export interface GangsingArenaUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  elapsed: number;
  diagonalSpikesUnlocked: boolean;
  players: PlayerHudInfo[];
  winnerId: PlayerId | null;
  rematch: string[] | null;
  standings: GangsingStanding[];
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'clash'; intensity: number }
  | { type: 'wall-bounce' }
  | { type: 'spike-warning' }
  | { type: 'spike-extend' }
  | { type: 'spike-hit'; playerId: PlayerId; hpLeft: number }
  | { type: 'eliminate'; playerId: PlayerId }
  | { type: 'rematch'; names: string[] }
  | { type: 'finish'; winnerId: PlayerId };

export type PlayerMoveMap = Record<PlayerId, Vec2>;

export interface GameInput {
  moves: PlayerMoveMap;
}

export interface GameState {
  phase: GamePhase;
  phaseBeforePause: GamePhase | null;
  countdown: number;
  goFlash: number;
  elapsed: number;
  screenShake: number;
  diagonalSpikesUnlocked: boolean;
  walls: OctagonWall[];
  players: GangsingTop[];
  particles: Particle[];
  winnerId: PlayerId | null;
  rematch: string[] | null;
  standings: GangsingStanding[];
}

export interface ArenaViewport {
  centerX: number;
  centerY: number;
  scale: number;
  width: number;
  height: number;
}


