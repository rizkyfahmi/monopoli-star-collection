export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

/** QUESTION = memilih jawaban, REVEAL = ledakan / lantai terbuka. */
export type GamePhase = 'COUNTDOWN' | 'QUESTION' | 'REVEAL' | 'FINISHED';

export type Cause = 'exploded' | 'fell';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Question {
  text: string;
  answer: number;
  options: number[];
  correct: number;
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
  facing: number;
  walkPhase: number;
  alive: boolean;
  /** Waktu bertahan (ms). null selama belum gugur. */
  survivedMs: number | null;
  outRound: number | null;
  cause: Cause | null;
  /** Detik sejak gugur, untuk animasi. */
  fallAge: number;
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
  survivedMs: number;
  alive: boolean;
  outRound: number | null;
  cause: Cause | null;
}

export interface MatchResult {
  winnerId: PlayerId;
  rounds: number;
  /** Urut dari yang bertahan paling lama. */
  standings: Standing[];
}

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  /** Total waktu menjawab yang sudah berjalan. */
  clockMs: number;
  round: number;
  timeLeft: number;
  duration: number;
  revealAge: number;
  question: Question;
  /** Indeks petak yang meledak pada ronde ini. */
  blown: number[];
  players: Player[];
  particles: Particle[];
  result: MatchResult | null;
  /** Peserta yang gugur bersamaan dan akan rematch. */
  tied: PlayerId[] | null;
  /** Diisi saat pertandingan ini adalah rematch. */
  rematch: PlayerId[] | null;
  shake: number;
}

export interface UiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  result: MatchResult | null;
  rematch: string[] | null;
  players: Array<Pick<Player, 'id' | 'name' | 'color' | 'outline' | 'alive'>>;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'question' }
  | { type: 'tick'; value: number }
  | { type: 'floor-open' }
  | { type: 'explode' }
  | { type: 'fall' }
  | { type: 'survive' }
  | { type: 'victory' };

export type MoveMap = Record<PlayerId, Vec2>;

