import { Move } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { Vec2 } from './types';
import { KEY_LEGEND } from '../keyboardControls';
import type { PlayerSlot } from '../keyboardControls';
import { toStageVector } from '../../src/utils/orientation';
import { STICK_BASE_OPACITY } from '../../src/utils/joystickLayout';

interface VirtualJoystickProps {
  onChange: (vector: Vec2) => void;
  color: string;
  accent: string;
  outline: string;
  size: number;
  disabled?: boolean;
  /** Dipanggil hanya saat jari benar-benar diangkat (bukan saat analog kembali ke tengah). */
  onRelease?: () => void;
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
  onRelease,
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
  const tap = useRef({ x: 0, y: 0, at: 0, dragged: false });
  const holdTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const release = useCallback((pointerId?: number) => {
    if (pointerId !== undefined && activePointer.current !== pointerId) return;
    window.clearTimeout(holdTimer.current);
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
    const { clientX, clientY } = event;
    tap.current = { x: clientX, y: clientY, at: performance.now(), dragged: false };
    // Tunggu sebentar: kalau cuma diketuk, karakter tidak ikut bergeser.
    holdTimer.current = window.setTimeout(() => {
      tap.current.dragged = true;
      updateFromPointer(clientX, clientY);
    }, 220);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId) return;
    event.preventDefault();
    const start = tap.current;
    if (!start.dragged && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 12) return;
    start.dragged = true;
    window.clearTimeout(holdTimer.current);
    updateFromPointer(event.clientX, event.clientY);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    release(event.pointerId);
    if (event.type === 'pointerup' && !tap.current.dragged && performance.now() - tap.current.at < 260) onRelease?.();
  };

  const thumbSize = Math.round(size * 0.43);

  const baseStyle: CSSProperties = {
    width: size,
    height: size,
    borderColor: `${accent}66`,
    background: `radial-gradient(circle at 34% 26%, ${accent}24, rgba(21,11,10,0.7) 55%, rgba(8,4,4,0.9))`,
    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.12), inset 0 -10px 22px rgba(0,0,0,0.42), 0 12px 30px rgba(0,0,0,0.42), 0 0 24px ${color}22`,
  };

  const legend = slot ? KEY_LEGEND[slot as PlayerSlot] : undefined;
  const keys = legend?.move ?? ['↑', '←', '↓', '→'];
  const keyFont = Math.max(11, Math.round(size * 0.15));
  const caption = [keys[0] === '↑' ? 'Panah' : keys.join('')].concat(withAction && legend ? [legend.action] : []).join(' · ');

  return (
    <div
      className={`vjoy shrink-0 ${className}`}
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
          'relative h-full w-full touch-none rounded-full transition-transform duration-150',
          disabled ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing',
          active ? 'scale-[0.985]' : '',
        ].join(' ')}
      >
        <div
          className="pointer-events-none absolute inset-0 rounded-full border transition-[border-color] duration-150"
          style={{ ...baseStyle, opacity: STICK_BASE_OPACITY }}
          aria-hidden="true"
        >
        <div
          className="pointer-events-none absolute inset-[12%] rounded-full border border-dashed"
          style={{ borderColor: `${accent}33` }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-[25%] rounded-full border"
          style={{ borderColor: `${accent}24` }}
          aria-hidden="true"
        />

        <span
          className="pointer-events-none absolute left-1/2 top-1.5 -translate-x-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: accent }}
          aria-hidden="true"
        >
          {keys[0]}
        </span>
        <span
          className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: accent }}
          aria-hidden="true"
        >
          {keys[2]}
        </span>
        <span
          className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: accent }}
          aria-hidden="true"
        >
          {keys[1]}
        </span>
        <span
          className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 select-none font-display font-extrabold leading-none"
          style={{ fontSize: keyFont, color: accent }}
          aria-hidden="true"
        >
          {keys[3]}
        </span>
        </div>

        <span
          className="pointer-events-none absolute inset-x-0 bottom-[19%] select-none text-center font-display font-extrabold uppercase leading-none tracking-wider"
          style={{ fontSize: Math.max(8, Math.round(size * 0.085)), color: accent, opacity: 0.75 }}
          aria-hidden="true"
        >
          {caption}
        </span>
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 flex items-center justify-center rounded-full border"
          style={{
            width: thumbSize,
            height: thumbSize,
            transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))`,
            borderColor: `${outline}AA`,
            background: `radial-gradient(circle at 32% 27%, ${outline}, ${color} 58%, ${color})`,
            boxShadow: active
              ? `0 2px 0 ${accent}AA, 0 0 24px ${color}99, inset 0 1px 2px rgba(255,255,255,0.55)`
              : `0 3px 0 ${accent}88, 0 8px 16px rgba(0,0,0,0.42), inset 0 1px 2px rgba(255,255,255,0.45)`,
          }}
          aria-hidden="true"
        >
          <Move
            size={Math.max(11, Math.round(size * 0.16))}
            strokeWidth={2.3}
            className="text-white/80 mix-blend-luminosity"
          />
        </div>
      </div>
    </div>
  );
}

