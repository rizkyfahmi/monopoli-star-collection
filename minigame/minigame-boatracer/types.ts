/** Boat Racer — Type definitions */

export type RacerId = 'yellow' | 'blue' | 'red' | 'green';

export type Mode = '1p' | '2p' | '3p' | '4p';

export type GameState = 'idle' | 'countdown' | 'racing' | 'finished' | 'menu';

export interface RacerDef {
  id: RacerId;
  name: string;
  hull: string;
  hullDark: string;
  hullHighlight: string;
  paddle: string;
  btnId: string;
}

export interface ModeConfig {
  badge: string;
  humans: Set<number>;
  labels: Record<number, string>;
  keyLabels: Record<number, string>;
  keyMap: Record<string, number>;
  keysHint: string;
}

export interface Scenery {
  width: number;
  height: number;
  dpr: number;
  bankHeight: number;
  startX: number;
  finishX: number;
  curveAmp: number;
  shrubs: Shrub[];
  canyonRocks: CanyonRock[];
  riverIslets: RiverIslet[];
  lilyPads: LilyPad[];
  shimmerDots: ShimmerDot[];
}

export interface Shrub {
  x: number;
  y: number;
  scale: number;
  hasFlowers: boolean;
  flowerColor: string;
}

export interface CanyonRock {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  color: string;
}

export interface RiverIslet {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
}

export interface LilyPad {
  x: number;
  y: number;
  r: number;
  rot: number;
  lotus: boolean;
}

export interface ShimmerDot {
  t: number;
  laneOffset: number;
  phase: number;
  len: number;
}

export interface Racer {
  index: number;
  def: RacerDef;
  isHuman: boolean;
  displayName: string;
  progress: number;
  velocity: number;
  taps: number;
  strokeSide: 1 | -1;
  finished: boolean;
  finishTime: number | null;
  finishRank: number | null;
  paddlePhase: number;
  paddleEnergy: number;
  bobOffset: number;
  aiCooldown: number;
  aiBaseInterval: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
}

export interface Game {
  mode: Mode;
  state: GameState;
  countdownStep: number;
  countdownTimer: number;
  raceElapsed: number;
  waterTime: number;
  racers: Racer[];
  finishOrder: Racer[];
  particles: Particle[];
  lastFrameTime: number;
  scenery: Scenery;
}

export interface TrackPose {
  x: number;
  y: number;
  angle: number;
}

export interface StandingEntry {
  racer: Racer;
  rank: number;
  progressPct: string;
  displayName: string;
}