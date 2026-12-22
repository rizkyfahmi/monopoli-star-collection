export type PlayerId = 'p1' | 'p2' | 'p3' | 'p4';

export type CornerSlot = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'ROUND_END' | 'PAUSED' | 'FINISHED';

export interface PushImpulse {
  /** Arah dorongan ternormalisasi (-1..1). */
  dirX: number;
  dirY: number;
  /** Rasio kekuatan dorongan (0..1) hasil jarak & kecepatan geseran pada pad. */
  power: number;
}

export interface AimPreview {
  active: boolean;
  dirX: number;
  dirY: number;
  power: number;
}

export interface SumoFighter {
  id: PlayerId;
  colorName: string;
  color: string;
  deepColor: string;
  outline: string;
  corner: CornerSlot;
  /** Rotasi UI pemain (derajat) agar menghadap ke sisi pemainnya. */
  uiRotationDeg: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  facingAngle: number;
  alive: boolean;
  falling: boolean;
  fallProgress: number;
  score: number;
  hasPowerUp: boolean;
  hitFlash: number;
  pushCooldown: number;
  /** Pemain terakhir yang menabrak sumo ini (untuk mendeteksi pengeluar/KO). */
  lastHitBy: PlayerId | null;
  lastHitTimer: number;
}

export interface PowerUpItem {
  id: number;
  x: number;
  y: number;
  radius: number;
  pulse: number;
}

export type ParticleKind = 'dust' | 'spark' | 'splash' | 'ring';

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
}

export interface RoundSummary {
  round: number;
  winnerId: PlayerId | null;
  winnerColorName: string | null;
  winnerColor: string | null;
  reason: 'last-standing' | 'closest-center' | 'draw';
  bonusWinnerName: string | null;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'push'; playerId: PlayerId; power: number }
  | { type: 'collide'; intensity: number }
  | { type: 'fall'; victimId: PlayerId }
  | { type: 'powerup'; playerId: PlayerId }
  | { type: 'round-end'; summary: RoundSummary }
  | { type: 'victory'; winnerIds: PlayerId[] };

export interface FighterHudInfo {
  id: PlayerId;
  colorName: string;
  color: string;
  deepColor: string;
  outline: string;
  corner: CornerSlot;
  uiRotationDeg: number;
  alive: boolean;
  score: number;
  hasPowerUp: boolean;
}

export interface PirateSumoUiState {
  phase: GamePhase;
  round: number;
  totalRounds: number;
  isTieBreaker: boolean;
  rematchNames: string[] | null;
  countdown: number;
  goFlash: number;
  roundTimeLeft: number;
  aliveCount: number;
  totalPlayers: number;
  showHint: boolean;
  fighters: FighterHudInfo[];
  roundSummary: RoundSummary | null;
  /** Daftar pemenang akhir pertandingan (bisa lebih dari 1 jika skor akhir seri). */
  finalWinners: { id: PlayerId; colorName: string; color: string; score: number }[];
}

export interface PirateSumoState {
  phase: GamePhase;
  elapsed: number;
  round: number;
  isTieBreaker: boolean;
  tieBreakerIds: PlayerId[] | null;
  roundElapsed: number;
  roundTimeLeft: number;
  countdown: number;
  countdownTimer: number;
  goFlash: number;
  roundEndTimer: number;
  currentArenaRadius: number;
  earlyKoBonusClaimed: boolean;
  earlyKoBonusWinnerId: PlayerId | null;
  shakeTime: number;
  shakeIntensity: number;
  fighters: SumoFighter[];
  aims: Record<PlayerId, AimPreview>;
  powerUps: PowerUpItem[];
  powerUpSpawnTimer: number;
  particles: Particle[];
  roundSummary: RoundSummary | null;
  finalWinnerIds: PlayerId[];
}
