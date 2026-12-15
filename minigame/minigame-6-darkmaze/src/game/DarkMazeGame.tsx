import { BookOpen, Home, Pause, Play, RotateCcw, Settings, Trophy, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DarkMazeEngine } from './engine';
import { DarkMazeRenderer } from './render';
import type { Screen, Vec2 } from './types';
import { VirtualJoystick } from './VirtualJoystick';

const KEYS: Record<string, Vec2> = {
  arrowup: { x: 0, y: -1 },
  arrowdown: { x: 0, y: 1 },
  arrowleft: { x: -1, y: 0 },
  arrowright: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
};

export default function DarkMazeGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<DarkMazeEngine | null>(null);
  const rendererRef = useRef<DarkMazeRenderer | null>(null);
  const keysRef = useRef(new Set<string>());
  const stickRef = useRef<Vec2>({ x: 0, y: 0 });
  const [screen, setScreen] = useState<Screen>('menu');
  const [treasure, setTreasure] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [volume, setVolume] = useState(0.7);
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));

  if (!engineRef.current) engineRef.current = new DarkMazeEngine();
  if (!rendererRef.current) rendererRef.current = new DarkMazeRenderer();

  const syncUi = useCallback((engine: DarkMazeEngine) => {
    const snap = engine.snapshot();
    setScreen(snap.screen);
    setTreasure(snap.map.chest.taken);
    setToast(snap.toast && engine.time < snap.toast.until ? snap.toast.text : null);
  }, []);

  useEffect(() => {
    const engine = engineRef.current!;
    const renderer = rendererRef.current!;
    let frame = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const input = readInput(keysRef.current, stickRef.current);
      engine.volume = volume;
      engine.update(dt, input);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx && (engine.screen === 'play' || engine.screen === 'pause' || engine.screen === 'victory')) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderer.draw(ctx, w, h, engine.snapshot());
      }
      if (engine.screen !== screen || engine.map.chest.taken !== treasure) syncUi(engine);
      else if (engine.toast?.text !== toast) syncUi(engine);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [screen, treasure, toast, volume, syncUi]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent, down: boolean) => {
      const key = event.key.toLowerCase();
      if (!(key in KEYS) && key !== 'escape') return;
      event.preventDefault();
      if (down) keysRef.current.add(key);
      else keysRef.current.delete(key);
      if (down && key === 'escape') {
        const engine = engineRef.current!;
        if (engine.screen === 'play') {
          engine.setScreen('pause');
          syncUi(engine);
        } else if (engine.screen === 'pause') {
          engine.resume();
          syncUi(engine);
        }
      }
    };
    const down = (event: KeyboardEvent) => onKey(event, true);
    const up = (event: KeyboardEvent) => onKey(event, false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('resize', onResize);
    };
  }, [syncUi]);

  const go = (next: Screen) => {
    const engine = engineRef.current!;
    if (next === 'play' && (engine.screen === 'menu' || engine.screen === 'victory' || engine.won)) {
      engine.start();
    } else if (next === 'play') {
      engine.resume();
    } else {
      engine.setScreen(next);
    }
    keysRef.current.clear();
    stickRef.current = { x: 0, y: 0 };
    syncUi(engine);
  };

  const playing = screen === 'play' || screen === 'pause' || screen === 'victory';
  const stick = Math.round(Math.min(148, Math.max(108, size.height * 0.22)));

  return (
    <div className="dark-maze relative h-full w-full overflow-hidden">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {playing && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
          <div className="rounded-2xl border border-amber-200/20 bg-black/55 px-3 py-2 text-sm backdrop-blur-sm">
            <p className="text-[11px] uppercase tracking-[0.18em] text-amber-200/70">Harta</p>
            <p className="font-semibold text-amber-100">{treasure ? '1 / 1 ditemukan' : '0 / 1 tersembunyi'}</p>
          </div>
          <button
            type="button"
            className="pointer-events-auto grid size-11 place-items-center rounded-full border border-amber-200/25 bg-black/55"
            onClick={() => go(screen === 'pause' ? 'play' : 'pause')}
            aria-label="Jeda"
          >
            {screen === 'pause' ? <Play className="size-5" /> : <Pause className="size-5" />}
          </button>
        </div>
      )}

      {toast && playing && (
        <div className="pointer-events-none absolute left-1/2 top-16 -translate-x-1/2 rounded-full bg-amber-300 px-4 py-2 text-sm font-semibold text-stone-950 shadow-lg">
          {toast}
        </div>
      )}

      {screen === 'play' && (
        <p className="pointer-events-none absolute bottom-3 left-1/2 hidden -translate-x-1/2 text-xs text-amber-100/70 sm:block">
          WASD atau panah untuk berjalan. Esc untuk jeda.
        </p>
      )}

      {screen === 'play' && (
        <div className="absolute bottom-4 left-4">
          <VirtualJoystick
            size={stick}
            onChange={(vector) => {
              stickRef.current = vector;
            }}
          />
        </div>
      )}

      {screen === 'menu' && (
        <Panel>
          <p className="text-xs uppercase tracking-[0.28em] text-amber-300/80">Ancient Underground Ruins</p>
          <h1 className="mt-2 text-4xl font-black tracking-tight text-amber-50">Dark Maze</h1>
          <p className="mt-2 max-w-sm text-sm text-amber-100/75">
            Labirin bawah tanah gelap. Cari peti emas, lalu temukan pintu keluar yang baru terbuka.
          </p>
          <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
            <MenuButton icon={<Play className="size-4" />} label="Play" onClick={() => go('play')} primary />
            <MenuButton icon={<BookOpen className="size-4" />} label="How to Play" onClick={() => go('howto')} />
            <MenuButton icon={<Settings className="size-4" />} label="Settings" onClick={() => go('settings')} />
          </div>
        </Panel>
      )}

      {screen === 'howto' && (
        <Panel>
          <h2 className="text-2xl font-bold">Cara bermain</h2>
          <ul className="mt-3 max-w-sm list-disc space-y-1 pl-5 text-left text-sm text-amber-100/80">
            <li>Gerak dengan WASD, tombol panah, atau joystick.</li>
            <li>Cahaya hanya menerangi sekelilingmu. Jalur lama tetap redup.</li>
            <li>Dinding dan pilar tidak bisa ditembus.</li>
            <li>Ambil peti emas di ruang tersembunyi.</li>
            <li>Pintu keluar terkunci sampai harta ditemukan.</li>
          </ul>
          <MenuButton className="mt-5" icon={<X className="size-4" />} label="Kembali" onClick={() => go('menu')} />
        </Panel>
      )}

      {screen === 'settings' && (
        <Panel>
          <h2 className="text-2xl font-bold">Settings</h2>
          <label className="mt-4 flex w-full max-w-xs flex-col gap-2 text-sm">
            Volume efek
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
            />
          </label>
          <p className="mt-2 text-xs text-amber-100/60">Cahaya obor dan kristal tetap menyala. Volume disimpan untuk sesi ini.</p>
          <MenuButton className="mt-5" icon={<X className="size-4" />} label="Kembali" onClick={() => go('menu')} />
        </Panel>
      )}

      {screen === 'pause' && (
        <Panel>
          <h2 className="text-2xl font-bold">Jeda</h2>
          <div className="mt-4 flex w-full max-w-xs flex-col gap-2">
            <MenuButton icon={<Play className="size-4" />} label="Resume" onClick={() => go('play')} primary />
            <MenuButton
              icon={<RotateCcw className="size-4" />}
              label="Restart"
              onClick={() => {
                engineRef.current!.start();
                syncUi(engineRef.current!);
              }}
            />
            <MenuButton icon={<Home className="size-4" />} label="Main Menu" onClick={() => go('menu')} />
          </div>
        </Panel>
      )}

      {screen === 'victory' && (
        <Panel>
          <Trophy className="size-10 text-amber-300" />
          <h2 className="mt-2 text-3xl font-black">Victory</h2>
          <p className="mt-2 max-w-sm text-sm text-amber-100/80">
            Harta karun berhasil ditemukan dan pintu reruntuhan terbuka. Kau keluar dari kegelapan.
          </p>
          <div className="mt-5 flex w-full max-w-xs flex-col gap-2">
            <MenuButton
              icon={<RotateCcw className="size-4" />}
              label="Play Again"
              primary
              onClick={() => {
                engineRef.current!.start();
                syncUi(engineRef.current!);
              }}
            />
            <MenuButton icon={<Home className="size-4" />} label="Main Menu" onClick={() => go('menu')} />
          </div>
        </Panel>
      )}
    </div>
  );
}

function readInput(keys: Set<string>, stick: Vec2): Vec2 {
  let x = stick.x;
  let y = stick.y;
  for (const key of keys) {
    const dir = KEYS[key];
    if (!dir) continue;
    x += dir.x;
    y += dir.y;
  }
  const len = Math.hypot(x, y);
  if (len > 1) return { x: x / len, y: y / len };
  return { x, y };
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-[#0c0907]/78 p-6 backdrop-blur-[2px]">
      <div className="flex w-full max-w-md flex-col items-center rounded-3xl border border-amber-200/15 bg-[#1a140f]/90 px-6 py-7 text-center shadow-2xl">
        {children}
      </div>
    </div>
  );
}

function MenuButton({
  icon,
  label,
  onClick,
  primary = false,
  className = '',
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  primary?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold ${
        primary ? 'bg-amber-300 text-stone-950' : 'bg-stone-800 text-amber-50'
      } ${className}`}
    >
      {icon}
      {label}
    </button>
  );
}
