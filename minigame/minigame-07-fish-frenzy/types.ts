/**
 * Tipe data Fish Frenzy. Semua posisi memakai piksel dunia: pusat arena = (0, 0).
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'FINISHED';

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
  facing: number;
  walkPhase: number;
  /** Id ikan yang sedang dibawa (maksimal satu). */
  carrying: number | null;
  score: number;
  /** Sedang berjalan di air kolam (bukan di kandang). */
  inWater: boolean;
}

export type FishStatus = 'free' | 'carried' | 'deposited';

export interface Fish {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  wander: number;
  status: FishStatus;
  carrier: PlayerId | null;
  owner: PlayerId | null;
  /** Fase kibasan ekor. */
  flap: number;
  /** Jeda singkat setelah masuk kandang / dicuri supaya tidak langsung dicuri lagi. */
  lock: number;
  /** Titik tujuan renang bebas. */
  tx: number;
  ty: number;
  /** Sisa waktu menjelang ganti tujuan. */
  retarget: number;
  /** Sisa waktu panik setelah terpicu pemain. */
  panic: number;
  /** Pengali kecepatan khas tiap ikan. */
  mul: number;
  /** Sisa waktu terjebak (macet di tepi / sudut). */
  stuck: number;
  /** Arah geser di dinding saat dikejar (+1 / -1). */
  slide: number;
  /** Berenang di air kolam (free); false saat dibawa atau sudah di kandang. */
  inWater: boolean;
  /** Sisa waktu burst cornering (detik); >0 berarti sedang melesat saat menggok. */
  corner: number;
  /** Jeda sebelum boleh burst lagi (detik). */
  cornerCooldown: number;
  /** Sisa waktu melambat setelah burst belok (detik). */
  recover: number;
  /** Kecepatan putaran badan saat menggelepar di kandang (rad/dtk, bisa berubah tanda). */
  flopSpin: number;
  /** Hitung mundur sampai lompatan / hentakan menggelepar berikutnya. */
  flopTimer: number;
}

export interface Ripple {
  x: number;
  y: number;
  age: number;
  life: number;
  size: number;
}

export interface Zone {
  playerId: PlayerId;
  x: number;
  y: number;
  half: number;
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
}

export interface MatchResult {
  winnerId: PlayerId;
  /** Urut dari skor tertinggi. */
  standings: Standing[];
  /** Semua ikan sudah disetor sebelum waktu habis. */
  cleared: boolean;
}

export interface GameState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  players: Player[];
  fish: Fish[];
  zones: Zone[];
  particles: Particle[];
  ripples: Ripple[];
  result: MatchResult | null;
  /** Diisi saat pertandingan ini adalah rematch. */
  rematch: PlayerId[] | null;
  /** Detik sejak selesai, untuk animasi. */
  finishAge: number;
}

export interface UiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  timeLeft: number;
  result: MatchResult | null;
  rematch: string[] | null;
  players: Array<Pick<Player, 'id' | 'name' | 'color' | 'outline'>>;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'catch' }
  | { type: 'deposit' }
  | { type: 'steal' }
  | { type: 'splash' }
  | { type: 'tick'; value: number }
  | { type: 'victory' };

export type MoveMap = Record<PlayerId, Vec2>;

