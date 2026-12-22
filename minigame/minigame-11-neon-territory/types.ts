/**
 * Domain types for Neon Territory (neon-territory).
 *
 * Simulation runs on a resolution-independent grid (0..gridCols, 0..gridRows)
 * with continuous car coordinates and zero DOM/Canvas dependencies.
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED';

export type PowerUpKind = 'freeze' | 'boost';

export type DeathReason = 'trail-cut' | 'self-trail' | 'car-crash';

export type ParticleKind = 'spark' | 'burst' | 'ring' | 'frost' | 'flame';

export interface Vec2 {
  x: number;
  y: number;
}

export interface PowerUpItem {
  id: number;
  kind: PowerUpKind;
  x: number;
  y: number;
  spawnAge: number;
}

export interface Player {
  id: PlayerId;
  /** 1..4 numeric owner ID stored inside ownerGrid and trailGrid. */
  numId: number;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  glowColor: string;
  homeX: number;
  homeY: number;
  homeHeading: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  heading: number;
  radius: number;
  /** True while the car is outside its owned territory laying an active trail. */
  hasTrail: boolean;
  /** Continuous polyline of the active trail for smooth neon rendering & hit checks. */
  trailPoints: Vec2[];
  /** Remaining respawn penalty seconds (0 = alive on arena). */
  respawnTimer: number;
  /** True when the player's entire territory was wiped to 0% (permanently eliminated). */
  eliminated: boolean;
  /** Remaining freeze debuff seconds inflicted by an opponent's Freeze power-up. */
  frozenTimer: number;
  /** Remaining Nitro speed boost seconds (+45% max speed). */
  boostTimer: number;
  /** Brief post-respawn invulnerability seconds (blinking shield). */
  invulnTimer: number;
  /** Brief visual flash when capturing a new territory region. */
  captureFlash: number;
  ownedCells: number;
  percentage: number;
  kills: number;
  antennaPhase: number;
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
  drag: number;
}

export interface PlayerStanding {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  percentage: number;
  ownedCells: number;
  kills: number;
  eliminated: boolean;
  rank: number;
  isWinner: boolean;
}

export interface GameState {
  phase: GamePhase;
  phaseBeforePause: GamePhase | null;
  gridCols: number;
  gridRows: number;
  totalCells: number;
  /** Flat row-major grid: 0 = neutral, 1..4 = owned by player numId. */
  ownerGrid: Uint8Array;
  /** Flat row-major grid: 0 = none, 1..4 = active trail of player numId. */
  trailGrid: Uint8Array;
  /** Incremented whenever ownerGrid changes so the renderer can cache territory bitmaps. */
  gridVersion: number;
  players: Player[];
  powerUps: PowerUpItem[];
  particles: Particle[];
  countdown: number;
  goFlash: number;
  timeLeft: number;
  duration: number;
  elapsed: number;
  winnerId: PlayerId | null;
  standings: PlayerStanding[];
}

export interface PlayerHudInfo {
  id: PlayerId;
  numId: number;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  percentage: number;
  kills: number;
  respawning: boolean;
  eliminated: boolean;
  frozen: boolean;
  boosted: boolean;
  captureFlash: number;
}

export interface NeonTerritoryUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  duration: number;
  players: PlayerHudInfo[];
  winnerId: PlayerId | null;
  standings: PlayerStanding[];
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'capture'; playerId: PlayerId; cellsGained: number }
  | { type: 'death'; playerId: PlayerId; killerId: PlayerId | null; reason: DeathReason }
  | { type: 'perm-eliminate'; playerId: PlayerId }
  | { type: 'powerup-freeze'; playerId: PlayerId }
  | { type: 'powerup-boost'; playerId: PlayerId }
  | { type: 'respawn'; playerId: PlayerId }
  | { type: 'tick'; secondsLeft: number }
  | { type: 'finish'; winnerId: PlayerId };

export type PlayerMoveMap = Record<PlayerId, Vec2>;

export interface GameInput {
  moves: PlayerMoveMap;
}

export interface ArenaViewport {
  arenaX: number;
  arenaY: number;
  arenaW: number;
  arenaH: number;
  cellSize: number;
}


