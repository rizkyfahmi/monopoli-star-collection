/**
 * Domain types for Snowball Arena.
 *
 * World coordinates are in "arena units" (0..WORLD_SIZE). The renderer maps
 * them to pixels so simulation is resolution independent.
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type ParticleKind = 'snow' | 'splash' | 'spark' | 'star' | 'feather' | 'ring';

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
  baseSpeed: number;
  facing: number;
  /** Last non-zero analog direction, used as throw direction. */
  lastAim: Vec2;
  alive: boolean;
  /** Match elapsed seconds when the player fell out. */
  eliminatedAt: number | null;
  /** > 0 while the player is dizzy/supine after being run over. */
  stunTimer: number;
  /** 0..1 snowball build progress while rolling. */
  snowballSize: number;
  /** Walk cycle phase, advanced by distance travelled. */
  walkPhase: number;
  /** True while the player is being flung through the air past the island edge. */
  flying: boolean;
  /** Seconds elapsed / total duration of the flight (knockback carry-over). */
  flyElapsed: number;
  flyDuration: number;
  /** True while the fall animation is playing (already eliminated). */
  falling: boolean;
  /** 0..1 progress of the fall animation. */
  fallProgress: number;
  /** Knockback velocity applied by thrown snowballs, decays over time. */
  knockVx: number;
  knockVy: number;
  /** Small squash/stretch feedback timer. */
  hitFlash: number;
  /** Direction the player was launched out (unit-ish vector). */
  fallDirX: number;
  fallDirY: number;
  /** Knockback power at elimination moment (for edge impact animation). */
  fallPower: number;
  /** How far past arena edge the player was pushed (for overshoot animation). */
  fallOvershoot: number;
  /** Distance moved while holding analog before snowball starts forming. */
  rollMoveDistance: number;
  /** Owners whose rolling ball already hit this player (must exit range before re-hit). */
  runoverBlockedBy: PlayerId[];
  /** Smooth slide applied when a downed player gets up under this player. */
  shoveVx: number;
  shoveVy: number;
  shoveTimer: number;
}

export interface ThrownBall {
  id: number;
  ownerId: PlayerId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 0..1 size ratio at throw time (drives radius and knockback). */
  sizeRatio: number;
  radius: number;
  alive: boolean;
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
  text?: string;
}

export interface GameState {
  phase: GamePhase;
  phaseBeforePause: GamePhase | null;
  worldSize: number;
  arenaRadius: number;
  players: Player[];
  thrownBalls: ThrownBall[];
  particles: Particle[];
  elapsed: number;
  countdown: number;
  goFlash: number;
  shake: number;
  winnerId: PlayerId | null;
  /** Players who fell within the tie window, triggering a rematch. */
  tied: PlayerId[] | null;
  /** Names shown on the rematch banner. */
  rematch: string[] | null;
  rematchIds: PlayerId[] | null;
  tieWait: number;
  roundEnding: boolean;
  finishTimer: number;
  round: number;
}

export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  alive: boolean;
  eliminatedAt: number | null;
}

export interface SnowballUiState {
  phase: GamePhase;
  countdown: number;
  elapsed: number;
  goFlash: number;
  winnerId: PlayerId | null;
  rematch: string[] | null;
  players: PlayerHudInfo[];
  round: number;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'roll-start' }
  | { type: 'throw'; sizeRatio: number }
  | { type: 'snowball-break' }
  | { type: 'stun' }
  | { type: 'knockback'; sizeRatio: number }
  | { type: 'fall' }
  | { type: 'victory'; winnerId: PlayerId | null };

export type PlayerMoveMap = Record<PlayerId, Vec2>;

export interface GameInput {
  moves: PlayerMoveMap;
}


