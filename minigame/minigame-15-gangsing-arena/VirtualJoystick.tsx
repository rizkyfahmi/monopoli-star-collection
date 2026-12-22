import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { toStageVector } from '../../src/utils/orientation';
import { STICK_BASE_OPACITY, STICK_KNOB_OPACITY } from '../../src/utils/joystickLayout';
import type { Vec2 } from './types';
import { KEY_LEGEND } from '../keyboardControls';
import type { PlayerSlot } from '../keyboardControls';

interface VirtualJoystickProps {
  onChange: (vector: Vec2) => void;
  color: string;
  deepColor: string;
  lightColor: string;
  size: number;
  disabled?: boolean;
  decorativeOnly?: boolean;
  className?: string;
  ariaLabel: string;
  /** Slot pemain ('player-1'..'player-4'): menentukan label tombol keyboard yang ditampilkan. */
  slot?: string;
  /** Tambahkan nama tombol aksi (Spasi / Enter) pada keterangan. */
  withAction?: boolean;
}

const ZERO: Vec2 = { x: 0, y: 0 };

/**
 * Sci-Fi Neon Concentric Ring Virtual Joystick matching the Gangsing Arena reference artwork:
 * - Glowing double outer neon ring with 4 technical HUD arc segments
 * - 4 glowing cardinal directional triangle indicators (Up, Right, Down, Left)
 * - Translucent glowing metallic circular center knob
 */
export function VirtualJoystick({
  onChange,
  color,
  deepColor,
  lightColor,
  size,
  disabled = false,
  decorativeOnly = false,
  className = '',
  ariaLabel,
  slot,
  withAction = false,
}: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointer = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  const [knob, setKnob] = useState<Vec2>(ZERO);
  const [active, setActive] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const release = useCallback((pointerId?: number) => {
    if (pointerId !== undefined && activePointer.current !== pointerId) return;
    activePointer.current = null;
    setKnob(ZERO);
    setActive(false);
    onChangeRef.current(ZERO);
  }, []);

  useEffect(() => {
    if (!disabled) return;
    release();
  }, [disabled, release]);

  useEffect(
    () => () => {
      onChangeRef.current(ZERO);
    },
    [],
  );

  const updateFromPointer = useCallback((clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const maxDistance = rect.width * 0.27;
    let { x: dx, y: dy } = toStageVector(clientX - centerX, clientY - centerY);
    const distance = Math.hypot(dx, dy);
    if (distance > maxDistance) {
      dx = (dx / distance) * maxDistance;
      dy = (dy / distance) * maxDistance;
    }
    setKnob({ x: dx, y: dy });
    const magnitude = Math.hypot(dx, dy) / maxDistance;
    if (magnitude < 0.12) {
      onChangeRef.current(ZERO);
      return;
    }
    onChangeRef.current({ x: dx / maxDistance, y: dy / maxDistance });
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || decorativeOnly) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointer.current = event.pointerId;
    setActive(true);
    updateFromPointer(event.clientX, event.clientY);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId) return;
    event.preventDefault();
    updateFromPointer(event.clientX, event.clientY);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    release(event.pointerId);
  };

  const magnitude = Math.hypot(knob.x, knob.y);
  const nx = magnitude > 0 ? knob.x / magnitude : 0;
  const ny = magnitude > 0 ? knob.y / magnitude : 0;
  const thumbSize = Math.round(size * 0.39);

  const legend = slot ? KEY_LEGEND[slot as PlayerSlot] : undefined;
  const keys = legend?.move ?? ['↑', '←', '↓', '→'];
  const keyFont = Math.max(11, Math.round(size * 0.15));
  const caption = [keys[0] === '↑' ? 'Panah' : keys.join('')].concat(withAction && legend ? [legend.action] : []).join(' · ');

  return (
    <div className={`vjoy shrink-0 ${className}`} style={{ width: size, height: size }}>
      <div
        ref={baseRef}
        role="group"
        aria-label={ariaLabel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
        onContextMenu={(event) => event.preventDefault()}
        className={[
          'relative h-full w-full touch-none rounded-full transition-transform duration-150',
          decorativeOnly
            ? 'pointer-events-none'
            : disabled
              ? 'pointer-events-none'
              : 'cursor-grab active:cursor-grabbing',
        ].join(' ')}
      >
        {/* Lapisan dasar analog: transparan. Knob di tengah ada DI LUAR lapisan ini (opacity penuh). */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{ opacity: STICK_BASE_OPACITY }}
          aria-hidden="true"
        >
        {/* Crisp SVG Concentric Sci-Fi Neon Rings & 4 Cardinal Arrow Chevrons */}
        <svg
          viewBox="0 0 100 100"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          style={{
            filter: `drop-shadow(0 0 ${active ? 10 : 6}px ${color})`,
          }}
          aria-hidden="true"
        >
          {/* Ambient radial glow */}
          <circle cx="50" cy="50" r="46" fill={color} fillOpacity={active ? 0.14 : 0.08} />

          {/* Outer segmented tech bezel arcs */}
          <circle
            cx="50"
            cy="50"
            r="47"
            fill="none"
            stroke={color}
            strokeOpacity="0.55"
            strokeWidth="1.3"
            strokeDasharray="34 12"
            strokeDashoffset="17"
          />

          {/* Primary bright neon ring */}
          <circle
            cx="50"
            cy="50"
            r="43.5"
            fill="rgba(7, 12, 24, 0.38)"
            stroke={lightColor}
            strokeWidth="2.1"
          />
          <circle
            cx="50"
            cy="50"
            r="40.5"
            fill="none"
            stroke={color}
            strokeOpacity="0.65"
            strokeWidth="1"
          />

          {/* Inner socket ring */}
          <circle
            cx="50"
            cy="50"
            r="23"
            fill="none"
            stroke={color}
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />

        </svg>

        <span
          className="pointer-events-none absolute left-1/2 top-[5%] -translate-x-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: ny < -0.25 ? '#FFFFFF' : lightColor, opacity: ny < -0.25 ? 1 : 0.8 }}
          aria-hidden="true"
        >
          {keys[0]}
        </span>
        <span
          className="pointer-events-none absolute left-[6%] top-1/2 -translate-y-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: nx < -0.25 ? '#FFFFFF' : lightColor, opacity: nx < -0.25 ? 1 : 0.8 }}
          aria-hidden="true"
        >
          {keys[1]}
        </span>
        <span
          className="pointer-events-none absolute bottom-[5%] left-1/2 -translate-x-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: ny > 0.25 ? '#FFFFFF' : lightColor, opacity: ny > 0.25 ? 1 : 0.8 }}
          aria-hidden="true"
        >
          {keys[2]}
        </span>
        <span
          className="pointer-events-none absolute right-[6%] top-1/2 -translate-y-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: nx > 0.25 ? '#FFFFFF' : lightColor, opacity: nx > 0.25 ? 1 : 0.8 }}
          aria-hidden="true"
        >
          {keys[3]}
        </span>

        {/* Glowing Circular Center Knob with Inner Ring */}
        <span
          className="pointer-events-none absolute inset-x-0 bottom-[19%] select-none text-center font-display font-extrabold uppercase leading-none tracking-wider"
          style={{ fontSize: Math.max(8, Math.round(size * 0.085)), color: lightColor, opacity: 0.75 }}
          aria-hidden="true"
        >
          {caption}
        </span>
        </div>

        <div
          className="pointer-events-none absolute left-1/2 top-1/2 flex items-center justify-center rounded-full border-2"
          style={{
            width: thumbSize,
            height: thumbSize,
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
            opacity: STICK_KNOB_OPACITY,
            borderColor: lightColor,
            background: `radial-gradient(circle at 36% 32%, ${lightColor}DD, ${color}BB 52%, ${deepColor}E6 100%)`,
            boxShadow: active
              ? `0 0 24px ${color}, inset 0 0 10px rgba(255,255,255,0.65)`
              : `0 0 14px ${color}99, inset 0 0 8px rgba(255,255,255,0.4)`,
          }}
          aria-hidden="true"
        >
          <div
            className="h-[72%] w-[72%] rounded-full border"
            style={{
              borderColor: 'rgba(255, 255, 255, 0.55)',
              background: 'radial-gradient(circle at 40% 35%, rgba(255,255,255,0.28), transparent 70%)',
            }}
          />
        </div>
      </div>
    </div>
  );
}





