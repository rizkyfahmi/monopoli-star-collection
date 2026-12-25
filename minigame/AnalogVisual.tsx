import type { CSSProperties, ReactNode } from 'react';

/** Gaya lingkaran luar analog seragam (transparan agar arena di belakang tetap terlihat). */
export function analogBaseStyle(size: number, color: string, active: boolean): CSSProperties {
  return {
    width: size,
    height: size,
    borderRadius: '50%',
    border: `3.5px solid ${color}${active ? 'CC' : '88'}`,
    background: 'radial-gradient(circle, rgba(15, 23, 42, 0.10), rgba(15, 23, 42, 0.26))',
    backdropFilter: 'blur(1.5px)',
    WebkitBackdropFilter: 'blur(1.5px)',
    boxShadow: active
      ? `0 0 0 3px ${color}55, 0 6px 14px rgba(0, 0, 0, 0.32)`
      : '0 4px 12px rgba(0, 0, 0, 0.25), inset 0 0 8px rgba(255, 255, 255, 0.12)',
  };
}

/** Gaya bola tengah analog seragam dengan transparansi ringan dan highlight krem hangat. */
export function analogKnobStyle(knobSize: number, color: string): CSSProperties {
  return {
    width: knobSize,
    height: knobSize,
    borderRadius: '50%',
    border: '2.5px solid rgba(41, 16, 2, 0.72)',
    background: `radial-gradient(circle at 32% 30%, rgba(254, 240, 138, 0.85), ${color}B8 78%)`,
    boxShadow: '0 3px 8px rgba(0, 0, 0, 0.32)',
  };
}

interface AnalogArrowsProps {
  /** Rasio cooldown (0..1) opsional untuk menampilkan progres melingkar di tepi dalam. */
  cooldownRatio?: number;
  children?: ReactNode;
}

/** 4 segitiga penunjuk arah krem hangat pada analog. */
export function AnalogArrows({ cooldownRatio = 0, children }: AnalogArrowsProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
    >
      <polygon points="50,9 44.5,18.5 55.5,18.5" fill="rgba(254, 243, 199, 0.52)" />
      <polygon points="50,91 44.5,81.5 55.5,81.5" fill="rgba(254, 243, 199, 0.52)" />
      <polygon points="9,50 18.5,44.5 18.5,55.5" fill="rgba(254, 243, 199, 0.52)" />
      <polygon points="91,50 81.5,44.5 81.5,55.5" fill="rgba(254, 243, 199, 0.52)" />

      {cooldownRatio > 0.01 ? (
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="3"
          strokeDasharray={`${(1 - cooldownRatio) * 289} 289`}
          transform="rotate(-90 50 50)"
          opacity="0.7"
        />
      ) : null}

      {children}
    </svg>
  );
}
