/**
 * Domain types for Gangsing Arena (gangsing-arena) — Tropical Island Spinning Top Brawler.
 *
 * Simulation runs in a resolution-independent 2D coordinate space centered at (0, 0).
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED';

export type ParticleKind = 'trail' | 'spark' | 'explosion' | 'shard' | 'ring' | 'confetti' | 'splash';

export interface Vec2 {
  x: number;
  y: number;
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
  /** Kekuatan putaran gangsing (0..100%). Berkurang saat menyentuh air. */
  spinPower: number;
  maxSpinPower: number;
  /** True saat gangsing sedang menyentuh/berada di air laut luar pulau. */
  inWater: boolean;
  alive: boolean;
  /** Continuous high-speed blade rotation angle in radians. */
  spinAngle: number;
  /** Angular velocity in rad/s. */
  spinSpeed: number;
  /** Phase accumulator for low-spin wobble precession when spinPower <= 30. */
  wobblePhase: number;
  /** Brief white flash timer on hit/clash. */
  hitFlash: number;
  /** Timer controlling trail particle emission cadence. */
  trailTimer: number;
  /** Timer controlling water splash particle emission cadence. */
  splashTimer: number;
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
  spinPower: number;
  maxSpinPower: number;
  inWater: boolean;
  alive: boolean;
}

export interface GangsingStanding {
  id: PlayerId;
  rank: number;
  name: string;
  shortName: string;
  color: string;
  lightColor: string;
  spinPower: number;
  maxSpinPower: number;
  knockouts: number;
  isWinner: boolean;
}

export interface GangsingArenaUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  elapsed: number;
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
  | { type: 'water-splash'; playerId: PlayerId }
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
  islandRadius: number;
  centerObstacleRadius: number;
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
