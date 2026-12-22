import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { toStageVector } from '../../src/utils/orientation';
import type { Vec2 } from './types';

interface MoveAnalogProps {
  accentColor: string;
  size: number;
  disabled?: boolean;
  ariaLabel?: string;
  onChange: (vec: Vec2) => void;
}

const ZERO: Vec2 = { x: 0, y: 0 };

/**
 * Analog virtual responsif (touch & mouse) dengan setPointerCapture dan konversi orientasi stage.
 */
export function MoveAnalog({
  accentColor,
  size,
  disabled = false,
  ariaLabel = 'Analog gerak karakter',
  onChange,
}: MoveAnalogProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  const [knob, setKnob] = useState<Vec2>(ZERO);
  const [active, setActive] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const release = useCallback((pointerId?: number) => {
    if (pointerId !== undefined && pointerIdRef.current !== pointerId) return;
    pointerIdRef.current = null;
    setKnob(ZERO);
    setActive(false);
    onChangeRef.current(ZERO);
  }, []);

  useEffect(() => {
    if (disabled) release();
  }, [disabled, release]);

  useEffect(() => () => onChangeRef.current(ZERO), []);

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
    setKnob({ x: dx, y: dy });
    onChangeRef.current({
      x: maxDist > 0 ? dx / maxDist : 0,
      y: maxDist > 0 ? dy / maxDist : 0,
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
    e.preventDefault();
    release(e.pointerId);
  };

  const knobSize = Math.round(size * 0.42);

  return (
    <div
      ref={baseRef}
      role="slider"
      aria-label={ariaLabel}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onLostPointerCapture={() => release()}
      style={{
        width: size,
        height: size,
        borderColor: accentColor,
      }}
      className={`pl-analog ${active ? 'pl-analog--active' : ''} ${disabled ? 'pl-analog--disabled' : ''}`}
    >
      <span className="pl-analog-arrow pl-analog-arrow--up" aria-hidden="true">▲</span>
      <span className="pl-analog-arrow pl-analog-arrow--down" aria-hidden="true">▼</span>
      <span className="pl-analog-arrow pl-analog-arrow--left" aria-hidden="true">◀</span>
      <span className="pl-analog-arrow pl-analog-arrow--right" aria-hidden="true">▶</span>
      <div
        className="pl-analog-knob"
        style={{
          width: knobSize,
          height: knobSize,
          background: `radial-gradient(circle at 32% 30%, #FEF08A, ${accentColor} 78%)`,
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
      />
    </div>
  );
}
