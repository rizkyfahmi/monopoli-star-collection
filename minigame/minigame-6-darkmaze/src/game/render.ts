import { TILE, isWall } from './map';
import type { GameSnapshot } from './types';

const FLOOR = '#3a3530';
const FLOOR_ALT = '#332e2a';
const CRACK = 'rgba(18,14,12,0.45)';
const WALL_TOP = '#5c4636';
const WALL_FACE = '#3d2c22';
const WALL_EDGE = '#241812';
const GOLD = '#f0c14a';
const CYAN = '#5eead4';

export class DarkMazeRenderer {
  private floor?: HTMLCanvasElement;
  private fog?: HTMLCanvasElement;

  resize(width: number, height: number): void {
    void width;
    void height;
  }

  draw(ctx: CanvasRenderingContext2D, viewW: number, viewH: number, snap: GameSnapshot): void {
    const { map, player } = snap;
    const worldW = map.cols * TILE;
    const worldH = map.rows * TILE;
    const camX = clamp(player.x * TILE - viewW / 2, 0, Math.max(0, worldW - viewW));
    const camY = clamp(player.y * TILE - viewH / 2, 0, Math.max(0, worldH - viewH));

    ctx.fillStyle = '#0c0907';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.save();
    ctx.translate(-camX, -camY);
    this.drawWorld(ctx, snap);
    this.drawDarkness(ctx, snap, camX, camY, viewW, viewH);
    ctx.restore();
  }

  private ensureFloor(mapCols: number, mapRows: number): HTMLCanvasElement {
    const keyW = mapCols * TILE;
    const keyH = mapRows * TILE;
    if (this.floor && this.floor.width === keyW && this.floor.height === keyH) return this.floor;
    const canvas = document.createElement('canvas');
    canvas.width = keyW;
    canvas.height = keyH;
    const g = canvas.getContext('2d');
    if (!g) return canvas;
    for (let y = 0; y < mapRows; y++) {
      for (let x = 0; x < mapCols; x++) {
        const px = x * TILE;
        const py = y * TILE;
        g.fillStyle = (x + y) % 2 === 0 ? FLOOR : FLOOR_ALT;
        g.fillRect(px, py, TILE, TILE);
        g.strokeStyle = 'rgba(0,0,0,0.18)';
        g.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
        const n = (x * 13 + y * 7) % 5;
        if (n === 0) {
          g.strokeStyle = CRACK;
          g.beginPath();
          g.moveTo(px + 8, py + 12);
          g.lineTo(px + 22, py + 28);
          g.lineTo(px + 18, py + 40);
          g.stroke();
        } else if (n === 2) {
          g.fillStyle = 'rgba(90,70,50,0.25)';
          g.beginPath();
          g.ellipse(px + 30, py + 18, 7, 4, 0.4, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    this.floor = canvas;
    return canvas;
  }

  private drawWorld(ctx: CanvasRenderingContext2D, snap: GameSnapshot): void {
    const { map } = snap;
    const floor = this.ensureFloor(map.cols, map.rows);
    ctx.drawImage(floor, 0, 0);

    for (let y = 0; y < map.rows; y++) {
      for (let x = 0; x < map.cols; x++) {
        if (!isWall(map, x, y)) continue;
        this.drawWall(ctx, x, y, map.cols, map.rows, snap);
      }
    }

    for (const ruin of map.ruins) this.drawRuin(ctx, ruin.x, ruin.y, ruin.w, ruin.h);
    for (const pillar of map.pillars) this.drawPillar(ctx, pillar.x, pillar.y, pillar.r);
    for (const torch of map.torches) this.drawTorch(ctx, torch.x, torch.y, snap.time);
    for (const crystal of map.crystals) this.drawCrystal(ctx, crystal.x, crystal.y, crystal.phase, snap.time);
    this.drawChest(ctx, snap);
    this.drawExit(ctx, snap);
    this.drawPlayer(ctx, snap);
  }

  private drawWall(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    cols: number,
    rows: number,
    snap: GameSnapshot,
  ): void {
    const px = x * TILE;
    const py = y * TILE;
    const explored = snap.explored[y * cols + x] === 1;
    if (!explored) {
      ctx.fillStyle = '#100c0a';
      ctx.fillRect(px, py, TILE, TILE);
      return;
    }
    ctx.fillStyle = WALL_FACE;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = WALL_TOP;
    ctx.fillRect(px, py, TILE, 10);
    ctx.fillStyle = WALL_EDGE;
    ctx.fillRect(px, py + TILE - 6, TILE, 6);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.strokeRect(px + 3, py + 12, TILE - 6, TILE - 18);
    const crack = (x * 3 + y) % 4 === 0;
    if (crack) {
      ctx.strokeStyle = 'rgba(20,12,8,0.55)';
      ctx.beginPath();
      ctx.moveTo(px + 10, py + 16);
      ctx.lineTo(px + 18, py + 30);
      ctx.lineTo(px + 14, py + 40);
      ctx.stroke();
    }
    void rows;
  }

  private drawPillar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    const px = x * TILE;
    const py = y * TILE;
    const rad = r * TILE;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(px + 4, py + 6, rad * 0.9, rad * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    const grad = ctx.createLinearGradient(px - rad, py, px + rad, py);
    grad.addColorStop(0, '#2a211b');
    grad.addColorStop(0.45, '#6b5344');
    grad.addColorStop(1, '#241912');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(px, py, rad, rad * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8a6d55';
    ctx.stroke();
  }

  private drawRuin(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const px = x * TILE;
    const py = y * TILE;
    ctx.fillStyle = '#4a382c';
    ctx.fillRect(px, py, w * TILE, h * TILE);
    ctx.fillStyle = '#2c211a';
    ctx.fillRect(px + 4, py - 8, 8, 10);
    ctx.fillRect(px + w * TILE - 14, py - 5, 7, 7);
  }

  private drawTorch(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
    const px = x * TILE;
    const py = y * TILE;
    ctx.fillStyle = '#3a2a20';
    ctx.fillRect(px - 3, py - 10, 6, 16);
    const flicker = 0.75 + Math.sin(time * 11 + x * 4) * 0.25;
    ctx.fillStyle = `rgba(255,170,60,${0.85 * flicker})`;
    ctx.beginPath();
    ctx.ellipse(px, py - 14, 5 * flicker, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawCrystal(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number, time: number): void {
    const px = x * TILE;
    const py = y * TILE;
    const pulse = 0.65 + Math.sin(time * 2.2 + phase) * 0.35;
    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = `rgba(94,234,212,${0.25 + pulse * 0.35})`;
    ctx.beginPath();
    ctx.arc(0, 0, 14 + pulse * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = CYAN;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawChest(ctx: CanvasRenderingContext2D, snap: GameSnapshot): void {
    const chest = snap.map.chest;
    const px = (chest.tileX + 0.5) * TILE;
    const py = (chest.tileY + 0.5) * TILE;
    const open = chest.open;
    ctx.save();
    ctx.translate(px, py);
    ctx.fillStyle = 'rgba(240,193,74,0.18)';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a5a12';
    ctx.fillRect(-14, -4, 28, 16);
    ctx.fillStyle = GOLD;
    ctx.fillRect(-14, -8 - open * 8, 28, 8);
    ctx.fillStyle = '#5c3b0c';
    ctx.fillRect(-3, -1, 6, 6);
    if (chest.taken) {
      ctx.fillStyle = GOLD;
      ctx.globalAlpha = 1 - open * 0.3;
      ctx.beginPath();
      ctx.arc(0, -16 - open * 6, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawExit(ctx: CanvasRenderingContext2D, snap: GameSnapshot): void {
    const door = snap.map.exit;
    const px = door.tileX * TILE;
    const py = door.tileY * TILE;
    const open = door.open;
    ctx.fillStyle = '#1a120e';
    ctx.fillRect(px + 6, py + 4, TILE - 12, TILE - 8);
    ctx.fillStyle = open > 0.2 ? '#d6a84a' : '#6b5344';
    ctx.fillRect(px + 8, py + 6, 6, TILE - 12);
    ctx.fillRect(px + TILE - 14, py + 6, 6, TILE - 12);
    const leaf = (TILE - 20) * (1 - open * 0.92);
    ctx.fillStyle = open > 0.5 ? '#3d6b4f' : '#4a3428';
    ctx.fillRect(px + 14, py + 8, leaf, TILE - 16);
    if (snap.map.chest.taken) {
      ctx.fillStyle = 'rgba(240,193,74,0.25)';
      ctx.fillRect(px, py, TILE, TILE);
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, snap: GameSnapshot): void {
    const p = snap.player;
    const px = p.x * TILE;
    const py = p.y * TILE + Math.sin(p.bob) * 1.5;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(p.facing);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(3, 8, 10, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c4a574';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b4b32';
    ctx.fillRect(6, -3, 10, 6);
    ctx.fillStyle = '#1c140f';
    ctx.beginPath();
    ctx.arc(2, -2, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,210,120,0.9)';
    ctx.beginPath();
    ctx.arc(16, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawDarkness(
    ctx: CanvasRenderingContext2D,
    snap: GameSnapshot,
    camX: number,
    camY: number,
    viewW: number,
    viewH: number,
  ): void {
    const { map, player } = snap;
    const worldW = map.cols * TILE;
    const worldH = map.rows * TILE;
    if (!this.fog || this.fog.width !== worldW || this.fog.height !== worldH) {
      this.fog = document.createElement('canvas');
      this.fog.width = worldW;
      this.fog.height = worldH;
    }
    const fog = this.fog;
    const g = fog.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, worldW, worldH);
    g.fillStyle = 'rgba(6,4,3,0.97)';
    g.fillRect(0, 0, worldW, worldH);

    g.globalCompositeOperation = 'destination-out';
    for (let y = 0; y < map.rows; y++) {
      for (let x = 0; x < map.cols; x++) {
        if (snap.explored[y * map.cols + x] !== 1) continue;
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }

    const px = player.x * TILE;
    const py = player.y * TILE;
    const radius = snap.lightRadius * TILE;
    const light = g.createRadialGradient(px, py, radius * 0.15, px, py, radius);
    light.addColorStop(0, 'rgba(0,0,0,1)');
    light.addColorStop(0.55, 'rgba(0,0,0,0.72)');
    light.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = light;
    g.beginPath();
    g.arc(px, py, radius, 0, Math.PI * 2);
    g.fill();

    const glow = (x: number, y: number, r: number, alpha: number) => {
      const grd = g.createRadialGradient(x, y, 2, x, y, r);
      grd.addColorStop(0, `rgba(0,0,0,${alpha})`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    };

    const chest = map.chest;
    if (!chest.taken) glow((chest.tileX + 0.5) * TILE, (chest.tileY + 0.5) * TILE, 42, 0.55);
    for (const crystal of map.crystals) glow(crystal.x * TILE, crystal.y * TILE, 36, 0.4);
    for (const torch of map.torches) glow(torch.x * TILE, torch.y * TILE, 34, 0.38);
    if (map.chest.taken) {
      const door = map.exit;
      glow((door.tileX + 0.5) * TILE, (door.tileY + 0.5) * TILE, 48, 0.5);
    }

    g.globalCompositeOperation = 'source-over';
    ctx.drawImage(fog, 0, 0);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const warm = ctx.createRadialGradient(px, py, 8, px, py, radius);
    warm.addColorStop(0, 'rgba(255,196,90,0.18)');
    warm.addColorStop(0.45, 'rgba(255,160,50,0.05)');
    warm.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = warm;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    void camX;
    void camY;
    void viewW;
    void viewH;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
