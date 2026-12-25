import { PIRATE_LANE_CONFIG, PLAYER_META } from './config';
import type { PirateLaneConfig, PlayerMeta } from './config';
import type { PlayerId, UnitEntity, UnitType, ZoneTile } from './types';

const META_BY_ID = new Map(PLAYER_META.map((m) => [m.id, m]));
const iconUrlCache = new Map<string, string>();

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Membangun kanvas background peta Pirate Lane Battle HD (1671×941) secara prosedural (POV dari atas):
 * - Lautan tropis dengan ombak, karang, palem, dan kapal bajak laut di kanan atas.
 * - Bingkai benteng kayu berat bermeriam, tong, dan lentera hangat.
 * - 3 cincin arena persegi (Outer, Middle, Center) selaras 1:1 dengan koordinat zones.ts.
 * - 4 benteng sudut berwarna (P1 Merah, P2 Biru, P3 Hijau, P4 Kuning) + Pulau Harta Karun Tengah.
 */
export function buildPirateLaneMapCanvas(
  config: PirateLaneConfig = PIRATE_LANE_CONFIG,
  zones: readonly ZoneTile[] = [],
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const W = config.worldWidth;
  const H = config.worldHeight;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const rng = makeRng(20261222);
  const { left, top, right, bottom } = config.arenaBounds;
  const aw = right - left;
  const ah = bottom - top;
  const midL = left + aw * config.middleRingInsetRatio;
  const midR = right - aw * config.middleRingInsetRatio;
  const midT = top + ah * config.middleRingInsetRatio;
  const midB = bottom - ah * config.middleRingInsetRatio;
  const ctrL = left + aw * config.centerZoneInsetRatio;
  const ctrR = right - aw * config.centerZoneInsetRatio;
  const ctrT = top + ah * config.centerZoneInsetRatio;
  const ctrB = bottom - ah * config.centerZoneInsetRatio;

  // 1. Lautan tropis biru-toska bergradasi + riak ombak
  const seaGrad = ctx.createRadialGradient(W * 0.5, H * 0.5, 280, W * 0.5, H * 0.5, W * 0.65);
  seaGrad.addColorStop(0, '#0EA5E9');
  seaGrad.addColorStop(0.55, '#0284C7');
  seaGrad.addColorStop(1, '#0C4A6E');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.22)';
  ctx.lineWidth = 2.6;
  for (let i = 0; i < 120; i += 1) {
    const wx = rng() * W;
    const wy = rng() * H;
    const len = 24 + rng() * 52;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo(wx + len * 0.5, wy - 5, wx + len, wy);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Dekorasi laut sekitar arena (karang, palem, kapal galleon kanan atas)
  drawSideIslet(ctx, 145, 290, 76, 56, rng);
  drawSideIslet(ctx, 130, 565, 68, 52, rng);
  drawSideIslet(ctx, 1555, 520, 74, 54, rng);
  drawSideIslet(ctx, 1545, 795, 78, 56, rng);
  drawDockedGalleon(ctx, 1525, 118);

  // 3. Buih ombak putih + bayangan platform benteng di atas laut
  ctx.fillStyle = 'rgba(224, 242, 254, 0.42)';
  ctx.beginPath();
  ctx.roundRect(left - 62, top - 56, aw + 124, ah + 112, 34);
  ctx.fill();

  ctx.fillStyle = 'rgba(2, 24, 48, 0.48)';
  ctx.beginPath();
  ctx.roundRect(left - 44, top - 36, aw + 92, ah + 84, 24);
  ctx.fill();

  // 4. Bingkai dek kayu berat di sekeliling arena
  const wallGrad = ctx.createLinearGradient(left - 46, top - 44, right + 46, bottom + 44);
  wallGrad.addColorStop(0, '#8C4E20');
  wallGrad.addColorStop(0.5, '#6B3815');
  wallGrad.addColorStop(1, '#4A240B');
  ctx.fillStyle = wallGrad;
  ctx.strokeStyle = '#241005';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(left - 46, top - 44, aw + 92, ah + 88, 20);
  ctx.fill();
  ctx.stroke();

  // Tekstur papan kayu bingkai perimeter
  ctx.save();
  ctx.strokeStyle = 'rgba(30, 12, 4, 0.45)';
  ctx.lineWidth = 2;
  for (let x = left - 36; x <= right + 36; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, top - 44);
    ctx.lineTo(x, top);
    ctx.moveTo(x, bottom);
    ctx.lineTo(x, bottom + 44);
    ctx.stroke();
  }
  for (let y = top - 34; y <= bottom + 34; y += 28) {
    ctx.beginPath();
    ctx.moveTo(left - 46, y);
    ctx.lineTo(left, y);
    ctx.moveTo(right, y);
    ctx.lineTo(right + 46, y);
    ctx.stroke();
  }
  ctx.restore();

  // Meriam besi berat di sisi kiri & kanan benteng luar (seperti referensi)
  for (const cy of [top + ah * 0.25, top + ah * 0.5, top + ah * 0.75]) {
    drawWallCannon(ctx, left - 26, cy, Math.PI);
    drawWallCannon(ctx, right + 26, cy, 0);
  }

  // 5. Lantai Outer Perimeter Ring (ubin batu bertekstur hangat)
  drawTiledFloor(ctx, left, top, aw, ah, '#D8C29D', '#C5AC84', '#8B7355', 44, rng);

  // 6. Lantai Middle Ring (ubin pasir-batu terang berbingkai batu)
  ctx.fillStyle = 'rgba(28, 16, 6, 0.25)';
  ctx.fillRect(midL - 4, midT - 4, midR - midL + 8, midB - midT + 8);
  drawTiledFloor(ctx, midL, midT, midR - midL, midB - midT, '#EAD3A6', '#DFC28C', '#A6895B', 40, rng);
  ctx.strokeStyle = '#57534E';
  ctx.lineWidth = 5;
  ctx.strokeRect(midL, midT, midR - midL, midB - midT);

  // 7. Lantai Center Square (pelataran batu abu-abu kuno berbingkai ukir)
  ctx.fillStyle = 'rgba(20, 20, 25, 0.28)';
  ctx.fillRect(ctrL - 4, ctrT - 4, ctrR - ctrL + 8, ctrB - ctrT + 8);
  drawTiledFloor(ctx, ctrL, ctrT, ctrR - ctrL, ctrB - ctrT, '#CBD5E1', '#B6C2CF', '#64748B', 38, rng);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 6;
  ctx.strokeRect(ctrL, ctrT, ctrR - ctrL, ctrB - ctrT);

  // Peti kayu & karung dekoratif kecil di sudut pelataran tengah
  drawMiniCrates(ctx, ctrL + 26, ctrT + 26);
  drawMiniCrates(ctx, ctrR - 30, ctrB - 28);
  drawMiniCrates(ctx, midL + 28, midT + 30);

  // 8. Pulau Batu Karang & Peti Harta Karun Emas di Pusat Arena
  const centerX = (ctrL + ctrR) * 0.5;
  const centerY = (ctrT + ctrB) * 0.5;
  drawCenterTreasureIsland(ctx, centerX, centerY);

  // 9. 4 Benteng Sudut Bajak Laut (POV dari atas, sesuai warna P1-P4)
  for (const meta of PLAYER_META) {
    const fortZone = zones.find((z) => z.fortressOf === meta.id);
    const fx = fortZone
      ? fortZone.cx
      : meta.corner.includes('left')
        ? left + 86
        : right - 86;
    const fy = fortZone
      ? fortZone.cy
      : meta.corner.includes('top')
        ? top + 70
        : bottom - 70;
    drawCornerFortress(ctx, fx, fy, meta);
  }

  // 10. Lentera hangat & tong di sepanjang bingkai luar benteng
  const lanternPts: [number, number][] = [
    [left - 24, top + ah * 0.36],
    [left - 24, top + ah * 0.64],
    [right + 24, top + ah * 0.36],
    [right + 24, top + ah * 0.64],
    [left + aw * 0.3, bottom + 22],
    [left + aw * 0.7, bottom + 22],
  ];
  for (const [lx, ly] of lanternPts) {
    drawWarmLantern(ctx, lx, ly);
  }

  return canvas;
}

function drawTiledFloor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lightHex: string,
  darkHex: string,
  groutHex: string,
  tileSize: number,
  rng: () => number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = lightHex;
  ctx.fillRect(x, y, w, h);

  const cols = Math.ceil(w / tileSize);
  const rows = Math.ceil(h / tileSize);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const tx = x + c * tileSize;
      const ty = y + r * tileSize;
      const tone = rng();
      ctx.fillStyle = tone > 0.52 ? lightHex : darkHex;
      ctx.globalAlpha = 0.65 + tone * 0.35;
      ctx.fillRect(tx + 1, ty + 1, tileSize - 2, tileSize - 2);
    }
  }

  ctx.globalAlpha = 0.32;
  ctx.strokeStyle = groutHex;
  ctx.lineWidth = 1.4;
  for (let gx = x; gx <= x + w; gx += tileSize) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + h);
    ctx.stroke();
  }
  for (let gy = y; gy <= y + h; gy += tileSize) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + w, gy);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCornerFortress(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  meta: PlayerMeta,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Pelataran cincin warna tim di dasar benteng
  ctx.fillStyle = meta.tintRgba;
  ctx.strokeStyle = meta.color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Bayangan benteng
  ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
  ctx.beginPath();
  ctx.arc(4, 7, 46, 0, Math.PI * 2);
  ctx.fill();

  // Dinding batu & kayu benteng berbentuk segi-8 (POV atas)
  const grad = ctx.createRadialGradient(-10, -10, 6, 0, 0, 44);
  grad.addColorStop(0, '#B87338');
  grad.addColorStop(0.65, '#7C3F18');
  grad.addColorStop(1, '#451A03');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#1E0D04';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
    const px = Math.cos(a) * 42;
    const py = Math.sin(a) * 42;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bagian dalam halaman benteng
  ctx.fillStyle = '#57534E';
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 4 Menara sudut parapet + panji warna pemain
  for (let i = 0; i < 4; i += 1) {
    const a = (Math.PI * 2 * i) / 4 + Math.PI / 4;
    const tx = Math.cos(a) * 32;
    const ty = Math.sin(a) * 32;
    ctx.fillStyle = '#D69958';
    ctx.strokeStyle = '#291002';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(tx - 9, ty - 9, 18, 18, 4);
    ctx.fill();
    ctx.stroke();
  }

  // Emblem warna tim di tengah menara benteng
  ctx.fillStyle = meta.color;
  ctx.strokeStyle = '#FEF08A';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Simbol tengkorak putih kecil
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(0, -1, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(-2, -1.5, 1.3, 0, Math.PI * 2);
  ctx.arc(2, -1.5, 1.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCenterTreasureIsland(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Bayangan gundukan batu
  ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
  ctx.beginPath();
  ctx.ellipse(4, 9, 76, 62, 0, 0, Math.PI * 2);
  ctx.fill();

  // Batu karang melingkar
  const rocks = [
    [-44, -18, 22], [44, -16, 20], [-42, 24, 21], [40, 26, 22],
    [0, -34, 24], [0, 34, 24], [-22, 0, 26], [22, 0, 26],
  ];
  for (const [rx, ry, rr] of rocks) {
    const rGrad = ctx.createLinearGradient(rx - rr, ry - rr, rx + rr, ry + rr);
    rGrad.addColorStop(0, '#94A3B8');
    rGrad.addColorStop(0.6, '#64748B');
    rGrad.addColorStop(1, '#334155');
    ctx.fillStyle = rGrad;
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(rx, ry, rr, rr * 0.78, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Semak lumut hijau di sela batu
  ctx.fillStyle = '#16A34A';
  for (const [gx, gy] of [[-28, -22], [28, -20], [-26, 22], [26, 20]]) {
    ctx.beginPath();
    ctx.arc(gx, gy, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // Kilau emas di sekitar peti harta karun
  const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 42);
  glow.addColorStop(0, 'rgba(250, 204, 21, 0.65)');
  glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.fill();

  // Peti Harta Karun Emas di puncak pulau batu (POV atas)
  ctx.fillStyle = '#92400E';
  ctx.strokeStyle = '#2C1002';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-24, -16, 48, 32, 6);
  ctx.fill();
  ctx.stroke();

  // Lis emas & koin emas berkilau
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(-24, -4, 48, 8);
  ctx.fillRect(-6, -16, 12, 32);
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(-6, -16, 12, 32);

  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawWallCannon(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  ctx.fillStyle = '#4A240B';
  ctx.strokeStyle = '#1C0B03';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-12, -10, 24, 20, 4);
  ctx.fill();
  ctx.stroke();

  const bGrad = ctx.createLinearGradient(0, -7, 0, 7);
  bGrad.addColorStop(0, '#94A3B8');
  bGrad.addColorStop(0.5, '#334155');
  bGrad.addColorStop(1, '#0F172A');
  ctx.fillStyle = bGrad;
  ctx.beginPath();
  ctx.roundRect(-4, -7, 32, 14, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(6, -6.5, 4, 13);

  ctx.restore();
}

function drawMiniCrates(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.fillRect(-10, -8, 24, 22);
  ctx.fillStyle = '#92400E';
  ctx.strokeStyle = '#3B1806';
  ctx.lineWidth = 2;
  ctx.fillRect(-12, -12, 20, 20);
  ctx.strokeRect(-12, -12, 20, 20);
  ctx.beginPath();
  ctx.moveTo(-12, -12);
  ctx.lineTo(8, 8);
  ctx.stroke();
  ctx.restore();
}

function drawWarmLantern(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
  g.addColorStop(0, 'rgba(254, 240, 138, 0.8)');
  g.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FEF08A';
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSideIslet(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rng: () => number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(224, 242, 254, 0.55)';
  ctx.beginPath();
  ctx.ellipse(0, 0, rx + 12, ry + 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#64748B';
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Pohon palem top-down
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI * 2 * i) / 6 + rng() * 0.2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? '#16A34A' : '#22C55E';
    ctx.strokeStyle = '#14532D';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(22, -12, 46, 0);
    ctx.quadraticCurveTo(22, 12, 0, 0);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawDockedGalleon(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.55);

  ctx.fillStyle = 'rgba(2, 24, 48, 0.42)';
  ctx.beginPath();
  ctx.ellipse(6, 10, 118, 48, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#6B3818';
  ctx.strokeStyle = '#241005';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 112, 44, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#B87338';
  ctx.beginPath();
  ctx.ellipse(0, 0, 96, 32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Merender satu pasukan bajak laut top-down HD realistis (POV dari atas):
 * - Infantry: aura persegi + bandana warna tim + pedang lengkung (cutlass) + perisai kayu-besi.
 * - Cavalry: aura segitiga + topi tricorn berlapis emas + mantel berkibar + tombak panjang (lance).
 * - Archer: aura lingkaran + topi lebar bundar + tabung anak panah + busur silang (crossbow).
 */
export function drawProceduralUnit(
  ctx: CanvasRenderingContext2D,
  unit: Pick<UnitEntity, 'owner' | 'type' | 'strength' | 'x' | 'y' | 'vx' | 'vy' | 'id' | 'hitFlash'>,
  t: number,
  scale = 1,
): void {
  const meta = META_BY_ID.get(unit.owner);
  if (!meta) return;

  const speed = Math.hypot(unit.vx, unit.vy);
  const moving = speed > 6;
  const facing = moving ? Math.atan2(unit.vy, unit.vx) : Math.PI * 0.5;
  const stride = moving ? Math.sin(t * 11 + unit.id * 1.7) : 0;
  const bob = moving ? Math.abs(stride) * 2.5 : 0;

  ctx.save();
  ctx.translate(unit.x, unit.y);
  ctx.scale(scale, scale);

  // 1. Bayangan kontak lembut di lantai arena
  ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
  ctx.beginPath();
  ctx.ellipse(0, 6, 20, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Bingkai bentuk RPS (Kotak = Infanteri, Segitiga = Kavaleri, Lingkaran = Pemanah)
  ctx.save();
  ctx.strokeStyle = meta.color;
  ctx.fillStyle = meta.tintRgba;
  ctx.lineWidth = 3.2;
  if (unit.type === 'infantry') {
    ctx.beginPath();
    ctx.roundRect(-18, -18, 36, 36, 6);
    ctx.fill();
    ctx.stroke();
  } else if (unit.type === 'cavalry') {
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.lineTo(20, 16);
    ctx.lineTo(-20, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 3. Karakter bajak laut top-down berotasi menghadap arah gerak
  ctx.save();
  ctx.translate(0, -bob);
  ctx.rotate(facing - Math.PI * 0.5); // Lokal +Y = depan

  // Sepatu bot kiri-kanan mengayun saat berjalan
  ctx.fillStyle = '#3B1D0A';
  ctx.beginPath();
  ctx.ellipse(-6, 4 + stride * 4, 4.2, 5.5, 0, 0, Math.PI * 2);
  ctx.ellipse(6, 4 - stride * 4, 4.2, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (unit.type === 'infantry') {
    drawInfantryTopDown(ctx, meta, stride);
  } else if (unit.type === 'cavalry') {
    drawCavalryTopDown(ctx, meta, stride);
  } else {
    drawArcherTopDown(ctx, meta, stride);
  }

  // Efek kilatan saat bentrok
  if (unit.hitFlash > 0.05) {
    ctx.globalAlpha = Math.min(0.65, unit.hitFlash * 2.2);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // 4. Lencana kekuatan (strength) jika > 1
  if (unit.strength > 1) {
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(16, -15, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FEF08A';
    ctx.font = '800 11px "Fredoka", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(unit.strength), 16, -14.5);
  }

  ctx.restore();
}

function drawInfantryTopDown(ctx: CanvasRenderingContext2D, meta: PlayerMeta, stride: number): void {
  // Bahu kekar & rompi warna tim
  ctx.fillStyle = meta.color;
  ctx.strokeStyle = '#1E1B4B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 14, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Lengan kanan + Pedang lengkung bajak laut (Cutlass)
  ctx.save();
  ctx.translate(-12, 4 + stride * 2);
  ctx.rotate(-0.35 + stride * 0.12);
  ctx.fillStyle = '#E8B892';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Bilah pedang baja mengilap
  ctx.fillStyle = '#E2E8F0';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-1, 3);
  ctx.quadraticCurveTo(-5, 14, 2, 22);
  ctx.quadraticCurveTo(5, 13, 3, 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Gagang emas
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(-3.5, 1, 7, 3);
  ctx.restore();

  // Lengan kiri + Perisai kayu-besi berpaku
  ctx.save();
  ctx.translate(13, 5 - stride * 2);
  ctx.rotate(0.28);
  ctx.fillStyle = '#78350F';
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-5, -9, 10, 18, 3);
  ctx.fill();
  ctx.stroke();
  // Strip warna tim & paku baja di perisai
  ctx.fillStyle = meta.color;
  ctx.fillRect(-3, -7, 6, 14);
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.arc(0, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Kepala & Bandana bajak laut warna tim
  ctx.fillStyle = '#E8B892';
  ctx.strokeStyle = '#1E1B4B';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 1, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Bandana + ekor ikatan di belakang (-Y)
  ctx.fillStyle = meta.color;
  ctx.beginPath();
  ctx.arc(0, -1, 8.2, Math.PI * 0.95, Math.PI * 2.05);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(-4, -14);
  ctx.lineTo(3, -12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawCavalryTopDown(ctx: CanvasRenderingContext2D, meta: PlayerMeta, stride: number): void {
  // Mantel bahu berkibar warna tim
  ctx.fillStyle = meta.deepColor;
  ctx.strokeStyle = '#1E1B4B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-13, -2);
  ctx.quadraticCurveTo(0, -16 - stride * 2, 13, -2);
  ctx.lineTo(10, 6);
  ctx.lineTo(-10, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tombak panjang (Lance) diarahkan ke depan (+Y)
  ctx.save();
  ctx.translate(4, 2 + stride * 2);
  ctx.rotate(-0.12);
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-6, -14);
  ctx.lineTo(2, 22);
  ctx.stroke();
  // Mata tombak berwarna tim + kilau baja
  ctx.fillStyle = meta.color;
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(2, 27);
  ctx.lineTo(-3, 18);
  ctx.lineTo(6, 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Topi Tricorn Bajak Laut berlapis lis emas (POV dari atas)
  ctx.fillStyle = meta.color;
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.lineTo(-12, -7);
  ctx.quadraticCurveTo(0, -11, 12, -7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = meta.deepColor;
  ctx.beginPath();
  ctx.arc(0, -1, 5.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawArcherTopDown(ctx: CanvasRenderingContext2D, meta: PlayerMeta, stride: number): void {
  // Tabung anak panah (Quiver) di punggung kiri belakang
  ctx.save();
  ctx.translate(-9, -7);
  ctx.rotate(-0.4);
  ctx.fillStyle = '#78350F';
  ctx.strokeStyle = '#1E1B4B';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.roundRect(-3.5, -6, 7, 12, 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(-2.5, -8, 2, 3);
  ctx.fillRect(0.5, -8, 2, 3);
  ctx.restore();

  // Bahu & tunik warna tim
  ctx.fillStyle = meta.color;
  ctx.strokeStyle = '#1E1B4B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 12.5, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Busur silang (Crossbow) di depan (+Y)
  ctx.save();
  ctx.translate(0, 9 + stride * 1.2);
  // Sayap busur kayu melengkung
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-14, 2);
  ctx.quadraticCurveTo(0, 10, 14, 2);
  ctx.stroke();
  // Tali busur
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-13, 2);
  ctx.lineTo(0, -2);
  ctx.lineTo(13, 2);
  ctx.stroke();
  // Batang & anak panah baja
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -3);
  ctx.lineTo(0, 13);
  ctx.stroke();
  ctx.fillStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.moveTo(0, 16);
  ctx.lineTo(-3, 10);
  ctx.lineTo(3, 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Topi bundar lebar warna tim (POV dari atas)
  ctx.fillStyle = meta.color;
  ctx.strokeStyle = '#1E1B4B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -1, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = meta.deepColor;
  ctx.beginPath();
  ctx.arc(0, -1, 5.2, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Menghasilkan data URL ikon unit HD prosedural (di-cache) untuk HUD & RadialPad
 * agar 100% seragam dengan karakter di medan perang tanpa sprite sheet eksternal.
 */
export function getProceduralUnitIconUrl(playerId: PlayerId, unitType: UnitType): string {
  const metaColor = META_BY_ID.get(playerId)?.color ?? '';
  const key = `${playerId}:${metaColor}:${unitType}`;
  const cached = iconUrlCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';

  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  drawProceduralUnit(
    ctx,
    {
      id: 1,
      owner: playerId,
      type: unitType,
      strength: 1,
      x: size * 0.5,
      y: size * 0.46,
      vx: 0,
      vy: 0,
      hitFlash: 0,
    },
    0,
    1.75,
  );

  const url = canvas.toDataURL('image/png');
  iconUrlCache.set(key, url);
  return url;
}
