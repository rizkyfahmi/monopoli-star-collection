import type { CSSProperties } from 'react';
import type { PlayerId } from './types';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewportLayout {
  stickSize: number;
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
  const stickSize = Math.round(clamp(Math.min(width, height) * 0.2, 68, 132));
  const side = stickSize + 16;
  return {
    stickSize,
    safe,
    portrait: height > width,
    boardInsets: {
      top: safe.top + 54,
      right: safe.right + side,
      bottom: safe.bottom + 10,
      left: safe.left + side,
    },
  };
};

/** P1 kiri atas, P2 kanan atas, P3 kiri bawah, P4 kanan bawah. */
export const controlPosition = (
  playerId: PlayerId,
  { safe }: ViewportLayout,
  playerCount: number,
): CSSProperties => {
  const margin = 8;
  const left = playerId === 'player-1' || playerId === 'player-3';
  const top = playerId === 'player-1' || (playerId === 'player-2' && playerCount > 2);
  return {
    ...(left ? { left: safe.left + margin } : { right: safe.right + margin }),
    ...(top ? { top: safe.top + margin } : { bottom: safe.bottom + margin }),
  };
};
