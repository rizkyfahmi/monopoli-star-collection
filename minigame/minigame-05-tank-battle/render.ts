import { cellAt } from './map';
import { CELL_VOID, CELL_WALL } from './types';
import type { BoardGeometry, Bullet, GameState, Particle, Tank } from './types';

export interface RenderOptions {
  width: number;
  height: number;
  dpr: number;
  time: number;
  topInset: number;
  bottomInset: number;
  leftInset: number;
  rightInset: number;
}

const TAU = Math.PI * 2;
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Acak deterministik 0..1 per sel supaya dekorasi tidak berkedip. */
const hash = (a: number, b: number, k: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

const mixHex = (a: string, b: string, t: number): string => {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r},${g},${bl})`;
};

const SAND_A = '#DCC28F';
const SAND_B = '#CDB07A';

/**
 * Renderer canvas untuk Tank Battle Arena. Latar jurang dan peta digambar ke layer
 * offscreen yang di-cache; hanya tank, peluru, partikel, dan peringatan runtuh yang
 * digambar ulang setiap frame.
 */
export class TankBattleRenderer {
  private bgLayer: HTMLCanvasElement | null = null;

  private bgKey = '';

  private mapLayer: HTMLCanvasElement | null = null;

  private mapKey = '';

  getGeometry(state: GameState, opts: RenderOptions): BoardGeometry {
    const availW = Math.max(40, opts.width - opts.leftInset - opts.rightInset);
    const availH = Math.max(40, opts.height - opts.topInset - opts.bottomInset);
    const cell = Math.max(8, Math.min(availW / state.map.cols, availH / (state.map.rows + 0.5)));
    return {
      boardX: opts.leftInset + (availW - cell * state.map.cols) / 2,
      boardY: opts.topInset + (availH - cell * (state.map.rows + 0.5)) / 2,
      cell,
    };
  }

  draw(ctx: CanvasRenderingContext2D, state: GameState, opts: RenderOptions): BoardGeometry {
    const geo = this.getGeometry(state, opts);
    const { width, height } = opts;
    ctx.setTransform(opts.dpr, 0, 0, opts.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const bg = this.getLayer('bg', opts, `${width}x${height}x${opts.dpr}`, (c) => this.paintBackground(c, width, height));
    if (bg) ctx.drawImage(bg, 0, 0, width, height);
    else this.paintBackground(ctx, width, height);

    ctx.save();
    if (state.shake > 0.05) {
      const m = state.shake * geo.cell * 0.012;
      ctx.translate((Math.random() - 0.5) * 2 * m, (Math.random() - 0.5) * 2 * m);
    }

    const mapKey = `${width}x${height}x${opts.dpr}|${geo.boardX.toFixed(1)}|${geo.boardY.toFixed(1)}|${geo.cell.toFixed(2)}|${state.mapVersion}|${state.round}`;
    const layer = this.getLayer('map', opts, mapKey, (c) => this.paintMap(c, state, geo));
    if (layer) ctx.drawImage(layer, 0, 0, width, height);
    else this.paintMap(ctx, state, geo);

    this.paintCrumbleWarnings(ctx, state, geo, opts.time);
    this.paintWrecks(ctx, state, geo, opts.time);
    this.paintParticles(ctx, state, geo, 'under');
    for (const tank of state.tanks) {
      if (tank.alive || (tank.cause === 'fell' && tank.deathAge < 0.9)) this.paintTank(ctx, tank, state, geo, opts.time);
    }
    for (const bullet of state.bullets) this.paintBullet(ctx, bullet, geo);
    this.paintParticles(ctx, state, geo, 'over');
    for (const tank of state.tanks) {
      if (tank.alive) this.paintTankHud(ctx, tank, geo, opts.time);
    }
    ctx.restore();

    this.paintOverlay(ctx, state, opts);
    return geo;
  }

  /* --------------------------- layer cache --------------------------- */

  private getLayer(
    which: 'bg' | 'map',
    opts: RenderOptions,
    key: string,
    paint: (ctx: CanvasRenderingContext2D) => void,
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const cached = which === 'bg' ? this.bgLayer : this.mapLayer;
    const cachedKey = which === 'bg' ? this.bgKey : this.mapKey;
    if (cached && cachedKey === key) return cached;
    const canvas = cached ?? document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(opts.width * opts.dpr));
    canvas.height = Math.max(1, Math.round(opts.height * opts.dpr));
    const c = canvas.getContext('2d');
    if (!c) return null;
    c.setTransform(opts.dpr, 0, 0, opts.dpr, 0, 0);
    c.clearRect(0, 0, opts.width, opts.height);
    paint(c);
    if (which === 'bg') {
      this.bgLayer = canvas;
      this.bgKey = key;
    } else {
      this.mapLayer = canvas;
      this.mapKey = key;
    }
    return canvas;
  }

  /* ------------------------------ latar ------------------------------ */

  /** Jurang gelap berkabut di sekeliling dataran. */
  private paintBackground(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, '#2A1B2E');
    g.addColorStop(0.55, '#170E1D');
    g.addColorStop(1, '#0B0610');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    // Lapisan batuan di dasar jurang.
    for (let i = 0; i < 34; i += 1) {
      const y = (i / 34) * height + hash(i, 1, 1) * 18;
      ctx.strokeStyle = `rgba(${90 + hash(i, 2, 2) * 40},${50 + hash(i, 3, 3) * 30},${70 + hash(i, 4, 4) * 30},0.10)`;
      ctx.lineWidth = 1 + hash(i, 5, 5) * 2.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= width; x += 40) {
        ctx.lineTo(x, y + Math.sin(x * 0.015 + i) * 5);
      }
      ctx.stroke();
    }

    // Kabut hangat dari dasar jurang.
    for (let i = 0; i < 16; i += 1) {
      const x = hash(i, 7, 7) * width;
      const y = height * (0.45 + hash(i, 8, 8) * 0.6);
      const r = Math.max(width, height) * (0.12 + hash(i, 9, 9) * 0.16);
      const f = ctx.createRadialGradient(x, y, 0, x, y, r);
      f.addColorStop(0, 'rgba(210,110,70,0.10)');
      f.addColorStop(1, 'rgba(210,110,70,0)');
      ctx.fillStyle = f;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const v = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.3, width / 2, height / 2, Math.hypot(width, height) * 0.62);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, width, height);
  }

  /* ------------------------------- peta ------------------------------ */

  private paintMap(ctx: CanvasRenderingContext2D, state: GameState, geo: BoardGeometry): void {
    const { map } = state;
    const { boardX, boardY, cell: u } = geo;
    const at = (c: number, r: number) => cellAt(map, c, r);

    // 1) Dinding tebing di bawah sel lantai yang berbatasan dengan jurang di selatan.
    for (let r = 0; r < map.rows; r += 1) {
      for (let c = 0; c < map.cols; c += 1) {
        if (at(c, r) === CELL_VOID) continue;
        if (at(c, r + 1) !== CELL_VOID) continue;
        const x = boardX + c * u;
        const y = boardY + (r + 1) * u;
        const cg = ctx.createLinearGradient(0, y, 0, y + u * 0.55);
        cg.addColorStop(0, '#8A6A45');
        cg.addColorStop(0.5, '#5C432C');
        cg.addColorStop(1, '#2A1B18');
        ctx.fillStyle = cg;
        ctx.fillRect(x, y, u + 0.5, u * 0.55);
        // Retakan strata di tebing.
        ctx.strokeStyle = 'rgba(30,18,12,0.45)';
        ctx.lineWidth = Math.max(1, u * 0.025);
        ctx.beginPath();
        const ly = y + u * (0.18 + hash(c, r, 11) * 0.2);
        ctx.moveTo(x, ly);
        ctx.lineTo(x + u * 0.5, ly + u * (hash(c, r, 12) - 0.5) * 0.1);
        ctx.lineTo(x + u, ly);
        ctx.stroke();
      }
    }

    // 2) Lantai pasir dan batu.
    for (let r = 0; r < map.rows; r += 1) {
      for (let c = 0; c < map.cols; c += 1) {
        const kind = at(c, r);
        if (kind === CELL_VOID) continue;
        const x = boardX + c * u;
        const y = boardY + r * u;
        const checker = (c + r) % 2 === 0;
        ctx.fillStyle = mixHex(checker ? SAND_A : SAND_B, '#B79A66', hash(c, r, 1) * 0.35);
        ctx.fillRect(x, y, u + 0.5, u + 0.5);
        this.paintFloorDecor(ctx, c, r, x, y, u);
      }
    }

    // 3) Garis tepi jurang: bayangan dalam + strip bahaya.
    for (let r = 0; r < map.rows; r += 1) {
      for (let c = 0; c < map.cols; c += 1) {
        if (at(c, r) === CELL_VOID) continue;
        this.paintEdges(ctx, state, c, r, boardX + c * u, boardY + r * u, u);
      }
    }

    // 4) Pangkalan berwarna.
    for (const pad of state.pads) {
      this.paintPad(ctx, boardX + pad.x * u, boardY + pad.y * u, u, pad.color, pad.shortName);
    }

    // 5) Dinding batu (digambar terakhir agar menimpa bayangan).
    for (let r = 0; r < map.rows; r += 1) {
      for (let c = 0; c < map.cols; c += 1) {
        if (at(c, r) !== CELL_WALL) continue;
        this.paintWall(ctx, c, r, boardX + c * u, boardY + r * u, u, at(c, r + 1) === CELL_WALL);
      }
    }
  }

  private paintFloorDecor(ctx: CanvasRenderingContext2D, c: number, r: number, x: number, y: number, u: number): void {
    // Riak pasir.
    if (hash(c, r, 2) > 0.45) {
      ctx.strokeStyle = 'rgba(150,115,70,0.22)';
      ctx.lineWidth = Math.max(1, u * 0.03);
      ctx.beginPath();
      const ry = y + u * (0.25 + hash(c, r, 3) * 0.5);
      ctx.moveTo(x + u * 0.12, ry);
      ctx.quadraticCurveTo(x + u * 0.5, ry + u * (hash(c, r, 4) - 0.5) * 0.25, x + u * 0.88, ry);
      ctx.stroke();
    }
    // Kerikil.
    const pebbles = hash(c, r, 5) > 0.7 ? 2 : hash(c, r, 6) > 0.55 ? 1 : 0;
    for (let i = 0; i < pebbles; i += 1) {
      const px = x + u * (0.15 + hash(c, r, 20 + i) * 0.7);
      const py = y + u * (0.15 + hash(c, r, 30 + i) * 0.7);
      ctx.fillStyle = 'rgba(95,75,52,0.55)';
      ctx.beginPath();
      ctx.ellipse(px, py, u * 0.05, u * 0.035, hash(c, r, 40 + i) * Math.PI, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,210,0.35)';
      ctx.beginPath();
      ctx.ellipse(px - u * 0.012, py - u * 0.012, u * 0.025, u * 0.015, 0, 0, TAU);
      ctx.fill();
    }
    // Retakan tanah.
    if (hash(c, r, 7) > 0.88) {
      ctx.strokeStyle = 'rgba(90,64,40,0.4)';
      ctx.lineWidth = Math.max(1, u * 0.025);
      ctx.beginPath();
      const sx = x + u * (0.2 + hash(c, r, 8) * 0.3);
      const sy = y + u * (0.2 + hash(c, r, 9) * 0.3);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + u * 0.18, sy + u * 0.12);
      ctx.lineTo(sx + u * 0.3, sy + u * 0.08);
      ctx.moveTo(sx + u * 0.18, sy + u * 0.12);
      ctx.lineTo(sx + u * 0.22, sy + u * 0.3);
      ctx.stroke();
    }
    // Bekas gosong.
    if (hash(c, r, 10) > 0.94) {
      const sg = ctx.createRadialGradient(x + u / 2, y + u / 2, 0, x + u / 2, y + u / 2, u * 0.45);
      sg.addColorStop(0, 'rgba(50,34,24,0.32)');
      sg.addColorStop(1, 'rgba(50,34,24,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, y, u, u);
    }
  }

  private paintEdges(ctx: CanvasRenderingContext2D, state: GameState, c: number, r: number, x: number, y: number, u: number): void {
    const { map } = state;
    const sides: Array<{ dc: number; dr: number }> = [
      { dc: 0, dr: -1 },
      { dc: 1, dr: 0 },
      { dc: 0, dr: 1 },
      { dc: -1, dr: 0 },
    ];
    sides.forEach((side, i) => {
      if (cellAt(map, c + side.dc, r + side.dr) !== CELL_VOID) return;
      const inset = u * 0.07;
      let x1 = x;
      let y1 = y;
      let x2 = x;
      let y2 = y;
      let gx0 = 0;
      let gy0 = 0;
      let gx1 = 0;
      let gy1 = 0;
      if (i === 0) {
        x1 = x; x2 = x + u; y1 = y + inset; y2 = y + inset;
        gx0 = 0; gy0 = y; gx1 = 0; gy1 = y + u * 0.3;
      } else if (i === 1) {
        x1 = x + u - inset; x2 = x1; y1 = y; y2 = y + u;
        gx0 = x + u; gy0 = 0; gx1 = x + u * 0.7; gy1 = 0;
      } else if (i === 2) {
        x1 = x; x2 = x + u; y1 = y + u - inset; y2 = y1;
        gx0 = 0; gy0 = y + u; gx1 = 0; gy1 = y + u * 0.7;
      } else {
        x1 = x + inset; x2 = x1; y1 = y; y2 = y + u;
        gx0 = x; gy0 = 0; gx1 = x + u * 0.3; gy1 = 0;
      }
      // Bayangan dalam di tepi.
      const sg = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
      sg.addColorStop(0, 'rgba(70,40,20,0.38)');
      sg.addColorStop(1, 'rgba(70,40,20,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, y, u, u);
      // Strip bahaya hitam-kuning.
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#2B1D12';
      ctx.lineWidth = u * 0.1;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = '#F2B233';
      ctx.lineWidth = u * 0.075;
      ctx.setLineDash([u * 0.2, u * 0.2]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
    });
  }

  private paintPad(ctx: CanvasRenderingContext2D, cx: number, cy: number, u: number, color: string, label: string): void {
    ctx.save();
    ctx.fillStyle = 'rgba(70,52,36,0.55)';
    ctx.beginPath();
    ctx.arc(cx, cy, u * 0.47, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = u * 0.09;
    ctx.beginPath();
    ctx.arc(cx, cy, u * 0.4, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = Math.max(1, u * 0.025);
    ctx.setLineDash([u * 0.12, u * 0.1]);
    ctx.beginPath();
    ctx.arc(cx, cy, u * 0.3, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = `800 ${u * 0.2}px "Space Grotesk", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + u * 0.62);
    ctx.restore();
  }

  private paintWall(ctx: CanvasRenderingContext2D, c: number, r: number, x: number, y: number, u: number, belowIsWall: boolean): void {
    const faceH = belowIsWall ? 0 : u * 0.22;
    // Bayangan jatuh ke lantai.
    if (!belowIsWall) {
      ctx.fillStyle = 'rgba(40,24,14,0.3)';
      ctx.fillRect(x + u * 0.06, y + u, u, u * 0.16);
    }
    // Sisi depan.
    if (faceH > 0) {
      const fg = ctx.createLinearGradient(0, y + u - faceH, 0, y + u);
      fg.addColorStop(0, '#6E5F4E');
      fg.addColorStop(1, '#3E3329');
      ctx.fillStyle = fg;
      ctx.fillRect(x, y + u - faceH, u + 0.5, faceH + 0.5);
    }
    // Permukaan atas.
    const topH = u - faceH;
    const tg = ctx.createLinearGradient(x, y, x + u, y + topH);
    tg.addColorStop(0, '#CBB99B');
    tg.addColorStop(1, '#9A8A71');
    ctx.fillStyle = tg;
    ctx.fillRect(x, y, u + 0.5, topH + 0.5);
    // Susunan bata.
    ctx.strokeStyle = 'rgba(70,56,42,0.55)';
    ctx.lineWidth = Math.max(1, u * 0.03);
    ctx.beginPath();
    ctx.moveTo(x, y + topH / 2);
    ctx.lineTo(x + u, y + topH / 2);
    const off = hash(c, r, 50) > 0.5 ? 0.35 : 0.65;
    ctx.moveTo(x + u * off, y);
    ctx.lineTo(x + u * off, y + topH / 2);
    ctx.moveTo(x + u * (1 - off), y + topH / 2);
    ctx.lineTo(x + u * (1 - off), y + topH);
    ctx.stroke();
    // Sorot tepi dan bayangan pinggir.
    ctx.strokeStyle = 'rgba(255,248,230,0.55)';
    ctx.lineWidth = Math.max(1, u * 0.04);
    ctx.beginPath();
    ctx.moveTo(x + 1, y + topH - 1);
    ctx.lineTo(x + 1, y + 1);
    ctx.lineTo(x + u - 1, y + 1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(50,38,28,0.7)';
    ctx.lineWidth = Math.max(1, u * 0.035);
    ctx.strokeRect(x + 0.5, y + 0.5, u - 1, topH - 1);
    // Lumut / goresan.
    if (hash(c, r, 51) > 0.6) {
      ctx.fillStyle = 'rgba(95,120,70,0.35)';
      ctx.beginPath();
      ctx.ellipse(x + u * (0.2 + hash(c, r, 52) * 0.6), y + topH * 0.8, u * 0.12, u * 0.05, 0, 0, TAU);
      ctx.fill();
    }
  }

  /** Sel yang akan runtuh berkedip oranye dan retak. */
  private paintCrumbleWarnings(ctx: CanvasRenderingContext2D, state: GameState, geo: BoardGeometry, time: number): void {
    if (!state.suddenDeath) return;
    const { map } = state;
    const { boardX, boardY, cell: u } = geo;
    for (let r = 0; r < map.rows; r += 1) {
      for (let c = 0; c < map.cols; c += 1) {
        const w = map.warning[r * map.cols + c] ?? 0;
        if (w <= 0.02) continue;
        if (cellAt(map, c, r) === CELL_VOID) continue;
        const pulse = 0.5 + 0.5 * Math.sin(time * (8 + w * 14) + c + r);
        const x = boardX + c * u;
        const y = boardY + r * u;
        ctx.fillStyle = `rgba(255,${Math.round(120 - w * 60)},40,${(w * (0.18 + 0.32 * pulse)).toFixed(3)})`;
        ctx.fillRect(x, y, u, u);
        if (w > 0.45) {
          ctx.strokeStyle = `rgba(40,16,8,${(w * 0.7).toFixed(2)})`;
          ctx.lineWidth = Math.max(1, u * 0.03);
          ctx.beginPath();
          ctx.moveTo(x + u * 0.15, y + u * 0.2);
          ctx.lineTo(x + u * 0.5, y + u * 0.5);
          ctx.lineTo(x + u * 0.85, y + u * 0.35);
          ctx.moveTo(x + u * 0.5, y + u * 0.5);
          ctx.lineTo(x + u * 0.4, y + u * 0.85);
          ctx.stroke();
        }
      }
    }
  }

  /* ------------------------------- tank ------------------------------ */

  private paintWrecks(ctx: CanvasRenderingContext2D, state: GameState, geo: BoardGeometry, time: number): void {
    const { boardX, boardY, cell: u } = geo;
    for (const tank of state.tanks) {
      if (tank.alive || tank.cause !== 'destroyed') continue;
      const px = boardX + tank.x * u;
      const py = boardY + tank.y * u;
      ctx.save();
      ctx.translate(px, py);
      // Bekas ledakan.
      const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, u * 0.7);
      sg.addColorStop(0, 'rgba(25,16,12,0.6)');
      sg.addColorStop(1, 'rgba(25,16,12,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, u * 0.7, 0, TAU);
      ctx.fill();
      ctx.rotate(tank.heading);
      // Bangkai tank gosong.
      ctx.fillStyle = '#2A2427';
      this.roundRect(ctx, -u * 0.36, -u * 0.28, u * 0.72, u * 0.56, u * 0.07);
      ctx.fill();
      ctx.fillStyle = mixHex('#2A2427', tank.deepColor, 0.28);
      this.roundRect(ctx, -u * 0.28, -u * 0.19, u * 0.56, u * 0.38, u * 0.05);
      ctx.fill();
      ctx.fillStyle = '#1B1719';
      ctx.beginPath();
      ctx.arc(-u * 0.02, u * 0.03, u * 0.16, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#1B1719';
      ctx.lineWidth = u * 0.07;
      ctx.beginPath();
      ctx.moveTo(u * 0.02, u * 0.03);
      ctx.lineTo(u * 0.3, u * 0.17);
      ctx.stroke();
      ctx.restore();
      // Asap tipis yang naik.
      if (tank.deathAge < 6) {
        const fade = 1 - tank.deathAge / 6;
        for (let i = 0; i < 3; i += 1) {
          const ph = (time * 0.6 + i / 3) % 1;
          ctx.fillStyle = `rgba(60,52,56,${(0.28 * (1 - ph) * fade).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px + Math.sin(time * 2 + i * 2) * u * 0.1, py - ph * u * 0.9, u * (0.1 + ph * 0.18), 0, TAU);
          ctx.fill();
        }
      }
    }
  }

  private paintTank(ctx: CanvasRenderingContext2D, tank: Tank, state: GameState, geo: BoardGeometry, time: number): void {
    const { boardX, boardY, cell: u } = geo;
    const px = boardX + tank.x * u;
    const py = boardY + tank.y * u;
    const falling = !tank.alive && tank.cause === 'fell';
    const fallT = falling ? clamp(tank.deathAge / 0.9, 0, 1) : 0;
    const scale = falling ? Math.max(0.02, 1 - fallT * fallT) : 1;

    ctx.save();
    ctx.translate(px, py);

    // Bayangan di tanah (tidak ikut berputar).
    if (!falling) {
      ctx.fillStyle = 'rgba(40,24,12,0.32)';
      ctx.beginPath();
      ctx.ellipse(u * 0.05, u * 0.09, u * 0.46, u * 0.36, 0, 0, TAU);
      ctx.fill();
    }

    // Garis bidik putus-putus ke arah laras.
    if (tank.alive && (state.phase === 'PLAYING' || state.phase === 'COUNTDOWN')) {
      ctx.save();
      ctx.rotate(tank.heading);
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = Math.max(1.5, u * 0.04);
      ctx.lineCap = 'round';
      ctx.setLineDash([u * 0.06, u * 0.22]);
      ctx.beginPath();
      ctx.moveTo(u * 0.75, 0);
      ctx.lineTo(u * 3.2, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.rotate(tank.heading + (falling ? fallT * 3.2 : 0));
    ctx.scale(scale, scale);
    if (falling) ctx.globalAlpha = 1 - fallT * 0.6;

    const hullL = u * 0.8;
    const hullW = u * 0.62;
    const treadW = u * 0.17;

    // Rantai kiri dan kanan.
    for (const side of [-1, 1] as const) {
      const ty = side * (hullW / 2 - treadW / 2 + u * 0.01);
      ctx.fillStyle = '#26212A';
      this.roundRect(ctx, -hullL / 2, ty - treadW / 2, hullL, treadW, u * 0.05);
      ctx.fill();
      ctx.strokeStyle = '#4B4452';
      ctx.lineWidth = Math.max(1, u * 0.025);
      const pitch = u * 0.12;
      const phase = ((tank.treadPhase * u) % pitch + pitch) % pitch;
      ctx.beginPath();
      for (let tx = -hullL / 2 + phase; tx < hullL / 2 - u * 0.03; tx += pitch) {
        ctx.moveTo(tx, ty - treadW / 2 + 1);
        ctx.lineTo(tx, ty + treadW / 2 - 1);
      }
      ctx.stroke();
    }

    // Badan.
    const bodyW = hullW - treadW * 1.1;
    const bg = ctx.createLinearGradient(0, -bodyW / 2, 0, bodyW / 2);
    bg.addColorStop(0, mixHex(tank.color, '#FFFFFF', 0.28));
    bg.addColorStop(0.5, tank.color);
    bg.addColorStop(1, tank.deepColor);
    ctx.fillStyle = bg;
    this.roundRect(ctx, -hullL * 0.46, -bodyW / 2, hullL * 0.92, bodyW, u * 0.08);
    ctx.fill();
    ctx.strokeStyle = tank.deepColor;
    ctx.lineWidth = Math.max(1.2, u * 0.035);
    ctx.stroke();
    // Panel depan miring.
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.moveTo(hullL * 0.46, -bodyW / 2 + u * 0.02);
    ctx.lineTo(hullL * 0.22, -bodyW / 2 + u * 0.02);
    ctx.lineTo(hullL * 0.22, bodyW / 2 - u * 0.02);
    ctx.lineTo(hullL * 0.46, bodyW / 2 - u * 0.02);
    ctx.closePath();
    ctx.fill();
    // Kisi mesin di belakang.
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = Math.max(1, u * 0.03);
    ctx.beginPath();
    for (let i = 0; i < 3; i += 1) {
      const gx = -hullL * 0.4 + i * u * 0.06;
      ctx.moveTo(gx, -bodyW * 0.3);
      ctx.lineTo(gx, bodyW * 0.3);
    }
    ctx.stroke();

    // Laras (mundur saat recoil).
    const recoil = tank.barrelRecoil * u * 0.13;
    const bl = u * 0.62 - recoil;
    ctx.fillStyle = '#3A3540';
    this.roundRect(ctx, u * 0.04, -u * 0.06, bl, u * 0.12, u * 0.03);
    ctx.fill();
    ctx.fillStyle = tank.deepColor;
    ctx.fillRect(u * 0.04 + bl * 0.3, -u * 0.065, u * 0.06, u * 0.13);
    ctx.fillStyle = '#26212A';
    this.roundRect(ctx, u * 0.04 + bl - u * 0.09, -u * 0.08, u * 0.1, u * 0.16, u * 0.03);
    ctx.fill();

    // Menara.
    const tg = ctx.createRadialGradient(-u * 0.05, -u * 0.06, u * 0.02, 0, 0, u * 0.24);
    tg.addColorStop(0, mixHex(tank.color, '#FFFFFF', 0.45));
    tg.addColorStop(0.6, tank.color);
    tg.addColorStop(1, tank.deepColor);
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(0, 0, u * 0.23, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = tank.deepColor;
    ctx.lineWidth = Math.max(1.2, u * 0.035);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(-u * 0.04, 0, u * 0.1, 0, TAU);
    ctx.fill();

    // Kilatan saat kena tembak.
    if (tank.hitFlash > 0) {
      ctx.globalAlpha = Math.min(1, tank.hitFlash) * 0.75;
      ctx.fillStyle = '#FFFFFF';
      this.roundRect(ctx, -hullL / 2, -hullW / 2, hullL, hullW, u * 0.08);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, u * 0.23, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Label pemain di menara (tegak, tidak ikut berputar).
    if (tank.alive) {
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = tank.outline;
      ctx.font = `800 ${u * 0.17}px "Space Grotesk", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tank.shortName, 0, u * 0.01);
      ctx.restore();
    }

    // Lingkaran berkedip singkat saat baru muncul / sedang kebal.
    if (tank.alive && tank.invuln > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${(0.35 + 0.35 * Math.sin(time * 40)).toFixed(2)})`;
      ctx.lineWidth = Math.max(1.5, u * 0.04);
      ctx.beginPath();
      ctx.arc(px, py, u * 0.52, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** HP di atas tank, peluru di bawah tank. */
  private paintTankHud(ctx: CanvasRenderingContext2D, tank: Tank, geo: BoardGeometry, time: number): void {
    const { boardX, boardY, cell: u } = geo;
    const px = boardX + tank.x * u;
    const py = boardY + tank.y * u;

    // HP: segmen bar.
    const segW = u * 0.2;
    const segH = u * 0.08;
    const gap = u * 0.04;
    const totalW = tank.maxHp * segW + (tank.maxHp - 1) * gap;
    const hy = py - u * 0.78;
    ctx.save();
    ctx.fillStyle = 'rgba(20,14,22,0.85)';
    this.roundRect(ctx, px - totalW / 2 - u * 0.04, hy - u * 0.04, totalW + u * 0.08, segH + u * 0.08, u * 0.05);
    ctx.fill();
    for (let i = 0; i < tank.maxHp; i += 1) {
      const sx = px - totalW / 2 + i * (segW + gap);
      const filled = i < tank.hp;
      ctx.fillStyle = filled ? (tank.hp === 1 ? '#FF5A4D' : '#7CF08A') : '#3A3340';
      this.roundRect(ctx, sx, hy, segW, segH, u * 0.025);
      ctx.fill();
    }

    // Peluru: titik emas, titik berikutnya menampilkan kemajuan isi ulang.
    const dotR = u * 0.055;
    const dGap = u * 0.065;
    const dTotal = tank.maxAmmo * dotR * 2 + (tank.maxAmmo - 1) * dGap;
    const ay = py + u * 0.78;
    ctx.fillStyle = 'rgba(20,14,22,0.85)';
    this.roundRect(ctx, px - dTotal / 2 - u * 0.05, ay - dotR - u * 0.04, dTotal + u * 0.1, dotR * 2 + u * 0.08, u * 0.06);
    ctx.fill();
    for (let i = 0; i < tank.maxAmmo; i += 1) {
      const dx = px - dTotal / 2 + dotR + i * (dotR * 2 + dGap);
      if (i < tank.ammo) {
        ctx.fillStyle = '#FFD04A';
        ctx.beginPath();
        ctx.arc(dx, ay, dotR, 0, TAU);
        ctx.fill();
      } else {
        ctx.fillStyle = '#3A3340';
        ctx.beginPath();
        ctx.arc(dx, ay, dotR, 0, TAU);
        ctx.fill();
        if (i === tank.ammo) {
          const progress = clamp(tank.reloadTimer / 1.4, 0, 1);
          ctx.strokeStyle = '#FFD04A';
          ctx.lineWidth = Math.max(1.5, dotR * 0.8);
          ctx.beginPath();
          ctx.arc(dx, ay, dotR * 0.95, -Math.PI / 2, -Math.PI / 2 + progress * TAU);
          ctx.stroke();
        }
      }
    }
    // Peringatan peluru habis.
    if (tank.ammo === 0) {
      ctx.fillStyle = `rgba(255,90,77,${(0.55 + 0.4 * Math.sin(time * 12)).toFixed(2)})`;
      ctx.font = `800 ${u * 0.15}px "Space Grotesk", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('KOSONG', px, ay + dotR + u * 0.06);
    }
    ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /* ----------------------- peluru dan partikel ----------------------- */

  private paintBullet(ctx: CanvasRenderingContext2D, bullet: Bullet, geo: BoardGeometry): void {
    const { boardX, boardY, cell: u } = geo;
    const x = boardX + bullet.x * u;
    const y = boardY + bullet.y * u;
    const speed = Math.hypot(bullet.vx, bullet.vy) || 1;
    const dx = bullet.vx / speed;
    const dy = bullet.vy / speed;
    const tail = u * 0.4;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = bullet.color;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = u * 0.2;
    ctx.beginPath();
    ctx.moveTo(x - dx * tail, y - dy * tail);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#FFE9A8';
    ctx.lineWidth = u * 0.13;
    ctx.beginPath();
    ctx.moveTo(x - dx * tail * 0.55, y - dy * tail * 0.55);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x, y, u * 0.07, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private paintParticles(ctx: CanvasRenderingContext2D, state: GameState, geo: BoardGeometry, layer: 'under' | 'over'): void {
    const { boardX, boardY, cell: u } = geo;
    for (const p of state.particles) {
      const under = p.kind === 'dust' || p.kind === 'debris' || p.kind === 'smoke';
      if ((layer === 'under') !== under) continue;
      this.paintParticle(ctx, p, boardX + p.x * u, boardY + p.y * u, u);
    }
  }

  private paintParticle(ctx: CanvasRenderingContext2D, p: Particle, x: number, y: number, u: number): void {
    const t = clamp(p.life / p.maxLife, 0, 1);
    ctx.save();
    switch (p.kind) {
      case 'spark': {
        ctx.globalAlpha = t;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, p.size * u * 0.9);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - p.vx * u * 0.03, y - p.vy * u * 0.03);
        ctx.stroke();
        break;
      }
      case 'smoke': {
        const grow = 1 + (1 - t) * 1.6;
        ctx.globalAlpha = t * 0.5;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, y, p.size * u * grow, 0, TAU);
        ctx.fill();
        break;
      }
      case 'dust': {
        const grow = 1 + (1 - t) * 1.2;
        ctx.globalAlpha = t * 0.5;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, y, p.size * u * grow, 0, TAU);
        ctx.fill();
        break;
      }
      case 'fire': {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = t;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, y, p.size * u * (0.5 + t), 0, TAU);
        ctx.fill();
        break;
      }
      case 'debris': {
        ctx.globalAlpha = Math.min(1, t * 1.6);
        ctx.translate(x, y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * u * 0.5, -p.size * u * 0.35, p.size * u, p.size * u * 0.7);
        break;
      }
      case 'ring': {
        const r = p.size * u * (1 - t) + u * 0.1;
        ctx.globalAlpha = t * 0.9;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.5, u * 0.07 * t);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.stroke();
        break;
      }
      case 'flash': {
        const r = p.size * u * (0.6 + (1 - t) * 0.6);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,248,210,${t.toFixed(2)})`);
        g.addColorStop(0.5, `rgba(255,190,90,${(t * 0.6).toFixed(2)})`);
        g.addColorStop(1, 'rgba(255,140,40,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
        break;
      }
      default:
        break;
    }
    ctx.restore();
  }

  /** Efek layar: peringatan arena menyusut. */
  private paintOverlay(ctx: CanvasRenderingContext2D, state: GameState, opts: RenderOptions): void {
    if (!state.suddenDeath) return;
    const { width, height } = opts;
    const pulse = 0.5 + 0.5 * Math.sin(opts.time * 4);
    const g = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.38, width / 2, height / 2, Math.hypot(width, height) * 0.6);
    g.addColorStop(0, 'rgba(255,60,30,0)');
    g.addColorStop(1, `rgba(255,60,30,${(0.1 + 0.08 * pulse).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
}

