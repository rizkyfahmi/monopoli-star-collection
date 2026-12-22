/**
 * Domain types for Ice Drift Race (ice-drift).
 *
 * Simulation runs in a resolution-independent world coordinate space
 * (0..WORLD_WIDTH, 0..WORLD_HEIGHT) and is projected onto the canvas by render.ts.
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED';

export type ParticleKind = 'snow' | 'spark' | 'splash' | 'ring' | 'confetti';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TrackArrow {
  x: number;
  y: number;
  angle: number;
}

export interface SectorLine {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  isFinish?: boolean;
}

export interface CurbQuad {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  cx: number;
  cy: number;
  dx: number;
  dy: number;
  isAccent: boolean;
}

export interface CheckpointZone {
  id: number;
  x: number;
  y: number;
  radius: number;
}

export interface SkidSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface IceFloe {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  bobPhase: number;
  points: Vec2[];
}

export interface SeaCreature {
  x: number;
  y: number;
  angle: number;
  speed: number;
  scale: number;
  phase: number;
  orbitRadiusX: number;
  orbitRadiusY: number;
  orbitAngle: number;
  angularSpeed: number;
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
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  facing: number;
  /** Visual lean angle while drifting around corners. */
  lean: number;
  /** 0..1 intensity of lateral ice drift on the current frame. */
  driftIntensity: number;
  laps: number;
  /** Elapsed match seconds when the player completed their latest lap. */
  lastLapAt: number | null;
  /** Index of the next sequential checkpoint (0..CHECKPOINTS.length). */
  nextCheckpoint: number;
  /** Last known centerline sample index while safely on the ice. */
  lastSafeIndex: number;
  /** Remaining penalty timer when the player falls into the water (0 = active on ice). */
  respawnTimer: number;
  /** World coordinates where the player splashed into the water. */
  splashPos: Vec2 | null;
  /** Safe track position where the player will reappear. */
  respawnPos: Vec2;
  respawnFacing: number;
  /** Brief post-respawn shimmer timer. */
  invulnTimer: number;
  /** Flash timer triggered on completing a lap. */
  lapFlash: number;
  skidTimer: number;
  skatePhase: number;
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
  laps: number;
  lastLapAt: number | null;
  rank: number;
  isWinner: boolean;
}

export interface GameState {
  phase: GamePhase;
  phaseBeforePause: GamePhase | null;
  worldWidth: number;
  worldHeight: number;
  trackHalfWidth: number;
  centerline: readonly Vec2[];
  outerPoly: readonly Vec2[];
  innerPoly: readonly Vec2[];
  curbs: readonly CurbQuad[];
  waypoints: readonly Vec2[];
  checkpoints: readonly CheckpointZone[];
  arrows: readonly TrackArrow[];
  sectorLines: readonly SectorLine[];
  floes: readonly IceFloe[];
  creatures: SeaCreature[];
  players: Player[];
  particles: Particle[];
  skids: SkidSegment[];
  countdown: number;
  goFlash: number;
  targetLaps: number;
  elapsed: number;
  winnerId: PlayerId | null;
  standings: PlayerStanding[];
}

export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  laps: number;
  respawning: boolean;
  lapFlash: number;
}

export interface IceDriftUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  targetLaps: number;
  players: PlayerHudInfo[];
  winnerId: PlayerId | null;
  standings: PlayerStanding[];
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'drift'; intensity: number }
  | { type: 'bump'; intensity: number }
  | { type: 'splash'; playerId: PlayerId }
  | { type: 'respawn'; playerId: PlayerId }
  | { type: 'lap'; playerId: PlayerId; laps: number }
  | { type: 'finish'; winnerId: PlayerId };

export type PlayerMoveMap = Record<PlayerId, Vec2>;

export interface GameInput {
  moves: PlayerMoveMap;
}

export interface WorldViewport {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
  scale: number;
  width: number;
  height: number;
}


