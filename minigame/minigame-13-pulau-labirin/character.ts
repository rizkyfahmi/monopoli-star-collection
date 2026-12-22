import { PIRATE_VARIANTS } from './types';
import type { PirateVariant, PirateVariantId, PlayerState } from './types';

const OUTLINE = '#2B150A';
const SKIN = '#FDD8B8';
const SKIN_SHADE = '#E9B28B';
const BOOT = '#6B3E26';
const BELT = '#5C3118';

export function getVariant(id: PirateVariantId): PirateVariant {
  return PIRATE_VARIANTS.find((v) => v.id === id) ?? PIRATE_VARIANTS[0];
}

/**
 * Menggambar kunci emas kecil berkilau (dipakai di tanah maupun melayang di atas kepala pemain).
 */
export function drawGoldenKey(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale = 1,
  t = 0,
): void {
  const bob = Math.sin(t * 4.5) * 3;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);

  // Kilau lembut di sekitar kunci
  ctx.fillStyle = 'rgba(253, 224, 71, 0.32)';
  ctx.beginPath();
  ctx.arc(0, 0, 16 + Math.sin(t * 6) * 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(Math.sin(t * 2.5) * 0.14);

  // Batang & gigi kunci
  ctx.fillStyle = '#FACC15';
  ctx.strokeStyle = '#713F12';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(-2, -2, 16, 4.5, 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillRect(8, 2, 2.8, 5);
  ctx.strokeRect(8, 2, 2.8, 5);
  ctx.fillRect(12, 2, 2.8, 4);
  ctx.strokeRect(12, 2, 2.8, 4);

  // Kepala cincin kunci
  ctx.beginPath();
  ctx.arc(-6, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FEF9C3';
  ctx.beginPath();
  ctx.arc(-6, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Merender karakter Petualang Bajak Laut (4 varian: Merah, Kuning, Hijau, Biru)
 * dengan sudut depan, belakang, dan samping (flip horizontal untuk kiri),
 * walk cycle 8-frame, idle napas & kedip, animasi ambil kunci, buka peti, mati, dan menang.
 */
export function drawPirateAdventurer(
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
  t: number,
): void {
  const variant = getVariant(player.variant);

  // Tabel siklus langkah 8 frame (ayunan kaki kiri/kanan & bobbing vertikal)
  const WALK_LEG: readonly number[] = [0, 3.2, 5.2, 3.2, 0, -3.2, -5.2, -3.2];
  const WALK_BOB: readonly number[] = [0, -1.8, -3.2, -1.5, 0, -1.8, -3.2, -1.5];

  const isWalking = player.anim === 'walk';
  const frameIdx = player.walkFrame % 8;
  const legSwing = isWalking ? WALK_LEG[frameIdx] : 0;
  const stepBob = isWalking ? WALK_BOB[frameIdx] : 0;
  const breath = Math.sin(t * 3.4) * 1.1;
  const isDead = player.anim === 'dead';
  const isWin = player.anim === 'win';
  const isAction = player.anim === 'open' || player.anim === 'pickup';
  const winHop = isWin ? Math.abs(Math.sin(t * 7.5)) * -10 : 0;

  ctx.save();
  ctx.translate(player.x + player.shakeOffset, player.y);

  // 1. Bayangan dinamis di bawah kaki (menyesuaikan permukaan tanah)
  const shadowScale = isDead ? 1.25 : 1 - Math.abs(winHop) * 0.025;
  ctx.fillStyle =
    player.surface === 'wood' ? 'rgba(30, 14, 4, 0.38)' : 'rgba(65, 38, 12, 0.30)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 15 * shadowScale, 7.5 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Transformasi animasi mati (rebah) atau lompatan menang
  if (isDead) {
    ctx.translate(0, -4);
    ctx.rotate(Math.PI * 0.46);
    ctx.globalAlpha = 0.85;
  } else {
    ctx.translate(0, stepBob + winHop);
  }

  // Flip horizontal untuk arah hadap kiri
  const flipX = player.facing === 'left' ? -1 : 1;
  const isSide = player.facing === 'left' || player.facing === 'right';
  const isBack = player.facing === 'up';

  ctx.save();
  ctx.scale(flipX, 1);

  // 2. Sepatu bot & kaki (walk cycle 8-frame)
  ctx.fillStyle = BOOT;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  if (isSide) {
    ctx.beginPath();
    ctx.ellipse(-2 - legSwing, -3, 5.5, 3.6, 0, 0, Math.PI * 2);
    ctx.ellipse(2 + legSwing, -2.5, 5.5, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.ellipse(-5.5, -2.5 + legSwing * 0.45, 4.4, 3.5, 0, 0, Math.PI * 2);
    ctx.ellipse(5.5, -2.5 - legSwing * 0.45, 4.4, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 3. Mantel bajak laut (badan chibi sesuai warna varian)
  const torsoY = -14 + breath * 0.45;
  ctx.fillStyle = variant.coatColor;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(isSide ? -9 : -11.5, torsoY - 8, isSide ? 18 : 23, 18, 6);
  ctx.fill();
  ctx.stroke();

  // Kerah & kemeja putih (hanya tampak depan / samping)
  if (!isBack) {
    ctx.fillStyle = '#FFFBEB';
    ctx.beginPath();
    ctx.roundRect(isSide ? 1 : -3.5, torsoY - 7, isSide ? 5.5 : 7, 13, 2);
    ctx.fill();
  }

  // Sabuk kulit & gesper emas
  ctx.fillStyle = BELT;
  ctx.fillRect(isSide ? -8.5 : -11, torsoY + 2, isSide ? 17 : 22, 4);
  if (!isBack) {
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.4;
    ctx.fillRect(isSide ? 1.5 : -2.8, torsoY + 1.5, 5.5, 5);
    ctx.strokeRect(isSide ? 1.5 : -2.8, torsoY + 1.5, 5.5, 5);
  }

  // Tali selempang bahu cokelat
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-6, torsoY - 7);
  ctx.lineTo(6, torsoY + 4);
  ctx.stroke();

  // 4. Lengan (mengayun saat berjalan, terangkat saat menang / aksi buka peti)
  const armLift = isWin ? -12 : isAction ? -6 : 0;
  ctx.fillStyle = variant.coatColor;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  if (isSide) {
    ctx.beginPath();
    ctx.ellipse(2 + legSwing * 0.6, torsoY + armLift * 0.4, 4.5, 6.5, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = SKIN;
    ctx.beginPath();
    ctx.arc(4 + legSwing * 0.7, torsoY + 5 + armLift * 0.6, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    for (const side of [-1, 1] as const) {
      const ay = torsoY + (side === -1 ? legSwing : -legSwing) * 0.45 + armLift * 0.6;
      ctx.fillStyle = variant.coatColor;
      ctx.beginPath();
      ctx.ellipse(side * 12.5, ay, 4, 6.5, side * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = SKIN;
      ctx.beginPath();
      ctx.arc(side * 13.5, ay + (isWin ? -5 : 5), 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 5. Kepala chibi + rambut + wajah ekspresif (dengan kedip mata)
  const headY = -31 + breath * 0.6;

  // Rambut panjang untuk varian Hijau (sesuai gambar referensi!)
  if (variant.id === 'green') {
    ctx.fillStyle = variant.hairColor;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, headY + 4, 15, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Lingkaran kepala
  ctx.fillStyle = isBack ? variant.hairColor : SKIN;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, headY, 12.5, 11.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!isBack) {
    // Shading pipi lembut
    ctx.fillStyle = SKIN_SHADE;
    ctx.beginPath();
    ctx.ellipse(-6.5, headY + 3.5, 2.5, 1.4, 0, 0, Math.PI * 2);
    ctx.ellipse(6.5, headY + 3.5, 2.5, 1.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Poni rambut
    ctx.fillStyle = variant.hairColor;
    ctx.beginPath();
    ctx.arc(0, headY - 3, 12, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fill();

    // Mata (berkedip saat player.isBlinking atau X saat mati)
    const eyeOffsetX = isSide ? 4.5 : 0;
    const eyeXs = isSide ? [eyeOffsetX] : [-4.6, 4.6];
    for (const ex of eyeXs) {
      if (isDead) {
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(ex - 2, headY - 1);
        ctx.lineTo(ex + 2, headY + 3);
        ctx.moveTo(ex + 2, headY - 1);
        ctx.lineTo(ex - 2, headY + 3);
        ctx.stroke();
      } else if (player.isBlinking) {
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ex - 2.3, headY + 1);
        ctx.lineTo(ex + 2.3, headY + 1);
        ctx.stroke();
      } else {
        ctx.fillStyle = variant.eyeColor;
        ctx.beginPath();
        ctx.ellipse(ex, headY + 0.8, 2.2, 2.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex + 0.7, headY - 0.3, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Senyum ceria
    if (!isDead) {
      ctx.strokeStyle = '#7C2D12';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(isSide ? 5 : 0, headY + 4.4, 2.5, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
  }

  // 6. Topi tricorn bajak laut dengan lis emas (ikonik di semua 4 varian!)
  const hatY = headY - 8.5;
  ctx.fillStyle = variant.hatColor;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.moveTo(-18, hatY + 3);
  ctx.quadraticCurveTo(-14, hatY - 9, 0, hatY - 10);
  ctx.quadraticCurveTo(14, hatY - 9, 18, hatY + 3);
  ctx.quadraticCurveTo(0, hatY + 8, -18, hatY + 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Lis kuning emas di pinggir topi
  ctx.strokeStyle = variant.trimColor;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-16, hatY + 2);
  ctx.quadraticCurveTo(-12, hatY - 7, 0, hatY - 8.2);
  ctx.quadraticCurveTo(12, hatY - 7, 16, hatY + 2);
  ctx.stroke();

  ctx.restore();

  // 7. Jika membawa kunci, tampilkan kunci emas beranimasi di atas kepala
  if (player.hasKey && !isDead) {
    drawGoldenKey(ctx, 0, -58, 0.82, t);
  }

  ctx.restore();
}
