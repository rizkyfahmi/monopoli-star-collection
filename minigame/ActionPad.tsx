import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';

/** Campur dua warna hex menjadi hex solid (tanpa alpha). */
export const mixColor = (a: string, b: string, t: number): string => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number): string =>
    Math.round((((pa >> shift) & 255) * (1 - t)) + (((pb >> shift) & 255) * t))
      .toString(16)
      .padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
};

/** Ukuran bantu yang diberikan ke slot atas / ikon / bawah agar isi tombol selalu proporsional. */
export interface PadMetrics {
  size: number;
  /** Diameter satu titik indikator (peluru, stamina, dst). */
  pip: number;
  iconSize: number;
  eliminated: boolean;
  deepColor: string;
  outline: string;
}

/** Deretan titik indikator bergaya sama dengan HP / peluru di tank. */
export function PadPips({
  count,
  filled,
  metrics,
  wide = false,
}: {
  count: number;
  filled: number;
  metrics: PadMetrics;
  /** true = balok pendek (seperti HP tank), false = bulat (seperti peluru). */
  wide?: boolean;
}) {
  const { pip, eliminated, deepColor } = metrics;
  return (
    <span className="flex items-center" style={{ gap: Math.max(2, pip * (wide ? 0.4 : 0.35)) }}>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          style={{
            width: wide ? pip * 1.5 : pip,
            height: wide ? pip * 0.8 : pip,
            borderRadius: wide ? 2 : 9999,
            background: eliminated ? '#2A252F' : i < filled ? '#FFFFFF' : deepColor,
            border: `1px solid ${eliminated ? '#2A252F' : mixColor(deepColor, '#000000', 0.4)}`,
          }}
        />
      ))}
    </span>
  );
}

interface ActionPadProps {
  color: string;
  deepColor: string;
  outline: string;
  label: string;
  size: number;
  /** Baris di atas ikon (HP tank, skor hippo). */
  top: (metrics: PadMetrics) => ReactNode;
  /** Ikon tengah. */
  icon: (metrics: PadMetrics) => ReactNode;
  /** Baris di bawah label (peluru tank, stamina hippo). */
  bottom: (metrics: PadMetrics) => ReactNode;
  /** Tombol abu-abu dan tidak bisa ditekan (pemain gugur). */
  eliminated?: boolean;
  /** Tidak menerima tekanan, tetapi tampilan tetap normal (mis. sebelum "GO"). */
  disabled?: boolean;
  /** Naik setiap kali input perlu dilepas paksa (pause, blur, pindah tab). */
  releaseToken?: number;
  /** Tampilkan keadaan tertekan walau bukan dari sentuhan (mis. pemain menekan tombol keyboard). */
  externalPressed?: boolean;
  onPress: () => void;
  onRelease: () => void;
  ariaLabel: string;
}

/**
 * Tombol aksi bulat satu pemain: SATU desain untuk semua minigame yang dimainkan dengan ketukan
 * (Tank Battle, Hungry Hippos). Memakai Pointer Events + setPointerCapture, sehingga setiap jari
 * (atau mouse) terikat ke tombolnya sendiri: multi-touch empat pemain tidak saling mengganggu.
 * Seluruh warna solid (tanpa opacity).
 */
export function ActionPad({
  color,
  deepColor,
  outline,
  label,
  size,
  top,
  icon,
  bottom,
  eliminated = false,
  disabled = false,
  releaseToken = 0,
  externalPressed = false,
  onPress,
  onRelease,
  ariaLabel,
}: ActionPadProps) {
  const [touchPressed, setPressed] = useState(false);
  const activePointer = useRef<number | null>(null);
  const onReleaseRef = useRef(onRelease);
  onReleaseRef.current = onRelease;
  const blocked = eliminated || disabled;
  const pressed = touchPressed || (externalPressed && !blocked);

  const release = useCallback(() => {
    if (activePointer.current === null) return;
    activePointer.current = null;
    setPressed(false);
    onReleaseRef.current();
  }, []);

  const handleDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (blocked || activePointer.current !== null) return;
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
  }, [releaseToken, blocked, release]);

  useEffect(() => release, [release]);

  const face = eliminated ? '#3B3542' : pressed ? deepColor : color;
  const faceLight = eliminated ? '#4A4452' : pressed ? mixColor(deepColor, color, 0.25) : mixColor(color, '#FFFFFF', 0.32);
  const ring = eliminated ? '#26212B' : deepColor;
  const metrics: PadMetrics = {
    size,
    pip: Math.max(5, Math.round(size * 0.075)),
    iconSize: Math.round(size * 0.36),
    eliminated,
    deepColor,
    outline,
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={pressed}
      disabled={blocked}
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
        background: `radial-gradient(circle at 34% 26%, ${faceLight} 0%, ${face} 62%, ${eliminated ? face : mixColor(face, deepColor, 0.35)} 100%)`,
        boxShadow: pressed
          ? `inset 0 ${Math.round(size * 0.05)}px 0 ${mixColor(deepColor, '#000000', 0.25)}`
          : `0 ${Math.round(size * 0.05)}px 0 ${mixColor(deepColor, '#000000', 0.35)}, inset 0 -${Math.round(size * 0.04)}px 0 ${deepColor}`,
        transform: pressed ? `translateY(${Math.round(size * 0.035)}px) scale(0.965)` : 'none',
        transition: 'transform 60ms ease-out',
        cursor: blocked ? 'default' : 'pointer',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="flex items-center" style={{ marginBottom: Math.round(size * 0.02) }}>
          {top(metrics)}
        </span>
        {icon(metrics)}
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
        <span className="flex items-center" style={{ marginTop: Math.round(size * 0.03) }}>
          {bottom(metrics)}
        </span>
      </span>
    </button>
  );
}

