import type { GameMap, Rock } from './types';
import { WORLD_HEIGHT, WORLD_WIDTH } from './map';

const TAU = Math.PI * 2;

interface Point {
  x: number;
  y: number;
}

/** Deterministic pseudo-random helper for repeatable island textures. */
function seededRand(seed: number): () => number {
  let s = (Math.floor(seed * 9973) >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Generates a smooth organic island contour around (cx, cy). */
function organicPolygon(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  steps = 72,
  wobbleAmp = 0.14,
): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < steps; i += 1) {
    const a = (i / steps) * TAU;
    const w =
      1 +
      wobbleAmp * Math.sin(a * 3 + seed * 1.7) +
      wobbleAmp * 0.62 * Math.cos(a * 5 - seed * 2.3) +
      wobbleAmp * 0.35 * Math.sin(a * 7 + seed * 0.9);
    pts.push({
      x: cx + Math.cos(a) * rx * w,
      y: cy + Math.sin(a) * ry * w,
    });
  }
  return pts;
}

function traceClosed(ctx: CanvasRenderingContext2D, pts: readonly Point[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

/** Draws turquoise reef halo, white foam, wet sand rim, and sunlit golden sand beach. */
function drawIslandBase(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
): void {
  const outerShallow = organicPolygon(cx, cy, rx + 42, ry + 36, seed + 0.2, 72, 0.12);
  const innerShallow = organicPolygon(cx, cy, rx + 24, ry + 20, seed + 0.1, 72, 0.12);
  const foamRing = organicPolygon(cx, cy, rx + 10, ry + 8, seed, 72, 0.13);
  const wetSand = organicPolygon(cx, cy, rx + 3, ry + 2.5, seed, 72, 0.13);
  const drySand = organicPolygon(cx, cy, rx - 5, ry - 4.5, seed, 72, 0.13);

  ctx.save();

  // Outer shallow turquoise water glow
  traceClosed(ctx, outerShallow);
  ctx.fillStyle = 'rgba(56, 224, 232, 0.24)';
  ctx.fill();

  // Bright shallow reef shelf
  traceClosed(ctx, innerShallow);
  const reefGrad = ctx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.55, cx, cy, Math.max(rx, ry) + 32);
  reefGrad.addColorStop(0, 'rgba(94, 234, 212, 0.68)');
  reefGrad.addColorStop(0.7, 'rgba(45, 212, 191, 0.48)');
  reefGrad.addColorStop(1, 'rgba(14, 165, 233, 0.18)');
  ctx.fillStyle = reefGrad;
  ctx.fill();

  // Crisp shoreline foam ring
  traceClosed(ctx, foamRing);
  ctx.fillStyle = 'rgba(240, 253, 255, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Wet darker shoreline sand
  traceClosed(ctx, wetSand);
  ctx.fillStyle = '#B87638';
  ctx.fill();
  ctx.strokeStyle = '#6E3F19';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Sunlit golden beach sand
  traceClosed(ctx, drySand);
  const sandGrad = ctx.createRadialGradient(
    cx - rx * 0.22,
    cy - ry * 0.25,
    10,
    cx,
    cy,
    Math.max(rx, ry) * 1.1,
  );
  sandGrad.addColorStop(0, '#FFF1BD');
  sandGrad.addColorStop(0.5, '#F5CB76');
  sandGrad.addColorStop(0.85, '#DFA152');
  sandGrad.addColorStop(1, '#C4813A');
  ctx.fillStyle = sandGrad;
  ctx.fill();

  // Subtle sand grain & pebbles clipped inside dry sand
  ctx.save();
  traceClosed(ctx, drySand);
  ctx.clip();
  const rng = seededRand(seed * 17 + 3);
  const specks = Math.round((rx * ry) / 420);
  for (let i = 0; i < specks; i += 1) {
    const px = cx + (rng() - 0.5) * rx * 2.1;
    const py = cy + (rng() - 0.5) * ry * 2.1;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(154, 96, 38, 0.22)' : 'rgba(255, 250, 224, 0.35)';
    ctx.beginPath();
    ctx.arc(px, py, 1 + rng() * 1.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

/** Draws a lush layered tropical grass patch with scalloped edges. */
function drawGrassPatch(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
): void {
  const outer = organicPolygon(cx, cy, rx, ry, seed + 2.1, 48, 0.16);
  const inner = organicPolygon(cx - 4, cy - 5, rx * 0.78, ry * 0.76, seed + 3.4, 42, 0.14);

  ctx.save();
  // Soft shadow on sand
  ctx.save();
  ctx.translate(4, 6);
  traceClosed(ctx, outer);
  ctx.fillStyle = 'rgba(92, 52, 16, 0.32)';
  ctx.fill();
  ctx.restore();

  // Deep grass base
  traceClosed(ctx, outer);
  const g = ctx.createRadialGradient(cx - rx * 0.2, cy - ry * 0.25, 6, cx, cy, Math.max(rx, ry) * 1.15);
  g.addColorStop(0, '#78C83C');
  g.addColorStop(0.55, '#4A9626');
  g.addColorStop(1, '#2B621A');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#1E4612';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Sunlit inner grass mound
  traceClosed(ctx, inner);
  ctx.fillStyle = 'rgba(155, 224, 72, 0.42)';
  ctx.fill();
  ctx.restore();
}

/** Draws a faceted 3/4 top-down coastal boulder with crisp lighting & moss. */
function drawBoulder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  seed: number,
  withWaterHalo = false,
): void {
  const rng = seededRand(seed * 31 + 7);
  ctx.save();
  ctx.translate(x, y);

  if (withWaterHalo) {
    // Shallow turquoise glow + white surf ring for sea rocks
    const surf = organicPolygon(0, 0, r + 15, r * 0.85 + 13, seed + 1.1, 32, 0.14);
    traceClosed(ctx, surf);
    ctx.fillStyle = 'rgba(56, 224, 232, 0.35)';
    ctx.fill();

    const foam = organicPolygon(0, 0, r + 6, r * 0.85 + 5, seed + 0.5, 32, 0.14);
    traceClosed(ctx, foam);
    ctx.fillStyle = 'rgba(240, 253, 255, 0.72)';
    ctx.fill();
  }

  // Ground / water shadow
  ctx.fillStyle = withWaterHalo ? 'rgba(6, 40, 72, 0.42)' : 'rgba(58, 36, 16, 0.38)';
  ctx.beginPath();
  ctx.ellipse(r * 0.16, r * 0.24, r * 1.05, r * 0.82, 0, 0, TAU);
  ctx.fill();

  // Main faceted rock silhouette
  const pts: Point[] = [];
  const sides = 8;
  for (let i = 0; i < sides; i += 1) {
    const a = (i / sides) * TAU + (rng() - 0.5) * 0.28;
    const rad = r * (0.82 + rng() * 0.26);
    pts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.86 });
  }

  traceClosed(ctx, pts);
  const rockGrad = ctx.createLinearGradient(-r, -r, r, r);
  rockGrad.addColorStop(0, '#CBD5E1');
  rockGrad.addColorStop(0.38, '#8E98A4');
  rockGrad.addColorStop(0.75, '#596370');
  rockGrad.addColorStop(1, '#333B46');
  ctx.fillStyle = rockGrad;
  ctx.fill();
  ctx.strokeStyle = '#1E242D';
  ctx.lineWidth = Math.max(2, r * 0.08);
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Sunlit top-left facet plane
  ctx.beginPath();
  ctx.moveTo(pts[0].x * 0.45, pts[0].y * 0.45);
  ctx.lineTo(pts[4].x * 0.72, pts[4].y * 0.72);
  ctx.lineTo(pts[5].x * 0.82, pts[5].y * 0.82);
  ctx.lineTo(pts[6].x * 0.76, pts[6].y * 0.76);
  ctx.lineTo(pts[7].x * 0.52, pts[7].y * 0.52);
  ctx.closePath();
  ctx.fillStyle = 'rgba(241, 245, 249, 0.42)';
  ctx.fill();

  // Facet ridge lines
  ctx.strokeStyle = 'rgba(30, 36, 45, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-r * 0.15, -r * 0.12);
  ctx.lineTo(pts[1].x * 0.82, pts[1].y * 0.82);
  ctx.moveTo(-r * 0.15, -r * 0.12);
  ctx.lineTo(pts[3].x * 0.82, pts[3].y * 0.82);
  ctx.moveTo(-r * 0.15, -r * 0.12);
  ctx.lineTo(pts[6].x * 0.78, pts[6].y * 0.78);
  ctx.stroke();

  // Small tropical moss accent
  if (rng() > 0.35) {
    ctx.fillStyle = 'rgba(101, 163, 13, 0.65)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.24, r * 0.18, r * 0.34, r * 0.2, 0.3, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

/** Draws a leafy tropical bush cluster (3/4 top-down). */
function drawBush(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number): void {
  const rng = seededRand(seed * 43 + 11);
  ctx.save();
  ctx.translate(x, y);

  // Drop shadow
  ctx.fillStyle = 'rgba(32, 48, 12, 0.35)';
  ctx.beginPath();
  ctx.ellipse(4, 6, r * 1.12, r * 0.86, 0, 0, TAU);
  ctx.fill();

  // Star-like pointed tropical leaves around base
  const leaves = 7;
  for (let i = 0; i < leaves; i += 1) {
    const a = (i / leaves) * TAU + rng() * 0.3;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? '#3E8B22' : '#58AA2C';
    ctx.strokeStyle = '#183C0E';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(r * 0.55, -r * 0.32, r * 1.12, 0);
    ctx.quadraticCurveTo(r * 0.55, r * 0.32, 0, 0);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Round bright foliage puffs on top
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * TAU + 0.5;
    const px = Math.cos(a) * r * 0.34;
    const py = Math.sin(a) * r * 0.28;
    const pr = r * 0.48;
    const g = ctx.createRadialGradient(px - pr * 0.3, py - pr * 0.3, 1, px, py, pr);
    g.addColorStop(0, '#BEF264');
    g.addColorStop(0.5, '#65A30D');
    g.addColorStop(1, '#2D6217');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#1A3E0F';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.restore();
}

/** Draws a lush 3/4 top-down tropical palm tree with curved segmented trunk & arched fronds. */
function drawPalmTree(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  scale: number,
  leanX: number,
  leanY: number,
  seed: number,
): void {
  const rng = seededRand(seed * 59 + 19);
  const topX = baseX + leanX * scale;
  const topY = baseY + leanY * scale;

  ctx.save();

  // Cast shadow on ground
  ctx.save();
  ctx.translate(topX + 16 * scale, topY + 22 * scale);
  ctx.fillStyle = 'rgba(20, 42, 14, 0.28)';
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * TAU + 0.2;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(24 * scale, 0, 26 * scale, 8 * scale, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Curved segmented wooden trunk
  const ctrlX = (baseX + topX) * 0.5 + leanX * 0.25 * scale;
  const ctrlY = (baseY + topY) * 0.5 - 10 * scale;
  const segments = 6;
  for (let i = 0; i < segments; i += 1) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const x0 = (1 - t0) * (1 - t0) * baseX + 2 * (1 - t0) * t0 * ctrlX + t0 * t0 * topX;
    const y0 = (1 - t0) * (1 - t0) * baseY + 2 * (1 - t0) * t0 * ctrlY + t0 * t0 * topY;
    const x1 = (1 - t1) * (1 - t1) * baseX + 2 * (1 - t1) * t1 * ctrlX + t1 * t1 * topX;
    const y1 = (1 - t1) * (1 - t1) * baseY + 2 * (1 - t1) * t1 * ctrlY + t1 * t1 * topY;
    const w = (12.5 - i * 1.15) * scale;

    ctx.strokeStyle = '#3B1F0B';
    ctx.lineWidth = w + 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.strokeStyle = i % 2 === 0 ? '#A1622E' : '#854D22';
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Crown of 7 overlapping arched palm fronds
  ctx.translate(topX, topY);
  const fronds = 7;
  const rotOffset = rng() * TAU;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < fronds; i += 1) {
      if (pass === 0 && i % 2 === 1) continue;
      if (pass === 1 && i % 2 === 0) continue;
      const a = rotOffset + (i / fronds) * TAU + (rng() - 0.5) * 0.2;
      const len = (46 + rng() * 14) * scale;
      const width = (15 + rng() * 3) * scale;

      ctx.save();
      ctx.rotate(a);

      // Frond blade gradient
      const fg = ctx.createLinearGradient(0, -width, len, width);
      fg.addColorStop(0, pass === 1 ? '#BEF264' : '#84CC16');
      fg.addColorStop(0.55, pass === 1 ? '#65A30D' : '#3F831E');
      fg.addColorStop(1, '#1E4D14');

      ctx.fillStyle = fg;
      ctx.strokeStyle = '#15360D';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.42, -width, len, 2 * scale);
      ctx.quadraticCurveTo(len * 0.48, width * 0.72, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sunlit center leaf rib
      ctx.strokeStyle = 'rgba(236, 252, 203, 0.72)';
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.quadraticCurveTo(len * 0.5, -width * 0.12, len * 0.88, 1.5 * scale);
      ctx.stroke();

      ctx.restore();
    }
  }

  // Coconuts tucked at crown center
  for (const [cx, cy] of [
    [-4 * scale, 2 * scale],
    [4 * scale, 3 * scale],
    [0, -3 * scale],
  ]) {
    ctx.fillStyle = '#5C3317';
    ctx.strokeStyle = '#291507';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.6 * scale, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/** Draws a 3/4 top-down wooden pirate pier / dock extending into the sea. */
function drawWoodenPier(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Water shadow & gentle foam around pier
  ctx.fillStyle = 'rgba(4, 34, 62, 0.42)';
  ctx.beginPath();
  ctx.roundRect(-8, -width * 0.5 + 10, length + 16, width + 6, 8);
  ctx.fill();

  // Support beams underneath
  ctx.fillStyle = '#4A2810';
  ctx.fillRect(0, -width * 0.44, length, 6);
  ctx.fillRect(0, width * 0.44 - 6, length, 6);

  // Individual timber planks
  const plankCount = Math.max(5, Math.floor(length / 13));
  const plankStep = length / plankCount;
  for (let i = 0; i < plankCount; i += 1) {
    const px = i * plankStep;
    const tone = i % 3 === 0 ? '#C68240' : i % 3 === 1 ? '#B57234' : '#A4632B';
    ctx.fillStyle = tone;
    ctx.strokeStyle = '#3F200B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px + 1, -width * 0.5, plankStep - 2, width, 2);
    ctx.fill();
    ctx.stroke();

    // Sunlit top bevel highlight on each plank
    ctx.fillStyle = 'rgba(255, 232, 185, 0.28)';
    ctx.fillRect(px + 3, -width * 0.5 + 2, plankStep - 6, 3);

    // Nail heads
    ctx.fillStyle = '#3B2210';
    ctx.beginPath();
    ctx.arc(px + plankStep * 0.5, -width * 0.34, 1.4, 0, TAU);
    ctx.arc(px + plankStep * 0.5, width * 0.34, 1.4, 0, TAU);
    ctx.fill();
  }

  // Round wooden pilings (mooring posts) with white water rings at outer end
  const posts: [number, number][] = [
    [6, -width * 0.52],
    [6, width * 0.52],
    [length * 0.52, -width * 0.52],
    [length * 0.52, width * 0.52],
    [length - 4, -width * 0.52],
    [length - 4, width * 0.52],
  ];
  for (const [px, py] of posts) {
    // Post body
    ctx.fillStyle = '#5C3214';
    ctx.strokeStyle = '#2B1406';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py + 4, 7.2, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Post cap (lighter cut wood)
    const cg = ctx.createRadialGradient(px - 2, py - 2, 1, px, py, 7);
    cg.addColorStop(0, '#E8B372');
    cg.addColorStop(0.65, '#B67738');
    cg.addColorStop(1, '#6D3E18');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(px, py, 6.8, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/** Draws a 3/4 top-down thatched-roof pirate beach hut (like Gambar 1 top-right). */
function drawThatchedHut(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Drop shadow on sand
  ctx.fillStyle = 'rgba(42, 24, 8, 0.38)';
  ctx.beginPath();
  ctx.ellipse(8, 22, 48, 32, 0, 0, TAU);
  ctx.fill();

  // Bamboo / timber walls
  ctx.fillStyle = '#8C5225';
  ctx.strokeStyle = '#331A09';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-30, 0, 60, 32, 4);
  ctx.fill();
  ctx.stroke();

  // Vertical bamboo wall slats
  ctx.strokeStyle = 'rgba(51, 26, 9, 0.5)';
  ctx.lineWidth = 1.5;
  for (let sx = -24; sx <= 24; sx += 8) {
    ctx.beginPath();
    ctx.moveTo(sx, 2);
    ctx.lineTo(sx, 31);
    ctx.stroke();
  }

  // Dark doorway opening facing bottom-left
  ctx.fillStyle = '#241206';
  ctx.beginPath();
  ctx.roundRect(-14, 12, 18, 20, [5, 5, 0, 0]);
  ctx.fill();

  // Wooden door step
  ctx.fillStyle = '#C88948';
  ctx.strokeStyle = '#3A1E0A';
  ctx.lineWidth = 1.8;
  ctx.fillRect(-16, 30, 22, 6);
  ctx.strokeRect(-16, 30, 22, 6);

  // Layered pitched golden straw roof
  const roofGrad = ctx.createLinearGradient(-44, -44, 44, 18);
  roofGrad.addColorStop(0, '#FEF08A');
  roofGrad.addColorStop(0.45, '#EAB308');
  roofGrad.addColorStop(0.85, '#B45309');
  roofGrad.addColorStop(1, '#78350F');
  ctx.fillStyle = roofGrad;
  ctx.strokeStyle = '#451A03';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(0, -44);
  ctx.lineTo(44, -4);
  ctx.lineTo(36, 14);
  ctx.lineTo(-36, 14);
  ctx.lineTo(-44, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Straw thatch texture lines radiating from roof peak
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.48)';
  ctx.lineWidth = 1.6;
  for (let i = -5; i <= 5; i += 1) {
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(i * 7.2, 12);
    ctx.stroke();
  }

  // Highlighted bamboo ridge cap on top
  ctx.fillStyle = '#FDE047';
  ctx.strokeStyle = '#713F12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -42, 10, 5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/** Draws a wooden barrel & crates prop cluster. */
function drawBarrelAndCrates(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);

  // Wooden crate
  ctx.fillStyle = 'rgba(42, 24, 8, 0.34)';
  ctx.fillRect(-18, 4, 22, 22);
  ctx.fillStyle = '#B87638';
  ctx.strokeStyle = '#3E200B';
  ctx.lineWidth = 2;
  ctx.fillRect(-20, 0, 20, 20);
  ctx.strokeRect(-20, 0, 20, 20);
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.lineTo(0, 20);
  ctx.moveTo(0, 0);
  ctx.lineTo(-20, 20);
  ctx.stroke();

  // Rum barrel
  ctx.fillStyle = 'rgba(42, 24, 8, 0.38)';
  ctx.beginPath();
  ctx.ellipse(15, 16, 13, 11, 0, 0, TAU);
  ctx.fill();

  const bg = ctx.createRadialGradient(8, 2, 2, 12, 8, 15);
  bg.addColorStop(0, '#C98544');
  bg.addColorStop(0.65, '#8A4F1E');
  bg.addColorStop(1, '#4C270D');
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#2B1406';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(12, 8, 12, 14, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // Iron barrel hoops
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(1, 3);
  ctx.quadraticCurveTo(12, 7, 23, 3);
  ctx.moveTo(1, 13);
  ctx.quadraticCurveTo(12, 17, 23, 13);
  ctx.stroke();

  ctx.restore();
}

/** Draws a gleaming golden pirate treasure chest. */
function drawTreasureChest(ctx: CanvasRenderingContext2D, x: number, y: number, angle = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  ctx.fillStyle = 'rgba(40, 22, 6, 0.42)';
  ctx.beginPath();
  ctx.roundRect(-19, -10, 42, 28, 5);
  ctx.fill();

  // Chest wooden body
  ctx.fillStyle = '#8B4513';
  ctx.strokeStyle = '#2C1104';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-20, -14, 40, 26, 4);
  ctx.fill();
  ctx.stroke();

  // Gold straps & trim
  ctx.fillStyle = '#FACC15';
  ctx.fillRect(-14, -14, 6, 26);
  ctx.fillRect(8, -14, 6, 26);
  ctx.strokeStyle = '#854D0E';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-20, -14, 40, 26);

  // Gleaming lock clasp
  ctx.fillStyle = '#FEF08A';
  ctx.strokeStyle = '#713F12';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(-5, -4, 10, 10, 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/** Draws a weathered iron ship anchor resting on beach sand. */
function drawAnchor(ctx: CanvasRenderingContext2D, x: number, y: number, angle = 0.4): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(0, 14);
  ctx.moveTo(-9, -8);
  ctx.lineTo(9, -8);
  ctx.moveTo(-13, 6);
  ctx.quadraticCurveTo(0, 20, 13, 6);
  ctx.stroke();

  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(0, 14);
  ctx.moveTo(-9, -8);
  ctx.lineTo(9, -8);
  ctx.moveTo(-13, 6);
  ctx.quadraticCurveTo(0, 20, 13, 6);
  ctx.stroke();

  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, -19, 4, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/** Draws the dramatic rocky waterfall cliff & dark pirate cave on the bottom-left island (Gambar 1). */
function drawWaterfallCliffAndCave(ctx: CanvasRenderingContext2D): void {
  ctx.save();

  // Rocky cliff mass along bottom-left
  drawBoulder(ctx, 56, 756, 56, 11.2);
  drawBoulder(ctx, 118, 728, 44, 12.5);
  drawBoulder(ctx, 168, 792, 48, 13.8);
  drawBoulder(ctx, 48, 845, 58, 14.3);
  drawBoulder(ctx, 125, 868, 52, 15.1);

  // Dark pirate cave opening nestled in the cliff
  ctx.save();
  const caveGrad = ctx.createRadialGradient(148, 836, 4, 148, 836, 42);
  caveGrad.addColorStop(0, '#07090D');
  caveGrad.addColorStop(0.65, '#181E27');
  caveGrad.addColorStop(1, 'rgba(30, 38, 48, 0)');
  ctx.fillStyle = caveGrad;
  ctx.beginPath();
  ctx.ellipse(148, 836, 36, 44, -0.2, 0, TAU);
  ctx.fill();

  ctx.fillStyle = '#090C11';
  ctx.beginPath();
  ctx.ellipse(150, 840, 24, 30, -0.15, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Cascading blue-white waterfall pouring down the left cliff face
  const wfGrad = ctx.createLinearGradient(58, 742, 62, 886);
  wfGrad.addColorStop(0, '#E0F2FE');
  wfGrad.addColorStop(0.3, '#38BDF8');
  wfGrad.addColorStop(0.75, '#0EA5E9');
  wfGrad.addColorStop(1, '#BAE6FD');
  ctx.fillStyle = wfGrad;
  ctx.beginPath();
  ctx.moveTo(46, 748);
  ctx.lineTo(74, 748);
  ctx.lineTo(78, 885);
  ctx.lineTo(42, 885);
  ctx.closePath();
  ctx.fill();

  // Vertical water streaks
  ctx.strokeStyle = 'rgba(240, 249, 255, 0.78)';
  ctx.lineWidth = 2.4;
  for (const sx of [51, 59, 67]) {
    ctx.beginPath();
    ctx.moveTo(sx, 752);
    ctx.lineTo(sx + 1, 880);
    ctx.stroke();
  }

  // Foamy waterfall crest & splash mist at top
  ctx.fillStyle = 'rgba(240, 253, 255, 0.9)';
  ctx.beginPath();
  ctx.ellipse(60, 748, 19, 8, 0, 0, TAU);
  ctx.fill();

  ctx.restore();
}

/** Draws a small pirate skull flag planted on the central island. */
function drawPirateFlag(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);

  // Pole shadow
  ctx.strokeStyle = 'rgba(30, 18, 8, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(26, 12);
  ctx.stroke();

  // Wooden pole
  ctx.strokeStyle = '#4A2810';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.lineTo(0, -40);
  ctx.stroke();

  // Waving black pirate flag
  ctx.fillStyle = '#111827';
  ctx.strokeStyle = '#030712';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -39);
  ctx.quadraticCurveTo(16, -44, 30, -36);
  ctx.lineTo(27, -21);
  ctx.quadraticCurveTo(15, -26, 0, -22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tiny white skull emblem
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(14, -31, 4, 0, TAU);
  ctx.fill();
  ctx.fillRect(12, -28, 4, 2.5);

  ctx.restore();
}

/**
 * Pre-renders all 3/4 top-down realistic tropical islands and sea rocks onto a
 * cached 1600×900 offscreen canvas for crisp 60 FPS gameplay.
 */
export function createIslandsLayerCanvas(map: GameMap): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD_WIDTH;
  canvas.height = WORLD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // ------------------------------------------------------------------
  // 1. TOP-LEFT ISLAND: Tropical Palm Grove & Coastal Boulders
  // ------------------------------------------------------------------
  drawIslandBase(ctx, 138, 112, 165, 130, 1.3);
  drawGrassPatch(ctx, 118, 92, 92, 68, 1.8);
  drawBoulder(ctx, 168, 108, 34, 2.1);
  drawBoulder(ctx, 218, 168, 22, 2.7);
  drawBush(ctx, 88, 136, 20, 3.1);
  drawBush(ctx, 136, 152, 17, 3.6);
  drawBush(ctx, 198, 72, 16, 4.1);
  drawBush(ctx, 186, 192, 13, 4.5);
  drawPalmTree(ctx, 78, 96, 0.92, -18, -32, 5.1);
  drawPalmTree(ctx, 128, 86, 1.05, -14, -44, 5.7);
  drawPalmTree(ctx, 194, 78, 0.94, 18, -32, 6.2);

  // ------------------------------------------------------------------
  // 2. TOP-RIGHT ISLAND: Pirate Wooden Pier, Thatched Hut & Crates
  // ------------------------------------------------------------------
  drawIslandBase(ctx, 1435, 138, 182, 136, 2.4);
  drawGrassPatch(ctx, 1495, 96, 86, 62, 2.9);
  drawBoulder(ctx, 1365, 86, 36, 3.3);
  drawBoulder(ctx, 1534, 214, 30, 3.8);
  drawBoulder(ctx, 1270, 186, 17, 4.2, true);
  drawBush(ctx, 1326, 112, 17, 4.7);
  drawBush(ctx, 1554, 142, 21, 5.2);
  drawBush(ctx, 1506, 232, 15, 5.6);
  drawWoodenPier(ctx, 1408, 182, 2.38, 118, 42);
  drawThatchedHut(ctx, 1492, 92, 1.04);
  drawBarrelAndCrates(ctx, 1492, 146);
  drawPalmTree(ctx, 1544, 84, 0.92, 16, -28, 6.8);

  // ------------------------------------------------------------------
  // 3. BOTTOM-LEFT ISLAND: Waterfall Cliff, Dark Pirate Cave & Cove
  // ------------------------------------------------------------------
  drawIslandBase(ctx, 148, 784, 182, 140, 3.5);
  drawGrassPatch(ctx, 216, 816, 78, 64, 4.1);
  drawWaterfallCliffAndCave(ctx);
  drawBoulder(ctx, 198, 706, 28, 7.1);
  drawBoulder(ctx, 326, 742, 24, 7.6, true);
  drawBush(ctx, 234, 756, 22, 8.1);
  drawBush(ctx, 198, 868, 18, 8.4);
  drawPalmTree(ctx, 236, 838, 1.04, 24, -36, 8.9);
  drawPalmTree(ctx, 266, 878, 0.92, 26, -26, 9.4);

  // ------------------------------------------------------------------
  // 4. BOTTOM-RIGHT ISLAND: Treasure Cove, Chest & Anchor
  // ------------------------------------------------------------------
  drawIslandBase(ctx, 1468, 782, 166, 134, 4.6);
  drawGrassPatch(ctx, 1486, 814, 96, 72, 5.1);
  drawBoulder(ctx, 1396, 748, 28, 10.1);
  drawBoulder(ctx, 1546, 726, 16, 10.6);
  drawBush(ctx, 1446, 718, 16, 11.1);
  drawBush(ctx, 1430, 818, 22, 11.5);
  drawBush(ctx, 1510, 846, 24, 11.9);
  drawTreasureChest(ctx, 1448, 772, -0.22);
  drawAnchor(ctx, 1378, 796, 0.45);
  drawPalmTree(ctx, 1492, 846, 1.0, 14, -34, 12.4);
  drawPalmTree(ctx, 1554, 814, 0.96, -12, -32, 12.9);

  // ------------------------------------------------------------------
  // 5. CENTRAL PIRATE ATOLL: Tactical Cover Island in Center Sea
  // ------------------------------------------------------------------
  drawIslandBase(ctx, 800, 450, 118, 82, 6.4);
  drawGrassPatch(ctx, 796, 444, 62, 42, 6.9);
  drawBoulder(ctx, 846, 434, 24, 13.4);
  drawBoulder(ctx, 738, 466, 18, 13.9);
  drawBush(ctx, 770, 466, 16, 14.3);
  drawBush(ctx, 826, 468, 14, 14.7);
  drawBarrelAndCrates(ctx, 806, 474);
  drawAnchor(ctx, 864, 474, -0.35);
  drawPirateFlag(ctx, 826, 418);
  drawPalmTree(ctx, 776, 438, 0.96, -18, -36, 15.2);
  drawPalmTree(ctx, 806, 432, 0.86, 16, -30, 15.8);

  // ------------------------------------------------------------------
  // 6. SCATTERED SEA ROCKS (from map.rocks, 1:1 collider match)
  // ------------------------------------------------------------------
  for (const rock of map.rocks) {
    drawSeaRock(ctx, rock);
  }

  return canvas;
}

function drawSeaRock(ctx: CanvasRenderingContext2D, rock: Rock): void {
  drawBoulder(ctx, rock.x, rock.y, rock.r, rock.seed, true);
}

/**
 * Draws lightweight animated shoreline shimmer & waterfall splash mist on top
 * of the cached islands layer each frame.
 */
export function drawAnimatedIslandDetails(ctx: CanvasRenderingContext2D, t: number): void {
  ctx.save();

  // Animated waterfall shimmer & splash foam on bottom-left island
  const pulse = 0.5 + 0.5 * Math.sin(t * 6.5);
  ctx.strokeStyle = `rgba(240, 253, 255, ${0.42 + pulse * 0.35})`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    const offset = ((t * 95 + i * 44) % 120);
    const sx = 50 + i * 9;
    const sy = 754 + offset;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + 1, Math.min(882, sy + 18));
    ctx.stroke();
  }

  // Waterfall plunge pool mist ring
  const mistR = 18 + Math.sin(t * 4.2) * 4;
  ctx.fillStyle = `rgba(224, 247, 255, ${0.35 + pulse * 0.25})`;
  ctx.beginPath();
  ctx.ellipse(60, 884, mistR * 1.45, mistR * 0.55, 0, 0, TAU);
  ctx.fill();

  ctx.restore();
}
