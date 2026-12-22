/**
 * Kompatibilitas: API lama `useKeyboardControls` / `KEY_BINDINGS` / `KEY_LEGEND` kini didelegasikan
 * ke lapisan input bersama di `./input`. Game baru sebaiknya memakai `usePlayerInput` agar analog
 * dan keyboard berbagi satu arbiter last-input-wins per pemain.
 */
import { usePlayerInput } from './input/usePlayerInput';
import type { PlayerSlot, UsePlayerInputOptions } from './input/types';

export { KEY_BINDINGS, KEY_LEGEND, PLAYER_SLOTS } from './input/controller';
export type { InputBinding, InputSource, InputVector, PlayerSlot } from './input/types';
export type { InputVector as Vec2 } from './input/types';

interface LegacyOptions {
  enabled: boolean;
  onMove?: (player: PlayerSlot, vector: { x: number; y: number }) => void;
  onAction?: (player: PlayerSlot, down: boolean) => void;
  onActivity?: () => void;
  playerCount: number;
}

/**
 * @deprecated Gunakan `usePlayerInput` dari `../input` agar input analog dan keyboard tidak saling
 * menimpa. Wrapper ini dipertahankan untuk kompatibilitas.
 */
export function useKeyboardControls(options: LegacyOptions): void {
  const inputOptions: UsePlayerInputOptions = {
    playerCount: options.playerCount,
    enabled: options.enabled,
    onMove: options.onMove,
    onAction: options.onAction,
    onActivity: options.onActivity,
  };
  usePlayerInput(inputOptions);
}

