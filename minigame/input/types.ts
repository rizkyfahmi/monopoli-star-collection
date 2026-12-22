/** Tipe bersama lapisan input keyboard + analog sentuh. */

export type PlayerSlot = 'player-1' | 'player-2' | 'player-3' | 'player-4';

export interface InputVector {
  x: number;
  y: number;
}

export type InputSource = 'analog' | 'keyboard';

export interface InputBinding {
  player: PlayerSlot;
  /** Arah gerak, atau 0,0 bila tombol aksi. */
  dx: number;
  dy: number;
  action: boolean;
}

export interface InputCallbacks {
  /** Dipanggil hanya saat vektor efektif pemain berubah. */
  onMove?: (player: PlayerSlot, vector: InputVector) => void;
  /** Tombol aksi (keyboard atau tombol aksi analog): true saat mulai ditekan, false saat dilepas. */
  onAction?: (player: PlayerSlot, down: boolean) => void;
  /**
   * Dipanggil pada setiap tekanan baru tombol aksi (non-repeat) atau tekanan tombol aksi analog,
   * walaupun tombol lain untuk pemain yang sama masih ditahan. Cocok untuk game tap/chomp.
   */
  onActionPress?: (player: PlayerSlot) => void;
  /** Dipanggil saat ada input baru (untuk membuka audio). */
  onActivity?: () => void;
}

export interface UsePlayerInputOptions {
  playerCount: number;
  /** False saat jeda / selesai: semua input dilepas paksa. */
  enabled: boolean;
  /**
   * Pemetaan tombol aksi khusus game (kode tombol -> slot pemain). Bila ada, tombol tersebut
   * diperlakukan sebagai tombol aksi dan mengalahkan binding gerak bawaan untuk kode yang sama.
   */
  actionKeys?: Readonly<Record<string, PlayerSlot>>;
  onMove?: (player: PlayerSlot, vector: InputVector) => void;
  onAction?: (player: PlayerSlot, down: boolean) => void;
  onActionPress?: (player: PlayerSlot) => void;
  onActivity?: () => void;
}

