import type { GameState, Player } from './types';
import {
  BOARD,
  FALL_SECONDS,
  FLOOR_ROWS,
  FLOOR_TOP,
  OPTION_COUNT,
  PLAYER_RADIUS,
  ROOM_H,
  ROOM_W,
  SIGN,
  TILE_H,
  TILE_W,
  TILE_Y,
  isTopHalfPlayer,
} from './config';
import { drawStickman } from './drawStickman';
import { TILE_CENTER_Y, floorRowCenter, rebuildProgress, tileAt, tileLeft } from './engine';
import { levelFor } from './questions';
import type { SafeInsets } from './viewport';

const TAU = Math.PI * 2;
const DISPLAY = '"Bricolage Grotesque", "Space Grotesk", system-ui, sans-serif';
const LEVEL_NAMES = ['MUDAH', 'LUMAYAN', 'SEDANG', 'SULIT', 'PAKAR'];
/** Warna tiap petak pilihan, hanya penanda posisi (bukan petunjuk jawaban). */
const TILE_COLORS = ['#7c6ff0', '#2fa8c9', '#d58a2c', '#c65b9c', '#5d9c4b'];

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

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
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
};

export interface FrameOptions {
  width: number;
  height: number;
  time: number;
  insets: SafeInsets;
  reducedMotion: boolean;
  playerCount: number;
}

/**
 * Konsep 2 layar split (atas diputar 180° untuk 2 pemain atas, bawah 0° untuk 2 pemain bawah).
 * Desain map dan papan soal tetap sama di kedua sisi, saling membelakangi di garis tengah.
 */
export class QuizRenderer {
  draw(ctx: CanvasRenderingContext2D, state: GameState, frame: FrameOptions): void {
    const { width, height } = frame;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#171a33');
    sky.addColorStop(0.5, '#0b0d1b');
    sky.addColorStop(1, '#171a33');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    const halfH = height * 0.5;

    // 1. Layar Atas (diputar 180° menghadap pemain di sisi atas)
    this.drawHalfScreen(ctx, state, frame, 0, halfH, true);

    // 2. Layar Bawah (normal 0° menghadap pemain di sisi bawah)
    this.drawHalfScreen(ctx, state, frame, halfH, height - halfH, false);

    // 3. Garis pemisah tipis di tengah layar (seperti referensi)
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(halfH) + 0.5);
    ctx.lineTo(width, Math.round(halfH) + 0.5);
    ctx.stroke();
    ctx.restore();
  }

  private drawHalfScreen(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    frame: FrameOptions,
    topY: number,
    halfH: number,
    isTopHalf: boolean,
  ): void {
    const { width, insets, playerCount } = frame;
    const sidePad = Math.max(insets.left, insets.right);
    const padOuter = isTopHalf ? insets.top : insets.bottom;
    const padCenter = 6;
    const areaW = Math.max(40, width - sidePad * 2);
    const areaH = Math.max(40, halfH - padOuter - padCenter);
    const unit = Math.max(3, Math.min(areaW / ROOM_W, areaH / ROOM_H) * 0.98);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, topY, width, halfH);
    ctx.clip();

    if (isTopHalf) {
      // Putar 180° terhadap pusat belahan atas sehingga papan soal menghadap ke atas & menempel garis tengah
      ctx.translate(width * 0.5, topY + halfH * 0.5);
      ctx.rotate(Math.PI);
      ctx.translate(-width * 0.5, -halfH * 0.5);
    } else {
      ctx.translate(0, topY);
    }

    const offsetX = sidePad + (areaW - unit * ROOM_W) * 0.5;
    const offsetY = padCenter + (areaH - unit * ROOM_H) * 0.5;
    ctx.translate(offsetX, offsetY);
    ctx.scale(unit, unit);

    if (!frame.reducedMotion && state.shake > 0.05) {
      ctx.translate(
        (Math.sin(frame.time * 83) * state.shake) / unit,
        (Math.cos(frame.time * 97) * state.shake) / unit,
      );
    }

    const open = state.phase === 'REVEAL' ? clamp(state.revealAge / 0.22, 0, 1) : 0;

    this.drawRoom(ctx, state, open, frame.time);
    this.drawTiles(ctx, state, frame);
    this.drawBoard(ctx, state);
    this.drawSigns(ctx, state);

    const halfPlayers = state.players.filter(
      (p) => isTopHalfPlayer(p.id, playerCount) === isTopHalf,
    );
    for (const player of halfPlayers) if (!player.alive) this.drawLost(ctx, player);
    const alive = halfPlayers.filter((p) => p.alive).sort((a, b) => a.y - b.y);
    for (const player of alive) this.drawPlayer(ctx, state, player, frame);

    for (const p of state.particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  /** Dinding ruangan, lantai, dan dua daun lantai yang membuka ke jurang. */
  private drawRoom(ctx: CanvasRenderingContext2D, state: GameState, open: number, time: number): void {
    ctx.fillStyle = '#2b2f4d';
    roundedRect(ctx, -0.3, -0.15, ROOM_W + 0.6, ROOM_H + 0.45, 0.35);
    ctx.fill();
    ctx.fillStyle = '#3d4266';
    ctx.fillRect(0, 0, ROOM_W, FLOOR_TOP);

    const h = ROOM_H - FLOOR_TOP;
    const abyss = ctx.createRadialGradient(ROOM_W / 2, FLOOR_TOP + h / 2, 0.2, ROOM_W / 2, FLOOR_TOP + h / 2, 9);
    abyss.addColorStop(0, '#000000');
    abyss.addColorStop(1, '#1b0f24');
    ctx.fillStyle = abyss;
    ctx.fillRect(0, FLOOR_TOP, ROOM_W, h);
    if (open > 0) {
      for (let i = 0; i < 24; i += 1) {
        const x = ((i * 2.71) % ROOM_W);
        const y = FLOOR_TOP + ((i * 1.37 + time * 1.6) % h);
        ctx.fillStyle = 'rgba(190,150,255,0.18)';
        ctx.fillRect(x, y, 0.05, 0.22);
      }
    }

    const half = (ROOM_W / 2) * (1 - open);
    if (half <= 0.01) {
      this.drawRisingFloor(ctx, state, h);
      return;
    }
    for (const x0 of [0, ROOM_W - half]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, FLOOR_TOP, half, h);
      ctx.clip();
      const shift = x0 === 0 ? -(ROOM_W / 2 - half) : ROOM_W / 2 - half;
      for (let col = 0; col < ROOM_W; col += 1) {
        for (let row = 0; row < 5; row += 1) {
          ctx.fillStyle = (col + row) % 2 ? '#59608a' : '#636a97';
          ctx.fillRect(col + shift, FLOOR_TOP + row * (h / 5), 1.01, h / 5 + 0.01);
        }
      }
      ctx.restore();
    }
  }

  /** Lantai di luar petak naik lagi dari bawah, baris paling bawah lebih dulu. */
  private drawRisingFloor(ctx: CanvasRenderingContext2D, state: GameState, h: number): void {
    if (state.phase !== 'REVEAL') return;
    const rowH = h / FLOOR_ROWS;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, FLOOR_TOP, ROOM_W, h);
    ctx.clip();
    for (let row = FLOOR_ROWS - 1; row >= 0; row -= 1) {
      const progress = rebuildProgress(floorRowCenter(row), state.revealAge);
      if (progress <= 0) continue;
      const eased = 1 - Math.pow(1 - progress, 3);
      const dy = (1 - eased) * rowH * 1.6;
      ctx.globalAlpha = clamp(progress * 2.4, 0, 1);
      for (let col = 0; col < ROOM_W; col += 1) {
        ctx.fillStyle = (col + row) % 2 ? '#59608a' : '#636a97';
        ctx.fillRect(col, FLOOR_TOP + row * rowH + dy, 1.01, rowH + 0.01);
      }
    }
    ctx.restore();
  }

  private drawTiles(ctx: CanvasRenderingContext2D, state: GameState, frame: FrameOptions): void {
    const reveal = state.phase === 'REVEAL';
    for (let i = 0; i < OPTION_COUNT; i += 1) {
      const x = tileLeft(i);
      const blown = reveal && state.blown.includes(i);
      const rise = blown ? rebuildProgress(TILE_CENTER_Y, state.revealAge) : 1;
      if (blown && rise < 1) {
        // Petak yang meledak: lubang hitam, lalu petak baru naik dari bawah.
        ctx.fillStyle = '#05020a';
        roundedRect(ctx, x, TILE_Y, TILE_W, TILE_H, 0.18);
        ctx.fill();
        if (state.revealAge < 0.45) {
          const t = state.revealAge / 0.45;
          ctx.fillStyle = `rgba(255,170,70,${0.85 * (1 - t)})`;
          ctx.beginPath();
          ctx.arc(x + TILE_W / 2, TILE_Y + TILE_H / 2, 0.5 + t * 2, 0, TAU);
          ctx.fill();
        }
        if (rise > 0) {
          const eased = 1 - Math.pow(1 - rise, 3);
          const scale = 0.78 + 0.22 * eased;
          ctx.save();
          ctx.globalAlpha = clamp(rise * 2.4, 0, 1);
          ctx.translate(x + TILE_W / 2, TILE_Y + TILE_H / 2 + (1 - eased) * TILE_H * 1.1);
          ctx.scale(scale, scale);
          ctx.fillStyle = TILE_COLORS[i];
          roundedRect(ctx, -TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, 0.18);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = 0.06;
          roundedRect(ctx, -TILE_W / 2 + 0.12, -TILE_H / 2 + 0.12, TILE_W - 0.24, TILE_H - 0.24, 0.12);
          ctx.stroke();
          ctx.restore();
        }
        continue;
      }
      const correct = reveal && i === state.question.correct;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      roundedRect(ctx, x + 0.06, TILE_Y + 0.14, TILE_W, TILE_H, 0.18);
      ctx.fill();
      ctx.fillStyle = correct ? '#22a35a' : TILE_COLORS[i];
      roundedRect(ctx, x, TILE_Y, TILE_W, TILE_H, 0.18);
      ctx.fill();
      ctx.strokeStyle = correct
        ? `rgba(190,255,210,${0.7 + 0.3 * Math.sin(frame.time * 12)})`
        : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = correct ? 0.14 : 0.06;
      roundedRect(ctx, x + 0.12, TILE_Y + 0.12, TILE_W - 0.24, TILE_H - 0.24, 0.12);
      ctx.stroke();

      // Titik warna: pemain mana saja yang terhitung memilih petak ini.
      const here = state.players.filter((p) => p.alive && tileAt(p.x, p.y) === i);
      here.forEach((p, n) => {
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#10121f';
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.arc(x + TILE_W / 2 + (n - (here.length - 1) / 2) * 0.42, TILE_Y + TILE_H - 0.3, 0.14, 0, TAU);
        ctx.fill();
        ctx.stroke();
      });
    }
  }

  private drawBoard(ctx: CanvasRenderingContext2D, state: GameState): void {
    const { x, y, w, h } = BOARD;
    const hidden = state.phase === 'COUNTDOWN';
    const reveal = state.phase === 'REVEAL' || state.phase === 'FINISHED';
    ctx.fillStyle = '#0e1020';
    roundedRect(ctx, x, y, w, h, 0.25);
    ctx.fill();
    ctx.strokeStyle = '#f6c65b';
    ctx.lineWidth = 0.09;
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f6c65b';
    ctx.font = `700 0.42px ${DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.fillText(`SOAL ${state.round}`, x + 0.4, y + 0.45);
    ctx.textAlign = 'right';
    ctx.fillText(LEVEL_NAMES[levelFor(state.round)], x + w - 0.4, y + 0.45);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 1.25px ${DISPLAY}`;
    const q = state.question;
    const text = hidden ? 'Siap-siap…' : reveal ? `${q.text} = ${q.answer}` : `${q.text} = ?`;
    ctx.fillText(text, ROOM_W / 2, y + h * 0.5, w - 1);

    const ratio = state.phase === 'QUESTION' ? clamp(state.timeLeft / state.duration, 0, 1) : hidden ? 1 : 0;
    const urgent = state.phase === 'QUESTION' && state.timeLeft <= 3;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundedRect(ctx, x + 0.4, y + h - 0.45, w - 2, 0.22, 0.11);
    ctx.fill();
    ctx.fillStyle = urgent ? '#ff4d4d' : '#57d68d';
    if (ratio > 0) {
      roundedRect(ctx, x + 0.4, y + h - 0.45, (w - 2) * ratio, 0.22, 0.11);
      ctx.fill();
    }
    ctx.fillStyle = urgent ? '#ff6b6b' : '#ffffff';
    ctx.font = `800 0.55px ${DISPLAY}`;
    ctx.fillText(String(Math.ceil(state.phase === 'QUESTION' ? state.timeLeft : hidden ? state.duration : 0)), x + w - 0.85, y + h - 0.36);
  }

  private drawSigns(ctx: CanvasRenderingContext2D, state: GameState): void {
    const q = state.question;
    const hidden = state.phase === 'COUNTDOWN';
    const reveal = state.phase === 'REVEAL';
    for (let i = 0; i < OPTION_COUNT; i += 1) {
      const x = tileLeft(i);
      const correct = reveal && i === q.correct;
      ctx.fillStyle = correct ? '#22a35a' : '#f4f1ff';
      roundedRect(ctx, x + 0.1, SIGN.y, TILE_W - 0.2, SIGN.h, 0.2);
      ctx.fill();
      ctx.fillStyle = TILE_COLORS[i];
      ctx.fillRect(x + 0.4, SIGN.y + SIGN.h - 0.1, TILE_W - 0.8, 0.1);
      ctx.fillStyle = correct ? '#ffffff' : '#171a33';
      ctx.font = `800 0.78px ${DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hidden ? '?' : String(q.options[i]), x + TILE_W / 2, SIGN.y + SIGN.h * 0.5, TILE_W - 0.4);
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    player: Player,
    frame: FrameOptions,
  ): void {
    const r = PLAYER_RADIUS * 1.02;
    const motion = state.phase === 'QUESTION' ? clamp((Math.hypot(player.vx, player.vy) - 0.1) / 1.6, 0, 1) : 0;

    ctx.fillStyle = 'rgba(5,6,15,0.4)';
    ctx.beginPath();
    ctx.arc(player.x + r * 0.12, player.y + r * 0.18, r, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.facing);
    const breath = frame.reducedMotion ? 1 : 1 + Math.sin(frame.time * 2.2 + player.x) * 0.018 * (1 - motion);
    // drawStickman memakai satuan piksel untuk garis tepi, jadi digambar besar lalu dikecilkan.
    ctx.scale(breath / 100, breath / 100);
    drawStickman(ctx, player, r * 100, Math.sin(player.walkPhase), 0, motion);
    ctx.restore();

    const labelY = player.y - r * 1.5;
    ctx.fillStyle = 'rgba(12,13,26,0.82)';
    roundedRect(ctx, player.x - 0.36, labelY - 0.21, 0.72, 0.42, 0.21);
    ctx.fill();
    ctx.fillStyle = player.outline;
    ctx.font = `700 0.3px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(player.shortName, player.x, labelY + 0.01);
  }

  /** Jatuh ke jurang (mengecil) atau terlempar oleh ledakan (membesar lalu hilang). */
  private drawLost(ctx: CanvasRenderingContext2D, player: Player): void {
    const t = clamp(player.fallAge / FALL_SECONDS, 0, 1);
    if (t >= 1) return;
    const blasted = player.cause === 'exploded';
    const scale = blasted ? 1 + Math.sin(t * Math.PI) * 0.7 - t * 0.6 : 1 - t * 0.85;
    ctx.save();
    ctx.globalAlpha = 1 - t * t;
    ctx.translate(player.x, player.y + (blasted ? -Math.sin(t * Math.PI) * 1.1 : t * t * 0.5));
    ctx.rotate(player.facing + t * (blasted ? 11 : 4.5));
    ctx.scale(scale / 100, scale / 100);
    drawStickman(ctx, player, PLAYER_RADIUS * 102, Math.sin(t * 26) * 0.6, 0.95, 1);
    ctx.restore();
  }
}
