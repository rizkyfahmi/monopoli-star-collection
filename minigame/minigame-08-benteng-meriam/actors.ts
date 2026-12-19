import { AIM_LINE_LENGTH, MUZZLE_DIST, PLAYERS } from './config';
import type { Castle, Cannonball, Monster } from './types';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const rr = (ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

// ------------------------------------------------------- cannon & soldier

const drawBarrelShape = (ctx: Ctx): void => {
  ctx.beginPath();
  ctx.moveTo(-26, -11.5);
  ctx.lineTo(30, -8.2);
  ctx.quadraticCurveTo(35, -8.2, 35, -9.6);
  ctx.lineTo(35, 9.6);
  ctx.quadraticCurveTo(35, 8.2, 30, 8.2);
  ctx.lineTo(-26, 11.5);
  ctx.quadraticCurveTo(-31, 11.5, -31, 0);
  ctx.quadraticCurveTo(-31, -11.5, -26, -11.5);
  ctx.closePath();
};

export const drawCannon = (ctx: Ctx, castle: Castle, time: number): void => {
  const def = PLAYERS[castle.index];
  const sx = Math.sin(time * 60) * castle.shake * 2.5;
  const sy = Math.cos(time * 55) * castle.shake * 2.5;
  const cx = castle.x + sx;
  const cy = castle.y + sy;
  const angle = castle.angle;
  const back = castle.recoil * castle.recoil * 14;
  const dirx = Math.cos(angle);
  const diry = Math.sin(angle);

  // Bayangan meriam dan prajurit.
  ctx.save();
  ctx.translate(cx + 5, cy + 7);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(10,6,2,0.38)';
  ctx.translate(-back, 0);
  drawBarrelShape(ctx);
  ctx.fill();
  rr(ctx, -30, -17, 36, 34, 5);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Roda kayu (dilihat dari atas).
  for (const side of [-1, 1]) {
    const wy = side * 19;
    ctx.save();
    ctx.translate(-9 - back * 0.3, wy);
    const wg = ctx.createLinearGradient(0, -5, 0, 5);
    wg.addColorStop(0, '#6f4a28');
    wg.addColorStop(0.5, '#8b6136');
    wg.addColorStop(1, '#4e3219');
    ctx.fillStyle = wg;
    rr(ctx, -12, -5, 24, 10, 3.5);
    ctx.fill();
    ctx.strokeStyle = '#2b2d31';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(25,14,6,0.6)';
    ctx.lineWidth = 1;
    for (let i = -8; i <= 8; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, -4);
      ctx.lineTo(i, 4);
      ctx.stroke();
    }
    ctx.fillStyle = '#9aa0a8';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Gandar dan kereta.
  ctx.save();
  ctx.translate(-back * 0.3, 0);
  const cg = ctx.createLinearGradient(0, -16, 0, 16);
  cg.addColorStop(0, '#9a6e3c');
  cg.addColorStop(0.5, '#7b552d');
  cg.addColorStop(1, '#573a1e');
  ctx.fillStyle = cg;
  rr(ctx, -30, -15, 34, 30, 4);
  ctx.fill();
  ctx.strokeStyle = '#2f2012';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(30,16,6,0.55)';
  ctx.lineWidth = 0.9;
  for (const y of [-8, 0, 8]) {
    ctx.beginPath();
    ctx.moveTo(-29, y);
    ctx.lineTo(3, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#3a3d43';
  ctx.fillRect(-12, -15.5, 3, 31);
  ctx.fillStyle = '#a2a8b0';
  for (const y of [-12, 12]) {
    ctx.beginPath();
    ctx.arc(-10.5, y, 1.1, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Laras besi.
  ctx.save();
  ctx.translate(-back, 0);
  const bg = ctx.createLinearGradient(0, -11.5, 0, 11.5);
  bg.addColorStop(0, '#1d2025');
  bg.addColorStop(0.22, '#6c727b');
  bg.addColorStop(0.38, '#a7adb5');
  bg.addColorStop(0.6, '#555a62');
  bg.addColorStop(1, '#1a1c20');
  ctx.fillStyle = bg;
  drawBarrelShape(ctx);
  ctx.fill();
  ctx.strokeStyle = '#121316';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // cincin penguat
  ctx.fillStyle = '#2a2d33';
  for (const x of [-14, 6, 24]) {
    const half = 11.2 - (x + 26) * 0.058;
    ctx.fillRect(x, -half, 4, half * 2);
    ctx.fillStyle = '#6d737c';
    ctx.fillRect(x, -half, 4, 1.1);
    ctx.fillStyle = '#2a2d33';
  }
  // pita warna pemain
  ctx.fillStyle = def.color;
  ctx.fillRect(-4, -10.4, 5, 20.8);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(-4, -10.4, 5, 1.6);
  // kenop belakang
  const kg = ctx.createRadialGradient(-30, -2, 1, -29, 0, 7);
  kg.addColorStop(0, '#b4bac2');
  kg.addColorStop(1, '#383b41');
  ctx.fillStyle = kg;
  ctx.beginPath();
  ctx.arc(-30, 0, 5.8, 0, TAU);
  ctx.fill();
  // mulut laras
  ctx.fillStyle = '#7d838c';
  ctx.beginPath();
  ctx.ellipse(33.5, 0, 3.1, 9.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#08090b';
  ctx.beginPath();
  ctx.ellipse(34.6, 0, 2.1, 6.2, 0, 0, TAU);
  ctx.fill();
  // kilau
  ctx.strokeStyle = 'rgba(255,255,255,0.36)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-24, -5.2);
  ctx.lineTo(30, -3.6);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Prajurit di belakang meriam (berputar mengikuti bidikan).
  const bob = Math.sin(time * 2.2 + castle.index) * 0.8;
  const px = cx - dirx * (39 + back * 0.15) + -diry * bob;
  const py = cy - diry * (39 + back * 0.15) + dirx * bob;
  ctx.save();
  ctx.translate(px + 3, py + 4);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(10,6,2,0.36)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 8, 17, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angle);
  // lengan ke gagang meriam
  ctx.strokeStyle = '#3a2a1c';
  ctx.lineWidth = 5.6;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-1, side * 13);
    ctx.lineTo(16, side * 9);
    ctx.stroke();
  }
  ctx.strokeStyle = def.deep;
  ctx.lineWidth = 4.2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-1, side * 13);
    ctx.lineTo(14, side * 9.4);
    ctx.stroke();
  }
  ctx.fillStyle = '#e0b48a';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(17.5, side * 8.8, 2.8, 0, TAU);
    ctx.fill();
  }
  // bahu / badan
  const body = ctx.createLinearGradient(0, -17, 0, 17);
  body.addColorStop(0, def.color);
  body.addColorStop(0.5, def.deep);
  body.addColorStop(1, '#241912');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8.4, 16.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,6,4,0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(-1.2, -14, 2.4, 28);
  // helm
  const hg = ctx.createRadialGradient(-2.4, -2.8, 1, 0, 0, 10);
  hg.addColorStop(0, '#d9dde2');
  hg.addColorStop(0.55, '#8d949d');
  hg.addColorStop(1, '#4a4f57');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(1, 0, 8.6, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#1d2024';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  // jambul warna pemain
  ctx.fillStyle = def.color;
  rr(ctx, -6, -2.1, 14, 4.2, 2);
  ctx.fill();
  ctx.strokeStyle = def.deep;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(-1.4, -3.4, 2, 0, TAU);
  ctx.fill();
  ctx.restore();
};

export const drawAimLine = (ctx: Ctx, castle: Castle, time: number): void => {
  const def = PLAYERS[castle.index];
  const a = castle.aimAngle;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const x0 = castle.x + dx * (MUZZLE_DIST + 2);
  const y0 = castle.y + dy * (MUZZLE_DIST + 2);
  const len = AIM_LINE_LENGTH;
  const x1 = x0 + dx * len;
  const y1 = y0 + dy * len;
  ctx.save();
  ctx.lineCap = 'round';
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, def.outline);
  g.addColorStop(0.35, def.color);
  g.addColorStop(1, 'rgba(255,255,255,0.4)');
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(x0 + 1.5, y0 + 2);
  ctx.lineTo(x1 + 1.5, y1 + 2);
  ctx.stroke();
  ctx.strokeStyle = g;
  ctx.lineWidth = 3;
  ctx.setLineDash([13, 9]);
  ctx.lineDashOffset = -time * 70;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.setLineDash([]);
  // penanda ujung bidikan
  ctx.strokeStyle = def.color;
  ctx.lineWidth = 2;
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  ctx.arc(x1, y1, 9, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x1 - 14, y1);
  ctx.lineTo(x1 - 5, y1);
  ctx.moveTo(x1 + 5, y1);
  ctx.lineTo(x1 + 14, y1);
  ctx.moveTo(x1, y1 - 14);
  ctx.lineTo(x1, y1 - 5);
  ctx.moveTo(x1, y1 + 5);
  ctx.lineTo(x1, y1 + 14);
  ctx.stroke();
  ctx.restore();
};

export const drawBall = (ctx: Ctx, ball: Cannonball): void => {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(ball.x + 9, ball.y + 14, 8, 5.5, 0, 0, TAU);
  ctx.fill();
  const g = ctx.createRadialGradient(ball.x - 3.4, ball.y - 3.6, 0.8, ball.x, ball.y, 10);
  g.addColorStop(0, '#d6dae0');
  g.addColorStop(0.35, '#6e747d');
  g.addColorStop(1, '#14161a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 9, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.arc(ball.x + Math.cos(ball.spin) * 4.5 - 1, ball.y + Math.sin(ball.spin) * 4.5 - 1, 1.2, 0, TAU);
  ctx.fill();
};

// ---------------------------------------------------------------- monsters

const drawNormalMonster = (ctx: Ctx, m: Monster, time: number): void => {
  const t = m.stepPhase;
  const fade = clamp(m.age / 0.7, 0, 1);
  const wounded = m.maxHp - m.hp;

  // bayangan
  ctx.save();
  ctx.translate(m.x + 7, m.y + 10);
  ctx.rotate(m.heading);
  ctx.globalAlpha = 0.3 * fade;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(0, 0, 27, 19, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(m.heading);
  ctx.globalAlpha = fade;

  // ekor
  ctx.strokeStyle = '#25461d';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.quadraticCurveTo(-30, Math.sin(t * 2) * 9, -41, Math.sin(t * 2 + 1) * 11);
  ctx.stroke();
  ctx.strokeStyle = '#4f8a3a';
  ctx.lineWidth = 3.4;
  ctx.stroke();
  ctx.fillStyle = '#e8d9a0';
  ctx.beginPath();
  ctx.moveTo(-41, Math.sin(t * 2 + 1) * 11 - 3);
  ctx.lineTo(-48, Math.sin(t * 2 + 1) * 11);
  ctx.lineTo(-41, Math.sin(t * 2 + 1) * 11 + 3);
  ctx.closePath();
  ctx.fill();

  // kaki bercakar
  ctx.lineWidth = 3.6;
  for (let i = 0; i < 3; i += 1) {
    for (const side of [-1, 1]) {
      const swing = Math.sin(t * 2 + i * 2.1 + (side > 0 ? 0 : Math.PI)) * 6.5;
      const bx = -9 + i * 12;
      const fx = bx + swing;
      const fy = side * (23 + (i === 1 ? 2 : 0));
      ctx.strokeStyle = '#1f3a18';
      ctx.beginPath();
      ctx.moveTo(bx, side * 11);
      ctx.lineTo(bx + swing * 0.4 + 3, side * 18);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      ctx.strokeStyle = '#efe3b4';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + 3.4, fy + side * 3);
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx - 2, fy + side * 3.6);
      ctx.stroke();
      ctx.lineWidth = 3.6;
    }
  }

  // badan
  const bg = ctx.createRadialGradient(-6, -6, 3, 0, 0, 26);
  bg.addColorStop(0, '#8bc258');
  bg.addColorStop(0.55, '#4b8a35');
  bg.addColorStop(1, '#223f19');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.ellipse(0, 0, 24, 17.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#142610';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // pelat punggung
  ctx.strokeStyle = 'rgba(14,34,10,0.6)';
  ctx.lineWidth = 1.4;
  for (const x of [-12, -3, 6]) {
    ctx.beginPath();
    ctx.ellipse(x, 0, 4.4, 14 - Math.abs(x) * 0.25, 0, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(20,50,16,0.45)';
  for (const [x, y] of [[-8, -8], [2, 8], [-14, 6], [8, -7]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, TAU);
    ctx.fill();
  }
  // duri tulang
  for (let i = 0; i < 5; i += 1) {
    const x = -15 + i * 6.5;
    ctx.fillStyle = '#e9dba8';
    ctx.beginPath();
    ctx.moveTo(x - 2.6, 0);
    ctx.lineTo(x + 1, -5.6);
    ctx.lineTo(x + 2.6, 0);
    ctx.lineTo(x + 1, 5.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6a5c2e';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  // luka
  if (wounded >= 1) {
    ctx.strokeStyle = '#b3261e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-6, -11);
    ctx.lineTo(-2, -5);
    ctx.moveTo(-9, -8);
    ctx.lineTo(-3, -9);
    ctx.stroke();
  }
  if (wounded >= 2) {
    ctx.beginPath();
    ctx.moveTo(6, 10);
    ctx.lineTo(2, 4);
    ctx.moveTo(9, 6);
    ctx.lineTo(3, 7);
    ctx.stroke();
  }

  // kepala
  const hg = ctx.createRadialGradient(18, -3, 2, 21, 0, 13);
  hg.addColorStop(0, '#9bd065');
  hg.addColorStop(1, '#2f5f26');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.ellipse(21, 0, 12.5, 11.5, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#142610';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // tanduk
  ctx.strokeStyle = '#efe3b4';
  ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(24, side * 8);
    ctx.quadraticCurveTo(33, side * 13, 36, side * 6);
    ctx.stroke();
  }
  // mata menyala
  for (const side of [-1, 1]) {
    const ex = 26;
    const ey = side * 5.6;
    const eg = ctx.createRadialGradient(ex, ey, 0, ex, ey, 6);
    eg.addColorStop(0, 'rgba(255,240,120,1)');
    eg.addColorStop(0.45, 'rgba(255,90,30,0.9)');
    eg.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(ex, ey, 6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1a0a06';
    ctx.beginPath();
    ctx.ellipse(ex + 0.6, ey, 1, 2.2, 0, 0, TAU);
    ctx.fill();
  }
  // taring
  ctx.fillStyle = '#fff6d8';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(31, side * 3);
    ctx.lineTo(35.5, side * 4.4);
    ctx.lineTo(31, side * 6);
    ctx.closePath();
    ctx.fill();
  }

  if (m.flash > 0) {
    ctx.globalAlpha = m.flash * 0.65;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 25, 18, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(21, 0, 13, 12, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  void time;
};

const drawSpecialMonster = (ctx: Ctx, m: Monster, time: number): void => {
  const t = m.stepPhase;
  const fade = clamp(m.age / 1.1, 0, 1);
  const pulse = 0.5 + 0.5 * Math.sin(time * 4 + m.wobble);

  // aura emas: penanda monster bernilai poin
  ctx.save();
  ctx.translate(m.x, m.y);
  const aura = ctx.createRadialGradient(0, 0, 20, 0, 0, 92);
  aura.addColorStop(0, `rgba(255,190,60,${0.0})`);
  aura.addColorStop(0.62, `rgba(255,190,60,${0.16 + pulse * 0.1})`);
  aura.addColorStop(1, 'rgba(255,190,60,0)');
  ctx.globalAlpha = fade;
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, 92, 0, TAU);
  ctx.fill();
  ctx.restore();

  // bayangan
  ctx.save();
  ctx.translate(m.x + 12, m.y + 18);
  ctx.rotate(m.heading);
  ctx.globalAlpha = 0.32 * fade;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(0, 0, 58, 42, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(m.heading);
  ctx.globalAlpha = fade;

  // kaki tebal
  for (let i = 0; i < 2; i += 1) {
    for (const side of [-1, 1]) {
      const swing = Math.sin(t * 2 + i * Math.PI + (side > 0 ? 0 : Math.PI)) * 12;
      const bx = -22 + i * 40;
      ctx.fillStyle = '#25211d';
      rr(ctx, bx + swing - 11, side * 36 - 8, 24, 17, 5);
      ctx.fill();
      ctx.strokeStyle = '#0f0d0b';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#c9b98a';
      for (const c of [-6, 0, 6]) {
        ctx.beginPath();
        ctx.moveTo(bx + swing + 12, side * 36 + c * 0.8);
        ctx.lineTo(bx + swing + 19, side * 36 + c * 1.1);
        ctx.lineTo(bx + swing + 12, side * 36 + c * 0.8 + 2.6);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // lengan dan kepalan
  for (const side of [-1, 1]) {
    const swing = Math.sin(t * 2 + (side > 0 ? Math.PI : 0)) * 9;
    ctx.strokeStyle = '#3b3631';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(16, side * 33);
    ctx.lineTo(46 + swing, side * 44);
    ctx.stroke();
    const fg = ctx.createRadialGradient(46 + swing - 3, side * 44 - 3, 1, 46 + swing, side * 44, 14);
    fg.addColorStop(0, '#7a736a');
    fg.addColorStop(1, '#2c2824');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(48 + swing, side * 44, 13, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#0f0d0b';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = '#ff7a2f';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(44 + swing, side * 38);
    ctx.lineTo(50 + swing, side * 46);
    ctx.stroke();
  }

  // duri bahu
  ctx.fillStyle = '#1d1a17';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const x = -30 + i * 17;
      ctx.beginPath();
      ctx.moveTo(x - 6, side * 30);
      ctx.lineTo(x + 2, side * 55);
      ctx.lineTo(x + 8, side * 30);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#5a534b';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // badan batu
  const body = ctx.createRadialGradient(-14, -14, 6, 0, 0, 58);
  body.addColorStop(0, '#8a8278');
  body.addColorStop(0.5, '#4b4540');
  body.addColorStop(1, '#1e1b18');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 51, 39, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#0d0b09';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // pelat zirah
  ctx.strokeStyle = 'rgba(8,6,4,0.7)';
  ctx.lineWidth = 2;
  for (const x of [-30, -12, 6, 24]) {
    ctx.beginPath();
    ctx.ellipse(x, 0, 7, 34 - Math.abs(x) * 0.3, 0, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
  }
  // retakan lava
  ctx.strokeStyle = `rgba(255,${120 + pulse * 70},40,${0.7 + pulse * 0.3})`;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  const cracks: Array<Array<[number, number]>> = [
    [[-40, -8], [-28, -14], [-22, -4], [-10, -12]],
    [[-36, 14], [-24, 8], [-16, 18], [-2, 12]],
    [[10, -20], [18, -10], [30, -16]],
    [[14, 16], [24, 22], [34, 14]],
  ];
  for (const poly of cracks) {
    ctx.beginPath();
    poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
  }
  // inti lava di punggung
  const core = ctx.createRadialGradient(-4, 0, 1, -4, 0, 20);
  core.addColorStop(0, '#fff3b0');
  core.addColorStop(0.35, `rgba(255,${150 + pulse * 40},40,1)`);
  core.addColorStop(1, 'rgba(255,70,20,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(-4, 0, 22, 0, TAU);
  ctx.fill();
  // retak akibat tembakan
  const wounded = (m.maxHp - m.hp) / m.maxHp;
  if (wounded > 0.3) {
    ctx.strokeStyle = '#150d08';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-8, -30);
    ctx.lineTo(-2, -14);
    ctx.lineTo(-14, -6);
    ctx.stroke();
  }
  if (wounded > 0.6) {
    ctx.beginPath();
    ctx.moveTo(22, 30);
    ctx.lineTo(14, 16);
    ctx.lineTo(28, 8);
    ctx.stroke();
  }

  // kepala bertanduk
  const hg = ctx.createRadialGradient(46, -4, 2, 50, 0, 24);
  hg.addColorStop(0, '#9a9185');
  hg.addColorStop(1, '#2d2925');
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.ellipse(52, 0, 21, 19, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#0d0b09';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = '#e8dcb4';
  ctx.lineWidth = 6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(48, side * 14);
    ctx.quadraticCurveTo(62, side * 26, 78, side * 12);
    ctx.stroke();
  }
  ctx.strokeStyle = '#8f8250';
  ctx.lineWidth = 1.6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(52, side * 16);
    ctx.quadraticCurveTo(64, side * 25, 75, side * 13);
    ctx.stroke();
  }
  for (const side of [-1, 1]) {
    const ex = 62;
    const ey = side * 8;
    const eg = ctx.createRadialGradient(ex, ey, 0, ex, ey, 11);
    eg.addColorStop(0, 'rgba(255,255,230,1)');
    eg.addColorStop(0.4, 'rgba(255,150,40,0.95)');
    eg.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(ex, ey, 11, 0, TAU);
    ctx.fill();
  }
  // rahang bergigi
  ctx.fillStyle = '#fff3d0';
  for (let i = -2; i <= 2; i += 1) {
    ctx.beginPath();
    ctx.moveTo(68, i * 4.4 - 1.6);
    ctx.lineTo(74, i * 4.4);
    ctx.lineTo(68, i * 4.4 + 1.6);
    ctx.closePath();
    ctx.fill();
  }

  if (m.flash > 0) {
    ctx.globalAlpha = m.flash * 0.55;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(0, 0, 52, 40, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(52, 0, 21, 19, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
};

export const drawMonster = (ctx: Ctx, m: Monster, time: number): void => {
  if (m.kind === 'normal') drawNormalMonster(ctx, m, time);
  else drawSpecialMonster(ctx, m, time);
};

const hpColor = (ratio: number): string => (ratio > 0.6 ? '#4ade80' : ratio > 0.3 ? '#fbbf24' : '#ef4444');

export const drawMonsterBar = (ctx: Ctx, m: Monster): void => {
  if (m.kind === 'normal') {
    const vis = clamp((m.y - 50) / 80, 0, 1) * clamp(m.age / 0.7, 0, 1);
    if (vis <= 0) return;
    const w = 15;
    const gap = 2.5;
    const total = m.maxHp * w + (m.maxHp - 1) * gap;
    const x0 = m.x - total / 2;
    const y0 = m.y - m.radius - 20;
    ctx.save();
    ctx.globalAlpha = vis;
    ctx.fillStyle = 'rgba(10,6,4,0.8)';
    rr(ctx, x0 - 2.5, y0 - 2.5, total + 5, 11, 3);
    ctx.fill();
    for (let i = 0; i < m.maxHp; i += 1) {
      ctx.fillStyle = i < m.hp ? hpColor(m.hp / m.maxHp) : '#3b2a26';
      ctx.fillRect(x0 + i * (w + gap), y0, w, 6);
    }
    ctx.restore();
    return;
  }

  const edge = Math.min(clamp((m.x - 10) / 110, 0, 1), clamp((1590 - m.x) / 110, 0, 1));
  const vis = edge * clamp(m.age / 1.1, 0, 1);
  if (vis <= 0) return;
  const w = 108;
  const h = 15;
  const bx = m.x - w / 2 + 12;
  const by = m.y - m.radius - 40;
  const ratio = m.hp / m.maxHp;
  ctx.save();
  ctx.globalAlpha = vis;
  // lencana +5
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.arc(bx - 14 + 1.5, by + h / 2 + 2, 13, 0, TAU);
  ctx.fill();
  const cg = ctx.createRadialGradient(bx - 17, by + h / 2 - 3, 1, bx - 14, by + h / 2, 13);
  cg.addColorStop(0, '#fff0a0');
  cg.addColorStop(1, '#d99a14');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(bx - 14, by + h / 2, 12.5, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#6b4308';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#5a3606';
  ctx.font = '800 12px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('+5', bx - 14, by + h / 2 + 0.5);
  // bar
  ctx.fillStyle = '#0d0706';
  rr(ctx, bx - 3, by - 3, w + 6, h + 6, 5);
  ctx.fill();
  ctx.strokeStyle = '#e8d3a8';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#3b2420';
  rr(ctx, bx, by, w, h, 3);
  ctx.fill();
  const fillW = Math.max(0, w * ratio);
  if (fillW > 0) {
    const fg = ctx.createLinearGradient(0, by, 0, by + h);
    const base = hpColor(ratio);
    fg.addColorStop(0, '#ffffff');
    fg.addColorStop(0.18, base);
    fg.addColorStop(1, base);
    ctx.save();
    rr(ctx, bx, by, w, h, 3);
    ctx.clip();
    ctx.fillStyle = fg;
    ctx.fillRect(bx, by, fillW, h);
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1;
  for (let i = 1; i < m.maxHp; i += 1) {
    const x = bx + (w / m.maxHp) * i;
    ctx.beginPath();
    ctx.moveTo(x, by);
    ctx.lineTo(x, by + h);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.lineWidth = 3;
  ctx.font = '800 11px "Space Grotesk", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = `${m.hp}/${m.maxHp}`;
  ctx.strokeText(label, bx + w / 2, by + h / 2 + 0.5);
  ctx.fillText(label, bx + w / 2, by + h / 2 + 0.5);
  ctx.restore();
};

// -------------------------------------------------------------- castle tag

const heart = (ctx: Ctx, x: number, y: number, s: number): void => {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.5, y - s * 0.2, x - s * 0.7, y - s * 1.1, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.7, y - s * 1.1, x + s * 1.5, y - s * 0.2, x, y + s * 0.9);
  ctx.closePath();
};

export const drawCastleTag = (ctx: Ctx, castle: Castle, maxHp: number): void => {
  const def = PLAYERS[castle.index];
  const cx = castle.x;
  const cy = castle.y + 104;
  // lencana nama
  ctx.save();
  ctx.fillStyle = 'rgba(8,5,4,0.78)';
  rr(ctx, cx - 40, cy - 13, 80, 28, 8);
  ctx.fill();
  ctx.strokeStyle = castle.alive ? def.color : '#6b625a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = castle.alive ? def.color : '#6b625a';
  ctx.font = '800 13px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(def.shortName, cx - 34, cy + 1);
  for (let i = 0; i < maxHp; i += 1) {
    const hx = cx - 2 + i * 15;
    heart(ctx, hx, cy + 1, 5.2);
    if (i < castle.hp) {
      ctx.fillStyle = '#ff4d5e';
      ctx.fill();
      ctx.strokeStyle = '#7a1020';
    } else {
      ctx.fillStyle = '#2a1d1c';
      ctx.fill();
      ctx.strokeStyle = '#5b4a47';
    }
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
  ctx.restore();
};


