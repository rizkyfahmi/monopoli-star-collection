import type { Ship } from './types';

/**
 * Renderer kapal bajak laut top-down realistis (POV dari atas) untuk Armada Bajak Laut.
 * - Lambung galleon kayu ek berlapis dengan papan dek, palka, roda kemudi, tong, tali, dan bowsprit.
 * - Pre-rendered ke offscreen HD canvas per warna pemain untuk detail tinggi + 60 FPS ringan.
 * - Elemen dinamis real-time: riak air haluan, recoil meriam besi tempa, layar mengembang tertiup angin,
 *   crow's nest, serta bendera buritan berkibar.
 */

const CACHE_W = 280;
const CACHE_H = 180;
const CX = CACHE_W * 0.5;
const CY = CACHE_H * 0.5;
const CACHE_SCALE = 2.0; // 2x supersampling agar super tajam di layar HD/Retina

const hullCache = new Map<string, HTMLCanvasElement>();

function hullPath(ctx: CanvasRenderingContext2D, inset = 0): void {
  const f = 46 - inset; // Haluan (+X)
  const b = -44 + inset; // Buritan (-X)
  const w = 22 - inset * 0.72; // Lebar setengah lambung
  const bw = 16 - inset * 0.65; // Lebar setengah buritan

  ctx.beginPath();
  ctx.moveTo(f, 0);
  // Sisi kanan (+Y)
  ctx.bezierCurveTo(f - 10, w * 0.88, 12, w * 1.08, -14, w * 0.98);
  ctx.bezierCurveTo(-28, w * 0.92, b + 5, bw * 1.05, b, bw * 0.78);
  // Transom buritan melengkung klasik
  ctx.quadraticCurveTo(b - 4, 0, b, -bw * 0.78);
  // Sisi kiri (-Y)
  ctx.bezierCurveTo(b + 5, -bw * 1.05, -28, -w * 0.92, -14, -w * 0.98);
  ctx.bezierCurveTo(12, -w * 1.08, f - 10, -w * 0.88, f, 0);
  ctx.closePath();
}

function buildHullCanvas(ship: Ship): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = CACHE_W;
  canvas.height = CACHE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  ctx.translate(CX, CY);
  ctx.scale(CACHE_SCALE, CACHE_SCALE);

  // 1. Bayangan lembut lambung di permukaan air (offset matahari dari kiri atas)
  ctx.save();
  ctx.translate(-3, 5);
  hullPath(ctx, -1);
  ctx.fillStyle = 'rgba(2, 24, 48, 0.36)';
  ctx.fill();
  ctx.restore();

  // 2. Bowsprit (tiang runcing haluan kayu di depan) + tali penahan
  ctx.save();
  ctx.strokeStyle = '#3B1D0A';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(40, -10);
  ctx.lineTo(59, 0);
  ctx.lineTo(40, 10);
  ctx.stroke();

  const spritGrad = ctx.createLinearGradient(36, -3, 36, 3);
  spritGrad.addColorStop(0, '#C88547');
  spritGrad.addColorStop(0.5, '#8A4F22');
  spritGrad.addColorStop(1, '#4A250B');
  ctx.fillStyle = spritGrad;
  ctx.strokeStyle = '#2B1406';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(38, -3.2);
  ctx.lineTo(61, -1.1);
  ctx.lineTo(61, 1.1);
  ctx.lineTo(38, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 3. Lambung luar (dinding kayu gelap + strip warna tim)
  hullPath(ctx, 0);
  const outerGrad = ctx.createLinearGradient(0, -24, 0, 24);
  outerGrad.addColorStop(0, '#6B3818');
  outerGrad.addColorStop(0.25, '#4A240D');
  outerGrad.addColorStop(0.75, '#3A1B09');
  outerGrad.addColorStop(1, '#261005');
  ctx.fillStyle = outerGrad;
  ctx.fill();
  ctx.strokeStyle = '#1C0B03';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Strip warna identitas pemain di sepanjang pinggiran lambung
  ctx.save();
  hullPath(ctx, 1.6);
  ctx.strokeStyle = ship.color;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  // 4. Dek papan kayu utama (clipped di dalam lambung)
  ctx.save();
  hullPath(ctx, 4.2);
  ctx.clip();

  const deckGrad = ctx.createLinearGradient(-44, -20, 44, 20);
  deckGrad.addColorStop(0, '#A56530');
  deckGrad.addColorStop(0.45, '#C98A4B');
  deckGrad.addColorStop(0.85, '#B6763A');
  deckGrad.addColorStop(1, '#8C5222');
  ctx.fillStyle = deckGrad;
  ctx.fillRect(-50, -28, 102, 56);

  // Garis sambungan papan kayu memanjang + tekstur serat halus
  ctx.strokeStyle = 'rgba(58, 28, 10, 0.42)';
  ctx.lineWidth = 0.9;
  for (let y = -18; y <= 18; y += 4.5) {
    ctx.beginPath();
    ctx.moveTo(-46, y);
    ctx.lineTo(46, y);
    ctx.stroke();
  }
  // Sambungan papan melintang selang-seling (paku dek)
  ctx.strokeStyle = 'rgba(46, 20, 6, 0.35)';
  for (let row = 0; row < 9; row += 1) {
    const py = -18 + row * 4.5;
    const offset = (row % 2) * 14;
    for (let x = -34 + offset; x <= 34; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, py);
      ctx.lineTo(x, py + 4.5);
      ctx.stroke();
    }
  }

  // Dek buritan terangkat (Quarterdeck) di sisi kiri (-X)
  const qdGrad = ctx.createLinearGradient(-44, -18, -18, 18);
  qdGrad.addColorStop(0, '#8A4E21');
  qdGrad.addColorStop(0.5, '#BA7B3E');
  qdGrad.addColorStop(1, '#753F18');
  ctx.fillStyle = qdGrad;
  ctx.fillRect(-46, -24, 24, 48);

  // Bayangan tangga pemisah quarterdeck
  ctx.fillStyle = 'rgba(28, 11, 3, 0.42)';
  ctx.fillRect(-22, -24, 3.5, 48);
  ctx.strokeStyle = '#3B1A08';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-22, -22);
  ctx.lineTo(-22, 22);
  ctx.stroke();

  // Anak tangga kecil di kedua sisi menuju quarterdeck
  ctx.fillStyle = '#D69958';
  for (const sy of [-12, 6]) {
    ctx.fillRect(-23.5, sy, 5, 6);
    ctx.strokeStyle = '#3B1A08';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-23.5, sy, 5, 6);
  }

  // Dek haluan terangkat ringan (Forecastle) di depan (+X)
  ctx.fillStyle = 'rgba(130, 72, 28, 0.35)';
  ctx.fillRect(16, -22, 30, 44);
  ctx.strokeStyle = 'rgba(45, 20, 6, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(16, -20);
  ctx.lineTo(16, 20);
  ctx.stroke();

  // Bayangan jatuh dalam di tepi pagar kayu (inner ambient occlusion)
  hullPath(ctx, 4.4);
  ctx.strokeStyle = 'rgba(24, 10, 3, 0.45)';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  ctx.restore();

  // 5. Pagar kayu atas (Gunwale) dengan highlight matahari & baut kuningan
  hullPath(ctx, 3.3);
  const railGrad = ctx.createLinearGradient(0, -21, 0, 21);
  railGrad.addColorStop(0, '#E3A967');
  railGrad.addColorStop(0.5, '#AD6A32');
  railGrad.addColorStop(1, '#6E3C16');
  ctx.strokeStyle = railGrad;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  hullPath(ctx, 4.8);
  ctx.strokeStyle = '#2B1406';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 4 Port meriam samping kecil dekoratif (kiri & kanan lambung)
  for (const side of [-1, 1]) {
    for (const px of [-6, 8]) {
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 0.9;
      ctx.fillRect(px - 2.5, side * 19.5 - 1.5, 5, 3);
      ctx.strokeRect(px - 2.5, side * 19.5 - 1.5, 5, 3);
    }
  }

  // 6. Detail Properti Dek: Palka Kargo Berteralis di tengah-belakang
  ctx.save();
  ctx.translate(-12, 0);
  ctx.fillStyle = '#3B1A08';
  ctx.strokeStyle = '#1E0D04';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(-6.5, -7.5, 13, 15, 1.5);
  ctx.fill();
  ctx.stroke();
  // Kisi kayu palka
  ctx.strokeStyle = '#9C5E2A';
  ctx.lineWidth = 1;
  for (let gx = -4; gx <= 4; gx += 4) {
    ctx.beginPath();
    ctx.moveTo(gx, -6.5);
    ctx.lineTo(gx, 6.5);
    ctx.stroke();
  }
  for (let gy = -4.5; gy <= 4.5; gy += 3) {
    ctx.beginPath();
    ctx.moveTo(-5.5, gy);
    ctx.lineTo(5.5, gy);
    ctx.stroke();
  }
  ctx.restore();

  // 7. Roda Kemudi Kapal (Ship's Wheel) & Tong Kayu di Quarterdeck (-X)
  ctx.save();
  ctx.translate(-29, 0);
  // Dudukan kemudi
  ctx.fillStyle = '#5C2E12';
  ctx.strokeStyle = '#241005';
  ctx.lineWidth = 1;
  ctx.fillRect(-3.5, -5.5, 4, 11);
  ctx.strokeRect(-3.5, -5.5, 4, 11);
  // Roda kemudi emas-kayu
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(1.5, 0, 2.2, 6.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Tong kayu rum + gulungan tali di buritan
  ctx.save();
  ctx.translate(-36, -8.5);
  ctx.fillStyle = '#8C4E20';
  ctx.strokeStyle = '#2B1406';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#B87338';
  ctx.beginPath();
  ctx.arc(-0.5, -0.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Gulungan tali tambang krem
  ctx.save();
  ctx.translate(-35, 8.5);
  ctx.strokeStyle = '#E5C687';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 1.7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Lentera buritan emas menyala hangat di belakang transom
  ctx.save();
  ctx.translate(-44.5, 0);
  ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
  ctx.beginPath();
  ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FEF08A';
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
  return canvas;
}

function drawBowCannon(ctx: CanvasRenderingContext2D, recoil: number): void {
  const kick = recoil * 5.5;
  ctx.save();
  ctx.translate(22 - kick, 0);

  // Dudukan kereta meriam kayu
  ctx.fillStyle = '#6B3414';
  ctx.strokeStyle = '#241005';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-6, -7.2, 14, 14.4, 2);
  ctx.fill();
  ctx.stroke();

  // 4 roda kecil kereta meriam
  ctx.fillStyle = '#1E293B';
  for (const rx of [-4, 5]) {
    for (const ry of [-8, 6.2]) {
      ctx.fillRect(rx - 1.5, ry, 3, 1.8);
    }
  }

  // Bayangan laras meriam
  ctx.fillStyle = 'rgba(15, 23, 42, 0.4)';
  ctx.beginPath();
  ctx.roundRect(-2, -3.5, 26, 9, 3);
  ctx.fill();

  // Laras besi tempa meriam bergradasi metalik 3D
  const barrelGrad = ctx.createLinearGradient(0, -5.5, 0, 5.5);
  barrelGrad.addColorStop(0, '#94A3B8');
  barrelGrad.addColorStop(0.28, '#475569');
  barrelGrad.addColorStop(0.68, '#1E293B');
  barrelGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = barrelGrad;
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-4, -5.4);
  ctx.lineTo(22, -3.7);
  ctx.lineTo(25, -4.6);
  ctx.lineTo(26.5, -4.6);
  ctx.lineTo(26.5, 4.6);
  ctx.lineTo(25, 4.6);
  ctx.lineTo(22, 3.7);
  ctx.lineTo(-4, 5.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cincin penguat kuningan/emas pada laras
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(3, -4.7, 2.6, 9.4);
  ctx.fillRect(14, -4.1, 2.2, 8.2);

  // Kilau highlight specular di punggung atas laras
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-1, -2.5);
  ctx.lineTo(22, -1.7);
  ctx.stroke();

  // Bola belakang (cascabel) meriam
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(-5.5, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawSailAndRigging(ctx: CanvasRenderingContext2D, ship: Ship, t: number): void {
  const billow = Math.sin(t * 4.2 + ship.x * 0.03) * 1.4;
  const mastX = 2;

  ctx.save();
  ctx.translate(mastX, 0);

  // 1. Tali temali halus (rigging) mengikat layar ke lambung
  ctx.strokeStyle = 'rgba(245, 222, 179, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(-18, -15);
  ctx.moveTo(0, 24);
  ctx.lineTo(-18, 15);
  ctx.moveTo(0, -24);
  ctx.lineTo(20, -12);
  ctx.moveTo(0, 24);
  ctx.lineTo(20, 12);
  ctx.stroke();

  // 2. Bayangan kain layar jatuh lembut ke atas dek
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.moveTo(0, -25);
  ctx.quadraticCurveTo(14 + billow, 0, 0, 25);
  ctx.quadraticCurveTo(5 + billow * 0.4, 0, 0, -25);
  ctx.fill();

  // 3. Kain layar mengembang 3D (berwarna sesuai tim)
  const sailGrad = ctx.createLinearGradient(-4, -26, 17, 26);
  sailGrad.addColorStop(0, ship.outline);
  sailGrad.addColorStop(0.22, ship.color);
  sailGrad.addColorStop(0.75, ship.color);
  sailGrad.addColorStop(1, ship.deepColor);

  ctx.fillStyle = sailGrad;
  ctx.strokeStyle = '#1E1B4B';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-2, -26);
  ctx.quadraticCurveTo(18 + billow, -14, 19 + billow, 0);
  ctx.quadraticCurveTo(18 + billow, 14, -2, 26);
  ctx.quadraticCurveTo(5 + billow * 0.45, 0, -2, -26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Garis jahitan panel kain layar
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
  ctx.lineWidth = 1;
  for (const sy of [-12, 0, 12]) {
    ctx.beginPath();
    ctx.moveTo(2, sy);
    ctx.lineTo(15 + billow * 0.8, sy);
    ctx.stroke();
  }

  // Highlight cahaya matahari di bagian lengkungan depan layar
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(11 + billow * 0.7, -15);
  ctx.quadraticCurveTo(16 + billow, 0, 11 + billow * 0.7, 15);
  ctx.stroke();

  // 4. Emblem Tengkorak & Tulang Silang Bajak Laut di tengah layar
  ctx.save();
  ctx.translate(10.5 + billow * 0.65, 0);
  // Tulang silang
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4, -5);
  ctx.lineTo(4, 5);
  ctx.moveTo(-4, 5);
  ctx.lineTo(4, -5);
  ctx.stroke();
  // Kepala tengkorak
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0.5, 0, 4.3, 0, Math.PI * 2);
  ctx.fill();
  // Rahang bawah
  ctx.fillRect(-3.6, -2.1, 2.2, 4.2);
  // Mata tengkorak gelap
  ctx.fillStyle = '#1E1B4B';
  ctx.beginPath();
  ctx.arc(1.5, -1.6, 1.15, 0, Math.PI * 2);
  ctx.arc(1.5, 1.6, 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 5. Yardarm (palang kayu utama layar)
  const yardGrad = ctx.createLinearGradient(-3, 0, 2, 0);
  yardGrad.addColorStop(0, '#C88547');
  yardGrad.addColorStop(0.5, '#8A4F22');
  yardGrad.addColorStop(1, '#4A250B');
  ctx.fillStyle = yardGrad;
  ctx.strokeStyle = '#261005';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-2.6, -28.5, 5.2, 57, 2.6);
  ctx.fill();
  ctx.stroke();

  // 6. Crow's Nest (keranjang pengintai kayu bulat di puncak tiang)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.beginPath();
  ctx.arc(-1, 2, 7.6, 0, Math.PI * 2);
  ctx.fill();

  const nestGrad = ctx.createRadialGradient(-1.5, -1.5, 1, 0, 0, 7.2);
  nestGrad.addColorStop(0, '#D69958');
  nestGrad.addColorStop(0.65, '#8C4E20');
  nestGrad.addColorStop(1, '#4A250B');
  ctx.fillStyle = nestGrad;
  ctx.strokeStyle = '#261005';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Lubang dalam crow's nest + ujung tiang utama
  ctx.fillStyle = '#4A250B';
  ctx.beginPath();
  ctx.arc(0, 0, 4.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#E3A967';
  ctx.beginPath();
  ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawSternPennant(ctx: CanvasRenderingContext2D, ship: Ship, t: number): void {
  const wave = Math.sin(t * 7.5 + ship.y * 0.05) * 3.2;
  ctx.save();
  ctx.translate(-44, 0);

  ctx.fillStyle = ship.color;
  ctx.strokeStyle = '#1E1B4B';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -3.2);
  ctx.quadraticCurveTo(-8, -3.5 + wave * 0.5, -16, -2.5 + wave);
  ctx.lineTo(-12.5, wave * 0.85);
  ctx.lineTo(-16, 2.5 + wave);
  ctx.quadraticCurveTo(-8, 3.5 + wave * 0.5, 0, 3.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/** Menggambar satu kapal bajak laut top-down HD realistis (menghadap +X pada sistem lokal). */
export function drawRealisticPirateShip(
  ctx: CanvasRenderingContext2D,
  ship: Ship,
  t: number,
): void {
  if (!ship.alive && ship.sinkProgress >= 1) return;

  const cacheKey = `${ship.id}:${ship.color}`;
  let cached = hullCache.get(cacheKey);
  if (!cached) {
    const built = buildHullCanvas(ship);
    if (built) {
      hullCache.set(cacheKey, built);
      cached = built;
    }
  }

  ctx.save();
  ctx.translate(ship.x, ship.y);

  if (ship.sinking) {
    const k = 1 - ship.sinkProgress;
    ctx.globalAlpha = Math.max(0, k);
    ctx.scale(0.55 + k * 0.45, 0.55 + k * 0.45);
    ctx.rotate(ship.angle + ship.sinkProgress * 0.65);
  } else {
    const bob = Math.sin(t * 3.2 + ship.x * 0.02) * 0.025;
    ctx.rotate(ship.angle + bob);
  }

  if (ship.recoil > 0) {
    ctx.translate(-ship.recoil * 5, 0);
  }

  // 1. Riak air haluan (V-wave alami sesuai kecepatan kapal — tanpa oval putih kaku!)
  const speed = Math.hypot(ship.vx, ship.vy);
  const wakeAlpha = Math.min(0.65, 0.22 + (speed / 240) * 0.45);
  ctx.save();
  ctx.strokeStyle = `rgba(224, 242, 254, ${wakeAlpha.toFixed(2)})`;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  const ripple = Math.sin(t * 6 + ship.x * 0.05) * 1.6;
  ctx.beginPath();
  ctx.moveTo(46, 0);
  ctx.quadraticCurveTo(22, -23 - ripple, -24, -27 - ripple);
  ctx.moveTo(46, 0);
  ctx.quadraticCurveTo(22, 23 + ripple, -24, 27 + ripple);
  ctx.stroke();

  // Buih tipis di ujung haluan
  ctx.strokeStyle = `rgba(255, 255, 255, ${(wakeAlpha * 0.9).toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(49, -4);
  ctx.quadraticCurveTo(53, 0, 49, 4);
  ctx.stroke();
  ctx.restore();

  // 2. Bendera buritan berkibar dinamis
  drawSternPennant(ctx, ship, t);

  // 3. Lambung galleon kayu HD dari cache offscreen (tajam 2x supersampled)
  if (cached) {
    const logicalW = CACHE_W / CACHE_SCALE;
    const logicalH = CACHE_H / CACHE_SCALE;
    ctx.drawImage(cached, -logicalW * 0.5, -logicalH * 0.5, logicalW, logicalH);
  }

  // 4. Meriam besi tempa berat di haluan (dengan animasi recoil saat menembak)
  drawBowCannon(ctx, ship.recoil);

  // 5. Layar utama mengembang 3D + tengkorak bajak laut + crow's nest
  drawSailAndRigging(ctx, ship, t);

  // 6. Efek kilatan putih lembut saat terkena tembakan meriam (ringan 60 FPS tanpa ctx.filter)
  if (ship.hitFlash > 0.05) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.65, ship.hitFlash * 0.85);
    hullPath(ctx, -1);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}
