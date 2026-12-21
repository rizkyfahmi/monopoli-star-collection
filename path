export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'MENU' | 'COUNTDOWN' | 'PLAYING' | 'EXPLODING' | 'FINISHED';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Fighter {
  id: PlayerId;
  name: string;
  colorName: string;
  shortName: string;
  isHuman: boolean;
  color: string;
  darkColor: string;
  lightColor: string;
  outline: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  alive: boolean;
  outAge: number;
  survivedMs: number | null;
  place: number | null;
  hitFlash: number;
  squash: number;
  squashAngle: number;
  bobPhase: number;
  aiStyle: number;
  aiTimer: number;
  aiOffset: number;
  /** Seconds remaining before AI throws the bomb (only when AI holds it). */
  aiHoldTimer: number;
  /** True while this fighter is the selected throw target for the player. */
  targeted: boolean;
}

export interface Bomb {
  id: string;
  /** Who holds the bomb. null while flying through the air. */
  holderId: PlayerId | null;
  /** Who the bomb is thrown to. null while held. */
  targetId: PlayerId | null;
  /** Total fuse duration in seconds (random 5-10). */
  fuseDuration: number;
  /** Seconds left on the fuse. Counts down continuously, never reset on handoff. */
  timeLeft: number;
  /** True while the bomb is in flight between two characters. */
  flying: boolean;
  /** Start position of the current flight arc. */
  flightStart: Vec2;
  /** End (target) position of the current flight arc. */
  flightEnd: Vec2;
  /** Flight progress 0..1. */
  flightProgress: number;
  /** How long the flight takes in seconds. */
  flightDuration: number;
  /** Current bomb position (interpolated during flight, or holder position). */
  curX: number;
  curY: number;
}

export interface Explosion {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  victimId: PlayerId | null;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  kind: 'dust' | 'spark' | 'star' | 'ember' | 'smoke';
  rotation: number;
  spin: number;
}

export interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface Standing {
  id: PlayerId;
  name: string;
  colorName: string;
  shortName: string;
  isHuman: boolean;
  color: string;
  darkColor: string;
  lightColor: string;
  alive: boolean;
  survivedMs: number;
  place: number;
}

export interface MatchResult {
  winnerId: PlayerId;
  durationMs: number;
  standings: Standing[];
}

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  clockSec: number;
  fighters: Fighter[];
  bomb: Bomb | null;
  selectedTarget: PlayerId | null;
  explosion: Explosion | null;
  particles: Particle[];
  shockwaves: Shockwave[];
  shake: number;
  result: MatchResult | null;
}

export interface UiFighter {
  id: PlayerId;
  name: string;
  colorName: string;
  shortName: string;
  isHuman: boolean;
  color: string;
  darkColor: string;
  alive: boolean;
  targeted: boolean;
  holdingBomb: boolean;
}

export interface UiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  aliveCount: number;
  totalCount: number;
  bombTimeLeft: number | null;
  bombFuseDuration: number | null;
  bombHolderId: PlayerId | null;
  bombFlying: boolean;
  fighters: UiFighter[];
  selectedTarget: PlayerId | null;
  result: MatchResult | null;
  playerAlive: boolean;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'throw' }
  | { type: 'catch'; fighterId: PlayerId }
  | { type: 'tick'; timeLeft: number }
  | { type: 'explode'; victimId: PlayerId }
  | { type: 'eliminated'; fighterId: PlayerId; isHuman: boolean }
  | { type: 'victory'; winnerId: PlayerId };
