import type { InputBinding, InputCallbacks, InputSource, InputVector, PlayerSlot } from './types';

/** Mengikuti spesifikasi kontrol keyboard bersama (Panduan Pemain). */
export const KEY_BINDINGS: Readonly<Record<string, InputBinding>> = {
  KeyW: { player: 'player-1', dx: 0, dy: -1, action: false },
  KeyA: { player: 'player-1', dx: -1, dy: 0, action: false },
  KeyS: { player: 'player-1', dx: 0, dy: 1, action: false },
  KeyD: { player: 'player-1', dx: 1, dy: 0, action: false },
  ArrowUp: { player: 'player-2', dx: 0, dy: -1, action: false },
  ArrowLeft: { player: 'player-2', dx: -1, dy: 0, action: false },
  ArrowDown: { player: 'player-2', dx: 0, dy: 1, action: false },
  ArrowRight: { player: 'player-2', dx: 1, dy: 0, action: false },
  Enter: { player: 'player-2', dx: 0, dy: 0, action: true },
  NumpadEnter: { player: 'player-2', dx: 0, dy: 0, action: true },
  KeyI: { player: 'player-3', dx: 0, dy: -1, action: false },
  KeyJ: { player: 'player-3', dx: -1, dy: 0, action: false },
  KeyK: { player: 'player-3', dx: 0, dy: 1, action: false },
  KeyL: { player: 'player-3', dx: 1, dy: 0, action: false },
  KeyO: { player: 'player-3', dx: 0, dy: 0, action: true },
  KeyT: { player: 'player-4', dx: 0, dy: -1, action: false },
  KeyF: { player: 'player-4', dx: -1, dy: 0, action: false },
  KeyG: { player: 'player-4', dx: 0, dy: 1, action: false },
  KeyH: { player: 'player-4', dx: 1, dy: 0, action: false },
  KeyY: { player: 'player-4', dx: 0, dy: 0, action: true },
};

/** Teks tombol untuk petunjuk di layar / analog. */
export const KEY_LEGEND: Readonly<Record<PlayerSlot, { move: string[]; action: string }>> = {
  'player-1': { move: ['W', 'A', 'S', 'D'], action: 'F' },
  'player-2': { move: ['↑', '←', '↓', '→'], action: 'Enter' },
  'player-3': { move: ['I', 'J', 'K', 'L'], action: 'O' },
  'player-4': { move: ['T', 'F', 'G', 'H'], action: 'Y' },
};

export const PLAYER_SLOTS: readonly PlayerSlot[] = [
  'player-1',
  'player-2',
  'player-3',
  'player-4',
];

const ZERO: InputVector = { x: 0, y: 0 };
const ACTIVE_EPSILON = 0.01;

const isActive = (vector: InputVector): boolean => Math.hypot(vector.x, vector.y) > ACTIVE_EPSILON;

const sameVector = (a: InputVector, b: InputVector): boolean =>
  Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4;

const sanitize = (vector: InputVector): InputVector => {
  let x = Number.isFinite(vector.x) ? vector.x : 0;
  let y = Number.isFinite(vector.y) ? vector.y : 0;
  const length = Math.hypot(x, y);
  if (length > 1) {
    x /= length;
    y /= length;
  }
  return { x, y };
};

/**
 * Pengendali input per pemain yang menggabungkan dua sumber:
 * - analog sentuh (joystick / tombol aksi fisik),
 * - keyboard (satu set tombol per slot pemain).
 *
 * Aturan: sumber yang terakhir menghasilkan input aktif menang untuk pemain itu. Melepas sumber
 * tersebut tidak menghapus sumber lain yang masih ditahan; vektor efektif otomatis kembali ke
 * sumber lain itu. Semua state arbiter hidup di sini, bukan di komponen joystick.
 */
export class PlayerInputController {
  private playerCount: number;
  private enabled: boolean;
  private callbacks: InputCallbacks = {};
  private readonly analog = new Map<PlayerSlot, InputVector>();
  private readonly keyboard = new Map<PlayerSlot, InputVector>();
  private readonly emitted = new Map<PlayerSlot, InputVector>();
  private readonly lastSource = new Map<PlayerSlot, InputSource | null>();
  private readonly actionActive = new Set<PlayerSlot>();
  private readonly pressedCodes = new Set<string>();
  private readonly analogAction = new Set<PlayerSlot>();
  private actionKeys: Readonly<Record<string, PlayerSlot>> = {};

  constructor(playerCount: number, enabled = true) {
    this.playerCount = Math.max(1, Math.min(PLAYER_SLOTS.length, Math.floor(playerCount)));
    this.enabled = enabled;
    this.resetInternal();
  }

  setCallbacks(callbacks: InputCallbacks): void {
    this.callbacks = callbacks;
  }

  /** Peta tombol aksi khusus game (mis. chomp multi-tombol). Stabil antar-render. */
  setActionKeys(actionKeys?: Readonly<Record<string, PlayerSlot>>): void {
    this.actionKeys = actionKeys ?? {};
  }

  setPlayerCount(playerCount: number): void {
    const next = Math.max(1, Math.min(PLAYER_SLOTS.length, Math.floor(playerCount)));
    if (next === this.playerCount) return;
    this.playerCount = next;
    for (const player of PLAYER_SLOTS) {
      if (this.isPlayerActive(player)) continue;
      this.analog.delete(player);
      this.keyboard.delete(player);
      this.lastSource.delete(player);
      this.analogAction.delete(player);
      this.actionActive.delete(player);
      this.emitted.set(player, ZERO);
    }
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (!enabled) this.reset();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isPlayerActive(player: PlayerSlot): boolean {
    return PLAYER_SLOTS.indexOf(player) < this.playerCount;
  }

  private resolveKeyTarget(code: string): { player: PlayerSlot; isAction: boolean } | null {
    const actionPlayer = this.actionKeys[code];
    if (actionPlayer) return { player: actionPlayer, isAction: true };
    if (
      code === 'KeyF' &&
      !this.isPlayerActive('player-4') &&
      Boolean(this.callbacks.onAction || this.callbacks.onActionPress)
    ) {
      return { player: 'player-1', isAction: true };
    }
    const binding = KEY_BINDINGS[code];
    if (!binding) return null;
    return { player: binding.player, isAction: binding.action };
  }

  isBoundFor(code: string): boolean {
    if (!this.enabled) return false;
    const target = this.resolveKeyTarget(code);
    return Boolean(target && this.isPlayerActive(target.player));
  }

  /** Vektor efektif pemain saat ini (setelah arbitrase last-input-wins). */
  getMove(player: PlayerSlot): InputVector {
    return this.effective(player);
  }

  /** Salinan vektor efektif semua pemain; aman dipakai loop game / bot. */
  getMoves(): Record<PlayerSlot, InputVector> {
    return {
      'player-1': this.effective('player-1'),
      'player-2': this.effective('player-2'),
      'player-3': this.effective('player-3'),
      'player-4': this.effective('player-4'),
    };
  }

  /** Analog sentuh mengirim vektor (0..1). Vektor nol berarti jari dilepas. */
  setAnalog(player: PlayerSlot, vector: InputVector): void {
    if (!this.isPlayerActive(player)) return;
    if (!this.enabled) {
      this.analog.set(player, ZERO);
      return;
    }
    const next = sanitize(vector);
    this.analog.set(player, next);
    if (isActive(next)) {
      this.lastSource.set(player, 'analog');
      this.callbacks.onActivity?.();
    }
    this.reconcileSource(player);
    this.emit(player);
  }

  /** Tombol aksi fisik (ActionButton / tap) ditekan atau dilepas. */
  setAnalogAction(player: PlayerSlot, down: boolean): void {
    if (!this.isPlayerActive(player) || !this.enabled) return;
    if (down) {
      const wasDown = this.analogAction.has(player);
      this.analogAction.add(player);
      this.callbacks.onActivity?.();
      if (!wasDown) this.callbacks.onActionPress?.(player);
    } else {
      this.analogAction.delete(player);
    }
    this.syncAction(player);
  }

  /** Tekan tombol aksi analog sekali (down lalu up) untuk game tap. */
  tapAnalogAction(player: PlayerSlot): void {
    this.setAnalogAction(player, true);
    this.setAnalogAction(player, false);
  }

  /** Dipanggil listener keydown. Mengembalikan true bila tombol milik game ini. */
  handleKeyDown(code: string): boolean {
    const target = this.resolveKeyTarget(code);
    if (!target || !this.enabled || !this.isPlayerActive(target.player)) return false;
    if (this.pressedCodes.has(code)) return true;
    this.pressedCodes.add(code);
    this.callbacks.onActivity?.();
    const { player, isAction } = target;
    if (isAction) {
      this.syncAction(player);
      this.callbacks.onActionPress?.(player);
    } else {
      this.recomputeKeyboard(player);
      if (isActive(this.keyboard.get(player) ?? ZERO)) {
        this.lastSource.set(player, 'keyboard');
      }
      this.reconcileSource(player);
      this.emit(player);
    }
    return true;
  }

  /** Dipanggil listener keyup. */
  handleKeyUp(code: string): boolean {
    const target = this.resolveKeyTarget(code);
    if (!target) return false;
    if (!this.pressedCodes.delete(code)) return false;
    const { player, isAction } = target;
    if (isAction) {
      this.syncAction(player);
    } else {
      this.recomputeKeyboard(player);
      this.reconcileSource(player);
      this.emit(player);
    }
    return true;
  }

  /** Lepas semua tombol keyboard tanpa menghapus posisi analog yang mungkin masih ditahan. */
  releaseKeyboard(): void {
    this.pressedCodes.clear();
    for (const player of PLAYER_SLOTS) {
      this.keyboard.set(player, ZERO);
      this.reconcileSource(player);
      this.emit(player);
      this.syncAction(player);
    }
  }

  /** Lepas semua input (pause, blur, restart, pindah phase). */
  reset(): void {
    this.resetInternal();
    for (const player of PLAYER_SLOTS) {
      this.emit(player);
      this.syncAction(player);
    }
  }

  private resetInternal(): void {
    this.pressedCodes.clear();
    this.analogAction.clear();
    for (const player of PLAYER_SLOTS) {
      this.analog.set(player, ZERO);
      this.keyboard.set(player, ZERO);
      this.lastSource.set(player, null);
    }
  }

  private recomputeKeyboard(player: PlayerSlot): void {
    let x = 0;
    let y = 0;
    for (const code of this.pressedCodes) {
      if (this.actionKeys[code]) continue;
      const binding = KEY_BINDINGS[code];
      if (!binding || binding.player !== player || binding.action) continue;
      x += binding.dx;
      y += binding.dy;
    }
    const length = Math.hypot(x, y);
    this.keyboard.set(player, length > 1 ? { x: x / length, y: y / length } : { x, y });
  }

  private reconcileSource(player: PlayerSlot): void {
    const analog = this.analog.get(player) ?? ZERO;
    const keyboard = this.keyboard.get(player) ?? ZERO;
    const analogActive = isActive(analog);
    const keyboardActive = isActive(keyboard);
    let source = this.lastSource.get(player) ?? null;
    if (source === 'analog' && !analogActive) source = keyboardActive ? 'keyboard' : null;
    else if (source === 'keyboard' && !keyboardActive) source = analogActive ? 'analog' : null;
    if (source === null) {
      if (analogActive) source = 'analog';
      else if (keyboardActive) source = 'keyboard';
    }
    this.lastSource.set(player, source);
  }

  private effective(player: PlayerSlot): InputVector {
    const analog = this.analog.get(player) ?? ZERO;
    const keyboard = this.keyboard.get(player) ?? ZERO;
    const analogActive = isActive(analog);
    const keyboardActive = isActive(keyboard);
    const source = this.lastSource.get(player) ?? null;
    if (source === 'analog' && analogActive) return analog;
    if (source === 'keyboard' && keyboardActive) return keyboard;
    if (analogActive) return analog;
    if (keyboardActive) return keyboard;
    return ZERO;
  }

  private emit(player: PlayerSlot): void {
    if (!this.isPlayerActive(player)) return;
    const next = this.effective(player);
    const previous = this.emitted.get(player) ?? ZERO;
    if (sameVector(next, previous)) return;
    const copy = { x: next.x, y: next.y };
    this.emitted.set(player, copy);
    this.callbacks.onMove?.(player, copy);
  }

  private syncAction(player: PlayerSlot): void {
    if (!this.isPlayerActive(player)) return;
    let keyboardHeld = false;
    for (const code of this.pressedCodes) {
      const actionPlayer = this.actionKeys[code];
      if (actionPlayer) {
        if (actionPlayer === player) {
          keyboardHeld = true;
          break;
        }
        continue;
      }
      const binding = KEY_BINDINGS[code];
      const matchesAction =
        (code === 'KeyF' &&
          player === 'player-1' &&
          !this.isPlayerActive('player-4') &&
          Boolean(this.callbacks.onAction || this.callbacks.onActionPress)) ||
        Boolean(binding && binding.action && binding.player === player);
      if (matchesAction) {
        keyboardHeld = true;
        break;
      }
    }
    const now = keyboardHeld || this.analogAction.has(player);
    const was = this.actionActive.has(player);
    if (now && !was) {
      this.actionActive.add(player);
      this.callbacks.onAction?.(player, true);
    } else if (!now && was) {
      this.actionActive.delete(player);
      this.callbacks.onAction?.(player, false);
    }
  }
}
