/**
 * Tipe domain untuk Tank Battle Arena.
 *
 * Dunia dinyatakan dalam satuan sel (1 sel = 1 unit): x 0..cols, y 0..rows.
 * Simulasi tidak tahu apa pun soal piksel; hanya renderer yang memetakannya ke canvas.
 */

export type PlayerId = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export type GamePhase = 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type EliminationCause = 'destroyed' | 'fell';

export type ParticleKind = 'spark' | 'smoke' | 'fire' | 'debris' | 'dust' | 'ring' | 'flash';

/** Jenis sel peta. */
export const CELL_VOID = 0;
export const CELL_FLOOR = 1;
export const CELL_WALL = 2;
export type CellKind = typeof CELL_VOID | typeof CELL_FLOOR | typeof CELL_WALL;

export interface Vec2 {
  x: number;
  y: number;
}

export interface GameMap {
  cols: number;
  rows: number;
  cells: CellKind[];
  /** Skor jarak dari pusat (0 = tengah, makin besar makin ke tepi). Dipakai arena menyusut. */
  edgeScore: number[];
  /** Sel yang akan segera runtuh (0..1, makin besar makin dekat runtuh). */
  warning: number[];
  /** Titik spawn (pusat sel) untuk empat sudut: kiri-atas, kanan-atas, kiri-bawah, kanan-bawah. */
  spawns: Vec2[];
}

export interface Tank {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  alive: boolean;
  x: number;
  y: number;
  /** Kecepatan hentakan (recoil) saja; gerak maju dihitung langsung dari heading. */
  vx: number;
  vy: number;
  radius: number;
  /** Arah laras dalam radian. */
  heading: number;
  /** +1 berputar searah jarum jam, -1 berlawanan. Berbalik setiap menembak. */
  spinDir: 1 | -1;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  /** Detik yang sudah berjalan menuju peluru berikutnya. */
  reloadTimer: number;
  fireCooldown: number;
  /** Lama tombol ditahan (detik). */
  holdTime: number;
  driving: boolean;
  /** Tap yang menunggu diproses (menjaga tap cepat tidak hilang di antara frame). */
  pendingPresses: number;
  lastPressSeq: number;
  /** Animasi laras mundur: 1 saat menembak, turun ke 0. */
  barrelRecoil: number;
  hitFlash: number;
  invuln: number;
  treadPhase: number;
  dustTimer: number;
  driveSoundTimer: number;
  drySoundTimer: number;
  eliminatedAt: number | null;
  cause: EliminationCause | null;
  /** Detik sejak tereliminasi (animasi jatuh/ledakan). */
  deathAge: number;
}

export interface Bullet {
  id: number;
  ownerId: PlayerId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  bounces: number;
  /** Total jarak tempuh sejak ditembakkan. Pemantulan jarak dekat tidak melukai penembaknya. */
  travel: number;
  trailTimer: number;
  color: string;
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
  rotationSpeed: number;
  drag: number;
}

export interface PlayerStanding {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  outline: string;
  rank: number;
  survivedSeconds: number;
  isWinner: boolean;
  cause: EliminationCause | null;
}

export interface GameStats {
  survivalSeconds: number;
  eliminations: number;
  shotsFired: number;
}

export interface SpawnPad {
  x: number;
  y: number;
  color: string;
  shortName: string;
}

export interface GameState {
  phase: GamePhase;
  phaseBeforePause: GamePhase | null;
  map: GameMap;
  /** Pangkalan berwarna di tiap sudut (hanya untuk tampilan). */
  pads: SpawnPad[];
  /** Naik setiap peta berubah (arena runtuh) supaya renderer tahu kapan cache perlu digambar ulang. */
  mapVersion: number;
  tanks: Tank[];
  bullets: Bullet[];
  particles: Particle[];
  elapsed: number;
  countdown: number;
  goFlash: number;
  shake: number;
  winnerId: PlayerId | null;
  /** Tank yang tumbang bersamaan dan menunggu rematch. */
  tied: PlayerId[] | null;
  rematch: PlayerId[] | null;
  tieWait: number;
  roundEnding: boolean;
  finishTimer: number;
  suddenDeath: boolean;
  suddenDeathThreshold: number;
  standings: PlayerStanding[];
  stats: GameStats;
  round: number;
}

export interface PlayerHudInfo {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
  alive: boolean;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  /** Kemajuan isi ulang peluru berikutnya, 0..1. */
  reload: number;
}

export interface TankBattleUiState {
  phase: GamePhase;
  countdown: number;
  goFlash: number;
  elapsed: number;
  round: number;
  winnerId: PlayerId | null;
  /** Nama pendek peserta rematch, null di ronde biasa. */
  rematch: string[] | null;
  suddenDeath: boolean;
  players: PlayerHudInfo[];
  standings: PlayerStanding[];
  stats: GameStats;
}

export type GameEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'shoot'; playerId: PlayerId }
  | { type: 'dry'; playerId: PlayerId }
  | { type: 'reload'; playerId: PlayerId }
  | { type: 'drive'; playerId: PlayerId }
  | { type: 'hit'; playerId: PlayerId }
  | { type: 'ricochet' }
  | { type: 'explode'; playerId: PlayerId }
  | { type: 'fall'; playerId: PlayerId }
  | { type: 'sudden-death' }
  | { type: 'crumble' }
  | { type: 'victory'; winnerId: PlayerId | null };

/** Input satu frame untuk semua pemain. */
export interface GameInput {
  /** Apakah tombol sedang ditekan. */
  held: Record<PlayerId, boolean>;
  /** Penghitung tekan: naik 1 setiap pointerdown, sehingga tap cepat tidak pernah hilang. */
  presses: Record<PlayerId, number>;
}

export interface BoardGeometry {
  boardX: number;
  boardY: number;
  cell: number;
}

