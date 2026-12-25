import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Vec2 } from './types';
import { toStageVector } from '../../src/utils/orientation';
import { AnalogArrows, analogBaseStyle, analogKnobStyle } from '../AnalogVisual';


interface VirtualJoystickProps {
  onChange: (vector: Vec2) => void;
  color: string;
  accent: string;
  outline: string;
  size: number;
  disabled?: boolean;
  className?: string;
  ariaLabel: string;
  /** Slot pemain ('player-1'..'player-4'): menentukan label tombol keyboard yang ditampilkan. */
  slot?: string;
  /** Tambahkan nama tombol aksi (Spasi / Enter) pada keterangan. */
  withAction?: boolean;
}

const ZERO: Vec2 = { x: 0, y: 0 };

export function VirtualJoystick({
  onChange,
  color,
  size,
  disabled = false,
  className = '',
  ariaLabel,
}: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointer = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  // Knob digeser langsung lewat DOM (tanpa re-render React per gerakan jari) supaya analog tetap mulus.
  const knobRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const moveKnob = useCallback((x: number, y: number) => {
    const el = knobRef.current;
    if (el) el.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
  }, []);

  const release = useCallback((pointerId?: number) => {
    if (pointerId !== undefined && activePointer.current !== pointerId) return;
    activePointer.current = null;
    moveKnob(0, 0);
    setActive(false);
    onChangeRef.current(ZERO);
  }, [moveKnob]);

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
    moveKnob(dx, dy);
    const magnitude = Math.hypot(dx, dy) / maxDistance;
    if (magnitude < 0.14) {
      onChangeRef.current(ZERO);
      return;
    }
    // Vektor kontinu (arah + besar): mobil bergerak bebas 360 derajat mengikuti analog ini.
    onChangeRef.current({ x: dx / maxDistance, y: dy / maxDistance });
  }, [moveKnob]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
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

  const thumbSize = Math.round(size * 0.42);
  const baseStyle = analogBaseStyle(size, color, active);

  return (
    <div
      className={`vjoy shrink-0 transition-opacity duration-150 ${disabled ? 'pointer-events-none opacity-35' : 'opacity-100'} ${className}`}
      style={{
        width: size,
        height: size,
      }}
    >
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
          'relative h-full w-full touch-none select-none rounded-full transition-transform duration-150',
          disabled ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing',
        ].join(' ')}
        style={baseStyle}
      >
        <AnalogArrows />

        <div
          ref={knobRef}
          className="pointer-events-none absolute left-1/2 top-1/2"
          style={{
            ...analogKnobStyle(thumbSize, color),
            transform: 'translate(-50%, -50%)',
          }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
