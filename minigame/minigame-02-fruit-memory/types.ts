/**
 * Tipe domain Buah di Lautan.
 * Posisi dalam satuan dunia (lihat WORLD di engine.ts), bebas dari resolusi canvas.
 */
export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase =
  | 'COUNTDOWN'
  | 'ROUND_INTRO'
  | 'MEMORIZE'
  | 'ANNOUNCE'
  | 'CHOOSE'
  | 'REVEAL'
  | 'FINISHED';

export type FruitKind =
  | 'watermelon'
  | 'orange'
  | 'banana'
  | 'kiwi'
  | 'grape'
  | 'mango'
  | 'strawberry'
  | 'pineapple'
  | 'apple'
  | 'cherry';

export type TeamId = PlayerId;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Player {
  id: PlayerId;
  team: TeamId;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  x: number;
  y: number;
  /** Posisi langkah sebelumnya, untuk interpolasi render. */
  px: number;
  py: number;
  vx: number;
  vy: number;
  facing: number;
  walkPhase: number;
  cooldown: number;
  /** Box yang sedang dipegang. */
  carrying: number | null;
}

export interface FruitBox {
  id: number;
  team: TeamId;
  fruit: FruitKind;
  isTarget: boolean;
  /** Tempat asal di dek. */
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  carriedBy: PlayerId | null;
  /** True bila box berada di zona drop (pilihan sementara tim). */
  dropped: boolean;
  /** 1 = diam; < 1 = sedang meluncur kembali dari (fromX, fromY). */
  glide: number;
  fromX: number;
  fromY: number;
  peek: boolean;
  revealTimer: number;
  cooldown: number;
}

export interface Ship {
  team: TeamId;
  /** Detik fase REVEAL saat kapal mulai ditenggelamkan. */
  sinkAt: number | null;
  out: boolean;
}

export interface GameState {
  phase: GamePhase;
  round: number;
  phaseTimeLeft: number;
  countdown: number;
  goFlash: number;
  revealElapsed: number;
  targetFruit: FruitKind;
  players: Player[];
  ships: Ship[];
  boxes: FruitBox[];
  /** True bila ronde ini ulangan karena seri. */
  rematch: PlayerId[] | null;
  winner: TeamId | null;
}

export interface MemoryArenaUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  /** Nama pendek peserta rematch, null di ronde biasa. */
  rematch: string[] | null;
  players: { id: PlayerId; shortName: string; color: string; outline: string }[];
  winner: TeamId | null;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'round-intro' }
  | { type: 'memorize-start' }
  | { type: 'announce-start' }
  | { type: 'choose-start' }
  | { type: 'peek' }
  | { type: 'pickup' }
  | { type: 'place'; submitted: boolean }
  | { type: 'tick'; secondsLeft: number }
  | { type: 'break' }
  | { type: 'sink' }
  | { type: 'round-clear' }
  | { type: 'victory' };

export type PlayerMoveMap = Record<PlayerId, Vec2>;

