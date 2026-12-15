import { useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Vec2 } from './types';

const ZERO: Vec2 = { x: 0, y: 0 };

export function VirtualJoystick({
  size,
  onChange,
}: {
  size: number;
  onChange: (vector: Vec2) => void;
}) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<number | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);

  const emit = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    const knob = knobRef.current;
    if (!base || !knob) return;
    const rect = base.getBoundingClientRect();
    const max = rect.width * 0.34;
    let { x, y } = { x: clientX - (rect.left + rect.width / 2), y: clientY - (rect.top + rect.height / 2) };
    const dist = Math.hypot(x, y);
    if (dist > max) {
      x = (x / dist) * max;
      y = (y / dist) * max;
    }
    knob.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
    onChange(dist < max * 0.12 ? ZERO : { x: x / max, y: y / max });
  };

  const end = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerRef.current !== event.pointerId) return;
    pointerRef.current = null;
    if (knobRef.current) knobRef.current.style.transform = 'translate(-50%, -50%)';
    onChange(ZERO);
  };

  return (
    <div
      ref={baseRef}
      className="relative touch-none rounded-full border border-amber-200/30 bg-black/45"
      style={{ width: size, height: size }}
      onPointerDown={(event) => {
        pointerRef.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        emit(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (pointerRef.current === event.pointerId) emit(event.clientX, event.clientY);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      role="group"
      aria-label="Joystick gerak"
    >
      <div
        ref={knobRef}
        className="absolute left-1/2 top-1/2 size-[42%] rounded-full bg-amber-300 shadow-lg"
        style={{ transform: 'translate(-50%, -50%)' }}
      />
    </div>
  );
}
