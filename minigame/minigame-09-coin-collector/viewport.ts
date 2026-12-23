import { seatFor } from '../../src/utils/playerSetup';
import type { CSSProperties } from 'react';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { stickCornerOffset, stickSizeFor } from '../../src/utils/joystickLayout';
import type { PlayerId } from './types';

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
  /** Ruang yang disisakan di sekeliling papan untuk HUD dan analog. */
  boardInsets: SafeInsets;
  /** Hanya terjadi di komputer dengan jendela yang tinggi. */
  portrait: boolean;
}

/** Tinggi baris HUD (tombol jeda, timer, skor) di atas papan. */
export const HUD_TOP_INSET = 56;

const readSafeArea = (): SafeInsets => {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  document.body.appendChild(probe);
  const style = window.getComputedStyle(probe);
  const safe = {
    top: Number.parseFloat(style.paddingTop) || 0,
    right: Number.parseFloat(style.paddingRight) || 0,
    bottom: Number.parseFloat(style.paddingBottom) || 0,
    left: Number.parseFloat(style.paddingLeft) || 0,
  };
  probe.remove();
  return safe;
};

export const computeLayout = (): ViewportLayout => {
  const { width, height } = getStageSize();
  const safe = toStageInsets(readSafeArea());
  const stickSize = stickSizeFor(width, height);
  const corner = stickCornerOffset(width, height, stickSize);
  // Analog di empat pojok; papan mengambil ruang di antaranya. Di layar sempit,
  // analog boleh sedikit menimpa tepi papan supaya papan tidak terlalu kecil.
  const gutter = Math.min(corner.x + stickSize + 12, Math.round(width * 0.24));
  return {
    stickSize,
    cornerX: corner.x,
    cornerY: corner.y,
    safe,
    portrait: height > width,
    boardInsets: {
      top: safe.top + HUD_TOP_INSET,
      right: safe.right + gutter,
      bottom: safe.bottom + 10,
      left: safe.left + gutter,
    },
  };
};

/** P1 kiri atas, P2 kanan atas, P3 kiri bawah, P4 kanan bawah (mode 2 pemain: P2 kanan bawah). */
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



