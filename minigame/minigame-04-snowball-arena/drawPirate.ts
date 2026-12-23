import type { PlayerColorInfo } from '../../src/utils/playerColors';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const INK = '#1e110a';

const SKIN_LIGHT = '#f2c29b';
const SKIN_MID = '#d99b6c';
const SKIN_SHADOW = '#a66b43';

const LEATHER_DARK = '#2a1810';
const LEATHER_MID = '#4a2b1b';
const LEATHER_LIGHT = '#6e432b';

const GOLD_LIGHT = '#fef08a';
const GOLD_MID = '#eab308';
const GOLD_DARK = '#854d0e';

/**
 * Menggambar karakter manusia berkostum bajak laut realistis tampak atas (top-down).
 * Arah hadap = +X, kiri = -Y, kanan = +Y.
 * `r` = skala dasar (~25), `stride` (-1..1) untuk ayunan langkah,
 * `spread` (0..1) untuk pose jatuh, `motion` (0..1) untuk status berjalan.
 */
export function drawPirate(
  ctx: Ctx,
  player: Pick<PlayerColorInfo, 'color' | 'deepColor'>,
  r: number,
  stride: number,
  spread: number,
  motion: number,
  flash = false,
): void {
  const s = r / 25;
  ctx.save();
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const coatMain = flash ? '#ffffff' : player.color;
  const coatDeep = flash ? '#e2e8f0' : player.deepColor;

  // 1. Sepatu bot kulit & kaki (bergerak sesuai stride)
  for (const side of [-1, 1] as const) {
    const step = stride * side * motion;
    const footX = step * 13 - spread * 12;
    const footY = side * (9.5 + spread * 7);
    const bootAngle = step * 0.18 + side * spread * 0.35;

    ctx.save();
    ctx.translate(footX, footY);
    ctx.rotate(bootAngle);

    // Kaki celana gelap
    ctx.fillStyle = '#1f242d';
    ctx.beginPath();
    ctx.ellipse(-4, 0, 7, 4.5, 0, 0, TAU);
    ctx.fill();

    // Sepatu bot kulit bajak laut
    const bootGrad = ctx.createLinearGradient(-4, -5, 10, 5);
    bootGrad.addColorStop(0, LEATHER_DARK);
    bootGrad.addColorStop(0.55, LEATHER_MID);
    bootGrad.addColorStop(1, LEATHER_DARK);
    ctx.fillStyle = bootGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(3, 0, 9.5, 5, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Manset lipatan bot & gesper kuningan
    ctx.fillStyle = LEATHER_LIGHT;
    ctx.beginPath();
    ctx.ellipse(-1.5, 0, 3.6, 5.2, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = GOLD_MID;
    ctx.fillRect(-1, -1.6, 2.2, 3.2);
    ctx.restore();
  }

  // 2. Pedang cutlass di pinggang kiri (sarung pedang + gagang kuningan)
  ctx.save();
  ctx.translate(-3, -15);
  ctx.rotate(-0.32);
  const scabbardGrad = ctx.createLinearGradient(-16, 0, 6, 0);
  scabbardGrad.addColorStop(0, '#1e293b');
  scabbardGrad.addColorStop(0.6, '#334155');
  scabbardGrad.addColorStop(1, GOLD_MID);
  ctx.fillStyle = scabbardGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(-18, -2.2, 22, 4.4, 2);
  ctx.fill();
  ctx.stroke();
  // Pelindung tangan (basket hilt) emas
  ctx.fillStyle = GOLD_MID;
  ctx.beginPath();
  ctx.ellipse(5, 0, 3.5, 4.2, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 3. Lengan & Tangan (lengan mantel + manset + telapak tangan kulit)
  for (const side of [-1, 1] as const) {
    const swing = -stride * side * motion;
    const shoulderX = -1;
    const shoulderY = side * 14.5;
    const handX =
      side === 1
        ? 13 + swing * 4 - spread * 8 // Tangan kanan siap melempar bola besi
        : 8 + swing * 7 - spread * 8;
    const handY = side * (22 + spread * 4);
    const elbowX = (shoulderX + handX) * 0.45 - 2;
    const elbowY = (shoulderY + handY) * 0.52 + side * 2;

    // Lengan mantel
    ctx.strokeStyle = INK;
    ctx.lineWidth = 11.5;
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.quadraticCurveTo(elbowX, elbowY, handX - 3, handY - side * 1.5);
    ctx.stroke();

    ctx.strokeStyle = coatMain;
    ctx.lineWidth = 8.5;
    ctx.stroke();

    // Manset lipatan lengan + garis emas
    const cuffAngle = Math.atan2(handY - elbowY, handX - elbowX);
    ctx.save();
    ctx.translate(handX - Math.cos(cuffAngle) * 3.5, handY - Math.sin(cuffAngle) * 3.5);
    ctx.rotate(cuffAngle);
    ctx.fillStyle = coatDeep;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-4, -5.2, 6, 10.4, 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = GOLD_MID;
    ctx.fillRect(-1.2, -4.8, 1.5, 9.6);
    ctx.restore();

    // Tangan manusia realistis (gradasi kulit + jemari)
    const handGrad = ctx.createRadialGradient(handX + 1.5, handY - 1, 1, handX, handY, 5.5);
    handGrad.addColorStop(0, flash ? '#ffffff' : SKIN_LIGHT);
    handGrad.addColorStop(0.7, flash ? '#e2e8f0' : SKIN_MID);
    handGrad.addColorStop(1, flash ? '#cbd5e1' : SKIN_SHADOW);
    ctx.fillStyle = handGrad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(handX, handY, 5.2, 4.3, cuffAngle, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  // 4. Badan: Mantel Kapten Bajak Laut + Kemeja Putih + Sabuk Kulit
  // Ekor mantel belakang
  const coatGrad = ctx.createLinearGradient(-16, -18, 14, 18);
  coatGrad.addColorStop(0, coatDeep);
  coatGrad.addColorStop(0.45, coatMain);
  coatGrad.addColorStop(1, coatDeep);

  ctx.fillStyle = coatGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-16, -11);
  ctx.bezierCurveTo(-18, -19, 4, -20, 11, -13);
  ctx.quadraticCurveTo(15, 0, 11, 13);
  ctx.bezierCurveTo(4, 20, -18, 19, -16, 11);
  ctx.quadraticCurveTo(-19, 0, -16, -11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Kerah & dada kemeja linen putih
  ctx.fillStyle = flash ? '#ffffff' : '#f8fafc';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(4, -7);
  ctx.lineTo(13, 0);
  ctx.lineTo(4, 7);
  ctx.quadraticCurveTo(1, 0, 4, -7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Lis emas kerah mantel & kancing kuningan
  ctx.strokeStyle = GOLD_MID;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(1, -11);
  ctx.lineTo(11, -4);
  ctx.moveTo(1, 11);
  ctx.lineTo(11, 4);
  ctx.stroke();

  for (const by of [-7, 7]) {
    ctx.fillStyle = GOLD_LIGHT;
    ctx.beginPath();
    ctx.arc(4.5, by, 1.5, 0, TAU);
    ctx.fill();
  }

  // Sabuk kulit lebar & gesper emas
  ctx.fillStyle = LEATHER_DARK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-12, -14, 5.5, 28, 2);
  ctx.fill();
  ctx.stroke();

  // 5. Kepala, Rambut, Janggut, dan Topi Tricorn Bajak Laut
  // Rambut/janggut gelap di bagian belakang & rahang
  ctx.fillStyle = flash ? '#e2e8f0' : '#29170e';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(-2, 0, 11.5, 11.5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Wajah & hidung tampak atas
  const faceGrad = ctx.createRadialGradient(5, -2, 1.5, 3, 0, 11);
  faceGrad.addColorStop(0, flash ? '#ffffff' : SKIN_LIGHT);
  faceGrad.addColorStop(0.7, flash ? '#e2e8f0' : SKIN_MID);
  faceGrad.addColorStop(1, flash ? '#cbd5e1' : SKIN_SHADOW);
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.ellipse(3.5, 0, 9.5, 9, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Janggut & kumis bajak laut di dagu (+X)
  ctx.fillStyle = flash ? '#cbd5e1' : '#331d12';
  ctx.beginPath();
  ctx.moveTo(8, -6.5);
  ctx.quadraticCurveTo(14.5, 0, 8, 6.5);
  ctx.quadraticCurveTo(11, 0, 8, -6.5);
  ctx.fill();

  // Hidung realistis kecil
  ctx.fillStyle = flash ? '#ffffff' : SKIN_MID;
  ctx.beginPath();
  ctx.ellipse(12.2, 0, 2.2, 1.7, 0, 0, TAU);
  ctx.fill();

  // Bandana / ikat kepala warna pemain di bawah topi
  ctx.fillStyle = coatMain;
  ctx.beginPath();
  ctx.ellipse(0, 0, 10.5, 10.5, 0, 0, TAU);
  ctx.fill();

  // Topi Tricorn Bajak Laut (kulit gelap berlipat 3 sudut + lis emas + bulu)
  const hatGrad = ctx.createRadialGradient(-2, -3, 2, -1, 0, 18);
  hatGrad.addColorStop(0, LEATHER_LIGHT);
  hatGrad.addColorStop(0.5, LEATHER_MID);
  hatGrad.addColorStop(1, LEATHER_DARK);

  const hatPath = new Path2D();
  hatPath.moveTo(13, 0); // Ujung depan topi
  hatPath.quadraticCurveTo(6, -15, -13, -15.5); // Sudut belakang kiri
  hatPath.quadraticCurveTo(-11, 0, -13, 15.5); // Sudut belakang kanan
  hatPath.quadraticCurveTo(6, 15, 13, 0);
  hatPath.closePath();

  ctx.fillStyle = hatGrad;
  ctx.fill(hatPath);
  ctx.strokeStyle = GOLD_MID;
  ctx.lineWidth = 2.1;
  ctx.stroke(hatPath);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.4;
  ctx.stroke(hatPath);

  // Kubah mahkota topi di tengah
  const crownGrad = ctx.createRadialGradient(0, -2, 1, -1, 0, 9);
  crownGrad.addColorStop(0, '#5a3623');
  crownGrad.addColorStop(1, LEATHER_DARK);
  ctx.fillStyle = crownGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(-1.5, 0, 8.2, 8.2, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Pita warna tim melingkari mahkota topi + gesper emas
  ctx.strokeStyle = coatMain;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(-1.5, 0, 8.4, -Math.PI * 0.85, Math.PI * 0.85);
  ctx.stroke();

  // Lambang tengkorak / pin emas kecil di depan mahkota topi
  ctx.fillStyle = GOLD_LIGHT;
  ctx.strokeStyle = GOLD_DARK;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(6.5, 0, 2.2, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Bulu hiasan topi (plume) melengkung ke belakang kiri
  const plumeGrad = ctx.createLinearGradient(0, -6, -20, -12);
  plumeGrad.addColorStop(0, '#ffffff');
  plumeGrad.addColorStop(0.55, coatMain);
  plumeGrad.addColorStop(1, coatDeep);
  ctx.fillStyle = plumeGrad;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(1, -6);
  ctx.bezierCurveTo(-5, -15, -15, -16, -21, -9);
  ctx.bezierCurveTo(-15, -8, -7, -6, 1, -6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}
