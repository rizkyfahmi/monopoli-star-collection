import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Vec2 } from './types';
import { toStageVector } from '../../src/utils/orientation';

interface VirtualJoystickProps {
  onChange: (vector: Vec2) => void;
  size: number;
  disabled?: boolean;
  ariaLabel?: string;
}

const ZERO: Vec2 = { x: 0, y: 0 };

/**
 * Bottom-left virtual joystick styled after the reference video:
 * crisp translucent white outer ring + glossy red thumb knob.
 * Supports touch/mouse pointer capture and LandscapeStage 90° rotation.
 */
export default function VirtualJoystick({
  onChange,
  size,
  disabled = false,
  ariaLabel = 'Joystick kontrol karakter merah',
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
    const maxDistance = rect.width * 0.31;

    let { x: dx, y: dy } = toStageVector(clientX - centerX, clientY - centerY);
    const distance = Math.hypot(dx, dy);
    if (distance > maxDistance) {
      dx = (dx / distance) * maxDistance;
      dy = (dy / distance) * maxDistance;
    }

    setKnob({ x: dx, y: dy });
    const magnitude = Math.hypot(dx, dy) / maxDistance;
    if (magnitude < 0.1) {
      onChangeRef.current(ZERO);
      return;
    }
    onChangeRef.current({ x: dx / maxDistance, y: dy / maxDistance });
  }, []);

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

  const thumbSize = Math.round(size * 0.44);

  return (
    <div style={{ width: size, height: size }} className="shrink-0">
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
          'relative h-full w-full touch-none rounded-full border-[3px] border-white/85 bg-white/18 shadow-[0_8px_24px_rgba(68,38,8,0.32),inset_0_0_18px_rgba(255,255,255,0.22)] backdrop-blur-[2px] transition-opacity duration-150',
          disabled ? 'pointer-events-none opacity-30' : 'cursor-grab active:cursor-grabbing',
        ].join(' ')}
      >
        {/* Subtle inner white guide ring */}
        <div
          className="pointer-events-none absolute inset-[16%] rounded-full border-[1.5px] border-white/40"
          aria-hidden="true"
        />

        {/* Red glossy knob matching the reference video */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 rounded-full border-[2.5px] border-white shadow-[0_5px_12px_rgba(90,14,10,0.45),inset_0_3px_6px_rgba(255,168,160,0.65)]"
          style={{
            width: thumbSize,
            height: thumbSize,
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px)) scale(${active ? 0.94 : 1})`,
            background: active
              ? 'radial-gradient(circle at 35% 28%, #FF8275, #EF3B2D 55%, #B51B12)'
              : 'radial-gradient(circle at 35% 28%, #FF776A, #E62E22 58%, #A81710)',
            transition: active ? 'none' : 'transform 110ms ease-out',
          }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
