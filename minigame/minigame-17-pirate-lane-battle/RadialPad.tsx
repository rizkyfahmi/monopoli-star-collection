import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { toStageVector } from '../../src/utils/orientation';
import { AnalogArrows, analogBaseStyle, analogKnobStyle } from '../AnalogVisual';
import { UNIT_LABELS } from './config';
import type { PlayerMeta } from './config';
import { getProceduralUnitIconUrl } from './proceduralAssets';
import type { UnitType } from './types';

interface RadialPadProps {
  meta: PlayerMeta;
  selectedType: UnitType;
  size: number;
  disabled: boolean;
  cooldownRatio: number; // 0 = siap, 1 = baru mulai cooldown
  cooldownSecondsLeft: number;
  reserve: number;
  onCycleUnit: () => void;
  onAimChange: (unitType: UnitType | null, dirX: number, dirY: number) => void;
  onDispatch: (unitType: UnitType, dirX: number, dirY: number) => void;
}

const TAP_DRAG_THRESHOLD_PX = 10;

/**
 * Analog sentuh multi-touch untuk Pirate Lane Battle:
 * - Klik / ketuk analog untuk mengganti jenis pasukan (Infanteri -> Kavaleri -> Pemanah).
 * - Tekan & geser ke arah jalur target, lalu lepaskan untuk mengirim pasukan yang sedang dipilih.
 */
export function RadialPad({
  meta,
  selectedType,
  size,
  disabled,
  cooldownRatio,
  cooldownSecondsLeft,
  reserve,
  onCycleUnit,
  onAimChange,
  onDispatch,
}: RadialPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startClientRef = useRef({ x: 0, y: 0 });
  const maxDragRef = useRef(0);
  const canAimRef = useRef(false);
  const dirRef = useRef({ x: 0, y: 0 });
  const selectedTypeRef = useRef(selectedType);
  selectedTypeRef.current = selectedType;

  const [active, setActive] = useState(false);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const resetPad = useCallback(() => {
    pointerIdRef.current = null;
    maxDragRef.current = 0;
    canAimRef.current = false;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    dirRef.current = { x: 0, y: 0 };
    onAimChange(null, 0, 0);
  }, [onAimChange]);

  useEffect(() => {
    if (disabled) resetPad();
  }, [disabled, resetPad]);

  const evaluatePointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const stageVec = toStageVector(clientX - cx, clientY - cy);

      // Konversi vektor ke koordinat lokal HUD yang terotasi (180° untuk P1/P2 di sisi atas)
      const rad = (-meta.hudRotationDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const lx = stageVec.x * cos - stageVec.y * sin;
      const ly = stageVec.x * sin + stageVec.y * cos;

      const maxR = size * 0.34;
      const dist = Math.hypot(lx, ly);
      const clampedX = dist > maxR ? (lx / dist) * maxR : lx;
      const clampedY = dist > maxR ? (ly / dist) * maxR : ly;
      setKnob({ x: clampedX, y: clampedY });

      // Arah bidikan dunia tetap memakai stageVec (mengarah ke tengah/zona lawan pada layar)
      const worldDirX = dist > 8 ? stageVec.x : meta.corner.includes('left') ? 1 : -1;
      const worldDirY = dist > 8 ? stageVec.y : meta.corner.includes('top') ? 1 : -1;
      dirRef.current = { x: worldDirX, y: worldDirY };
      onAimChange(selectedTypeRef.current, worldDirX, worldDirY);
    },
    [meta.corner, meta.hudRotationDeg, onAimChange, size],
  );

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerIdRef.current = e.pointerId;
    startClientRef.current = { x: e.clientX, y: e.clientY };
    maxDragRef.current = 0;
    canAimRef.current = cooldownRatio <= 0;
    setActive(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const dragDist = Math.hypot(
      e.clientX - startClientRef.current.x,
      e.clientY - startClientRef.current.y,
    );
    if (dragDist > maxDragRef.current) {
      maxDragRef.current = dragDist;
    }
    if (canAimRef.current && maxDragRef.current > TAP_DRAG_THRESHOLD_PX) {
      evaluatePointer(e.clientX, e.clientY);
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const wasTap = maxDragRef.current <= TAP_DRAG_THRESHOLD_PX;
    const canDispatch = canAimRef.current && cooldownRatio <= 0;
    const { x, y } = dirRef.current;
    const chosen = selectedTypeRef.current;
    resetPad();
    if (wasTap) {
      onCycleUnit();
      return;
    }
    if (canDispatch) {
      onDispatch(chosen, x, y);
    }
  };

  const sweepDeg = Math.round(cooldownRatio * 360);
  const activeIconUrl = getProceduralUnitIconUrl(meta.id, selectedType);
  const knobSize = Math.round(size * 0.48);

  return (
    <div
      ref={padRef}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={`Analog ${meta.label} (${UNIT_LABELS[selectedType]}), cadangan ${reserve}. Klik untuk ganti pasukan, geser untuk kirim.`}
      aria-disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={resetPad}
      onLostPointerCapture={resetPad}
      style={analogBaseStyle(size, meta.color, active)}
      className={`plb-pad ${active ? 'plb-pad--open' : ''} ${disabled ? 'plb-pad--disabled' : ''}`}
    >
      <AnalogArrows />

      {/* Knob tengah analog menampilkan ikon unit aktif & jumlah cadangan */}
      <div
        className="plb-pad-knob"
        style={{
          ...analogKnobStyle(knobSize, meta.color),
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
      >
        <img src={activeIconUrl} alt="" className="plb-pad-unit-icon" draggable={false} />
        <span className="plb-pad-count">{reserve}</span>
      </div>

      {/* Visual radial cooldown sweep */}
      {cooldownRatio > 0 ? (
        <div
          className="plb-pad-cooldown"
          style={{
            background: `conic-gradient(rgba(15, 23, 42, 0.78) ${sweepDeg}deg, transparent ${sweepDeg}deg)`,
          }}
        >
          <span>{cooldownSecondsLeft.toFixed(1)}s</span>
        </div>
      ) : null}
    </div>
  );
}
