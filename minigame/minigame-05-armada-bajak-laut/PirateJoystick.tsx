import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { toStageVector } from '../../src/utils/orientation';
import type { JoystickInput } from './types';

interface PirateJoystickProps {
  color: string;
  deepColor: string;
  outline: string;
  size: number;
  disabled?: boolean;
  cooldownRatio?: number;
  ariaLabel: string;
  onChange: (input: JoystickInput) => void;
}

const ZERO: JoystickInput = { x: 0, y: 0, active: false };

/**
 * Multi-touch & mouse virtual joystick styled after cartoon naval controls:
 * colored translucent ring with 4 directional triangles + solid inner knob.
 * Uses setPointerCapture so all 4 players' thumbs operate independently.
 */
export function PirateJoystick({
  color,
  deepColor,
  outline,
  size,
  disabled = false,
  cooldownRatio = 0,
  ariaLabel,
  onChange,
}: PirateJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const release = useCallback((pointerId?: number) => {
    if (pointerId !== undefined && pointerIdRef.current !== pointerId) return;
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    setActive(false);
    onChangeRef.current(ZERO);
  }, []);

  useEffect(() => {
    if (disabled) release();
  }, [disabled, release]);

  useEffect(
    () => () => {
      onChangeRef.current(ZERO);
    },
    [],
  );

  const updatePointer = useCallback((clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxDist = rect.width * 0.34;
    let { x: dx, y: dy } = toStageVector(clientX - cx, clientY - cy);
    const dist = Math.hypot(dx, dy);
    if (dist > maxDist) {
      dx = (dx / dist) * maxDist;
      dy = (dy / dist) * maxDist;
    }
    setKnobOffset({ x: dx, y: dy });
    onChangeRef.current({
      x: dx / maxDist,
      y: dy / maxDist,
      active: true,
    });
  }, []);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerIdRef.current = e.pointerId;
    setActive(true);
    updatePointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updatePointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    release(e.pointerId);
  };

  const knobSize = Math.round(size * 0.42);
  const clampedSize = Math.max(88, size);

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label={ariaLabel}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative flex touch-none select-none items-center justify-center rounded-full transition-opacity duration-200 ${
        disabled ? 'pointer-events-none opacity-25 grayscale' : 'opacity-95'
      }`}
      style={{
        width: clampedSize,
        height: clampedSize,
        background: `radial-gradient(circle, ${color}33 0%, ${color}66 75%, ${deepColor}88 100%)`,
        border: `4px solid ${color}`,
        boxShadow: active
          ? `0 0 22px ${color}99, inset 0 0 12px ${outline}55`
          : `0 6px 18px rgba(2, 16, 36, 0.45), inset 0 0 8px ${outline}33`,
      }}
    >
      {/* 4 directional arrows */}
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {/* Up */}
        <polygon points="50,8 42,20 58,20" fill={color} stroke="#0F172A" strokeWidth="2.2" />
        {/* Down */}
        <polygon points="50,92 42,80 58,80" fill={color} stroke="#0F172A" strokeWidth="2.2" />
        {/* Left */}
        <polygon points="8,50 20,42 20,58" fill={color} stroke="#0F172A" strokeWidth="2.2" />
        {/* Right */}
        <polygon points="92,50 80,42 80,58" fill={color} stroke="#0F172A" strokeWidth="2.2" />

        {/* Subtle reload cooldown ring */}
        {cooldownRatio > 0.01 ? (
          <circle
            cx="50"
            cy="50"
            r="45"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3.5"
            strokeDasharray={`${(1 - cooldownRatio) * 282.7} 282.7`}
            transform="rotate(-90 50 50)"
            opacity="0.7"
          />
        ) : null}
      </svg>

      {/* Inner movable knob */}
      <div
        className="pointer-events-none rounded-full transition-transform duration-75"
        style={{
          width: knobSize,
          height: knobSize,
          transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0) scale(${active ? 1.07 : 1})`,
          background: `radial-gradient(circle at 35% 30%, ${outline}, ${color} 55%, ${deepColor} 100%)`,
          border: `3px solid #1E1B4B`,
          boxShadow: `0 4px 10px rgba(0, 0, 0, 0.45)`,
        }}
      />
    </div>
  );
}
