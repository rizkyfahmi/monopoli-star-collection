import type { PlayerDef } from './types';
import { mulberry32 } from './scene';
import { makeCanvas } from './env';

/** Setengah lebar sprite benteng (sudah termasuk bayangan), satuan dunia. */
export const SPRITE_HALF = 124;

type Ctx = CanvasRenderingContext2D;

const roundRect = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const shade = (hex: string, amount: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * amount)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * amount)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * amount)));
  return `rgb(${r},${g},${b})`;
};

const WALL_OUT = 74;
const WALL_IN = 48;
const TOWER_R = 27;
const TOWER_C = 68;

const stoneBlocks = (ctx: Ctx, rng: () => number, x0: number, y0: number, x1: number, y1: number): void => {
  const bw = 17;
  const bh = 10;
  let rowIndex = 0;
  for (let y = y0; y < y1; y += bh) {
    const offset = rowIndex % 2 === 0 ? 0 : bw / 2;
    for (let x = x0 - bw + offset; x < x1; x += bw) {
      const l = 52 + rng() * 14;
      const hue = 32 + rng() * 14;
      ctx.fillStyle = `hsl(${hue},${6 + rng() * 8}%,${l}%)`;
      ctx.fillRect(x + 0.7, y + 0.7, bw - 1.4, bh - 1.4);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x + 0.7, y + 0.7, bw - 1.4, 1.2);
      ctx.fillRect(x + 0.7, y + 0.7, 1.2, bh - 1.4);
      ctx.fillStyle = 'rgba(30,26,20,0.28)';
      ctx.fillRect(x + 0.7, y + bh - 1.9, bw - 1.4, 1.2);
      ctx.fillRect(x + bw - 1.9, y + 0.7, 1.2, bh - 1.4);
      if (rng() < 0.12) {
        ctx.fillStyle = 'rgba(70,102,44,0.5)';
        ctx.beginPath();
        ctx.ellipse(x + rng() * bw, y + bh - 2, 3 + rng() * 3, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    rowIndex += 1;
  }
};

const merlon = (ctx: Ctx, cx: number, cy: number, w: number, h: number, rng: () => number): void => {
  ctx.fillStyle = 'rgba(14,12,8,0.34)';
  ctx.fillRect(cx - w / 2 + 3, cy - h / 2 + 4, w, h);
  const l = 62 + rng() * 8;
  const g = ctx.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
  g.addColorStop(0, `hsl(38,8%,${l + 10}%)`);
  g.addColorStop(1, `hsl(36,8%,${l - 12}%)`);
  ctx.fillStyle = g;
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  ctx.strokeStyle = 'rgba(30,26,20,0.5)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(cx - w / 2, cy - h / 2, w, 1.4);
};

const crack = (ctx: Ctx, rng: () => number, x: number, y: number, len: number): void => {
  ctx.strokeStyle = 'rgba(28,22,16,0.85)';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  let cx = x;
  let cy = y;
  let a = rng() * Math.PI * 2;
  for (let i = 0; i < 6; i += 1) {
    a += (rng() - 0.5) * 1.5;
    cx += Math.cos(a) * (len / 6);
    cy += Math.sin(a) * (len / 6);
    ctx.lineTo(cx, cy);
    if (rng() < 0.3) {
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a + 1) * 6, cy + Math.sin(a + 1) * 6);
      ctx.moveTo(cx, cy);
    }
  }
  ctx.stroke();
};

const scorch = (ctx: Ctx, x: number, y: number, r: number): void => {
  const g = ctx.createRadialGradient(x, y, 1, x, y, r);
  g.addColorStop(0, 'rgba(18,12,8,0.78)');
  g.addColorStop(1, 'rgba(18,12,8,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
};

const drawTower = (ctx: Ctx, cx: number, cy: number, color: string, deep: string, outline: string, roofOn: boolean, rng: () => number): void => {
  ctx.save();
  ctx.translate(cx, cy);
  // bayangan menara jatuh ke bawah-kanan
  ctx.fillStyle = 'rgba(10,8,6,0.3)';
  ctx.beginPath();
  ctx.arc(5, 6, TOWER_R + 1, 0, Math.PI * 2);
  ctx.fill();
  // badan batu
  const g = ctx.createRadialGradient(-8, -9, 3, 0, 0, TOWER_R + 2);
  g.addColorStop(0, '#cbc6ba');
  g.addColorStop(0.7, '#9b9689');
  g.addColorStop(1, '#6d695f');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, TOWER_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(28,24,18,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // cincin batu
  ctx.strokeStyle = 'rgba(40,36,28,0.4)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 17, Math.sin(a) * 17);
    ctx.lineTo(Math.cos(a) * TOWER_R, Math.sin(a) * TOWER_R);
    ctx.stroke();
  }
  if (roofOn) {
    // atap kerucut dilihat dari atas, berwarna pemain
    const slices = 8;
    for (let i = 0; i < slices; i += 1) {
      const a0 = (i / slices) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((i + 1) / slices) * Math.PI * 2 - Math.PI / 2;
      const mid = (a0 + a1) / 2;
      const lit = Math.cos(mid - (-Math.PI * 0.75)) * 0.5 + 0.5;
      ctx.fillStyle = i % 2 === 0 ? shade(color, 0.7 + lit * 0.45) : shade(deep, 0.75 + lit * 0.5);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, TOWER_R - 3, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(20,10,6,0.5)';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < slices; i += 1) {
      const a = (i / slices) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (TOWER_R - 3), Math.sin(a) * (TOWER_R - 3));
      ctx.stroke();
    }
    ctx.strokeStyle = shade(deep, 0.6);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, TOWER_R - 3, 0, Math.PI * 2);
    ctx.stroke();
    const hl = ctx.createRadialGradient(-6, -7, 0, -6, -7, 15);
    hl.addColorStop(0, 'rgba(255,255,255,0.4)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.beginPath();
    ctx.arc(0, 0, TOWER_R - 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = outline;
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,10,6,0.7)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  } else {
    // atap runtuh: lubang hangus dengan balok patah
    ctx.fillStyle = '#26211c';
    ctx.beginPath();
    ctx.arc(0, 0, TOWER_R - 6, 0, Math.PI * 2);
    ctx.fill();
    scorch(ctx, 0, 0, TOWER_R - 3);
    ctx.fillStyle = '#6b4a28';
    for (let i = 0; i < 5; i += 1) {
      ctx.save();
      ctx.rotate(rng() * Math.PI);
      ctx.translate((rng() - 0.5) * 10, (rng() - 0.5) * 10);
      ctx.fillRect(-9, -1.6, 18, 3.2);
      ctx.restore();
    }
    ctx.fillStyle = shade(color, 0.8);
    ctx.beginPath();
    ctx.moveTo(-8, -3);
    ctx.lineTo(1, -12);
    ctx.lineTo(7, -4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
};

const drawBanner = (ctx: Ctx, color: string, deep: string, outline: string, torn: boolean, rng: () => number): void => {
  ctx.save();
  ctx.translate(0, -WALL_OUT + 3);
  // bayangan kain
  ctx.fillStyle = 'rgba(12,8,6,0.3)';
  ctx.beginPath();
  ctx.moveTo(-17, 4);
  ctx.lineTo(19, 4);
  ctx.lineTo(19, 33);
  ctx.lineTo(0, 26);
  ctx.lineTo(-17, 33);
  ctx.closePath();
  ctx.fill();
  // kain
  const g = ctx.createLinearGradient(-18, 0, 18, 0);
  g.addColorStop(0, shade(color, 1.1));
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(deep, 1));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.lineTo(18, 0);
  if (torn) {
    ctx.lineTo(18, 24);
    ctx.lineTo(12, 30);
    ctx.lineTo(8, 22);
    ctx.lineTo(2, 31);
    ctx.lineTo(-4, 20);
    ctx.lineTo(-10, 28);
    ctx.lineTo(-18, 25);
  } else {
    ctx.lineTo(18, 28);
    ctx.lineTo(0, 21);
    ctx.lineTo(-18, 28);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = shade(deep, 0.55);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // strip dan lambang
  ctx.fillStyle = outline;
  ctx.fillRect(-18, 3, 36, 2.6);
  ctx.beginPath();
  ctx.arc(0, 13, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shade(deep, 0.9);
  ctx.beginPath();
  ctx.arc(0, 13, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(-14 + i * 14 + rng() * 2, 6);
    ctx.lineTo(-13 + i * 14, 24);
    ctx.stroke();
  }
  ctx.restore();
};

const drawLiving = (ctx: Ctx, index: number, hp: number, def: PlayerDef): void => {
  const rng = mulberry32(7000 + index * 131 + hp * 17);
  const damage = 3 - hp; // 0,1,2

  // Bayangan jatuh.
  ctx.save();
  ctx.fillStyle = 'rgba(8,14,8,0.34)';
  roundRect(ctx, -WALL_OUT + 12, -WALL_OUT + 15, WALL_OUT * 2, WALL_OUT * 2, 8);
  ctx.fill();
  ctx.restore();

  // Fondasi.
  const fg = ctx.createLinearGradient(-WALL_OUT, -WALL_OUT, WALL_OUT, WALL_OUT);
  fg.addColorStop(0, '#8f8a7e');
  fg.addColorStop(1, '#5a564d');
  ctx.fillStyle = fg;
  roundRect(ctx, -WALL_OUT - 4, -WALL_OUT - 4, WALL_OUT * 2 + 8, WALL_OUT * 2 + 8, 8);
  ctx.fill();

  // Dinding: cincin antara kotak luar dan halaman dalam.
  ctx.save();
  ctx.beginPath();
  ctx.rect(-WALL_OUT, -WALL_OUT, WALL_OUT * 2, WALL_OUT * 2);
  ctx.rect(-WALL_IN, -WALL_IN, WALL_IN * 2, WALL_IN * 2);
  ctx.clip('evenodd');
  ctx.fillStyle = '#9a958a';
  ctx.fillRect(-WALL_OUT, -WALL_OUT, WALL_OUT * 2, WALL_OUT * 2);
  stoneBlocks(ctx, rng, -WALL_OUT, -WALL_OUT, WALL_OUT, WALL_OUT);
  ctx.restore();

  // Halaman dalam: papan kayu.
  ctx.save();
  ctx.beginPath();
  ctx.rect(-WALL_IN, -WALL_IN, WALL_IN * 2, WALL_IN * 2);
  ctx.clip();
  const wood = ctx.createLinearGradient(-WALL_IN, -WALL_IN, WALL_IN, WALL_IN);
  wood.addColorStop(0, '#8a6a42');
  wood.addColorStop(1, '#68492a');
  ctx.fillStyle = wood;
  ctx.fillRect(-WALL_IN, -WALL_IN, WALL_IN * 2, WALL_IN * 2);
  for (let x = -WALL_IN; x < WALL_IN; x += 12) {
    ctx.fillStyle = `rgba(${40 + rng() * 40},${22 + rng() * 20},8,0.22)`;
    ctx.fillRect(x + 1, -WALL_IN, 10, WALL_IN * 2);
    ctx.fillStyle = 'rgba(20,10,4,0.55)';
    ctx.fillRect(x, -WALL_IN, 1.2, WALL_IN * 2);
    ctx.fillStyle = 'rgba(255,230,180,0.12)';
    ctx.fillRect(x + 1.2, -WALL_IN, 1, WALL_IN * 2);
    for (let y = -WALL_IN + 6; y < WALL_IN; y += 24) {
      ctx.fillStyle = '#2d2014';
      ctx.fillRect(x + 3, y + ((x / 12) % 2) * 9, 1.6, 1.6);
      ctx.fillRect(x + 8, y + ((x / 12) % 2) * 9, 1.6, 1.6);
    }
  }
  // bayangan dinding atas & kiri jatuh ke lantai
  const ts = ctx.createLinearGradient(0, -WALL_IN, 0, -WALL_IN + 15);
  ts.addColorStop(0, 'rgba(10,6,2,0.55)');
  ts.addColorStop(1, 'rgba(10,6,2,0)');
  ctx.fillStyle = ts;
  ctx.fillRect(-WALL_IN, -WALL_IN, WALL_IN * 2, 15);
  const ls = ctx.createLinearGradient(-WALL_IN, 0, -WALL_IN + 15, 0);
  ls.addColorStop(0, 'rgba(10,6,2,0.5)');
  ls.addColorStop(1, 'rgba(10,6,2,0)');
  ctx.fillStyle = ls;
  ctx.fillRect(-WALL_IN, -WALL_IN, 15, WALL_IN * 2);
  ctx.restore();

  // Lingkaran putar meriam.
  ctx.save();
  ctx.fillStyle = 'rgba(10,6,2,0.35)';
  ctx.beginPath();
  ctx.arc(3, 4, 43, 0, Math.PI * 2);
  ctx.fill();
  const plate = ctx.createRadialGradient(-10, -12, 4, 0, 0, 42);
  plate.addColorStop(0, '#7a5c3a');
  plate.addColorStop(1, '#4e3822');
  ctx.fillStyle = plate;
  ctx.beginPath();
  ctx.arc(0, 0, 41, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2f3237';
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.strokeStyle = def.color;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
    ctx.lineTo(Math.cos(a) * 34, Math.sin(a) * 34);
    ctx.stroke();
  }
  ctx.fillStyle = '#7d828a';
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 39, Math.sin(a) * 39, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Merlon di sepanjang tepi luar.
  const missing = new Set<string>();
  if (damage >= 1) ['t2', 'l2', 'r4'].forEach((k) => missing.add(k));
  if (damage >= 2) ['t4', 'b3', 'l5', 'r2', 'b5', 't3'].forEach((k) => missing.add(k));
  const slots = [1, 2, 3, 4, 5, 6].map((n) => ({ n, pos: -50 + (n - 1) * 20 }));
  const edge = WALL_OUT - 5;
  for (const slot of slots) {
    const pos = slot.pos;
    if (!missing.has(`t${slot.n}`)) merlon(ctx, pos, -edge, 14, 10, rng);
    if (!missing.has(`b${slot.n}`)) merlon(ctx, pos, edge, 14, 10, rng);
    if (!missing.has(`l${slot.n}`)) merlon(ctx, -edge, pos, 10, 14, rng);
    if (!missing.has(`r${slot.n}`)) merlon(ctx, edge, pos, 10, 14, rng);
  }
  // puing di tempat merlon hilang
  ctx.fillStyle = '#7d786d';
  missing.forEach((key) => {
    const n = Number(key.slice(1));
    const pos = -50 + (n - 1) * 20;
    const side = key[0];
    const x = side === 't' || side === 'b' ? pos : side === 'l' ? -edge : edge;
    const y = side === 'l' || side === 'r' ? pos : side === 't' ? -edge : edge;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.ellipse(x + (rng() - 0.5) * 12, y + (rng() - 0.5) * 12, 2.4 + rng() * 2.4, 1.8 + rng() * 1.6, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Gerbang kayu di dinding bawah.
  ctx.save();
  ctx.translate(0, WALL_OUT - 12);
  ctx.fillStyle = 'rgba(10,6,2,0.35)';
  ctx.fillRect(-14, -3, 31, 13);
  const door = ctx.createLinearGradient(-15, 0, 15, 0);
  door.addColorStop(0, '#6f4a28');
  door.addColorStop(0.5, '#8a6034');
  door.addColorStop(1, '#5b3c20');
  ctx.fillStyle = door;
  ctx.fillRect(-15, -4, 30, 12);
  ctx.fillStyle = '#2f3237';
  ctx.fillRect(-15, -1, 30, 1.8);
  ctx.fillRect(-15, 4, 30, 1.8);
  ctx.restore();

  // Menara dengan atap berwarna pemain.
  const roofLost = [damage >= 2, false, damage >= 1, damage >= 2];
  const towers: Array<[number, number]> = [
    [-TOWER_C, -TOWER_C],
    [TOWER_C, -TOWER_C],
    [-TOWER_C, TOWER_C],
    [TOWER_C, TOWER_C],
  ];
  towers.forEach(([tx, ty], i) => drawTower(ctx, tx, ty, def.color, def.deep, def.outline, !roofLost[i], rng));

  // Spanduk.
  drawBanner(ctx, def.color, def.deep, def.outline, damage >= 1, rng);

  // Kerusakan: retakan, hangus, dan lubang.
  if (damage >= 1) {
    for (let i = 0; i < 4 + damage * 3; i += 1) {
      const side = Math.floor(rng() * 4);
      const along = (rng() - 0.5) * 100;
      const depth = WALL_OUT - 4 - rng() * 18;
      const x = side < 2 ? along : side === 2 ? -depth : depth;
      const y = side < 2 ? (side === 0 ? -depth : depth) : along;
      crack(ctx, rng, x, y, 14 + rng() * 14);
    }
    scorch(ctx, 38, -40, 22);
    scorch(ctx, -30, 46, 18);
  }
  if (damage >= 2) {
    scorch(ctx, -44, -20, 26);
    scorch(ctx, 20, 52, 24);
    // lubang di dinding kanan atas
    ctx.fillStyle = '#2a241d';
    ctx.beginPath();
    ctx.moveTo(52, -28);
    ctx.lineTo(70, -34);
    ctx.lineTo(72, -14);
    ctx.lineTo(60, -6);
    ctx.lineTo(50, -14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#a8a396';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#ff7a2f';
    ctx.beginPath();
    ctx.arc(62, -18, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cahaya tepi dari kiri-atas.
  const rim = ctx.createLinearGradient(-WALL_OUT, -WALL_OUT, WALL_OUT, WALL_OUT);
  rim.addColorStop(0, 'rgba(255,240,200,0.13)');
  rim.addColorStop(0.5, 'rgba(255,240,200,0)');
  rim.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = rim;
  roundRect(ctx, -WALL_OUT - 4, -WALL_OUT - 4, WALL_OUT * 2 + 8, WALL_OUT * 2 + 8, 8);
  ctx.fill();
};

const drawRuin = (ctx: Ctx, index: number, def: PlayerDef): void => {
  const rng = mulberry32(9100 + index * 53);
  scorch(ctx, 0, 0, 110);
  ctx.fillStyle = 'rgba(8,14,8,0.28)';
  ctx.beginPath();
  ctx.ellipse(8, 12, 92, 84, 0, 0, Math.PI * 2);
  ctx.fill();
  const char = ctx.createRadialGradient(0, 0, 10, 0, 0, 86);
  char.addColorStop(0, '#1c1814');
  char.addColorStop(0.7, '#2c2620');
  char.addColorStop(1, 'rgba(44,38,32,0)');
  ctx.fillStyle = char;
  ctx.beginPath();
  ctx.ellipse(0, 0, 88, 82, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sisa dinding yang masih berdiri.
  const stumps: Array<[number, number, number, number]> = [
    [-74, -74, 52, 17],
    [-74, -57, 17, 40],
    [52, 58, 22, 16],
    [60, 20, 14, 38],
    [-60, 56, 34, 16],
  ];
  for (const [x, y, w, h] of stumps) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = '#8c877b';
    ctx.fillRect(x, y, w, h);
    stoneBlocks(ctx, rng, x, y, x + w, y + h);
    ctx.restore();
    ctx.strokeStyle = 'rgba(20,16,12,0.7)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x, y, w, h);
    scorch(ctx, x + w / 2, y + h / 2, 18);
  }

  // Puing batu.
  for (let i = 0; i < 46; i += 1) {
    const a = rng() * Math.PI * 2;
    const d = Math.sqrt(rng()) * 80;
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d * 0.95;
    const w = 4 + rng() * 11;
    const h = 3 + rng() * 8;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * Math.PI);
    ctx.fillStyle = 'rgba(8,6,4,0.4)';
    ctx.fillRect(-w / 2 + 2, -h / 2 + 2.5, w, h);
    const l = 40 + rng() * 26;
    ctx.fillStyle = `hsl(34,7%,${l}%)`;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-w / 2, -h / 2, w, 1.2);
    ctx.restore();
  }

  // Balok kayu hangus.
  for (let i = 0; i < 9; i += 1) {
    ctx.save();
    ctx.translate((rng() - 0.5) * 120, (rng() - 0.5) * 110);
    ctx.rotate(rng() * Math.PI);
    ctx.fillStyle = '#2a1d12';
    ctx.fillRect(-16, -2.4, 32, 4.8);
    ctx.fillStyle = '#4b3220';
    ctx.fillRect(-16, -2.4, 32, 1.4);
    ctx.restore();
  }

  // Spanduk robek.
  ctx.save();
  ctx.translate(-16, 22);
  ctx.rotate(0.5);
  ctx.fillStyle = shade(def.color, 0.55);
  ctx.beginPath();
  ctx.moveTo(-16, -8);
  ctx.lineTo(14, -10);
  ctx.lineTo(18, 0);
  ctx.lineTo(8, 4);
  ctx.lineTo(10, 12);
  ctx.lineTo(-12, 9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Bara api.
  for (let i = 0; i < 7; i += 1) {
    const x = (rng() - 0.5) * 100;
    const y = (rng() - 0.5) * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 9 + rng() * 6);
    g.addColorStop(0, 'rgba(255,170,60,0.95)');
    g.addColorStop(0.5, 'rgba(255,90,30,0.45)');
    g.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.fill();
  }
};

export class CastleSprites {
  private readonly cache = new Map<string, HTMLCanvasElement>();

  constructor(private readonly px: number) {}

  /** hp 3..0; 0 = reruntuhan. */
  get(index: number, hp: number, def: PlayerDef): HTMLCanvasElement {
    const state = Math.max(0, Math.min(3, hp));
    const key = `${index}:${state}:${def.color}`;
    let canvas = this.cache.get(key);
    if (!canvas) {
      canvas = makeCanvas(SPRITE_HALF * 2 * this.px, SPRITE_HALF * 2 * this.px);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D tidak tersedia');
      ctx.scale(this.px, this.px);
      ctx.translate(SPRITE_HALF, SPRITE_HALF);
      if (state === 0) drawRuin(ctx, index, def);
      else drawLiving(ctx, index, state, def);
      this.cache.set(key, canvas);
    }
    return canvas;
  }
}




