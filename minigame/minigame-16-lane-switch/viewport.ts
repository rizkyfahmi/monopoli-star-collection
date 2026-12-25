import type { CSSProperties } from 'react';
import type { PlayerId } from './types';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { stickCornerOffset, stickSizeFor } from '../../src/utils/joystickLayout';
import { seatFor } from '../../src/utils/playerSetup';

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewportLayout {
  stickSize: number;
  /** Jarak analog dari pojok (px), ke samping dan ke atas/bawah. */
  cornerX: number;
  cornerY: number;
  safe: SafeInsets;
  /** Area gambar dunia: seluruh layar (analog transparan menumpang di atasnya). */
  boardInsets: SafeInsets;
  /** Hanya terjadi di komputer dengan jendela yang tinggi. */
  portrait: boolean;
}

const readSafeArea = (): SafeInsets => {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  document.body.appendChild(probe);
  const style = window.getComputedStyle(probe);
  const safe = {
    top: parseFloat(style.paddingTop) || 0,
    right: parseFloat(style.paddingRight) || 0,
    bottom: parseFloat(style.paddingBottom) || 0,
    left: parseFloat(style.paddingLeft) || 0,
  };
  probe.remove();
  return safe;
};

/** Ukuran dan posisi analog memakai standar yang sama dengan semua minigame (joystickLayout). */
export const computeLayout = (): ViewportLayout => {
  const { width, height } = getStageSize();
  const safe = toStageInsets(readSafeArea());
  const stickSize = stickSizeFor(width, height);
  const corner = stickCornerOffset(width, height, stickSize);
  return {
    stickSize,
    cornerX: corner.x,
    cornerY: corner.y,
    safe,
    portrait: height > width,
    // Jalan tampil sepanjang layar; analog transparan menumpang di pojok (tidak menutupi 4 jalur).
    boardInsets: { top: safe.top, right: safe.right, bottom: safe.bottom, left: safe.left },
  };
};

/** P1 kiri atas, P2 kanan atas (kanan bawah bila berdua), P3 kiri bawah, P4 kanan bawah. */
export const controlPosition = (
  playerId: PlayerId,
  { safe, cornerX, cornerY }: ViewportLayout,
  playerCount: number,
): CSSProperties => {
  const seat = seatFor(playerId, playerCount);
  const left = seat ? seat.endsWith('left') : playerId === 'player-1' || playerId === 'player-3';
  const top = seat ? seat.startsWith('top') : playerId === 'player-1' || (playerId === 'player-2' && playerCount > 2);
  return {
    ...(left ? { left: safe.left + cornerX } : { right: safe.right + cornerX }),
    ...(top ? { top: safe.top + cornerY } : { bottom: safe.bottom + cornerY }),
  };
};
