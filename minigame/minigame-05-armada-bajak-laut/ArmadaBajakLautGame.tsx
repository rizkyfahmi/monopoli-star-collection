import { stickCornerOffset, stickSizeFor } from '../../src/utils/joystickLayout';
import { Pause, Skull } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { PiratePauseMenu } from '../PiratePauseMenu';
import { WinPopup, resolvePlayerColorLabel } from '../WinPopup';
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
  compact: boolean;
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
  const compact = shortSide <= 540;
  const stickSize = stickSizeFor(width, height);
  const cornerGap = stickCornerOffset(width, height, stickSize).x;
  return { width, height, stickSize, cornerGap, compact, safe };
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

/** Keyboard bindings matching Panduan Pemain (WASD+F, Arrows+Enter, IJKL+O, TFGH+Y). */
const KEY_BINDINGS: Record<PlayerId, { up: string; down: string; left: string; right: string }> = {
  p1: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
  p2: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
  p3: { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL' },
  p4: { up: 'KeyT', down: 'KeyG', left: 'KeyF', right: 'KeyH' },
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
      if (!e.repeat && engine.state.phase === 'PLAYING') {
        const actionMap: Record<string, PlayerId> = {
          Enter: 'p2',
          NumpadEnter: 'p2',
          KeyO: 'p3',
          KeyY: 'p4',
        };
        if (playerCount < 4) actionMap.KeyF = 'p1';
        const actionPid = actionMap[e.code];
        if (actionPid) {
          if (e.code === 'Enter' || e.code === 'NumpadEnter') e.preventDefault();
          if (engine.fireByPlayer(actionPid)) {
            audioRef.current?.playCannonFire();
          }
          return;
        }
      }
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
        className={`pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 items-center ${
          layout.compact ? 'gap-1' : 'gap-1.5'
        }`}
        style={{ top: layout.safe.top + (layout.compact ? 3 : 6) }}
      >
        <div
          className={`armada-wood-sign flex items-center ${
            layout.compact ? 'gap-1 rounded-full px-2 py-0.5' : 'gap-2 rounded-xl px-3 py-1'
          }`}
          style={layout.compact ? { borderWidth: 1.5 } : { borderWidth: 2 }}
        >
          {/* Skull Emblem */}
          <div
            className={`relative flex shrink-0 items-center justify-center rounded-full border border-[#2c1002] bg-[#fef3c7] text-[#1e1b4b] shadow-inner ${
              layout.compact ? 'size-4' : 'size-7'
            }`}
          >
            <Skull className={layout.compact ? 'size-2.5 stroke-[2.3]' : 'size-4 stroke-[2.3]'} aria-hidden />
          </div>
          <div className={layout.compact ? 'flex items-baseline gap-1 leading-none' : 'flex flex-col leading-tight'}>
            <span
              className={`text-center font-extrabold tracking-tight text-[#fffbeb] [text-shadow:0_1.5px_0_#2c1002] ${
                layout.compact ? 'text-[11px]' : 'text-base'
              }`}
            >
              {ui.aliveCount}/{ui.totalPlayers}
            </span>
            <span
              className={`font-bold tracking-wide text-[#fde68a] [text-shadow:0_1px_0_#2c1002] ${
                layout.compact ? 'text-[9px]' : 'text-[11px]'
              }`}
            >
              Pemain Tersisa
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePause}
          disabled={ui.phase === 'FINISHED'}
          aria-label="Jeda permainan"
          className={`pointer-events-auto flex items-center justify-center rounded-full border-2 border-[#2c1002] bg-[#7c350d]/95 text-[#fef3c7] shadow-lg transition hover:brightness-110 active:scale-95 disabled:pointer-events-none disabled:opacity-35 ${
            layout.compact ? 'h-7 w-7' : 'h-9 w-9'
          }`}
        >
          <Pause size={layout.compact ? 12 : 15} />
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
        <div
          className={`armada-parchment-hint flex max-w-[min(86vw,34rem)] items-center rounded-xl text-center text-[#2c1002] ${
            layout.compact ? 'gap-1.5 px-2.5 py-1' : 'gap-2.5 px-4 py-2'
          }`}
        >
          <span className={layout.compact ? 'text-sm' : 'text-xl'} aria-hidden>
            💣
          </span>
          <p className={`font-extrabold leading-snug ${layout.compact ? 'text-[10px]' : 'text-sm'}`}>
            Arahkan Joystick untuk bergerak, lepas untuk menembak meriam!
          </p>
        </div>
      </div>

      {/* Start 3-2-1-GO Countdown */}
      <StartCountdown phase={ui.phase} countdown={ui.countdown} goFlash={ui.goFlash} />

      {/* Pause Modal */}
      {ui.phase === 'PAUSED' ? (
        <PiratePauseMenu
          volume={volume}
          onResume={handleResume}
          onMenu={handleMenu}
          onRestart={handleRestart}
          onVolumeChange={setVolume}
        />
      ) : null}

      {/* Winner Screen: "Kapten {warna} Menang!" + "Main Lagi" & "Menu" */}
      {ui.phase === 'FINISHED' ? (
        <WinPopup
          winnerName={resolvePlayerColorLabel(
            ui.winner?.color,
            ui.winner ? `PLAYER ${ui.winner.colorName}` : 'SERI',
          )}
          onMenu={handleMenu}
          onRestart={handleRestart}
        />
      ) : null}
    </main>
  );
}
