import { useMemo } from 'react';
import type { CSSProperties } from 'react';

interface ConfettiProps {
  colors?: string[];
  pieces?: number;
}

const DEFAULT_COLORS = ['#FFD36E', '#FF7A2F', '#F2541B', '#FFF3C4', '#7DD3FC', '#86EFAC'];

interface Piece {
  id: number;
  left: number;
  drift: number;
  delay: number;
  duration: number;
  size: number;
  ratio: number;
  color: string;
  rotate: number;
}

/**
 * Lightweight CSS confetti layer for the win board. Purely decorative, so it is
 * memoised once per mount and never touches the canvas loop.
 */
export function Confetti({ colors = DEFAULT_COLORS, pieces = 64 }: ConfettiProps) {
  const items = useMemo<Piece[]>(
    () =>
      Array.from({ length: pieces }, (_, index) => ({
        id: index,
        left: Math.random() * 100,
        drift: (Math.random() - 0.5) * 180,
        delay: Math.random() * 1.6,
        duration: 2.2 + Math.random() * 1.8,
        size: 6 + Math.random() * 7,
        ratio: 0.35 + Math.random() * 0.75,
        color: colors[index % colors.length] ?? '#FFD36E',
        rotate: Math.random() * 360,
      })),
    [colors, pieces],
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {items.map((piece) => (
        <span
          key={piece.id}
          className="absolute top-[-6%] block animate-confetti-fall rounded-[1px]"
          style={
            {
              left: `${piece.left}%`,
              width: piece.size,
              height: piece.size * piece.ratio,
              backgroundColor: piece.color,
              animationDelay: `${piece.delay}s`,
              animationDuration: `${piece.duration}s`,
              transform: `rotate(${piece.rotate}deg)`,
              '--drift': `${piece.drift}px`,
              boxShadow: `0 0 10px ${piece.color}55`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}






