/** Latar laut prosedural untuk Trap Arena: tajam di resolusi berapa pun, tanpa aset gambar. */
const TAU = Math.PI * 2;
const hash = (n: number): number => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const sat = (t: number): number => Math.max(0, Math.min(1, t));

const noise = (x: number, y: number): number => {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) => hash(a * 57 + b * 131);
  return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v);
};
const fbm = (x: number, y: number): number =>
  noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15;

const makeCanvas = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
};

/** Ubin jaring cahaya (caustic) yang menyambung tanpa sambungan. */
let caustic: HTMLCanvasElement | null = null;
const causticTile = (): HTMLCanvasElement => {
  if (caustic) return caustic;
  const S = 256, N = 5, cell = S / N;
  const c = makeCanvas(S, S), g = c.getContext('2d')!, img = g.createImageData(S, S);
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) {
    const wx = x + Math.sin((y / S) * TAU * 3) * 6, wy = y + Math.sin((x / S) * TAU * 2) * 6;
    let a = 1e9, b = 1e9;
    const ci = Math.floor(wx / cell), cj = Math.floor(wy / cell);
    for (let i = ci - 1; i <= ci + 1; i += 1) for (let j = cj - 1; j <= cj + 1; j += 1) {
      const id = ((i + N) % N) * 17 + ((j + N) % N);
      const d = Math.hypot(wx - (i + hash(id)) * cell, wy - (j + hash(id + 99)) * cell);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    const o = (y * S + x) * 4;
    img.data[o] = 190; img.data[o + 1] = 245; img.data[o + 2] = 255;
    img.data[o + 3] = Math.pow(1 - sat((b - a) / (cell * 0.45)), 3) * 255;
  }
  g.putImageData(img, 0, 0);
  return (caustic = c);
};

const drawRock = (g: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number): void => {
  const path = (dx: number, dy: number, k: number) => {
    g.beginPath();
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * TAU, d = r * k * (0.75 + hash(seed + i) * 0.45);
      g.lineTo(x + dx + Math.cos(a) * d, y + dy + Math.sin(a) * d * 0.75);
    }
    g.closePath();
  };
  path(r * 0.25, r * 0.3, 1.05); g.fillStyle = 'rgba(0,30,40,0.35)'; g.fill();
  const f = g.createLinearGradient(x - r, y - r, x + r, y + r);
  f.addColorStop(0, '#b8b2a2'); f.addColorStop(0.5, '#77736a'); f.addColorStop(1, '#3d3c39');
  path(0, 0, 1); g.fillStyle = f; g.fill();
  path(-r * 0.15, -r * 0.18, 0.55); g.fillStyle = 'rgba(255,250,235,0.16)'; g.fill();
};

const drawPalm = (g: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number): void => {
  for (const [dx, dy, shadow] of [[r * 0.3, r * 0.35, 1], [0, 0, 0]]) {
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * TAU + hash(seed + i) * 0.5, len = r * (0.85 + hash(seed + i * 3) * 0.35);
      for (let k = 1; k <= 14; k += 1) {
        const t = k / 14, px = x + dx + Math.cos(a) * len * t, py = y + dy + Math.sin(a) * len * t + len * 0.25 * t * t;
        const leaf = len * 0.24 * (1 - t * 0.75);
        g.strokeStyle = shadow ? 'rgba(0,35,20,0.22)' : k % 2 ? '#3f8a2e' : '#72b23a';
        g.lineWidth = Math.max(1, r * 0.035);
        for (const s of [-1, 1]) {
          g.beginPath(); g.moveTo(px, py);
          g.lineTo(px + Math.cos(a + s * 0.95) * leaf, py + Math.sin(a + s * 0.95) * leaf); g.stroke();
        }
      }
    }
  }
  g.fillStyle = '#6b4a24';
  for (let i = 0; i < 3; i += 1) { g.beginPath(); g.arc(x + Math.cos(i * 2.1) * r * 0.09, y + Math.sin(i * 2.1) * r * 0.09, r * 0.09, 0, TAU); g.fill(); }
};

/** Air, pantai di empat sudut, batu, dan palem. Dilukis sekali per ukuran layar. */
export const paintSea = (w: number, h: number, dpr: number): HTMLCanvasElement => {
  const k = Math.min(dpr, 2, Math.sqrt(4_200_000 / Math.max(1, w * h)));
  const c = makeCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), g = c.getContext('2d')!;
  // Lapisan gradien laut & pantai pasir dirender hemat piksel lalu diskalakan halus,
  // sedangkan batu, palem, dan terumbu karang digambar vektor penuh pada resolusi HD.
  const kBase = Math.min(0.85, Math.sqrt(420_000 / Math.max(1, w * h)));
  const bw = Math.max(1, Math.round(w * kBase));
  const bh = Math.max(1, Math.round(h * kBase));
  const baseCanvas = makeCanvas(bw, bh);
  const bg = baseCanvas.getContext('2d')!;
  const img = bg.createImageData(bw, bh);
  const unit = Math.min(w, h), reach = unit * 0.27;
  for (let py = 0; py < bh; py += 1) for (let px = 0; px < bw; px += 1) {
    const x = px / kBase, y = py / kBase;
    const ex = Math.min(x, w - x), ey = Math.min(y, h - y);
    const d = Math.hypot(ex, ey * 1.25) - reach + (fbm(x / 55, y / 55) - 0.5) * unit * 0.16;
    const grain = hash(px * 3.1 + py * 517) - 0.5;
    const depth = sat(d / (unit * 0.32)), swell = (fbm(x / 90, y / 40) - 0.5) * 34;
    let r = mix(52, 8, depth) + swell * 0.3, gr = mix(196, 98, depth) + swell, b = mix(194, 150, depth) + swell;
    if (d < 0) {
      const wet = sat(-d / 18);
      r = mix(172, 236, wet) + grain * 28; gr = mix(150, 211, wet) + grain * 26; b = mix(108, 156, wet) + grain * 22;
      const green = sat((-d - reach * 0.32 + (fbm(x / 18, y / 18) - 0.5) * 30) / 8);
      const lum = fbm(x / 9, y / 9) + (noise((x - 3) / 9, (y - 3) / 9) - noise(x / 9, y / 9)) * 0.5;
      r = mix(r, 14 + lum * 74, green); gr = mix(gr, 52 + lum * 122, green); b = mix(b, 20 + lum * 36, green);
    }
    const foam = Math.max(0, 1 - Math.abs(d - 3) / 6) * fbm(x / 7, y / 7) * 1.6 + Math.max(0, 1 - Math.abs(d - 20) / 4) * 0.3;
    const f = sat(foam), o = (py * bw + px) * 4;
    img.data[o] = mix(r, 240, f); img.data[o + 1] = mix(gr, 252, f); img.data[o + 2] = mix(b, 252, f); img.data[o + 3] = 255;
  }
  bg.putImageData(img, 0, 0);
  g.scale(k, k);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(baseCanvas, 0, 0, w, h);
  [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([cx, cy], n) => {
    const at = (u: number, v: number): [number, number] => [cx ? w - u * reach : u * reach, cy ? h - v * reach : v * reach];
    drawRock(g, ...at(0.82, 0.3), reach * 0.13, n * 11);
    drawRock(g, ...at(1.02, 0.16), reach * 0.08, n * 23);
    drawRock(g, ...at(0.2, 0.9), reach * 0.07, n * 37);
    drawPalm(g, ...at(0.3, 0.34), reach * 0.34, n * 41);
    drawPalm(g, ...at(0.1, 0.6), reach * 0.25, n * 53);
  });
  // Terumbu karang dan batu karang di perairan dangkal.
  const corals = ['#e0718a', '#e8934a', '#9a6fb8', '#5fa866'];
  for (let n = 0; n < 4; n += 1) {
    const left = n % 2 === 0, top = n < 2;
    const cx = left ? reach * 1.2 : w - reach * 1.2, cy = top ? reach * 0.75 : h - reach * 0.75;
    for (let i = 0; i < 16; i += 1) {
      const x = cx + (hash(n * 31 + i) - 0.5) * reach * 0.9, y = cy + (hash(n * 47 + i * 3) - 0.5) * reach * 0.6;
      g.strokeStyle = g.fillStyle = corals[(n + i) % 4];
      g.globalAlpha = 0.6; g.lineWidth = Math.max(1.5, reach * 0.014); g.lineCap = 'round';
      for (let j = 0; j < 5; j += 1) {
        const a = -Math.PI / 2 + (j - 2) * 0.45, len = reach * (0.04 + hash(i * 5 + j) * 0.035);
        const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
        g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
        g.beginPath(); g.arc(ex, ey, g.lineWidth * 0.75, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
    }
    drawRock(g, cx + reach * (left ? 0.3 : -0.3), cy, reach * 0.06, n * 71);
  }
  return c;
};

const causticPatterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

/** Kilau caustic yang bergeser pelan di atas air (satu pass ter-cache agar ringan). */
export const drawCaustics = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, time: number, alpha: number): void => {
  if (w <= 0 || h <= 0 || alpha <= 0) return;
  let pattern = causticPatterns.get(ctx);
  if (!pattern) {
    const created = ctx.createPattern(causticTile(), 'repeat');
    if (!created) return;
    causticPatterns.set(ctx, created);
    pattern = created;
  }
  const ox = ((time * 9) % 256) - 256;
  const oy = ((time * 5) % 256) - 256;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = pattern;
  ctx.translate(ox, oy);
  ctx.fillRect(x - ox, y - oy, w + 256, h + 256);
  ctx.restore();
};

const whirls: HTMLCanvasElement[] = [];
const whirlSprite = (cursed: boolean): HTMLCanvasElement => {
  const n = cursed ? 1 : 0;
  if (whirls[n]) return whirls[n];
  const S = 256, c = makeCanvas(S, S), g = c.getContext('2d')!, img = g.createImageData(S, S);
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) {
    const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2), d = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx) + d * 6.5;
    const streak = fbm(Math.cos(a) * 3 + d * 5, Math.sin(a) * 3 + d * 5);
    const arm = Math.pow(0.5 + 0.5 * Math.sin(a * 4 + streak * 5), 3);
    const foam = sat(arm * streak * 2.2) * sat((d - 0.14) * 5);
    const eye = sat((d - 0.08) / 0.45);
    const warm = cursed ? sat((Math.sin(a * 2 + 1) - 0.4) * 2) * foam : 0;
    const o = (y * S + x) * 4;
    img.data[o] = mix(mix(1 + 18 * eye, 236, foam), 245, warm);
    img.data[o + 1] = mix(mix(14 + 76 * eye, 250, foam), 148, warm);
    img.data[o + 2] = mix(mix(30 + 100 * eye, 255, foam), 60, warm);
    img.data[o + 3] = sat((1 - d + (streak - 0.5) * 0.25) * 4) * 255;
  }
  g.putImageData(img, 0, 0);
  return (whirls[n] = c);
};

export const drawWhirlpool = (ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, angle: number, cursed: boolean): void => {
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-angle);
  ctx.drawImage(whirlSprite(cursed), -radius, -radius, radius * 2, radius * 2);
  ctx.restore();
};

const FENCE_COLORS = ['#e2432f', '#f2c12e', '#3fae45', '#2f74d0'] as const;
let fenceStaticCanvas: HTMLCanvasElement | null = null;
let fenceStaticKey = '';
let fencePad = 0;
let buoySprites: HTMLCanvasElement[] = [];
let buoySpriteKey = '';

const getBuoySprites = (pr: number, dpr: number): HTMLCanvasElement[] => {
  const key = `${pr.toFixed(2)}@${dpr.toFixed(2)}`;
  if (buoySprites.length === 4 && buoySpriteKey === key) return buoySprites;
  const radius = pr * 0.85;
  const logical = Math.ceil(radius * 2 + 4);
  const px = Math.max(2, Math.ceil(logical * dpr));
  buoySprites = FENCE_COLORS.map((color) => {
    const c = makeCanvas(px, px);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cx = logical / 2;
    const cy = logical / 2;
    const ball = g.createRadialGradient(cx - pr * 0.3, cy - pr * 0.3, 0, cx, cy, pr);
    ball.addColorStop(0, '#fff3d8');
    ball.addColorStop(0.35, color);
    ball.addColorStop(1, '#3a1d14');
    g.fillStyle = ball;
    g.beginPath();
    g.arc(cx, cy, pr * 0.8, 0, TAU);
    g.fill();
    return c;
  });
  buoySpriteKey = key;
  return buoySprites;
};

/** Tiang kayu, tali, dan pelampung mengelilingi arena (bagian statis di-cache HD). */
export const drawFence = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, cells: number, time: number, dpr = 1): void => {
  const t = size / cells, off = Math.max(5, t * 0.09), pr = Math.max(4, t * 0.09);
  const x0 = x - off, y0 = y - off, len = size + off * 2, step = len / cells;
  const pad = Math.ceil(off + pr * 3 + 4);
  const key = `${size.toFixed(2)}:${cells}:${dpr.toFixed(2)}`;
  const logicalW = len + pad * 2;

  if (!fenceStaticCanvas || fenceStaticKey !== key) {
    const px = Math.max(4, Math.ceil(logicalW * dpr));
    const c = makeCanvas(px, px);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = 'round';
    const sx0 = pad;
    const sy0 = pad;
    const sides = [
      (d: number, s: number) => [sx0 + d, sy0 - s],
      (d: number, s: number) => [sx0 + len + s, sy0 + d],
      (d: number, s: number) => [sx0 + len - d, sy0 + len + s],
      (d: number, s: number) => [sx0 - s, sy0 + len - d],
    ];
    sides.forEach((at) => {
      for (let i = 0; i < cells; i += 1) {
        const a = at(i * step, 0), m = at((i + 0.5) * step, -pr), b = at((i + 1) * step, 0);
        for (const [color, width, dy] of [['rgba(0,35,55,0.35)', 0.6, pr * 0.8], ['#7a5a32', 0.55, 0], ['#d9b878', 0.3, -1]] as const) {
          g.strokeStyle = color; g.lineWidth = pr * width;
          g.beginPath(); g.moveTo(a[0], a[1] + dy); g.quadraticCurveTo(m[0], m[1] + dy, b[0], b[1] + dy); g.stroke();
        }
      }
      for (let i = 0; i < cells; i += 1) {
        const [pxPost, pyPost] = at(i * step, 0);
        const wood = g.createLinearGradient(pxPost - pr, 0, pxPost + pr, 0);
        wood.addColorStop(0, '#c08a50'); wood.addColorStop(0.5, '#8a5a2e'); wood.addColorStop(1, '#43290f');
        g.fillStyle = 'rgba(0,35,55,0.35)'; g.beginPath(); g.ellipse(pxPost + pr * 0.6, pyPost + pr, pr, pr * 0.6, 0, 0, TAU); g.fill();
        g.fillStyle = wood; g.fillRect(pxPost - pr * 0.75, pyPost - pr, pr * 1.5, pr * 2);
        g.fillStyle = '#d9ab70'; g.beginPath(); g.ellipse(pxPost, pyPost - pr, pr * 0.75, pr * 0.4, 0, 0, TAU); g.fill();
      }
    });
    fenceStaticCanvas = c;
    fenceStaticKey = key;
    fencePad = pad;
  }

  ctx.drawImage(fenceStaticCanvas, x0 - fencePad, y0 - fencePad, logicalW, logicalW);

  const buoys = getBuoySprites(pr, dpr);
  const buoyLogical = buoys[0].width / dpr;
  const half = buoyLogical / 2;
  const sides = [
    (d: number, s: number) => [x0 + d, y0 - s],
    (d: number, s: number) => [x0 + len + s, y0 + d],
    (d: number, s: number) => [x0 + len - d, y0 + len + s],
    (d: number, s: number) => [x0 - s, y0 + len - d],
  ];
  sides.forEach((at, side) => {
    for (let i = 0; i < cells; i += 2) {
      const [bx, by] = at((i + 0.5) * step, pr * 1.5);
      const yy = by + Math.sin(time * 2 + side + i) * pr * 0.15;
      const sprite = buoys[(side + i / 2) % 4];
      ctx.drawImage(sprite, bx - half, yy - half, buoyLogical, buoyLogical);
    }
  });
};
