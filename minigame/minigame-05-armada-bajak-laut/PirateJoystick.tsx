import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { toStageVector } from '../../src/utils/orientation';
import { AnalogArrows, analogBaseStyle, analogKnobStyle } from '../AnalogVisual';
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

  const clampedSize = Math.max(88, size);
  const knobSize = Math.round(clampedSize * 0.42);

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
        disabled ? 'pointer-events-none opacity-35 grayscale' : 'opacity-100'
      }`}
      style={analogBaseStyle(clampedSize, color, active)}
    >
      <AnalogArrows cooldownRatio={cooldownRatio} />

      {/* Inner movable knob */}
      <div
        className="pointer-events-none transition-transform duration-75"
        style={{
          ...analogKnobStyle(knobSize, color),
          transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0) scale(${active ? 1.07 : 1})`,
        }}
      />
    </div>
  );
}
