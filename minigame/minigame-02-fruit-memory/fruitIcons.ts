import type { FruitKind } from './types';

const TAU = Math.PI * 2;

const hash = (value: number): number => {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const roundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};

const fruitStroke = (size: number): number => Math.max(1, size * 0.032);

export const drawFruitIcon = (
  ctx: CanvasRenderingContext2D,
  kind: FruitKind,
  cx: number,
  cy: number,
  size: number,
  rotation = 0,
): void => {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  const s = size;
  const stroke = fruitStroke(s);
  const ink = '#0b2e2a';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (kind) {
    case 'watermelon': {
      ctx.save();
      ctx.rotate(-0.18);
      const r = s * 0.46;
      ctx.beginPath();
      ctx.arc(0, s * 0.1, r, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#43b34f';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, s * 0.1, r * 0.8, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = '#ff5f6d';
      ctx.fill();
      ctx.fillStyle = '#2d7a39';
      ctx.beginPath();
      ctx.arc(0, s * 0.1, r, Math.PI * 1.04, Math.PI * 1.96);
      ctx.lineTo(r * 0.82, s * 0.1);
      ctx.arc(0, s * 0.1, r * 0.8, Math.PI * 1.96, Math.PI * 1.04, true);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#3b2418';
      for (let i = 0; i < 5; i += 1) {
        const angle = Math.PI * 1.15 + i * 0.18;
        const radius = r * 0.48;
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(angle) * radius,
          s * 0.1 + Math.sin(angle) * radius,
          s * 0.024,
          s * 0.042,
          angle,
          0,
          TAU,
        );
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = s * 0.03;
      ctx.beginPath();
      ctx.arc(0, s * 0.1, r * 0.62, Math.PI * 1.15, Math.PI * 1.5);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'strawberry': {
      ctx.beginPath();
      ctx.moveTo(0, s * 0.47);
      ctx.bezierCurveTo(-s * 0.2, s * 0.33, -s * 0.48, s * 0.1, -s * 0.42, -s * 0.12);
      ctx.bezierCurveTo(-s * 0.37, -s * 0.38, -s * 0.1, -s * 0.42, 0, -s * 0.25);
      ctx.bezierCurveTo(s * 0.1, -s * 0.42, s * 0.37, -s * 0.38, s * 0.42, -s * 0.12);
      ctx.bezierCurveTo(s * 0.48, s * 0.1, s * 0.2, s * 0.33, 0, s * 0.47);
      ctx.closePath();
      ctx.fillStyle = '#f83f54';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.fillStyle = '#ffe6b0';
      for (let i = 0; i < 7; i += 1) {
        const x = (hash(i + 2) - 0.5) * s * 0.58;
        const y = (hash(i + 11) - 0.32) * s * 0.5;
        ctx.beginPath();
        ctx.ellipse(x, y, s * 0.025, s * 0.04, 0, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#39a84b';
      for (let i = 0; i < 5; i += 1) {
        const angle = -Math.PI / 2 + (i - 2) * 0.46;
        ctx.save();
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.35, s * 0.075, s * 0.17, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = stroke * 0.75;
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, -s * 0.27, s * 0.055, 0, TAU);
      ctx.fillStyle = '#2d8a3e';
      ctx.fill();
      break;
    }
    case 'orange': {
      const r = s * 0.43;
      ctx.beginPath();
      ctx.arc(0, s * 0.05, r, 0, TAU);
      ctx.fillStyle = '#ff9f2e';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(201,99,0,0.45)';
      ctx.lineWidth = s * 0.018;
      for (let i = 0; i < 7; i += 1) {
        const angle = (i / 7) * TAU;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * r * 0.22, s * 0.05 + Math.sin(angle) * r * 0.22);
        ctx.lineTo(Math.cos(angle) * r * 0.9, s * 0.05 + Math.sin(angle) * r * 0.9);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(s * 0.13, -s * 0.39, s * 0.17, s * 0.08, -0.45, 0, TAU);
      ctx.fillStyle = '#33a852';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke * 0.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-s * 0.16, -s * 0.08, s * 0.1, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fill();
      break;
    }
    case 'grape': {
      const grapes: ReadonlyArray<readonly [number, number, number]> = [
        [-0.26, -0.08, 0.18],
        [0.02, -0.1, 0.2],
        [0.29, -0.04, 0.17],
        [-0.14, 0.2, 0.19],
        [0.16, 0.21, 0.19],
        [0.01, 0.42, 0.16],
      ];
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      for (const [gx, gy, gr] of grapes) {
        ctx.beginPath();
        ctx.arc(gx * s, gy * s, gr * s, 0, TAU);
        ctx.fillStyle = '#8a5cf6';
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(s * 0.12, -s * 0.37, s * 0.18, s * 0.08, -0.5, 0, TAU);
      ctx.fillStyle = '#33a852';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.12, -s * 0.2);
      ctx.lineTo(-s * 0.16, -s * 0.38);
      ctx.strokeStyle = '#2f7f45';
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(-s * 0.34, -s * 0.13, s * 0.04, 0, TAU);
      ctx.fill();
      break;
    }
    case 'pineapple': {
      ctx.save();
      ctx.rotate(0.06);
      ctx.beginPath();
      ctx.ellipse(0, s * 0.1, s * 0.32, s * 0.42, 0, 0, TAU);
      ctx.fillStyle = '#ffc02f';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.save();
      roundedRect(ctx, -s * 0.33, -s * 0.32, s * 0.66, s * 0.84, s * 0.28);
      ctx.clip();
      ctx.strokeStyle = 'rgba(164,100,0,0.5)';
      ctx.lineWidth = s * 0.022;
      for (let i = -3; i <= 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-s * 0.45, i * s * 0.17 - s * 0.34);
        ctx.lineTo(s * 0.45, i * s * 0.17 + s * 0.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(s * 0.45, i * s * 0.17 - s * 0.34);
        ctx.lineTo(-s * 0.45, i * s * 0.17 + s * 0.5);
        ctx.stroke();
      }
      ctx.restore();
      for (let i = -2; i <= 2; i += 1) {
        ctx.save();
        ctx.rotate(i * 0.22);
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.23);
        ctx.quadraticCurveTo(-s * 0.09, -s * 0.47, s * 0.01, -s * 0.55);
        ctx.quadraticCurveTo(s * 0.1, -s * 0.4, 0, -s * 0.23);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? '#39ad52' : '#2c9344';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = stroke * 0.65;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      break;
    }
    case 'cherry': {
      ctx.strokeStyle = '#2f7f45';
      ctx.lineWidth = s * 0.05;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * s * 0.16, s * 0.22);
        ctx.quadraticCurveTo(side * s * 0.25, -s * 0.12, s * 0.02, -s * 0.38);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(s * 0.22, -s * 0.34, s * 0.19, s * 0.08, -0.45, 0, TAU);
      ctx.fillStyle = '#39ad52';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke * 0.8;
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(side * s * 0.2, s * 0.25, s * 0.23, 0, TAU);
        ctx.fillStyle = '#e9263d';
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = stroke;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(side * s * 0.13, s * 0.17, s * 0.06, 0, TAU);
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.fill();
      }
      break;
    }
    case 'banana': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.43, s * 0.26);
      ctx.bezierCurveTo(-s * 0.5, -s * 0.2, -s * 0.1, -s * 0.46, s * 0.43, -s * 0.31);
      ctx.bezierCurveTo(s * 0.2, -s * 0.12, -s * 0.08, s * 0.06, -s * 0.26, s * 0.33);
      ctx.bezierCurveTo(-s * 0.33, s * 0.36, -s * 0.4, s * 0.34, -s * 0.43, s * 0.26);
      ctx.closePath();
      ctx.fillStyle = '#ffdb4d';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.37, -s * 0.31);
      ctx.lineTo(s * 0.46, -s * 0.33);
      ctx.strokeStyle = '#8a5a3b';
      ctx.lineWidth = s * 0.075;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.34, s * 0.22);
      ctx.quadraticCurveTo(-s * 0.18, -s * 0.08, s * 0.25, -s * 0.23);
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.lineWidth = s * 0.03;
      ctx.stroke();
      break;
    }
    case 'kiwi': {
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.43, 0, TAU);
      ctx.fillStyle = '#8a5a3b';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.36, 0, TAU);
      ctx.fillStyle = '#a6d94b';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.11, 0, TAU);
      ctx.fillStyle = '#fff3cf';
      ctx.fill();
      ctx.fillStyle = '#233d1b';
      for (let i = 0; i < 12; i += 1) {
        const angle = (i / 12) * TAU;
        ctx.beginPath();
        ctx.ellipse(
          Math.cos(angle) * s * 0.23,
          Math.sin(angle) * s * 0.23,
          s * 0.018,
          s * 0.036,
          angle,
          0,
          TAU,
        );
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = s * 0.025;
      for (let i = 0; i < 7; i += 1) {
        const angle = (i / 7) * TAU + 0.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * s * 0.13, Math.sin(angle) * s * 0.13);
        ctx.lineTo(Math.cos(angle) * s * 0.33, Math.sin(angle) * s * 0.33);
        ctx.stroke();
      }
      break;
    }
    case 'mango': {
      ctx.save();
      ctx.rotate(-0.22);
      const body = ctx.createLinearGradient(-s * 0.4, -s * 0.2, s * 0.36, s * 0.3);
      body.addColorStop(0, '#ffd54a');
      body.addColorStop(0.55, '#ffb02e');
      body.addColorStop(1, '#f26a3d');
      ctx.beginPath();
      ctx.ellipse(0, s * 0.06, s * 0.38, s * 0.45, 0.2, 0, TAU);
      ctx.fillStyle = body;
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s * 0.17, -s * 0.27, s * 0.16, s * 0.07, -0.55, 0, TAU);
      ctx.fillStyle = '#39ad52';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.1, -s * 0.2);
      ctx.lineTo(s * 0.05, -s * 0.37);
      ctx.strokeStyle = '#7b4a2b';
      ctx.lineWidth = s * 0.05;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-s * 0.13, -s * 0.05, s * 0.09, s * 0.15, -0.4, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'apple': {
      const r = s * 0.4;
      ctx.beginPath();
      ctx.arc(-r * 0.26, s * 0.04, r * 0.78, 0, TAU);
      ctx.arc(r * 0.26, s * 0.04, r * 0.78, 0, TAU);
      ctx.fillStyle = '#ef3e4c';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, s * 0.12, r * 0.82, 0, Math.PI);
      ctx.fillStyle = '#d92f3f';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.26);
      ctx.quadraticCurveTo(s * 0.03, -s * 0.42, s * 0.06, -s * 0.5);
      ctx.strokeStyle = '#6d4327';
      ctx.lineWidth = s * 0.055;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s * 0.21, -s * 0.37, s * 0.17, s * 0.075, -0.5, 0, TAU);
      ctx.fillStyle = '#39ad52';
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = stroke * 0.75;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-s * 0.2, -s * 0.04, s * 0.075, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.43)';
      ctx.fill();
      break;
    }
    default:
      break;
  }

  ctx.restore();
};

/* ------------------------------------------------------------------ */
/* Renderer                                                             */
/* ------------------------------------------------------------------ */

