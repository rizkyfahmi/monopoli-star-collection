import type { PlayerId, SumoFighter } from './types';

interface SumoPalette {
  main: string;
  light: string;
  dark: string;
  hair: string;
}

const PALETTES: Record<PlayerId, SumoPalette> = {
  p1: { main: '#22C55E', light: '#86EFAC', dark: '#15803D', hair: '#1F1815' },
  p2: { main: '#FACC15', light: '#FEF08A', dark: '#B45309', hair: '#3B2314' },
  p3: { main: '#3B82F6', light: '#93C5FD', dark: '#1D4ED8', hair: '#1E293B' },
  p4: { main: '#EF4444', light: '#FCA5A5', dark: '#B91C1C', hair: '#2B1814' },
};

const SKIN = '#F2B88B';
const SKIN_SHADE = '#D48C5E';
const OUTLINE = '#2C140B';

/**
 * Renderer karakter Pirate Sumo bergaya kartun 2D ringan (zero gradient allocation,
 * zero ctx.filter, zero shadowBlur) agar berjalan mulus 60 FPS di semua perangkat.
 */
export function drawPirateSumo(
  ctx: CanvasRenderingContext2D,
  f: SumoFighter,
  t: number,
): void {
  if (!f.alive && f.fallProgress >= 1) return;

  const pal = PALETTES[f.id];
  const speed = Math.hypot(f.vx, f.vy);
  const moveRatio = Math.min(1, speed / 420);
  const phase = f.id.charCodeAt(1) * 1.7;
  const breath = Math.sin(t * 3.2 + phase);
  const thrust = Math.min(1, moveRatio * 0.8 + (f.pushCooldown > 0 ? 0.45 : 0));
  const unit = f.radius / 34;

  ctx.save();
  ctx.translate(f.x, f.y);

  if (f.falling) {
    const k = 1 - f.fallProgress;
    ctx.globalAlpha = Math.max(0, k);
    ctx.scale(0.35 + k * 0.65, 0.35 + k * 0.65);
  }

  // Bayangan kontak ringan (solid semi-transparan, tanpa gradient/blur)
  if (!f.falling) {
    ctx.fillStyle = 'rgba(20, 10, 4, 0.28)';
    ctx.beginPath();
    ctx.ellipse(3 * unit, 9 * unit, 35 * unit, 27 * unit, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cincin warna pemain
    ctx.strokeStyle = pal.main;
    ctx.lineWidth = 3 * unit;
    ctx.beginPath();
    ctx.arc(0, 3 * unit, 33 * unit, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Aura power-up sederhana (tanpa shadowBlur)
  if (f.hasPowerUp && f.alive) {
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 4 * unit;
    ctx.beginPath();
    ctx.arc(0, 0, (38 + Math.sin(t * 7) * 2.5) * unit, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.rotate(f.facingAngle + (f.falling ? f.fallProgress * 2.4 : 0));
  ctx.scale(unit, unit);
  ctx.translate(thrust * 3, 0);

  const skinFill = f.hitFlash > 0.15 ? '#FFF3E0' : SKIN;

  // 1. Kaki sederhana (kiri & kanan) + balutan warna pemain
  ctx.fillStyle = pal.main;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(-6, -19, 9.5, 6, -0.15, 0, Math.PI * 2);
  ctx.ellipse(-6, 19, 9.5, 6, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 2. Kedua lengan & telapak tangan mendorong
  const armX = 12 + thrust * 9;
  const armY = 23 - thrust * 3.5;

  ctx.fillStyle = skinFill;
  ctx.lineWidth = 2.5;
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.ellipse(armX * 0.55, side * armY, 13, 8.5, side * -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Gelang warna pemain
    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.roundRect(armX - 2, side * (armY - 3) - 5.5, 7, 11, 2.5);
    ctx.fill();
    ctx.stroke();

    // Telapak tangan terbuka
    ctx.fillStyle = skinFill;
    ctx.beginPath();
    ctx.arc(armX + 8.5, side * (armY - 3.5), 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 3. Badan kekar sumo (cel-shaded 2 nada)
  const bScale = 1 + breath * 0.02;
  ctx.save();
  ctx.scale(bScale, bScale);

  ctx.fillStyle = skinFill;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 24, 27, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Shading lembut belakang badan
  ctx.fillStyle = SKIN_SHADE;
  ctx.beginPath();
  ctx.arc(-5, 0, 21, Math.PI * 0.55, Math.PI * 1.45);
  ctx.fill();

  // 4. Sabuk Mawashi tebal warna pemain + gesper emas
  ctx.strokeStyle = pal.main;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, 20.5, -Math.PI * 0.72, Math.PI * 0.72);
  ctx.stroke();

  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 24.5, -Math.PI * 0.7, Math.PI * 0.7);
  ctx.stroke();

  // Gesper tengkorak emas di depan sabuk
  ctx.fillStyle = '#FACC15';
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(21, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();

  // 5. Kepala Bajak Laut Sumo (bandana tengkorak, eyepatch, jenggot, sanggul)
  ctx.save();
  ctx.translate(2 + thrust * 1.5, 0);

  // Pita bandana belakang
  const wave = Math.sin(t * 7 + phase) * 2.5;
  ctx.fillStyle = pal.dark;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-11, -3);
  ctx.lineTo(-24, -7 + wave);
  ctx.lineTo(-22, 1 + wave);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Dasar kepala
  ctx.fillStyle = skinFill;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(1, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Jenggot gelap di depan dagu
  ctx.fillStyle = pal.hair;
  ctx.beginPath();
  ctx.arc(5, 0, 13, -Math.PI * 0.42, Math.PI * 0.42);
  ctx.lineTo(18, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Mata kiri & penutup mata (eyepatch) kanan
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(9.5, -4.4, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(9.5, 4.4, 3.2, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Bandana warna pemain
  ctx.fillStyle = pal.main;
  ctx.beginPath();
  ctx.arc(-1, 0, 13.8, Math.PI * 0.44, Math.PI * 1.56);
  ctx.quadraticCurveTo(6.5, 0, -1 + Math.cos(Math.PI * 0.44) * 13.8, Math.sin(Math.PI * 0.44) * 13.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Titik tengkorak putih pada bandana
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(3.5, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Sanggul rambut sumo (chonmage)
  ctx.fillStyle = pal.hair;
  ctx.beginPath();
  ctx.arc(-5.5, 0, 5.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}
