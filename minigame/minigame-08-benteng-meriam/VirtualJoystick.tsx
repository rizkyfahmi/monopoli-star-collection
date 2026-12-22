import { Move } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { Vec2 } from './types';
import { KEY_LEGEND } from '../keyboardControls';
import type { PlayerSlot } from '../keyboardControls';
import { toStageVector } from '../../src/utils/orientation';

/** Transparansi seluruh analog menurut keadaannya (dulu diimpor dari joystickLayout, sekarang sudah tidak ada di sana). */
const STICK_OPACITY_IDLE = 0.8;
const STICK_OPACITY_ACTIVE = 1;
const STICK_OPACITY_DISABLED = 0.35;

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
  accent,
  outline,
  size,
  disabled = false,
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
    if (magnitude < 0.14) {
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

  const magnitude = Math.hypot(knob.x, knob.y);
  const normalizedX = magnitude > 0 ? knob.x / magnitude : 0;
  const normalizedY = magnitude > 0 ? knob.y / magnitude : 0;
  const intensity = Math.min(1, magnitude / 18);
  const thumbSize = Math.round(size * 0.43);

  const baseStyle: CSSProperties = {
    width: size,
    height: size,
    borderColor: `${color}88`,
    background: `radial-gradient(circle at 34% 26%, ${color}28, rgba(22,12,52,0.72) 56%, rgba(10,5,28,0.88))`,
    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -10px 22px rgba(4,2,18,0.55), 0 12px 28px rgba(4,2,20,0.5), 0 0 24px ${color}38`,
  };

  const legend = slot ? KEY_LEGEND[slot as PlayerSlot] : undefined;
  const keys = legend?.move ?? ['↑', '←', '↓', '→'];
  const keyFont = Math.max(11, Math.round(size * 0.15));
  const caption = [keys[0] === '↑' ? 'Panah' : keys.join('')].concat(withAction && legend ? [legend.action] : []).join(' · ');

  return (
    <div
      className={`vjoy shrink-0 transition-opacity duration-150 ${className}`}
      style={{
        width: size,
        height: size,
        opacity: disabled ? STICK_OPACITY_DISABLED : active ? STICK_OPACITY_ACTIVE : STICK_OPACITY_IDLE,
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
          'relative h-full w-full touch-none rounded-full border-2 transition-[opacity,transform,border-color] duration-150',
          disabled ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing',
          active ? 'scale-[0.985]' : '',
        ].join(' ')}
        style={baseStyle}
      >
        <div
          className="pointer-events-none absolute inset-[12%] rounded-full border border-dashed"
          style={{ borderColor: `${outline}40` }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-[25%] rounded-full border"
          style={{ borderColor: `${outline}24` }}
          aria-hidden="true"
        />

        <span
          className="pointer-events-none absolute left-1/2 top-1.5 -translate-x-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: outline, opacity: 0.28 + Math.max(0, -normalizedY) * 0.66 * intensity }}
          aria-hidden="true"
        >
          {keys[0]}
        </span>
        <span
          className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: outline, opacity: 0.28 + Math.max(0, normalizedY) * 0.66 * intensity }}
          aria-hidden="true"
        >
          {keys[2]}
        </span>
        <span
          className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: outline, opacity: 0.28 + Math.max(0, -normalizedX) * 0.66 * intensity }}
          aria-hidden="true"
        >
          {keys[1]}
        </span>
        <span
          className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: outline, opacity: 0.28 + Math.max(0, normalizedX) * 0.66 * intensity }}
          aria-hidden="true"
        >
          {keys[3]}
        </span>

        <span
          className="pointer-events-none absolute inset-x-0 bottom-[19%] select-none text-center font-display font-extrabold uppercase leading-none tracking-wider"
          style={{ fontSize: Math.max(8, Math.round(size * 0.085)), color: outline, opacity: 0.75 }}
          aria-hidden="true"
        >
          {caption}
        </span>
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 flex items-center justify-center rounded-full border-2"
          style={{
            width: thumbSize,
            height: thumbSize,
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
            borderColor: '#FFFFFF',
            background: `radial-gradient(circle at 32% 27%, ${outline}, ${color} 55%, ${accent})`,
            boxShadow: active
              ? `0 2px 0 ${accent}, 0 0 26px ${color}BB, inset 0 1px 3px rgba(255,255,255,0.7)`
              : `0 3px 0 ${accent}CC, 0 8px 16px rgba(0,0,0,0.48), inset 0 1px 3px rgba(255,255,255,0.5)`,
          }}
          aria-hidden="true"
        >
          <Move
            size={Math.max(11, Math.round(size * 0.16))}
            strokeWidth={2.3}
            className="text-white/90 drop-shadow"
          />
        </div>
      </div>
    </div>
  );
}








