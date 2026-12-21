import type { CSSProperties } from 'react';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { scaleStick, stickCornerOffset } from '../../src/utils/joystickLayout';

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewportLayout {
  width: number;
  height: number;
  stickSize: number;
  cornerX: number;
  cornerY: number;
  safe: SafeInsets;
  arenaInsets: SafeInsets;
  portrait: boolean;
  isTouch: boolean;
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
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  const baseStick = Math.round(clamp(Math.min(width, height) * 0.2, 74, 118));
  const stickSize = isTouch ? scaleStick(baseStick) : baseStick;
  const corner = stickCornerOffset(width, height, stickSize);
  const portrait = height > width;

  return {
    width,
    height,
    stickSize,
    cornerX: Math.max(14, Math.min(corner.x, portrait ? 24 : 36)),
    cornerY: Math.max(14, Math.min(corner.y, portrait ? 24 : 30)),
    safe,
    arenaInsets: {
      top: safe.top + (portrait ? 58 : 20),
      right: safe.right + 12,
      bottom: safe.bottom + (portrait ? 20 : 12),
      left: safe.left + 12,
    },
    portrait,
    isTouch,
  };
};

/** Single-player virtual joystick positioned at bottom-left, matching the reference video. */
export const joystickPosition = ({ safe, cornerX, cornerY }: ViewportLayout): CSSProperties => ({
  left: safe.left + cornerX,
  bottom: safe.bottom + cornerY,
});
