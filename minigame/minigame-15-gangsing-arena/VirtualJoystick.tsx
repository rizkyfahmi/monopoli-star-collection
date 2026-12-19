import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { toStageVector } from '../../src/utils/orientation';
import type { Vec2 } from './types';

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
          'relative h-full w-full touch-none rounded-full transition-opacity duration-150',
          decorativeOnly
            ? 'pointer-events-none opacity-45'
            : disabled
              ? 'pointer-events-none opacity-25'
              : 'cursor-grab active:cursor-grabbing',
        ].join(' ')}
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

          {/* 4 Cardinal Directional Arrowheads (Up, Down, Left, Right) */}
          <polygon
            points="50,14 45.5,20.5 54.5,20.5"
            fill={ny < -0.25 ? '#FFFFFF' : lightColor}
            fillOpacity={0.55 + Math.max(0, -ny) * 0.45}
          />
          <polygon
            points="50,86 45.5,79.5 54.5,79.5"
            fill={ny > 0.25 ? '#FFFFFF' : lightColor}
            fillOpacity={0.55 + Math.max(0, ny) * 0.45}
          />
          <polygon
            points="14,50 20.5,45.5 20.5,54.5"
            fill={nx < -0.25 ? '#FFFFFF' : lightColor}
            fillOpacity={0.55 + Math.max(0, -nx) * 0.45}
          />
          <polygon
            points="86,50 79.5,45.5 79.5,54.5"
            fill={nx > 0.25 ? '#FFFFFF' : lightColor}
            fillOpacity={0.55 + Math.max(0, nx) * 0.45}
          />
        </svg>

        {/* Glowing Circular Center Knob with Inner Ring */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 flex items-center justify-center rounded-full border-2"
          style={{
            width: thumbSize,
            height: thumbSize,
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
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



