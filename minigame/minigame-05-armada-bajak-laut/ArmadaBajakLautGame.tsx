import {
  Menu as MenuIcon,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { StartCountdown } from '../StartCountdown';
import { ArmadaAudio } from './audio';
import { ArmadaEngine, createEmptyInputs } from './engine';
import type { InputMap } from './engine';
import { PirateJoystick } from './PirateJoystick';
import { ArmadaRenderer, computeMapTransform } from './render';
import type { ArmadaUiState, CornerSlot, GameEvent, JoystickInput, PlayerId } from './types';

const VOLUME_STORAGE_KEY = 'armada-bajak-laut:volume';

interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface ViewportLayout {
  width: number;
  height: number;
  stickSize: number;
  cornerGap: number;
  safe: SafeInsets;
}

const ZERO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const readSafeArea = (): SafeInsets => {
  if (typeof document === 'undefined') return ZERO_INSETS;
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  document.body.appendChild(probe);
  const style = window.getComputedStyle(probe);
  const parse = (val: string): number => {
    const n = Number.parseFloat(val);
    return Number.isFinite(n) ? n : 0;
  };
  const safe: SafeInsets = {
    top: parse(style.paddingTop),
    right: parse(style.paddingRight),
    bottom: parse(style.paddingBottom),
    left: parse(style.paddingLeft),
  };
  probe.remove();
  return safe;
};

const computeLayout = (): ViewportLayout => {
  const { width, height } = getStageSize();
  const safe = toStageInsets(readSafeArea());
  const shortSide = Math.min(width, height);
  const stickSize = Math.round(clamp(shortSide * 0.22, 92, 142));
  const cornerGap = Math.round(clamp(shortSide * 0.025, 10, 24));
  return { width, height, stickSize, cornerGap, safe };
};

const readStoredVolume = (): number => {
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return 0.72;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? clamp(parsed, 0, 1) : 0.72;
  } catch {
    return 0.72;
  }
};

const cornerStyle = (corner: CornerSlot, layout: ViewportLayout): CSSProperties => {
  const { safe, cornerGap } = layout;
  switch (corner) {
    case 'top-left':
      return { left: safe.left + cornerGap, top: safe.top + cornerGap };
    case 'top-right':
      return { right: safe.right + cornerGap, top: safe.top + cornerGap };
    case 'bottom-left':
      return { left: safe.left + cornerGap, bottom: safe.bottom + cornerGap };
    case 'bottom-right':
      return { right: safe.right + cornerGap, bottom: safe.bottom + cornerGap };
  }
};

/** Keyboard bindings for desktop testing (WASD, Arrows, TFGH, IJKL). */
const KEY_BINDINGS: Record<PlayerId, { up: string; down: string; left: string; right: string }> = {
  p1: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
  p2: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
  p3: { up: 'KeyT', down: 'KeyG', left: 'KeyF', right: 'KeyH' },
  p4: { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL' },
};

export default function ArmadaBajakLautGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new ArmadaEngine(playerCount));
  const [renderer] = useState(() => new ArmadaRenderer());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<ArmadaAudio | null>(null);
  const audioUnlockedRef = useRef(false);
  const touchInputsRef = useRef<InputMap>(createEmptyInputs());
  const keysDownRef = useRef<Set<string>>(new Set());

  const [ui, setUi] = useState<ArmadaUiState>(() => engine.getUiState());
  const [layout, setLayout] = useState<ViewportLayout>(() => computeLayout());
  const [volume, setVolume] = useState<number>(() => readStoredVolume());
  const [runKey, setRunKey] = useState(0);

  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const unlockAudio = useCallback(() => {
    if (audioUnlockedRef.current) return;
    const audio = audioRef.current;
    if (!audio) return;
    void audio
      .unlock()
      .then(() => {
        audioUnlockedRef.current = true;
      })
      .catch(() => undefined);
  }, []);

  // Initialize & dispose Web Audio SFX
  useEffect(() => {
    const audio = new ArmadaAudio(volumeRef.current);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setVolume(volume);
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, volume.toFixed(2));
    } catch {
      // Ignore storage quota errors
    }
  }, [volume]);

  // Responsive viewport listener (resize, orientationchange, mobile address bar visualViewport)
  useEffect(() => {
    const update = () => setLayout(computeLayout());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  // Auto-pause when tab becomes hidden
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && engine.state.phase === 'PLAYING') {
        engine.setPaused(true);
        setUi(engine.getUiState());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [engine]);

  // Keyboard fallback for desktop play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      unlockAudio();
      if (e.code === 'Escape' && engine.state.phase !== 'FINISHED') {
        const nextPaused = engine.state.phase !== 'PAUSED';
        engine.setPaused(nextPaused);
        setUi(engine.getUiState());
        return;
      }
      if (e.code.startsWith('Arrow')) e.preventDefault();
      keysDownRef.current.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysDownRef.current.delete(e.code);
    };
    const onBlur = () => {
      keysDownRef.current.clear();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [engine, unlockAudio]);

  const handleRestart = useCallback(() => {
    unlockAudio();
    audioRef.current?.playUiClick();
    touchInputsRef.current = createEmptyInputs();
    keysDownRef.current.clear();
    engine.restart();
    setRunKey((k) => k + 1);
    setUi(engine.getUiState());
  }, [engine, unlockAudio]);

  const handlePause = useCallback(() => {
    if (engine.state.phase === 'FINISHED') return;
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.setPaused(true);
    setUi(engine.getUiState());
  }, [engine, unlockAudio]);

  const handleResume = useCallback(() => {
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.setPaused(false);
    setUi(engine.getUiState());
  }, [engine, unlockAudio]);

  const handleMenu = useCallback(() => {
    audioRef.current?.playUiClick();
    navigate('/games');
  }, [navigate]);

  const joystickHandlers = useMemo<Record<PlayerId, (input: JoystickInput) => void>>(() => {
    const make = (id: PlayerId) => (input: JoystickInput) => {
      unlockAudio();
      touchInputsRef.current[id] = input;
    };
    return {
      p1: make('p1'),
      p2: make('p2'),
      p3: make('p3'),
      p4: make('p4'),
    };
  }, [unlockAudio]);

  // Main 60 FPS game loop + DPR canvas sync
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let stageW = 0;
    let stageH = 0;
    let dpr = 1;

    const resizeCanvas = () => {
      const size = getStageSize();
      stageW = Math.max(1, Math.round(size.width));
      stageH = Math.max(1, Math.round(size.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(stageW * dpr);
      canvas.height = Math.round(stageH * dpr);
      canvas.style.width = `${stageW}px`;
      canvas.style.height = `${stageH}px`;
      const tf = computeMapTransform(stageW, stageH);
      engine.setVisibleBounds(tf.visibleMinX, tf.visibleMinY, tf.visibleMaxX, tf.visibleMaxY);
    };

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(canvas);
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', resizeCanvas);
    window.visualViewport?.addEventListener('resize', resizeCanvas);

    let rafId = 0;
    let lastTime = performance.now();
    let uiClock = 0;
    let lastPhase = engine.state.phase;
    let lastAlive = engine.state.ships.filter((s) => s.alive).length;

    const playEvents = (events: GameEvent[]) => {
      const audio = audioRef.current;
      if (!audio) return;
      for (const ev of events) {
        if (ev.type === 'countdown') audio.playCountdown(ev.value);
        else if (ev.type === 'go') audio.playGo();
        else if (ev.type === 'fire') audio.playCannonFire();
        else if (ev.type === 'hit') audio.playHit(ev.remainingHp <= 0);
        else if (ev.type === 'obstacle-hit') audio.playHit(false);
        else if (ev.type === 'splash') audio.playSplash();
        else if (ev.type === 'victory') audio.playVictory();
      }
    };

    const mergeInputs = (): InputMap => {
      const keys = keysDownRef.current;
      const merged = createEmptyInputs();
      const ids: PlayerId[] = ['p1', 'p2', 'p3', 'p4'];
      for (const id of ids) {
        const touch = touchInputsRef.current[id];
        if (touch.active) {
          merged[id] = touch;
          continue;
        }
        const bind = KEY_BINDINGS[id];
        const kx = (keys.has(bind.right) ? 1 : 0) - (keys.has(bind.left) ? 1 : 0);
        const ky = (keys.has(bind.down) ? 1 : 0) - (keys.has(bind.up) ? 1 : 0);
        const kmag = Math.hypot(kx, ky);
        if (kmag > 0) {
          merged[id] = { x: kx / kmag, y: ky / kmag, active: true };
        }
      }
      return merged;
    };

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      engine.step(dt, mergeInputs());
      playEvents(engine.drainEvents());

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.render(ctx, stageW, stageH, engine.map, engine.state);

      uiClock += dt;
      const currentAlive = engine.state.ships.filter((s) => s.alive).length;
      if (uiClock >= 0.08 || engine.state.phase !== lastPhase || currentAlive !== lastAlive) {
        uiClock = 0;
        lastPhase = engine.state.phase;
        lastAlive = currentAlive;
        setUi(engine.getUiState());
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', resizeCanvas);
      window.removeEventListener('orientationchange', resizeCanvas);
      window.visualViewport?.removeEventListener('resize', resizeCanvas);
    };
  }, [engine, renderer]);

  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  return (
    <main
      className="armada-game fixed inset-0 z-50 select-none overflow-hidden bg-[#0369A1] text-white"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        aria-label="Arena pertempuran laut Armada Bajak Laut"
      />

      {/* Top Center HUD: Wooden Sign ("X / N Pemain Tersisa") + Pause Button */}
      <div
        className="pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-2"
        style={{ top: layout.safe.top + 8 }}
      >
        <div className="armada-wood-sign flex items-center gap-2.5 rounded-xl px-3.5 py-1.5 sm:px-4 sm:py-2">
          {/* Skull & Crossed Swords Emblem */}
          <div className="relative flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-[#2c1002] bg-[#fef3c7] text-[#1e1b4b] shadow-inner sm:size-9">
            <Skull className="size-5 stroke-[2.4]" aria-hidden />
          </div>
          <div className="flex flex-col leading-tight">
            <span className="text-center text-base font-extrabold tracking-tight text-[#fffbeb] [text-shadow:0_2px_0_#2c1002] sm:text-xl">
              {ui.aliveCount} / {ui.totalPlayers}
            </span>
            <span className="text-[11px] font-bold tracking-wide text-[#fde68a] [text-shadow:0_1.5px_0_#2c1002] sm:text-xs">
              Pemain Tersisa
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePause}
          disabled={ui.phase === 'FINISHED'}
          aria-label="Jeda permainan"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#2c1002] bg-[#7c350d]/95 text-[#fef3c7] shadow-lg transition hover:brightness-110 active:scale-95 disabled:pointer-events-none disabled:opacity-35"
        >
          <Pause size={18} />
        </button>
      </div>

      {/* Multi-touch Virtual Joysticks (only active players) */}
      {ui.phase !== 'FINISHED' &&
        ui.ships.map((ship) => (
          <div
            key={`${ship.id}-${runKey}`}
            className="absolute z-20"
            style={cornerStyle(ship.corner, layout)}
          >
            <PirateJoystick
              color={ship.color}
              deepColor={ship.deepColor}
              outline={ship.outline}
              size={layout.stickSize}
              disabled={!ship.alive || ui.phase !== 'PLAYING'}
              cooldownRatio={ship.cooldownRatio}
              ariaLabel={`Joystick Kapten ${ship.colorName}`}
              onChange={joystickHandlers[ship.id]}
            />
          </div>
        ))}

      {/* Bottom Center Parchment Hint (fades after 5s or first shot) */}
      <div
        className={`pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 px-3 transition-opacity duration-500 ${
          ui.showHint ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ bottom: layout.safe.bottom + 12 }}
      >
        <div className="armada-parchment-hint flex max-w-[min(86vw,34rem)] items-center gap-2.5 rounded-xl px-4 py-2 text-center text-[#2c1002]">
          <span className="text-lg sm:text-xl" aria-hidden>
            💣
          </span>
          <p className="text-xs font-extrabold leading-snug sm:text-sm">
            Arahkan Joystick untuk bergerak, lepas untuk menembak meriam!
          </p>
        </div>
      </div>

      {/* Start 3-2-1-GO Countdown */}
      <StartCountdown phase={ui.phase} countdown={ui.countdown} goFlash={ui.goFlash} />

      {/* Pause Modal */}
      {ui.phase === 'PAUSED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="armada-winner-panel animate-armada-pop w-full max-w-xs rounded-2xl px-5 py-6 text-[#2c1002]">
            <h2 className="text-center text-2xl font-extrabold uppercase tracking-tight">
              Jeda
            </h2>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleResume}
                autoFocus
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#3b1503] bg-gradient-to-b from-[#fde047] to-[#f59e0b] px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide text-[#2c1002] shadow-md transition hover:brightness-105 active:scale-95"
              >
                <Play size={15} fill="currentColor" />
                Lanjut
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#78350f] bg-[#fffbeb] px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide text-[#2c1002] transition hover:bg-[#fef3c7] active:scale-95"
              >
                <RotateCcw size={15} />
                Main Lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#78350f] bg-[#fffbeb] px-4 py-2.5 text-sm font-extrabold uppercase tracking-wide text-[#2c1002] transition hover:bg-[#fef3c7] active:scale-95"
              >
                <MenuIcon size={15} />
                Menu
              </button>
            </div>

            <div className="mt-4 border-t border-[#92400e]/30 pt-3">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#78350f]">
                <span className="flex items-center gap-1.5">
                  <VolumeIcon size={15} />
                  Volume
                </span>
                <span>{Math.round(volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(volume * 100)}
                onChange={(e) => setVolume(Number(e.currentTarget.value) / 100)}
                aria-label="Volume"
                className="mt-2 h-2 w-full cursor-pointer accent-[#d97706]"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Winner Screen: "Kapten {warna} Menang!" + "Main Lagi" & "Menu" */}
      {ui.phase === 'FINISHED' ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            ui.winner ? `Kapten ${ui.winner.colorName} Menang!` : 'Pertempuran Selesai'
          }
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
        >
          <div className="armada-winner-panel animate-armada-pop w-full max-w-md rounded-3xl px-6 py-7 text-center text-[#2c1002]">
            <div
              className="mx-auto flex size-14 items-center justify-center rounded-full border-[3px] border-[#3b1503] shadow-md"
              style={{ backgroundColor: ui.winner?.color ?? '#FACC15' }}
            >
              <Skull className="size-8 text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.5)]" aria-hidden />
            </div>

            <p className="mt-3 text-xs font-extrabold uppercase tracking-[0.2em] text-[#92400e]">
              Armada Bajak Laut
            </p>
            <h2 className="mt-1 text-2xl font-extrabold leading-tight tracking-tight text-[#1c0b02] sm:text-3xl">
              {ui.winner ? `Kapten ${ui.winner.colorName} Menang!` : 'Seri!'}
            </h2>
            <p className="mt-1.5 text-sm font-bold text-[#78350f]">
              Kapal terakhir yang bertahan di lautan!
            </p>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleRestart}
                autoFocus
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border-2 border-[#3b1503] bg-gradient-to-b from-[#fde047] to-[#f59e0b] px-5 py-3 text-sm font-extrabold uppercase tracking-wide text-[#1c0b02] shadow-md transition hover:brightness-105 active:scale-95"
              >
                <RotateCcw size={16} />
                Main Lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border-2 border-[#78350f] bg-[#fffbeb] px-5 py-3 text-sm font-extrabold uppercase tracking-wide text-[#2c1002] transition hover:bg-[#fef3c7] active:scale-95"
              >
                <MenuIcon size={16} />
                Menu
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
