import type { CSSProperties, ReactNode } from 'react';

/** Gaya lingkaran luar analog seragam: cincin bercahaya lembut dengan bagian dalam transparan. */
export function analogBaseStyle(size: number, color: string, active: boolean): CSSProperties {
  return {
    width: size,
    height: size,
    borderRadius: '50%',
    border: `3.5px solid ${color}${active ? '' : 'E6'}`,
    background: 'transparent',
    backdropFilter: 'none',
    WebkitBackdropFilter: 'none',
    boxShadow: active
      ? `0 0 18px ${color}B3, inset 0 0 12px ${color}66`
      : `0 0 14px ${color}80, inset 0 0 10px ${color}40`,
  };
}

/** Gaya bola tengah analog 3D mengilap dengan highlight krem hangat dan bayangan lengkung. */
export function analogKnobStyle(knobSize: number, color: string): CSSProperties {
  return {
    width: knobSize,
    height: knobSize,
    borderRadius: '50%',
    border: '2.5px solid #1e1605',
    background: `radial-gradient(circle at 34% 30%, #FEF08A 0%, ${color} 60%)`,
    boxShadow:
      'inset -5px -6px 12px rgba(0, 0, 0, 0.34), inset 2px 2px 6px rgba(254, 240, 138, 0.3), 0 4px 10px rgba(0, 0, 0, 0.28)',
  };
}

interface AnalogArrowsProps {
  /** Rasio cooldown (0..1) opsional untuk menampilkan progres melingkar di tepi dalam. */
  cooldownRatio?: number;
  children?: ReactNode;
}

/** Overlay SVG analog untuk progres cooldown dan elemen arah khusus (tanpa panah segitiga). */
export function AnalogArrows({ cooldownRatio = 0, children }: AnalogArrowsProps) {
  if (cooldownRatio <= 0.01 && !children) {
    return null;
  }

  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
    >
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
