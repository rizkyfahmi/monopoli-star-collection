/**
 * Tipe data Arena Petak Retak.
 * Semua posisi memakai satuan petak (0..11, 0..7) agar bebas dari resolusi layar.
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'FINISHED';

/** 0 Normal, 1 Agak retak, 2 Setengah retak, 3 Retak banget. */
export type CrackLevel = 0 | 1 | 2 | 3;

/** solid = bisa dipijak, crumbling = bergetar sebelum runtuh, hole = lubang. */
export type TileState = 'solid' | 'crumbling' | 'hole';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Tile {
  col: number;
  row: number;
  crack: CrackLevel;
  state: TileState;
  /** crumbling: sisa waktu sebelum runtuh. hole: umur lubang. */
  timer: number;
  /** Waktu sejak retakan terakhir, untuk kilatan. */
  hitAge: number;
  /** Benih acak agar bentuk retakan tiap petak berbeda tapi stabil. */
  seed: number;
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
  /** Waktu bertahan (ms). null selama belum jatuh. */
  survivedMs: number | null;
  /** Detik sejak jatuh, untuk animasi. */
  fallAge: number;
  /** Petak yang sedang dipijak -> lama pijakan (detik) sejak retakan terakhir. */
  contacts: Map<number, number>;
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
  outline: string;
  survivedMs: number;
  alive: boolean;
}

export interface MatchResult {
  winnerId: PlayerId;
  /** Urut dari yang bertahan paling lama. */
  standings: Standing[];
}

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  clockMs: number;
  tiles: Tile[];
  players: Player[];
  particles: Particle[];
  result: MatchResult | null;
  finishTimer: number;
  shake: number;
  /** Pemain yang jatuh bersamaan dan menunggu rematch. */
  tied: PlayerId[] | null;
  /** Diisi saat ronde ini adalah rematch. */
  rematch: PlayerId[] | null;
  /** Lama sejak ronde bisa diputuskan, untuk mendeteksi jatuh bersamaan. */
  tieWait: number;
}

export interface UiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  result: MatchResult | null;
  /** Nama pendek peserta rematch, null di ronde biasa. */
  rematch: string[] | null;
  players: Array<Pick<Player, 'id' | 'name' | 'color' | 'outline' | 'alive'>>;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'crack'; level: CrackLevel }
  | { type: 'collapse' }
  | { type: 'fall' }
  | { type: 'victory' };

export type MoveMap = Record<PlayerId, Vec2>;

