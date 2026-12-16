/**
 * Domain types for Hungry Hippos (hungry-hippos).
 *
 * Simulation runs in a resolution-independent 2D pond coordinate space
 * centered at (0, 0) with POND_RADIUS = 5.0 world units.
 */

export type HippoId = 'hippo-1' | 'hippo-2' | 'hippo-3' | 'hippo-4';

export type HippoSide = 'left' | 'right' | 'top' | 'bottom';

export type BotSkill = 'aggressive' | 'balanced' | 'relaxed';

export type GamePhase = 'INTRO' | 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'FINISHED';

export type BallKind = 'normal' | 'golden' | 'bomb';

export type LungeStage = 'IDLE' | 'EXTENDING' | 'APEX' | 'RETRACTING';

export type ParticleKind = 'splash' | 'spark' | 'crumb' | 'ice' | 'ring' | 'confetti';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Ball {
  id: number;
  kind: BallKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  highlight: string;
  spin: number;
  spinRate: number;
  spawnAge: number;
}

export interface CornerLauncher {
  id: number;
  x: number;
  y: number;
  aimAngle: number;
  recoil: number;
  queuedKind: BallKind;
}

export interface FloatingPopup {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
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

export interface HippoPlayer {
  id: HippoId;
  side: HippoSide;
  name: string;
  shortName: string;
  isBot: boolean;
  botSkill: BotSkill;
  botReactionTimer: number;
  color: string;
  deepColor: string;
  lightColor: string;
  /** Outward unit normal from pond center (0,0) toward this hippo's home seat. */
  seatDirX: number;
  seatDirY: number;
  /** Forward unit vector from hippo's seat toward pond center (0,0). */
  inwardX: number;
  inwardY: number;
  score: number;
  normalEaten: number;
  goldenEaten: number;
  bombsEaten: number;
  stamina: number;
  maxStamina: number;
  lungeStage: LungeStage;
  lungeTimer: number;
  /** Normalized neck extension 0..1 (hitbox active only near peak >= 0.78 in APEX/late EXTENDING). */
  extension: number;
  hitboxActive: boolean;
  exhaustedTimer: number;
  frozenTimer: number;
  chewTimer: number;
  shakeTimer: number;
  leverPress: number;
}

export interface HippoHudInfo {
  id: HippoId;
  side: HippoSide;
  name: string;
  shortName: string;
  isBot: boolean;
  botSkill: BotSkill;
  color: string;
  deepColor: string;
  lightColor: string;
  score: number;
  stamina: number;
  maxStamina: number;
  exhausted: boolean;
  frozen: boolean;
}

export interface HippoStanding {
  id: HippoId;
  rank: number;
  name: string;
  shortName: string;
  isBot: boolean;
  color: string;
  deepColor: string;
  lightColor: string;
  score: number;
  normalEaten: number;
  goldenEaten: number;
  bombsEaten: number;
  isWinner: boolean;
}

export interface HungryHipposUiState {
  phase: GamePhase;
  humanCount: number;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  frenzy: boolean;
  frenzyFlash: number;
  suddenDeath: boolean;
  suddenDeathFlash: number;
  hippos: HippoHudInfo[];
  standings: HippoStanding[];
  isTie: boolean;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'lunge'; hippoId: HippoId }
  | { type: 'launch-ball'; kind: BallKind }
  | { type: 'eat-normal'; hippoId: HippoId }
  | { type: 'eat-golden'; hippoId: HippoId }
  | { type: 'eat-bomb'; hippoId: HippoId }
  | { type: 'exhausted'; hippoId: HippoId }
  | { type: 'frenzy' }
  | { type: 'sudden-death' }
  | { type: 'tick-urgent' }
  | { type: 'finish' };

export interface GameState {
  phase: GamePhase;
  phaseBeforePause: GamePhase | null;
  humanCount: number;
  pondRadius: number;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  elapsed: number;
  frenzy: boolean;
  frenzyFlash: number;
  suddenDeath: boolean;
  suddenDeathFlash: number;
  screenShake: number;
  hippos: HippoPlayer[];
  balls: Ball[];
  launchers: CornerLauncher[];
  popups: FloatingPopup[];
  particles: Particle[];
  standings: HippoStanding[];
  isTie: boolean;
}

export interface PondViewport {
  centerX: number;
  centerY: number;
  scale: number;
  width: number;
  height: number;
}
