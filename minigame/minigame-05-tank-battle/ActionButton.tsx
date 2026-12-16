import { Crosshair, Skull } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

interface ActionButtonProps {
  color: string;
  deepColor: string;
  outline: string;
  label: string;
  size: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  /** Tank sudah gugur: tombol berubah abu-abu dan tidak bisa ditekan. */
  eliminated: boolean;
  /** Naik setiap kali input perlu dilepas paksa (pause, blur, pindah tab). */
  releaseToken: number;
  onPress: () => void;
  onRelease: () => void;
  ariaLabel: string;
}

/** Campur dua warna hex menjadi hex solid (tanpa alpha). */
const mix = (a: string, b: string, t: number): string => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number): string =>
    Math.round((((pa >> shift) & 255) * (1 - t)) + (((pb >> shift) & 255) * t))
      .toString(16)
      .padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
};

/**
 * Tombol aksi satu pemain.
 *  - Tap: tembak 1 peluru.
 *  - Tahan: tembak 1 peluru lalu tank melaju maju selama ditahan.
 *
 * Memakai Pointer Events + setPointerCapture, sehingga setiap jari (atau mouse) terikat ke
 * tombolnya sendiri: multi-touch empat pemain dan drag mouse tidak saling mengganggu.
 * Seluruh warna solid (tanpa opacity).
 */
export function ActionButton({
  color,
  deepColor,
  outline,
  label,
  size,
  hp,
  maxHp,
  ammo,
  maxAmmo,
  eliminated,
  releaseToken,
  onPress,
  onRelease,
  ariaLabel,
}: ActionButtonProps) {
  const [pressed, setPressed] = useState(false);
  const activePointer = useRef<number | null>(null);
  const onReleaseRef = useRef(onRelease);
  onReleaseRef.current = onRelease;

  const release = useCallback(() => {
    if (activePointer.current === null) return;
    activePointer.current = null;
    setPressed(false);
    onReleaseRef.current();
  }, []);

  const handleDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (eliminated || activePointer.current !== null) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Beberapa browser menolak capture untuk pointer sintetis; tombol tetap bekerja.
    }
    activePointer.current = event.pointerId;
    setPressed(true);
    onPress();
  };

  const handleMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointer.current !== event.pointerId) return;
    // Mouse dilepas di luar jendela: tidak ada pointerup, jadi cek tombol mouse secara manual.
    if (event.pointerType === 'mouse' && event.buttons === 0) release();
  };

  const handleEnd = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (activePointer.current !== event.pointerId) return;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Capture sudah dilepas browser.
    }
    release();
  };

  useEffect(() => {
    release();
  }, [releaseToken, eliminated, release]);

  useEffect(() => release, [release]);

  const face = eliminated ? '#3B3542' : pressed ? deepColor : color;
  const faceLight = eliminated ? '#4A4452' : pressed ? mix(deepColor, color, 0.25) : mix(color, '#FFFFFF', 0.32);
  const ring = eliminated ? '#26212B' : deepColor;
  const pip = Math.max(5, Math.round(size * 0.075));
  const iconSize = Math.round(size * 0.36);

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={pressed}
      disabled={eliminated}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleEnd}
      onPointerCancel={handleEnd}
      onLostPointerCapture={handleEnd}
      onContextMenu={(event) => event.preventDefault()}
      onDragStart={(event) => event.preventDefault()}
      className="relative block touch-none select-none rounded-full outline-none"
      style={{
        width: size,
        height: size,
        padding: 0,
        border: `${Math.max(4, Math.round(size * 0.055))}px solid ${ring}`,
        background: `radial-gradient(circle at 34% 26%, ${faceLight} 0%, ${face} 62%, ${eliminated ? face : mix(face, deepColor, 0.35)} 100%)`,
        boxShadow: pressed
          ? `inset 0 ${Math.round(size * 0.05)}px 0 ${mix(deepColor, '#000000', 0.25)}`
          : `0 ${Math.round(size * 0.05)}px 0 ${mix(deepColor, '#000000', 0.35)}, inset 0 -${Math.round(size * 0.04)}px 0 ${deepColor}`,
        transform: pressed ? `translateY(${Math.round(size * 0.035)}px) scale(0.965)` : 'none',
        transition: 'transform 60ms ease-out',
        cursor: eliminated ? 'default' : 'pointer',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        {/* HP */}
        <span className="flex items-center" style={{ gap: Math.max(2, pip * 0.4), marginBottom: Math.round(size * 0.02) }}>
          {Array.from({ length: maxHp }, (_, i) => (
            <span
              key={i}
              style={{
                width: pip * 1.5,
                height: pip * 0.8,
                borderRadius: 2,
                background: eliminated ? '#2A252F' : i < hp ? '#FFFFFF' : deepColor,
                border: `1px solid ${eliminated ? '#2A252F' : mix(deepColor, '#000000', 0.4)}`,
              }}
            />
          ))}
        </span>
        {eliminated ? (
          <Skull size={iconSize} color="#8A8192" strokeWidth={2.4} />
        ) : (
          <Crosshair size={iconSize} color={outline} strokeWidth={2.6} />
        )}
        <span
          className="font-display font-extrabold leading-none"
          style={{
            marginTop: Math.round(size * 0.015),
            fontSize: Math.max(10, Math.round(size * 0.12)),
            color: eliminated ? '#8A8192' : outline,
          }}
        >
          {label}
        </span>
        {/* Peluru */}
        <span className="flex items-center" style={{ gap: Math.max(2, pip * 0.35), marginTop: Math.round(size * 0.03) }}>
          {Array.from({ length: maxAmmo }, (_, i) => (
            <span
              key={i}
              style={{
                width: pip,
                height: pip,
                borderRadius: 9999,
                background: eliminated ? '#2A252F' : i < ammo ? '#FFFFFF' : deepColor,
                border: `1px solid ${eliminated ? '#2A252F' : mix(deepColor, '#000000', 0.4)}`,
              }}
            />
          ))}
        </span>
      </span>
    </button>
  );
}
