import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { toStageVector } from '../../src/utils/orientation';
import type { AimPreview, PushImpulse } from './types';

interface SumoPadProps {
  color: string;
  deepColor: string;
  outline: string;
  size: number;
  deadZone: number;
  swipeSpeedBonus: number;
  disabled?: boolean;
  ariaLabel: string;
  onAimChange: (aim: AimPreview) => void;
  onPush: (impulse: PushImpulse) => void;
}

interface DragOrigin {
  clientX: number;
  clientY: number;
  localX: number;
  localY: number;
  startedAt: number;
}

interface ArrowVisual {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  power: number;
}

/**
 * Pad kontrol bulat multi-touch di sudut pemain:
 * - Titik awal sentuhan menjadi titik acuan.
 * - Selama jari digeser melewati deadZone, tampil garis panah dari titik awal ke jari.
 * - Saat jari dilepas, arah + panjang + kecepatan geser diterjemahkan menjadi dorongan sumo.
 */
export function SumoPad({
  color,
  deepColor,
  outline,
  size,
  deadZone,
  swipeSpeedBonus,
  disabled = false,
  ariaLabel,
  onAimChange,
  onPush,
}: SumoPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const originRef = useRef<DragOrigin | null>(null);
  const latestAimRef = useRef<AimPreview>({ active: false, dirX: 0, dirY: 0, power: 0 });
  const [arrow, setArrow] = useState<ArrowVisual | null>(null);

  const onAimRef = useRef(onAimChange);
  const onPushRef = useRef(onPush);
  useEffect(() => {
    onAimRef.current = onAimChange;
    onPushRef.current = onPush;
  }, [onAimChange, onPush]);

  const clearDrag = useCallback(() => {
    pointerIdRef.current = null;
    originRef.current = null;
    latestAimRef.current = { active: false, dirX: 0, dirY: 0, power: 0 };
    setArrow(null);
    onAimRef.current({ active: false, dirX: 0, dirY: 0, power: 0 });
  }, []);

  useEffect(() => {
    if (disabled) clearDrag();
  }, [disabled, clearDrag]);

  useEffect(() => clearDrag, [clearDrag]);

  const computeDrag = useCallback(
    (clientX: number, clientY: number) => {
      const origin = originRef.current;
      const el = padRef.current;
      if (!origin || !el) return null;

      const rect = el.getBoundingClientRect();
      const maxDrag = Math.max(24, rect.width * 0.44);
      const delta = toStageVector(clientX - origin.clientX, clientY - origin.clientY);
      const dist = Math.hypot(delta.x, delta.y);
      const ratio = Math.min(1, dist / maxDrag);

      const clampedDist = Math.min(dist, maxDrag);
      const nx = dist > 0.001 ? delta.x / dist : 0;
      const ny = dist > 0.001 ? delta.y / dist : 0;

      if (ratio < deadZone) {
        return {
          inDeadZone: true,
          dirX: nx,
          dirY: ny,
          power: 0,
          visual: null as ArrowVisual | null,
        };
      }

      const normDist = (ratio - deadZone) / Math.max(0.01, 1 - deadZone);
      const elapsedSec = Math.max(0.05, (performance.now() - origin.startedAt) / 1000);
      const swipeSpeed = Math.min(1, ratio / (elapsedSec * 2.4));
      const power = Math.min(1, normDist * (1 - swipeSpeedBonus) + swipeSpeed * swipeSpeedBonus);

      return {
        inDeadZone: false,
        dirX: nx,
        dirY: ny,
        power,
        visual: {
          x1: origin.localX,
          y1: origin.localY,
          x2: origin.localX + nx * clampedDist,
          y2: origin.localY + ny * clampedDist,
          power,
        },
      };
    },
    [deadZone, swipeSpeedBonus],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || pointerIdRef.current !== null) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const rel = toStageVector(
      e.clientX - (rect.left + rect.width * 0.5),
      e.clientY - (rect.top + rect.height * 0.5),
    );
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerIdRef.current = e.pointerId;
    originRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      localX: size * 0.5 + rel.x,
      localY: size * 0.5 + rel.y,
      startedAt: performance.now(),
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const res = computeDrag(e.clientX, e.clientY);
    if (!res) return;
    if (res.inDeadZone) {
      setArrow(null);
      latestAimRef.current = { active: false, dirX: 0, dirY: 0, power: 0 };
      onAimRef.current(latestAimRef.current);
      return;
    }
    setArrow(res.visual);
    latestAimRef.current = {
      active: true,
      dirX: res.dirX,
      dirY: res.dirY,
      power: res.power,
    };
    onAimRef.current(latestAimRef.current);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const res = computeDrag(e.clientX, e.clientY);
    clearDrag();
    if (res && !res.inDeadZone && res.power > 0) {
      onPushRef.current({ dirX: res.dirX, dirY: res.dirY, power: res.power });
    }
  };

  const clampedSize = Math.max(96, size);
  const knobSize = Math.round(clampedSize * 0.4);

  return (
    <div
      ref={padRef}
      role="application"
      aria-label={ariaLabel}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={clearDrag}
      className={`relative flex touch-none select-none items-center justify-center rounded-full transition-opacity duration-200 ${
        disabled ? 'pointer-events-none opacity-25 grayscale' : 'opacity-95'
      }`}
      style={{
        width: clampedSize,
        height: clampedSize,
        background: `radial-gradient(circle, ${color}33 0%, ${color}66 75%, ${deepColor}88 100%)`,
        border: `4px solid ${color}`,
        boxShadow: arrow
          ? `0 0 24px ${color}AA, inset 0 0 12px ${outline}66`
          : `0 6px 18px rgba(2, 16, 36, 0.48), inset 0 0 8px ${outline}33`,
      }}
    >
      {/* 4 panah penanda arah pad */}
      <svg
        viewBox={`0 0 ${clampedSize} ${clampedSize}`}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      >
        <polygon
          points={`${clampedSize * 0.5},${clampedSize * 0.08} ${clampedSize * 0.42},${clampedSize * 0.2} ${clampedSize * 0.58},${clampedSize * 0.2}`}
          fill={color}
          stroke="#0F172A"
          strokeWidth="2"
        />
        <polygon
          points={`${clampedSize * 0.5},${clampedSize * 0.92} ${clampedSize * 0.42},${clampedSize * 0.8} ${clampedSize * 0.58},${clampedSize * 0.8}`}
          fill={color}
          stroke="#0F172A"
          strokeWidth="2"
        />
        <polygon
          points={`${clampedSize * 0.08},${clampedSize * 0.5} ${clampedSize * 0.2},${clampedSize * 0.42} ${clampedSize * 0.2},${clampedSize * 0.58}`}
          fill={color}
          stroke="#0F172A"
          strokeWidth="2"
        />
        <polygon
          points={`${clampedSize * 0.92},${clampedSize * 0.5} ${clampedSize * 0.8},${clampedSize * 0.42} ${clampedSize * 0.8},${clampedSize * 0.58}`}
          fill={color}
          stroke="#0F172A"
          strokeWidth="2"
        />

        {/* Garis panah dinamis mengikuti jari dari titik awal sentuhan */}
        {arrow ? (
          <g>
            <circle cx={arrow.x1} cy={arrow.y1} r="5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="2" />
            <line
              x1={arrow.x1}
              y1={arrow.y1}
              x2={arrow.x2}
              y2={arrow.y2}
              stroke="#0F172A"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <line
              x1={arrow.x1}
              y1={arrow.y1}
              x2={arrow.x2}
              y2={arrow.y2}
              stroke="#FEF08A"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <circle cx={arrow.x2} cy={arrow.y2} r="7" fill={color} stroke="#FFFFFF" strokeWidth="2.5" />
          </g>
        ) : null}
      </svg>

      {/* Lingkaran inti tengah pad */}
      <div
        className="pointer-events-none rounded-full"
        style={{
          width: knobSize,
          height: knobSize,
          background: `radial-gradient(circle at 35% 30%, ${outline}, ${color} 55%, ${deepColor} 100%)`,
          border: '3px solid #1E1B4B',
          boxShadow: '0 4px 10px rgba(0, 0, 0, 0.42)',
        }}
      />
    </div>
  );
}
