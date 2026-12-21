import { useMemo } from 'react';
import type { CSSProperties } from 'react';

interface ConfettiProps {
  colors?: string[];
  pieces?: number;
}

const DEFAULT_COLORS = ['#FFE066', '#EF3B2D', '#1CB5FF', '#28C93F', '#FFF3B0', '#C084FC'];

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

/** Lightweight CSS confetti overlay rendered only on the win board. */
export default function Confetti({ colors = DEFAULT_COLORS, pieces = 68 }: ConfettiProps) {
  const items = useMemo<Piece[]>(
    () =>
      Array.from({ length: pieces }, (_, index) => ({
        id: index,
        left: Math.random() * 100,
        drift: (Math.random() - 0.5) * 190,
        delay: Math.random() * 1.4,
        duration: 2.1 + Math.random() * 1.8,
        size: 6 + Math.random() * 8,
        ratio: 0.35 + Math.random() * 0.72,
        color: colors[index % colors.length] ?? '#FFE066',
        rotate: Math.random() * 360,
      })),
    [colors, pieces],
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {items.map((piece) => (
        <span
          key={piece.id}
          className="desert-confetti-piece absolute top-[-8%] block rounded-[2px]"
          style={
            {
              left: `${piece.left}%`,
              width: piece.size,
              height: piece.size * piece.ratio,
              backgroundColor: piece.color,
              animationDelay: `${piece.delay}s`,
              animationDuration: `${piece.duration}s`,
              transform: `rotate(${piece.rotate}deg)`,
              '--desert-drift': `${piece.drift}px`,
              boxShadow: `0 0 8px ${piece.color}66`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
