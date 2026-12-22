import type { PlayerLook } from './types';

const TAU = Math.PI * 2;

/**
 * Karakter stickman gemuk tampak atas (desain sama dengan minigame 1 & 2).
 * Menghadap +x. `stride` (-1..1) mengayun kaki dan tangan berlawanan,
 * `spread` (0..1) untuk pose meronta, `motion` (0..1) campuran sikap siap -> berjalan.
 */
export function drawStickman(
  ctx: CanvasRenderingContext2D,
  look: PlayerLook,
  r: number,
  stride: number,
  spread: number,
  motion: number,
): void {
  const limbs: Array<{ width: number; points: number[] }> = [];
  for (const side of [-1, 1]) {
    const step = stride * side;
    const pose = (attention: number[], walking: number[]): number[] =>
      attention.map((value, i) => r * (value + (walking[i] - value) * motion));
    limbs.push({
      width: r * 0.42,
      points: pose(
        [-0.1, side * 0.22, 0, side * 0.22, 0.1, side * 0.22],
        [
          -0.15, side * 0.3,
          step * 0.55 - spread * 0.6 - 0.1, side * (0.46 + spread * 0.3),
          step * 1.05 - spread * 1.05 - 0.05, side * (0.48 + spread * 0.45),
        ],
      ),
    });
    limbs.push({
      width: r * 0.38,
      points: pose(
        [-0.14, side * 0.66, -0.1, side * 1.02, 0.3, side * 1.02],
        [
          -0.05, side * 0.55,
          -step * 0.3 + spread * 0.3, side * (0.98 + spread * 0.02),
          -step * 0.7 + spread * 0.75 + 0.12, side * (1.02 + spread * 0.04),
        ],
      ),
    });
  }

  const edge = Math.max(2.5, r * 0.14);
  const outline = 'rgba(14,8,7,0.85)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const { width, points } of limbs) {
    const [ax, ay, bx, by, cx, cy] = points;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(cx, cy);
    ctx.strokeStyle = outline;
    ctx.lineWidth = width + edge;
    ctx.stroke();
    ctx.strokeStyle = look.color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  const blob = (x: number, rx: number, ry: number, fill: string): void => {
    ctx.fillStyle = fill;
    ctx.strokeStyle = outline;
    ctx.lineWidth = edge / 2;
    ctx.beginPath();
    ctx.ellipse(x, 0, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
  };
  blob(-r * 0.14, r * 0.66, r * 0.82, look.deepColor); // badan
  blob(r * 0.08, r * 0.66, r * 0.66, look.color); // kepala

  // Kilap ubun-ubun dan dua mata supaya arah hadap jelas.
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.08, -r * 0.24, r * 0.22, r * 0.15, -0.6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(r * 0.45, side * r * 0.23, r * 0.09, r * 0.14, side * -0.35, 0, TAU);
    ctx.fill();
  }
}


