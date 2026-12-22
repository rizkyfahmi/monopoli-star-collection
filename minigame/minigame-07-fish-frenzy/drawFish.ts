import type { Player } from './types';

const TAU = Math.PI * 2;

/**
 * Karakter ikan tampak atas untuk pemain (menggantikan `drawStickman`), memakai corak ikan yang sama
 * dengan ikan buruan di `render.ts` tetapi berwarna sesuai pemain. Digambar di titik asal dan menghadap
 * sumbu +x: panggil di dalam `ctx.rotate(player.facing)`.
 *
 * Tanda tangannya sengaja mirip `drawStickman` agar mudah ditukar:
 * - `r`       jari-jari badan (satuan dunia),
 * - `flap`    fase kibasan ekor (radian), mis. `player.walkPhase` ditambah goyang waktu,
 * - `motion`  0..1, makin besar makin kuat badan melenggok dan sirip mengepak,
 * - `alpha`   0..1 transparansi keseluruhan (mis. saat di bawah air).
 *
 * Fungsi ini hanya menggambar badan ikan. Jejak air, riak, dan bayangan ada di `waterEffects.ts` / `render.ts`.
 */
export function drawFish(
  ctx: CanvasRenderingContext2D,
  player: Pick<Player, 'color' | 'deepColor' | 'outline'>,
  r: number,
  flap: number,
  motion: number,
  alpha = 1,
): void {
  const L = r * 3.5;
  const W = r * 0.6;
  const bendAmp = 0.2 + motion * 0.5;
  const bendSpeed = 1;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Tulang punggung: titik-titik badan dari moncong (x positif) ke pangkal ekor.
  const N = 12;
  const spine: Array<{ x: number; y: number; w: number }> = [];
  for (let i = 0; i <= N; i += 1) {
    const t = i / N;
    const profile = Math.min(1, 0.45 + t * 5) * Math.sin(Math.PI * Math.min(0.98, 0.04 + t * 0.9)) ** 0.6 * (1 - t * 0.5);
    const bend = Math.sin(flap * bendSpeed - t * 3.4) * bendAmp * (0.1 + t * t * 1.5) * W;
    spine.push({ x: (0.5 - t) * L, y: bend, w: Math.max(0.6, profile * W) });
  }
  const tail = spine[N];
  const prev = spine[N - 2];
  const tailAngle = Math.atan2(tail.y - prev.y, tail.x - prev.x);

  // Ekor lebar tembus pandang dengan jari-jari sirip.
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.rotate(tailAngle);
  const spread = W * 2.0;
  const fan = ctx.createLinearGradient(0, 0, L * 0.42, 0);
  fan.addColorStop(0, player.deepColor);
  fan.addColorStop(1, player.outline);
  ctx.globalAlpha = alpha * 0.78;
  ctx.fillStyle = fan;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(L * 0.1, -spread * 0.5, L * 0.34, -spread * 1.05, L * 0.46, -spread * 0.95);
  ctx.quadraticCurveTo(L * 0.36, 0, L * 0.46, spread * 0.95);
  ctx.bezierCurveTo(L * 0.34, spread * 1.05, L * 0.1, spread * 0.5, 0, 0);
  ctx.fill();
  ctx.globalAlpha = alpha * 0.45;
  ctx.strokeStyle = player.deepColor;
  ctx.lineWidth = 0.9;
  for (let k = -3; k <= 3; k += 1) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(L * 0.42, k * spread * 0.3);
    ctx.stroke();
  }
  ctx.restore();

  // Sirip punggung.
  ctx.globalAlpha = alpha * 0.85;
  ctx.fillStyle = player.deepColor;
  ctx.beginPath();
  ctx.moveTo(spine[3].x, spine[3].y - spine[3].w * 0.8);
  for (let i = 4; i <= 8; i += 1) {
    ctx.lineTo(spine[i].x, spine[i].y - spine[i].w - W * 0.55 * Math.sin(((i - 3) / 5) * Math.PI));
  }
  ctx.lineTo(spine[8].x, spine[8].y - spine[8].w * 0.8);
  ctx.closePath();
  ctx.fill();

  // Sirip dada (mengepak).
  const paddle = Math.sin(flap * 1.2) * (0.25 + motion * 0.45);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(spine[3].x, spine[3].y + side * spine[3].w * 0.85);
    ctx.rotate(side * (0.6 + paddle * side));
    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = player.outline;
    ctx.strokeStyle = player.deepColor;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(-W * 0.55, 0, W * 0.85, W * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = alpha;

  // Badan.
  ctx.beginPath();
  for (let i = 0; i <= N; i += 1) {
    const s = spine[i];
    if (i === 0) ctx.moveTo(s.x, s.y - s.w);
    else ctx.lineTo(s.x, s.y - s.w);
  }
  for (let i = N; i >= 0; i -= 1) {
    const s = spine[i];
    ctx.lineTo(s.x, s.y + s.w);
  }
  ctx.closePath();
  const body = ctx.createLinearGradient(0, -W, 0, W);
  body.addColorStop(0, player.deepColor);
  body.addColorStop(0.5, player.color);
  body.addColorStop(1, player.outline);
  ctx.fillStyle = body;
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Bercak kulit terang.
  ctx.fillStyle = player.outline;
  const patches = [[0.22, 0.5], [0.5, 0.65], [0.72, 0.4]];
  patches.forEach(([pt, size], i) => {
    const s = spine[Math.round(pt * N)];
    ctx.globalAlpha = alpha * (i === 1 ? 0.6 : 0.45);
    ctx.beginPath();
    ctx.ellipse(s.x, s.y - W * 0.12, L * 0.09 * (size + 0.3), W * (0.45 + size * 0.25), 0.2, 0, TAU);
    ctx.fill();
  });
  ctx.globalAlpha = alpha;
  // Sisik.
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 0.7;
  for (let i = 2; i < 9; i += 1) {
    const s = spine[i];
    for (let k = -1; k <= 1; k += 1) {
      ctx.beginPath();
      ctx.arc(s.x - 2, s.y + k * W * 0.5, W * 0.4, -1.1, 1.1);
      ctx.stroke();
    }
  }
  // Kilau punggung.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let i = 1; i <= 8; i += 1) {
    const s = spine[i];
    if (i === 1) ctx.moveTo(s.x, s.y - s.w * 0.55);
    else ctx.lineTo(s.x, s.y - s.w * 0.55);
  }
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = player.deepColor;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Kepala: insang dan mata.
  const head = spine[1];
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(spine[3].x + W * 0.2, spine[3].y, W * 0.85, 2.1, 4.2);
  ctx.stroke();
  for (const side of [-1, 1]) {
    const ey = head.y + side * head.w * 0.5;
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(head.x, ey, W * 0.26, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#0b0f19';
    ctx.beginPath();
    ctx.arc(head.x + 0.8, ey, W * 0.16, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(head.x + 0.3, ey - 0.8, W * 0.07, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

