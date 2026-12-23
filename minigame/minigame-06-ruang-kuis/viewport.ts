import { seatFor } from '../../src/utils/playerSetup';
import type { CSSProperties } from 'react';
import type { PlayerId } from './types';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { stickCornerOffset, stickSizeFor, stageScale } from '../../src/utils/joystickLayout';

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
  boardInsets: SafeInsets;
  /** Hanya terjadi di komputer dengan jendela yang tinggi. */
  portrait: boolean;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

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

export const computeLayout = (): ViewportLayout => {
  const { width, height } = getStageSize();
  const safe = toStageInsets(readSafeArea());
  // Ukuran lama: hanya dipakai untuk menghitung papan agar ukuran papan tetap seperti semula.
  const baseStick = Math.round(clamp(Math.min(width, height) * 0.2, 68, 132) * stageScale(width, height));
  const stickSize = stickSizeFor(width, height);
  const corner = stickCornerOffset(width, height, stickSize);
  const side = baseStick + Math.round(16 * stageScale(width, height));
  return {
    stickSize,
    cornerX: corner.x,
    cornerY: corner.y,
    safe,
    portrait: height > width,
    boardInsets: {
      top: safe.top + Math.round(54 * stageScale(width, height)),
      right: safe.right + side,
      bottom: safe.bottom + 10,
      left: safe.left + side,
    },
  };
};

/** P1 kiri atas, P2 kanan atas, P3 kiri bawah, P4 kanan bawah. */
export const controlPosition = (
  playerId: PlayerId,
  { safe, cornerX, cornerY }: ViewportLayout,
  playerCount: number,
): CSSProperties => {
  const seat = seatFor(playerId);
  const left = seat ? seat.endsWith('left') : playerId === 'player-1' || playerId === 'player-3';
  const top = seat ? seat.startsWith('top') : playerId === 'player-1' || (playerId === 'player-2' && playerCount > 2);
  return {
    ...(left ? { left: safe.left + cornerX } : { right: safe.right + cornerX }),
    ...(top ? { top: safe.top + cornerY } : { bottom: safe.bottom + cornerY }),
  };
};




