/** Boat Racer — Viewport & layout utilities */

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Layout {
  safe: SafeInsets;
  portrait: boolean;
  stickSize: number;
}

/** Compute layout based on current window size. */
export function computeLayout(): Layout {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isPortrait = h > w;

  // Env safe-area insets (notch, home indicator, etc.)
  const style = getComputedStyle(document.documentElement);
  const top = Number.parseInt(style.getPropertyValue('--sat-top') || '0', 10);
  const right = Number.parseInt(style.getPropertyValue('--sat-right') || '0', 10);
  const bottom = Number.parseInt(style.getPropertyValue('--sat-bottom') || '0', 10);
  const left = Number.parseInt(style.getPropertyValue('--sat-left') || '0', 10);

  const safe: SafeInsets = { top, right, bottom, left };

  // Joystick size scales with the smaller dimension
  const stickSize = Math.round(Math.min(w, h) * 0.18);

  return { safe, portrait: isPortrait, stickSize };
}

/** Control positions for 1-4 players on landscape screen. */
export function controlPosition(
  playerIndex: number,
  layout: Layout,
  playerCount: number
): React.CSSProperties {
  const { safe, stickSize } = layout;
  const gap = 16;
  const bottom = safe.bottom + gap;
  const leftGutter = safe.left + gap;
  const rightGutter = window.innerWidth - safe.right - gap - stickSize;

  // Distribute players across bottom edge
  const positions: Array<{ left: number; bottom: number }> = [];
  if (playerCount === 1) {
    positions.push({ left: (window.innerWidth - stickSize) / 2, bottom });
  } else if (playerCount === 2) {
    positions.push({ left: leftGutter, bottom });
    positions.push({ left: rightGutter, bottom });
  } else if (playerCount === 3) {
    positions.push({ left: leftGutter, bottom });
    positions.push({ left: (window.innerWidth - stickSize) / 2, bottom });
    positions.push({ left: rightGutter, bottom });
  } else {
    // 4 players: two on left, two on right
    positions.push({ left: leftGutter, bottom });
    positions.push({ left: leftGutter + stickSize + 12, bottom });
    positions.push({ left: rightGutter - stickSize - 12, bottom });
    positions.push({ left: rightGutter, bottom });
  }

  const pos = positions[playerIndex] ?? positions[0];
  return { left: pos.left, bottom: pos.bottom, position: 'absolute' as const, zIndex: 20 };
}