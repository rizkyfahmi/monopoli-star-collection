import type { CSSProperties, ReactNode } from 'react';

/** Gaya lingkaran luar analog seragam (mengikuti desain Pulau Labirin). */
export function analogBaseStyle(size: number, color: string, active: boolean): CSSProperties {
  return {
    width: size,
    height: size,
    borderRadius: '50%',
    border: `3.5px solid ${color}`,
    background: 'radial-gradient(circle, rgba(15, 23, 42, 0.3), rgba(15, 23, 42, 0.62))',
    backdropFilter: 'blur(2px)',
    WebkitBackdropFilter: 'blur(2px)',
    boxShadow: active
      ? `0 0 0 3px ${color}73, 0 8px 20px rgba(0, 0, 0, 0.5)`
      : '0 6px 18px rgba(0, 0, 0, 0.45), inset 0 0 12px rgba(255, 255, 255, 0.16)',
  };
}

/** Gaya bola tengah analog seragam dengan highlight krem hangat ke warna pemain. */
export function analogKnobStyle(knobSize: number, color: string): CSSProperties {
  return {
    width: knobSize,
    height: knobSize,
    borderRadius: '50%',
    border: '3px solid #291002',
    background: `radial-gradient(circle at 32% 30%, #FEF08A, ${color} 78%)`,
    boxShadow: '0 4px 10px rgba(0, 0, 0, 0.5)',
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
      <polygon points="50,9 44.5,18.5 55.5,18.5" fill="rgba(254, 243, 199, 0.82)" />
      <polygon points="50,91 44.5,81.5 55.5,81.5" fill="rgba(254, 243, 199, 0.82)" />
      <polygon points="9,50 18.5,44.5 18.5,55.5" fill="rgba(254, 243, 199, 0.82)" />
      <polygon points="91,50 81.5,44.5 81.5,55.5" fill="rgba(254, 243, 199, 0.82)" />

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
