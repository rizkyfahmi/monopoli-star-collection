import { TILE, circleHitsWall, createMap } from './map';
import type { GameSnapshot, MazeMap, Player, Screen, Toast, Vec2 } from './types';

const PLAYER_RADIUS = 0.28;
const SPEED = 3.15;

export class DarkMazeEngine {
  map: MazeMap;
  player: Player;
  explored: Uint8Array;
  screen: Screen = 'menu';
  time = 0;
  won = false;
  toast: Toast | null = null;
  paused = false;
  volume = 0.7;
  lightRadius = 3.4;

  constructor() {
    this.map = createMap();
    this.player = this.spawn();
    this.explored = new Uint8Array(this.map.cols * this.map.rows);
    this.paintExplored();
  }

  private spawn(): Player {
    return {
      x: this.map.start.x + 0.5,
      y: this.map.start.y + 0.5,
      facing: 0,
      bob: 0,
      speed: SPEED,
    };
  }

  resetRun(): void {
    this.map = createMap();
    this.player = this.spawn();
    this.explored = new Uint8Array(this.map.cols * this.map.rows);
    this.won = false;
    this.toast = null;
    this.paused = false;
    this.time = 0;
    this.paintExplored();
  }

  start(): void {
    this.resetRun();
    this.screen = 'play';
  }

  setScreen(screen: Screen): void {
    this.screen = screen;
    this.paused = screen === 'pause';
  }

  resume(): void {
    this.screen = 'play';
    this.paused = false;
  }

  snapshot(): GameSnapshot {
    return {
      screen: this.screen,
      map: this.map,
      player: this.player,
      explored: this.explored,
      time: this.time,
      won: this.won,
      toast: this.toast,
      paused: this.paused,
      volume: this.volume,
      lightRadius: this.lightRadius,
    };
  }

  update(dt: number, input: Vec2): void {
    this.time += dt;
    if (this.toast && this.time > this.toast.until) this.toast = null;
    if (this.screen !== 'play' || this.won) return;

    const len = Math.hypot(input.x, input.y);
    const moving = len > 0.08;
    if (moving) {
      const nx = input.x / len;
      const ny = input.y / len;
      const step = this.player.speed * Math.min(1, len) * dt;
      this.tryMove(nx * step, 0);
      this.tryMove(0, ny * step);
      this.player.facing = Math.atan2(ny, nx);
      this.player.bob += dt * 9;
    }

    this.paintExplored();
    this.tickChest(dt);
    this.tickExit(dt);
  }

  private tryMove(dx: number, dy: number): void {
    const nextX = this.player.x + dx;
    const nextY = this.player.y + dy;
    if (!circleHitsWall(this.map, nextX, this.player.y, PLAYER_RADIUS)) this.player.x = nextX;
    if (!circleHitsWall(this.map, this.player.x, nextY, PLAYER_RADIUS)) this.player.y = nextY;
  }

  private paintExplored(): void {
    const r = this.lightRadius + 0.4;
    const { map, player, explored } = this;
    const minX = Math.max(0, Math.floor(player.x - r));
    const maxX = Math.min(map.cols - 1, Math.ceil(player.x + r));
    const minY = Math.max(0, Math.floor(player.y - r));
    const maxY = Math.min(map.rows - 1, Math.ceil(player.y + r));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x + 0.5 - player.x;
        const dy = y + 0.5 - player.y;
        if (dx * dx + dy * dy <= r * r) explored[y * map.cols + x] = 1;
      }
    }
  }

  private notify(text: string): void {
    this.toast = { text, until: this.time + 2.6 };
  }

  private tickChest(dt: number): void {
    const chest = this.map.chest;
    if (chest.taken) {
      chest.open = Math.min(1, chest.open + dt * 2.4);
      return;
    }
    const dx = this.player.x - (chest.tileX + 0.5);
    const dy = this.player.y - (chest.tileY + 0.5);
    if (dx * dx + dy * dy < 0.72 * 0.72) {
      chest.taken = true;
      this.notify('Harta karun ditemukan. Pintu keluar terbuka.');
    }
  }

  private tickExit(dt: number): void {
    const door = this.map.exit;
    if (!this.map.chest.taken) {
      door.open = Math.max(0, door.open - dt * 2);
      return;
    }
    door.open = Math.min(1, door.open + dt * 1.6);
    const dx = this.player.x - (door.tileX + 0.5);
    const dy = this.player.y - (door.tileY + 0.5);
    if (dx * dx + dy * dy < 0.55 * 0.55 && door.open > 0.85) {
      this.won = true;
      this.screen = 'victory';
      this.notify('Kau keluar dari reruntuhan.');
    }
  }
}

export const worldSize = (map: MazeMap) => ({
  width: map.cols * TILE,
  height: map.rows * TILE,
});
