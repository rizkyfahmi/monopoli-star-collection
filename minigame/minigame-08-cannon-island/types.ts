/**
 * Tipe data Cannon Island. Semua posisi memakai piksel dunia (arena 960 x 540).
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'FINISHED';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Cannon {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  x: number;
  y: number;
  /** Arah moncong (radian). */
  angle: number;
  hp: number;
  maxHp: number;
  /** Sisa jeda antartembakan (detik). */
  cooldown: number;
  eliminated: boolean;
  score: number;
  /** Waktu sejak terkena / sejak gugur, untuk animasi. */
  hitAge: number;
  recoil: number;
}

export interface Monster {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  variant: 'pink' | 'purple';
  walkPhase: number;
  hitAge: number;
}

export interface Bullet {
  id: number;
  owner: PlayerId;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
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
}

export interface Standing {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  score: number;
  alive: boolean;
}

export interface MatchResult {
  winnerId: PlayerId;
  /** Urut dari skor tertinggi. */
  standings: Standing[];
}

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  cannons: Cannon[];
  monsters: Monster[];
  bullets: Bullet[];
  particles: Particle[];
  result: MatchResult | null;
  /** Diisi saat pertandingan ini adalah rematch. */
  rematch: PlayerId[] | null;
  shake: number;
}

export interface UiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  result: MatchResult | null;
  rematch: string[] | null;
  players: Array<Pick<Cannon, 'id' | 'name' | 'color' | 'outline'>>;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'shoot' }
  | { type: 'monster-hit' }
  | { type: 'monster-kill' }
  | { type: 'player-hit' }
  | { type: 'eliminated' }
  | { type: 'tick'; value: number }
  | { type: 'victory' };

export type MoveMap = Record<PlayerId, Vec2>;

