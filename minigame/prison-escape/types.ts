/**
 * Domain types for Prison Escape (prison-escape).
 *
 * Simulation runs in a resolution-independent 2D compound coordinate space
 * (0..MAP_WIDTH, 0..MAP_HEIGHT) and is projected onto the canvas by render.ts.
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED';

export type GuardMode = 'PATROL' | 'CHASE';

export type ExplorerClass =
  | 'yellow-explorer'
  | 'blue-scout'
  | 'red-ranger'
  | 'green-specialist';

export type WardenKind =
  | 'horned-stalker'
  | 'bramble-brute'
  | 'spike-crawler'
  | 'glow-horn-beast';

export type ParticleKind = 'spark' | 'key' | 'alert' | 'ring' | 'confetti';

export interface Vec2 {
  x: number;
  y: number;
}

export interface WallRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CellZone {
  ownerId: PlayerId;
  x: number;
  y: number;
  w: number;
  h: number;
  spawnX: number;
  spawnY: number;
  color: string;
  deepColor: string;
  doorSide: 'left' | 'right';
}

export interface ExitGate {
  ownerId: PlayerId;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  outline: string;
  side: 'top' | 'bottom';
  keysInserted: number;
  requiredKeys: number;
  isOpen: boolean;
}

export interface LaserBarrier {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  horizontal: boolean;
  phaseOffset: number;
  period: number;
  onDuration: number;
  active: boolean;
  warning: boolean;
}

export interface KeyItem {
  id: number;
  x: number;
  y: number;
  carrierId: PlayerId | null;
  spawnAge: number;
  bobPhase: number;
}

export interface Guard {
  id: number;
  kind: WardenKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  facing: number;
  mode: GuardMode;
  targetPlayerId: PlayerId | null;
  lastSeenPos: Vec2 | null;
  memoryTimer: number;
  waypoints: readonly Vec2[];
  waypointIndex: number;
  navPath: Vec2[];
  navTimer: number;
  patrolSpeed: number;
  chaseSpeed: number;
  visionRange: number;
  visionHalfAngle: number;
  coneColor: 'red' | 'amber' | 'gold';
  visionPoly: Vec2[];
  stepPhase: number;
  alertFlash: number;
  attackTimer: number;
  roarTimer: number;
}

export interface BustedDecal {
  id: number;
  x: number;
  y: number;
  facing: number;
  life: number;
  maxLife: number;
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
}

export interface Player {
  id: PlayerId;
  explorerClass: ExplorerClass;
  name: string;
  shortName: string;
  isBot: boolean;
  color: string;
  deepColor: string;
  outline: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  facing: number;
  cellX: number;
  cellY: number;
  hasKey: boolean;
  keyId: number | null;
  keysDelivered: number;
  requiredKeys: number;
  caughtCount: number;
  stunTimer: number;
  actionTimer: number;
  laserZapCooldown: number;
  stepPhase: number;
  botPath: Vec2[];
  botThinkTimer: number;
}

export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  isBot: boolean;
  color: string;
  deepColor: string;
  outline: string;
  hasKey: boolean;
  keysDelivered: number;
  requiredKeys: number;
  caughtCount: number;
  stunned: boolean;
}

export interface PrisonEscapeStanding {
  id: PlayerId;
  name: string;
  shortName: string;
  isBot: boolean;
  color: string;
  outline: string;
  hasKey: boolean;
  keysDelivered: number;
  requiredKeys: number;
  caughtCount: number;
  isWinner: boolean;
}

export interface PrisonEscapeUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  elapsedSeconds: number;
  players: PlayerHudInfo[];
  winnerId: PlayerId | null;
  rematch: string[] | null;
  standings: PrisonEscapeStanding[];
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'key-pickup'; playerId: PlayerId }
  | { type: 'key-drop'; playerId: PlayerId }
  | { type: 'key-unlock'; playerId: PlayerId; keysDelivered: number }
  | { type: 'gate-open'; playerId: PlayerId }
  | { type: 'guard-alert'; guardId: number }
  | { type: 'warden-roar'; guardId: number }
  | { type: 'caught'; playerId: PlayerId }
  | { type: 'laser-zap'; playerId: PlayerId }
  | { type: 'rematch'; names: string[] }
  | { type: 'finish'; winnerId: PlayerId };

export type PlayerMoveMap = Record<PlayerId, Vec2>;

export interface GameInput {
  moves: PlayerMoveMap;
}

export interface GameState {
  phase: GamePhase;
  phaseBeforePause: GamePhase | null;
  mapWidth: number;
  mapHeight: number;
  walls: readonly WallRect[];
  cells: readonly CellZone[];
  exits: readonly ExitGate[];
  lasers: LaserBarrier[];
  keys: KeyItem[];
  guards: Guard[];
  players: Player[];
  bustedDecals: BustedDecal[];
  particles: Particle[];
  countdown: number;
  goFlash: number;
  elapsed: number;
  winnerId: PlayerId | null;
  rematch: string[] | null;
  standings: PrisonEscapeStanding[];
}

export interface ArenaViewport {
  offsetX: number;
  offsetY: number;
  scale: number;
  mapPixelW: number;
  mapPixelH: number;
  width: number;
  height: number;
}
