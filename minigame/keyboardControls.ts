import { useEffect, useRef } from 'react';

/**
 * Keyboard bersama semua minigame (satu keyboard bisa dipakai sampai 4 pemain, tanpa saling bentrok):
 *   P1 : W A S D            (aksi: Spasi)
 *   P2 : Panah              (aksi: Enter)
 *   P3 : T F G H
 *   P4 : I J K L
 * Tiap tombol milik tepat satu pemain, jadi tekanan pemain lain tidak pernah mengubah gerak pemain ini.
 * Analog sentuh tetap bekerja berdampingan: yang terakhir dipakai pemain itu yang menang (lihat
 * `onMove`), jadi laptop touchscreen bisa memakai jari dan keyboard bersamaan antar pemain.
 */

export type PlayerSlot = 'player-1' | 'player-2' | 'player-3' | 'player-4';
export interface Vec2 { x: number; y: number }

interface Binding {
  player: PlayerSlot;
  /** Arah gerak, atau null bila tombol itu tombol aksi. */
  dx: number;
  dy: number;
  action: boolean;
}

const move = (player: PlayerSlot, dx: number, dy: number): Binding => ({ player, dx, dy, action: false });
const act = (player: PlayerSlot): Binding => ({ player, dx: 0, dy: 0, action: true });

export const KEY_BINDINGS: Readonly<Record<string, Binding>> = {
  KeyW: move('player-1', 0, -1), KeyA: move('player-1', -1, 0), KeyS: move('player-1', 0, 1), KeyD: move('player-1', 1, 0),
  Space: act('player-1'),
  ArrowUp: move('player-2', 0, -1), ArrowLeft: move('player-2', -1, 0), ArrowDown: move('player-2', 0, 1), ArrowRight: move('player-2', 1, 0),
  Enter: act('player-2'), NumpadEnter: act('player-2'),
  KeyT: move('player-3', 0, -1), KeyF: move('player-3', -1, 0), KeyG: move('player-3', 0, 1), KeyH: move('player-3', 1, 0),
  KeyI: move('player-4', 0, -1), KeyJ: move('player-4', -1, 0), KeyK: move('player-4', 0, 1), KeyL: move('player-4', 1, 0),
};

/** Teks tombol untuk petunjuk di layar. */
export const KEY_LEGEND: Readonly<Record<PlayerSlot, { move: string[]; action: string }>> = {
  'player-1': { move: ['W', 'A', 'S', 'D'], action: 'Spasi' },
  'player-2': { move: ['↑', '←', '↓', '→'], action: 'Enter' },
  'player-3': { move: ['T', 'F', 'G', 'H'], action: 'T F G H' },
  'player-4': { move: ['I', 'J', 'K', 'L'], action: 'I J K L' },
};

const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
};

const vectorFor = (pressed: ReadonlySet<string>, player: PlayerSlot): Vec2 => {
  let x = 0;
  let y = 0;
  for (const code of pressed) {
    const b = KEY_BINDINGS[code];
    if (!b || b.player !== player || b.action) continue;
    x += b.dx;
    y += b.dy;
  }
  const length = Math.hypot(x, y);
  return length > 1 ? { x: x / length, y: y / length } : { x, y };
};

const PLAYERS: readonly PlayerSlot[] = ['player-1', 'player-2', 'player-3', 'player-4'];

interface Options {
  /** False saat jeda / selesai: semua tombol dilepas paksa. */
  enabled: boolean;
  /** Dipanggil hanya saat vektor gerak pemain itu berubah. (0,0) = tidak ada tombol arah ditekan. */
  onMove?: (player: PlayerSlot, vector: Vec2) => void;
  /** Tombol aksi (opsional): `down` true saat ditekan pertama kali, false saat dilepas semuanya. */
  onAction?: (player: PlayerSlot, down: boolean) => void;
  /** Dipanggil pada tombol permainan pertama (untuk membuka audio). */
  onActivity?: () => void;
  /** Hanya pemain yang ikut main. */
  playerCount: number;
}

/**
 * Menghubungkan keyboard ke `onMove` / `onAction` tiap pemain. Tidak menyentuh analog sentuh:
 * saat tidak ada tombol arah ditekan, hook ini tidak mengirim apa pun kecuali satu nol saat tombol
 * terakhir dilepas, sehingga analog yang sedang disentuh pemain lain tidak terganggu.
 */
export function useKeyboardControls({ enabled, onMove, onAction, onActivity, playerCount }: Options): void {
  const handlers = useRef({ onMove, onAction, onActivity, playerCount, enabled });
  handlers.current = { onMove, onAction, onActivity, playerCount, enabled };

  useEffect(() => {
    const pressed = new Set<string>();
    const last = new Map<PlayerSlot, Vec2>();
    const actionDown = new Set<PlayerSlot>();

    const active = (player: PlayerSlot): boolean => PLAYERS.indexOf(player) < handlers.current.playerCount;

    const sync = (player: PlayerSlot) => {
      const next = vectorFor(pressed, player);
      const prev = last.get(player) ?? { x: 0, y: 0 };
      if (next.x === prev.x && next.y === prev.y) return;
      last.set(player, next);
      handlers.current.onMove?.(player, next);
    };

    const syncAction = (player: PlayerSlot) => {
      const held = [...pressed].some((code) => {
        const b = KEY_BINDINGS[code];
        return b && b.player === player;
      });
      if (held && !actionDown.has(player)) {
        actionDown.add(player);
        handlers.current.onAction?.(player, true);
      } else if (!held && actionDown.has(player)) {
        actionDown.delete(player);
        handlers.current.onAction?.(player, false);
      }
    };

    const releaseAll = () => {
      pressed.clear();
      for (const player of PLAYERS) {
        sync(player);
        syncAction(player);
      }
    };

    const down = (event: KeyboardEvent) => {
      const binding = KEY_BINDINGS[event.code];
      if (!binding || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      if (!handlers.current.enabled || !active(binding.player)) return;
      event.preventDefault();
      handlers.current.onActivity?.();
      if (pressed.has(event.code)) return;
      pressed.add(event.code);
      sync(binding.player);
      syncAction(binding.player);
    };

    const up = (event: KeyboardEvent) => {
      const binding = KEY_BINDINGS[event.code];
      if (!binding || !pressed.delete(event.code)) return;
      sync(binding.player);
      syncAction(binding.player);
    };

    const hide = () => {
      if (document.hidden) releaseAll();
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', releaseAll);
      document.removeEventListener('visibilitychange', hide);
      releaseAll();
    };
  }, []);

  // Saat dinonaktifkan (jeda / selesai), lepaskan semua tombol.
  useEffect(() => {
    if (!enabled) window.dispatchEvent(new Event('blur'));
  }, [enabled]);
}
