export type PlayerId = 'p1' | 'p2' | 'p3' | 'p4';

export type CornerSlot = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED';

export interface Vec2 {
  x: number;
  y: number;
}

export interface JoystickInput {
  /** Normalized horizontal axis (-1..1). Negative = turn left, Positive = turn right. */
  x: number;
  /** Normalized vertical axis (-1..1). Negative = push up (forward), Positive = push down (reverse). */
  y: number;
  /** True while pointer/key is actively holding the joystick. */
  active: boolean;
}

export interface Ship {
  id: PlayerId;
  colorName: string;
  color: string;
  deepColor: string;
  outline: string;
  corner: CornerSlot;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  sinking: boolean;
  sinkProgress: number;
  cooldown: number;
  maxCooldown: number;
  hitFlash: number;
  recoil: number;
  wakeTimer: number;
  /** Highest stick magnitude reached during the current hold gesture (0..1). */
  peakPull: number;
  wasActive: boolean;
  shotsFired: number;
  hitsDealt: number;
}

export interface Cannonball {
  id: number;
  ownerId: PlayerId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  distanceTraveled: number;
  maxDistance: number;
  color: string;
}

export type IslandPropKind = 'central' | 'watchtower' | 'dock-top' | 'dock-bottom' | 'treasure';

export interface Island {
  id: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** Collision circles approximating the island silhouette accurately. */
  colliders: readonly { x: number; y: number; r: number }[];
  prop: IslandPropKind;
}

export interface Rock {
  id: string;
  x: number;
  y: number;
  r: number;
  seed: number;
}

export interface Whirlpool {
  id: string;
  x: number;
  y: number;
  outerRadius: number;
  coreRadius: number;
  pullStrength: number;
  direction: 1 | -1;
}

export interface WreckedShip {
  x: number;
  y: number;
  angle: number;
  colliders: readonly { x: number; y: number; r: number }[];
}

export type ParticleKind = 'smoke' | 'fire' | 'wood' | 'bubble' | 'splash' | 'wake';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  maxSize: number;
  life: number;
  maxLife: number;
  color: string;
  kind: ParticleKind;
  angle: number;
  spin: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface GameMap {
  width: number;
  height: number;
  islands: readonly Island[];
  rocks: readonly Rock[];
  whirlpools: readonly Whirlpool[];
  wreck: WreckedShip;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'fire'; playerId: PlayerId }
  | { type: 'hit'; victimId: PlayerId; shooterId: PlayerId; remainingHp: number }
  | { type: 'sink'; victimId: PlayerId }
  | { type: 'obstacle-hit' }
  | { type: 'splash' }
  | { type: 'victory'; winnerId: PlayerId | null };

export interface ShipHudInfo {
  id: PlayerId;
  colorName: string;
  color: string;
  deepColor: string;
  outline: string;
  corner: CornerSlot;
  hp: number;
  maxHp: number;
  alive: boolean;
  cooldownRatio: number;
}

export interface ArmadaUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  aliveCount: number;
  totalPlayers: number;
  showHint: boolean;
  winner: {
    id: PlayerId;
    colorName: string;
    color: string;
  } | null;
  ships: ShipHudInfo[];
}

export interface ArmadaGameState {
  phase: GamePhase;
  elapsed: number;
  playElapsed: number;
  countdown: number;
  countdownTimer: number;
  goFlash: number;
  firstShotFired: boolean;
  shakeTime: number;
  shakeIntensity: number;
  ships: Ship[];
  cannonballs: Cannonball[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  winnerId: PlayerId | null;
}
