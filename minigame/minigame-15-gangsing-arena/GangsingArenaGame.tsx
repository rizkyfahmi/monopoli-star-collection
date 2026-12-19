import {
  Heart,
  Menu as MenuIcon,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { scaleStick, stickCornerOffset } from '../../src/utils/joystickLayout';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { RematchBanner } from '../RematchBanner';
import { GangsingArenaAudio } from './audio';
import { GangsingArenaEngine, createDefaultMoves } from './engine';
import { GangsingArenaRenderer } from './render';
import type {
  GameEvent,
  GangsingArenaUiState,
  PlayerHudInfo,
  PlayerId,
  PlayerMoveMap,
  Vec2,
} from './types';
import { VirtualJoystick } from './VirtualJoystick';
import { useBotDriver } from '../../src/bot/useBot';

const VOLUME_STORAGE_KEY = 'star-collection:volume:gangsing-arena';
const ZERO_VECTOR: Vec2 = { x: 0, y: 0 };

const PLAYER_IDS: readonly PlayerId[] = [
  'player-1',
  'player-2',
  'player-3',
  'player-4',
];

/**
 * Desktop Keyboard Controls:
 * - P1 Merah  : WASD
 * - P2 Biru   : Arrow Keys
 * - P3 Kuning : TFGH
 * - P4 Hijau  : IJKL
 */
const KEYBOARD_BINDINGS: Record<string, readonly [PlayerId, number, number]> = {
  KeyW: ['player-1', 0, -1],
  KeyS: ['player-1', 0, 1],
  KeyA: ['player-1', -1, 0],
  KeyD: ['player-1', 1, 0],
  ArrowUp: ['player-2', 0, -1],
  ArrowDown: ['player-2', 0, 1],
  ArrowLeft: ['player-2', -1, 0],
  ArrowRight: ['player-2', 1, 0],
  KeyT: ['player-3', 0, -1],
  KeyG: ['player-3', 0, 1],
  KeyF: ['player-3', -1, 0],
  KeyH: ['player-3', 1, 0],
  KeyI: ['player-4', 0, -1],
  KeyK: ['player-4', 0, 1],
  KeyJ: ['player-4', -1, 0],
  KeyL: ['player-4', 1, 0],
};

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
  cornerX: number;
  cornerY: number;
  safe: SafeInsets;
  boardInsets: SafeInsets;
}

type CornerSlot = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

const ZERO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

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

const readSafeArea = (): SafeInsets => {
  if (typeof document === 'undefined') return ZERO_INSETS;
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  document.body.appendChild(probe);
  const computed = window.getComputedStyle(probe);
  const parse = (value: string): number => {
    const numeric = Number.parseFloat(value);
    return Number.isFinite(numeric) ? numeric : 0;
  };
  const safe: SafeInsets = {
    top: parse(computed.paddingTop),
    right: parse(computed.paddingRight),
    bottom: parse(computed.paddingBottom),
    left: parse(computed.paddingLeft),
  };
  probe.remove();
  return safe;
};

const computeLayout = (measuredW?: number, measuredH?: number): ViewportLayout => {
  const stage = getStageSize();
  const width = measuredW && measuredW > 0 ? measuredW : stage.width;
  const height = measuredH && measuredH > 0 ? measuredH : stage.height;
  const safe = toStageInsets(readSafeArea());
  const shortEdge = Math.min(width, height);
  const stickSize = scaleStick(clamp(Math.round(shortEdge * 0.24), 90, 148));
  const corner = stickCornerOffset(width, height, stickSize);

  const sideReserve =
    width >= height * 1.38
      ? Math.max(24, Math.round(stickSize * 0.86))
      : Math.max(10, Math.round(stickSize * 0.24));

  return {
    width,
    height,
    stickSize,
    cornerX: Math.max(10, Math.round(corner.x * 0.45)),
    cornerY: Math.max(28, Math.round(shortEdge * 0.085)),
    safe,
    boardInsets: {
      top: safe.top + 38,
      bottom: safe.bottom + 36,
      left: safe.left + sideReserve,
      right: safe.right + sideReserve,
    },
  };
};

/**
 * Corner assignment matching the 4 diagonal colored walls & reference images:
 * - P1 Merah  : Bottom-Left
 * - P2 Biru   : Top-Right
 * - P3 Kuning : Top-Left
 * - P4 Hijau  : Bottom-Right
 */
const getPlayerCorner = (id: PlayerId): CornerSlot => {
  switch (id) {
    case 'player-1':
      return 'bottom-left';
    case 'player-2':
      return 'top-right';
    case 'player-3':
      return 'top-left';
    case 'player-4':
      return 'bottom-right';
  }
};

const joystickPosition = (slot: CornerSlot, layout: ViewportLayout): CSSProperties => {
  switch (slot) {
    case 'top-left':
      return { left: layout.safe.left + layout.cornerX, top: layout.safe.top + layout.cornerY + 18 };
    case 'top-right':
      return { right: layout.safe.right + layout.cornerX, top: layout.safe.top + layout.cornerY + 18 };
    case 'bottom-left':
      return { left: layout.safe.left + layout.cornerX, bottom: layout.safe.bottom + layout.cornerY + 18 };
    case 'bottom-right':
      return { right: layout.safe.right + layout.cornerX, bottom: layout.safe.bottom + layout.cornerY + 18 };
  }
};

const heartPanelPosition = (slot: CornerSlot, safe: SafeInsets): CSSProperties => {
  const padX = 'clamp(12px, 11vw, 150px)';
  switch (slot) {
    case 'top-left':
      return { left: `calc(${safe.left}px + ${padX})`, top: safe.top };
    case 'top-right':
      return { right: `calc(${safe.right}px + ${padX})`, top: safe.top };
    case 'bottom-left':
      return { left: `calc(${safe.left}px + ${padX})`, bottom: safe.bottom };
    case 'bottom-right':
      return { right: `calc(${safe.right}px + ${padX})`, bottom: safe.bottom };
  }
};

const formatPercent = (volume: number): string => `${Math.round(volume * 100)}%`;

export default function GangsingArenaGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new GangsingArenaEngine(playerCount));
  const [renderer] = useState(() => new GangsingArenaRenderer());

  const [ui, setUi] = useState<GangsingArenaUiState>(() => engine.getUiState());
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [layout, setLayout] = useState<ViewportLayout>(() => computeLayout());
  const [runKey, setRunKey] = useState(0);

  const mainRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<GangsingArenaAudio | null>(null);
  const audioUnlockedRef = useRef(false);
  const stickMovesRef = useRef<PlayerMoveMap>(createDefaultMoves());
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const keysPressedRef = useRef<Set<string>>(new Set());
  const reducedMotionRef = useRef(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const resetMoves = useCallback(() => {
    for (const id of PLAYER_IDS) {
      stickMovesRef.current[id] = { ...ZERO_VECTOR };
    }
    keysPressedRef.current.clear();
  }, []);

  const unlockAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audioUnlockedRef.current = true;
    void audio.unlock().then(() => {
      if (
        volumeRef.current > 0 &&
        audioRef.current === audio &&
        engine.state.phase === 'PLAYING'
      ) {
        audio.startMusic();
      }
    });
  }, [engine]);

  const padHandlers = useMemo<Record<PlayerId, (vector: Vec2) => void>>(() => {
    const makeHandler = (id: PlayerId) => (vector: Vec2) => {
      stickMovesRef.current[id] = vector;
      if (vector.x !== 0 || vector.y !== 0) {
        unlockAudio();
      }
    };
    return {
      'player-1': makeHandler('player-1'),
      'player-2': makeHandler('player-2'),
      'player-3': makeHandler('player-3'),
      'player-4': makeHandler('player-4'),
    };
  }, [unlockAudio]);

  useEffect(() => {
    const audio = new GangsingArenaAudio(volumeRef.current);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotionRef.current = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Auto-pause when browser tab is hidden
  useEffect(() => {
    const onVisibility = () => {
      if (
        document.hidden &&
        (engine.state.phase === 'PLAYING' || engine.state.phase === 'COUNTDOWN')
      ) {
        engine.pause();
        resetMoves();
        audioRef.current?.stopMusic();
        setUi(engine.getUiState());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [engine, resetMoves]);

  // Desktop Keyboard Listeners
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        if (engine.state.phase === 'PLAYING' || engine.state.phase === 'COUNTDOWN') {
          event.preventDefault();
          engine.pause();
          resetMoves();
          audioRef.current?.stopMusic();
          setUi(engine.getUiState());
        } else if (engine.state.phase === 'PAUSED') {
          event.preventDefault();
          engine.resume();
          const resumed = engine.getUiState();
          if (volumeRef.current > 0 && resumed.phase === 'PLAYING') {
            audioRef.current?.startMusic();
          }
          setUi(resumed);
        }
        return;
      }

      if (KEYBOARD_BINDINGS[event.code]) {
        event.preventDefault();
        keysPressedRef.current.add(event.code);
        unlockAudio();
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (KEYBOARD_BINDINGS[event.code]) {
        keysPressedRef.current.delete(event.code);
      }
    };

    const onBlur = () => {
      keysPressedRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [engine, resetMoves, unlockAudio]);

  const playEvents = useCallback((events: readonly GameEvent[]) => {
    if (!audioUnlockedRef.current) return;
    const audio = audioRef.current;
    if (!audio) return;

    for (const event of events) {
      switch (event.type) {
        case 'countdown':
          audio.playCountdown(event.value);
          break;
        case 'go':
          audio.playGo();
          if (volumeRef.current > 0) {
            audio.startMusic();
          }
          break;
        case 'clash':
          audio.playClash(event.intensity);
          break;
        case 'wall-bounce':
          audio.playWallBounce();
          break;
        case 'spike-warning':
          audio.playSpikeWarning();
          break;
        case 'spike-extend':
          audio.playSpikeExtend();
          break;
        case 'spike-hit':
          audio.playSpikeHit();
          break;
        case 'eliminate':
          audio.playEliminate();
          break;
        case 'rematch':
          audio.stopMusic();
          audio.playSpikeHit();
          break;
        case 'finish':
          audio.playVictory();
          break;
      }
    }
  }, []);

  // Main 60 FPS Simulation & Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = mainRef.current;
    if (!canvas || !container) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const viewport = { width: 1, height: 1, dpr: 1 };

    const resizeCanvas = () => {
      const stage = getStageSize();
      const rectW = container.clientWidth || stage.width;
      const rectH = container.clientHeight || stage.height;
      const dpr = clamp(window.devicePixelRatio || 1, 1, 2);

      viewport.width = rectW;
      viewport.height = rectH;
      viewport.dpr = dpr;

      canvas.width = Math.max(1, Math.round(rectW * dpr));
      canvas.height = Math.max(1, Math.round(rectH * dpr));
      setLayout(computeLayout(rectW, rectH));
    };

    resizeCanvas();
    const resizeObserver = new ResizeObserver(resizeCanvas);
    resizeObserver.observe(container);
    window.addEventListener('resize', resizeCanvas);
    window.visualViewport?.addEventListener('resize', resizeCanvas);

    let animationFrame = 0;
    let previous = performance.now();
    let lastUiUpdate = 0;
    let lastUiPhase = engine.state.phase;

    const buildCombinedMoves = (): PlayerMoveMap => {
      const combined: PlayerMoveMap = {
        'player-1': { ...stickMovesRef.current['player-1'] },
        'player-2': { ...stickMovesRef.current['player-2'] },
        'player-3': { ...stickMovesRef.current['player-3'] },
        'player-4': { ...stickMovesRef.current['player-4'] },
      };

      const kb: PlayerMoveMap = createDefaultMoves();
      for (const code of keysPressedRef.current) {
        const bind = KEYBOARD_BINDINGS[code];
        if (!bind) continue;
        const [pid, dx, dy] = bind;
        kb[pid].x += dx;
        kb[pid].y += dy;
      }

      for (const pid of PLAYER_IDS) {
        const kx = kb[pid].x;
        const ky = kb[pid].y;
        if (kx !== 0 || ky !== 0) {
          const len = Math.hypot(kx, ky);
          combined[pid] = { x: kx / len, y: ky / len };
        }
      }

      return combined;
    };

    const frame = (now: number) => {
      const delta = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      const driven = buildCombinedMoves();
      botRef.current?.(engine.state, driven, delta);
      const events = engine.update(delta, { moves: driven });
      playEvents(events);

      const activeLayout = layoutRef.current;
      context.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
      context.clearRect(0, 0, viewport.width, viewport.height);
      renderer.draw(context, engine.state, {
        width: viewport.width,
        height: viewport.height,
        time: now / 1000,
        topInset: activeLayout.boardInsets.top,
        bottomInset: activeLayout.boardInsets.bottom,
        leftInset: activeLayout.boardInsets.left,
        rightInset: activeLayout.boardInsets.right,
        reducedMotion: reducedMotionRef.current,
      });

      const phase = engine.state.phase;
      const hasImportantEvent = events.some(
        (e) =>
          e.type === 'spike-hit' ||
          e.type === 'eliminate' ||
          e.type === 'rematch' ||
          e.type === 'finish',
      );
      const isLive = phase === 'PLAYING' || phase === 'COUNTDOWN';
      if (phase !== lastUiPhase || hasImportantEvent || (isLive && now - lastUiUpdate >= 110)) {
        setUi(engine.getUiState());
        lastUiUpdate = now;
        lastUiPhase = phase;
      }

      animationFrame = requestAnimationFrame(frame);
    };

    animationFrame = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      window.removeEventListener('resize', resizeCanvas);
      window.visualViewport?.removeEventListener('resize', resizeCanvas);
    };
  }, [engine, playEvents, renderer]);

  const handlePause = () => {
    unlockAudio();
    audioRef.current?.playUiClick();
    audioRef.current?.stopMusic();
    engine.pause();
    resetMoves();
    setUi(engine.getUiState());
  };

  const handleResume = () => {
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.resume();
    const resumed = engine.getUiState();
    if (volume > 0 && resumed.phase === 'PLAYING') {
      audioRef.current?.startMusic();
    }
    setUi(resumed);
  };

  const handleRestart = () => {
    unlockAudio();
    audioRef.current?.playUiClick();
    audioRef.current?.stopMusic();
    resetMoves();
    engine.restart();
    setRunKey((prev) => prev + 1);
    setUi(engine.getUiState());
  };

  const handleMenu = () => {
    audioRef.current?.stopMusic();
    navigate('/games');
  };

  const handleVolumeChange = (next: number) => {
    const clamped = clamp(next, 0, 1);
    setVolume(clamped);
    audioRef.current?.setVolume(clamped);
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, clamped.toFixed(2));
    } catch {
      // Ignore quota issues
    }
  };

  const isPlaying = ui.phase === 'PLAYING';
  const canInterrupt = ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN';
  const countdownNumber = Math.max(1, Math.ceil(ui.countdown));
  const winner = ui.winnerId
    ? ui.players.find((p) => p.id === ui.winnerId) ?? null
    : null;
  const winnerColor = winner?.color ?? '#22C55E';
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  return (
    <main
      ref={mainRef}
      className="gangsing-arena fixed inset-0 z-50 select-none overflow-hidden bg-[#040710] text-slate-50"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        aria-label="Arena permainan Gasing Galaksi"
      />

      {/* Top-Center Futuristic Sci-Fi Telemetry & Pause Console ("//// [ || ] \\\\") */}
      <div
        className="absolute left-1/2 z-30 flex -translate-x-1/2 items-start"
        style={{ top: layout.safe.top }}
      >
        {/* Left yellow telemetry chevrons */}
        <div className="hidden items-center gap-1 pt-1.5 pr-2 sm:flex" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="h-2.5 w-1.5 -skew-x-[28deg] rounded-[1px] bg-amber-400/85 shadow-[0_0_6px_rgba(251,191,36,0.7)]"
            />
          ))}
        </div>

        <button
          type="button"
          onClick={handlePause}
          disabled={!canInterrupt}
          aria-label="Jeda permainan"
          className="group relative flex h-8 w-16 items-center justify-center transition disabled:pointer-events-none disabled:opacity-30 sm:h-9 sm:w-20"
        >
          <svg
            viewBox="0 0 100 42"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <polygon
              points="4,0 96,0 80,38 20,38"
              fill="rgba(12, 24, 44, 0.85)"
              stroke="#38BDF8"
              strokeWidth="2.2"
            />
            <line x1="23" y1="34" x2="77" y2="34" stroke="#7DD3FC" strokeOpacity="0.45" strokeWidth="1" />
          </svg>
          <Pause
            size={16}
            strokeWidth={2.8}
            className="relative z-10 text-sky-300 drop-shadow-[0_0_8px_rgba(56,189,248,0.9)] transition group-hover:text-white"
          />
        </button>

        {/* Right cyan telemetry chevrons */}
        <div className="hidden items-center gap-1 pt-1.5 pl-2 sm:flex" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="h-2.5 w-1.5 skew-x-[28deg] rounded-[1px] bg-sky-400/85 shadow-[0_0_6px_rgba(56,189,248,0.7)]"
            />
          ))}
        </div>
      </div>

      {/* 4 Sci-Fi Trapezoidal Circuit HUD Heart Panels (Yellow TL, Blue TR, Red BL, Green BR) */}
      {ui.players.map((player: PlayerHudInfo) => {
        const corner = getPlayerCorner(player.id);
        const isTop = corner === 'top-left' || corner === 'top-right';
        const dimmed = !player.alive || ui.phase === 'FINISHED';

        return (
          <div
            key={player.id}
            className={[
              'pointer-events-none absolute z-20 flex items-center justify-center px-4 py-1.5 transition-opacity sm:px-6 sm:py-2',
              dimmed && player.hp <= 0 ? 'opacity-35' : 'opacity-100',
            ].join(' ')}
            style={heartPanelPosition(corner, layout.safe)}
            aria-label={`${player.name}: ${player.hp} nyawa`}
          >
            {/* Glowing Sci-Fi Trapezoid & Circuit Trace Frame */}
            <svg
              viewBox="0 0 220 44"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
              style={{ filter: `drop-shadow(0 0 6px ${player.color}88)` }}
              aria-hidden="true"
            >
              {isTop ? (
                <>
                  <polygon
                    points="14,0 206,0 184,38 36,38"
                    fill="rgba(7, 13, 26, 0.78)"
                    stroke={player.color}
                    strokeWidth="2"
                  />
                  <polyline
                    points="0,4 14,4 36,41 184,41 206,4 220,4"
                    fill="none"
                    stroke={player.lightColor}
                    strokeOpacity="0.55"
                    strokeWidth="1"
                  />
                </>
              ) : (
                <>
                  <polygon
                    points="36,6 184,6 206,44 14,44"
                    fill="rgba(7, 13, 26, 0.78)"
                    stroke={player.color}
                    strokeWidth="2"
                  />
                  <polyline
                    points="0,40 14,40 36,3 184,3 206,40 220,40"
                    fill="none"
                    stroke={player.lightColor}
                    strokeOpacity="0.55"
                    strokeWidth="1"
                  />
                </>
              )}
            </svg>

            {/* 5 Upright Glowing Hearts */}
            <div className="relative z-10 flex items-center gap-1 sm:gap-1.5">
              {Array.from({ length: player.maxHp }, (_, idx) => {
                const filled = idx < player.hp;
                return (
                  <Heart
                    key={idx}
                    size={16}
                    strokeWidth={2.2}
                    className="sm:size-[18px]"
                    style={{
                      color: filled ? player.lightColor : player.color,
                      fill: filled ? player.color : 'transparent',
                      filter: filled ? `drop-shadow(0 0 6px ${player.color})` : 'none',
                      opacity: filled ? 1 : 0.35,
                    }}
                  />
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Corner Neon Concentric Sci-Fi Joysticks for Active Players */}
      {ui.players.map((player: PlayerHudInfo) => {
        const corner = getPlayerCorner(player.id);
        return (
          <div
            key={`${player.id}-${runKey}`}
            className="absolute z-20"
            style={joystickPosition(corner, layout)}
          >
            <VirtualJoystick
              onChange={padHandlers[player.id]}
              color={player.color}
              deepColor={player.deepColor}
              lightColor={player.lightColor}
              size={layout.stickSize}
              disabled={!isPlaying || !player.alive}
              ariaLabel={`Kontrol gangsing ${player.name}`}
            />
          </div>
        );
      })}

      {/* Shared RematchBanner on simultaneous double-KO */}
      {ui.phase === 'COUNTDOWN' && ui.rematch ? (
        <RematchBanner names={ui.rematch} />
      ) : null}

      {/* 3.. 2.. 1.. Countdown Overlay */}
      {ui.phase === 'COUNTDOWN' ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(12,8,46,0.45),transparent_62%)]">
          <span
            key={countdownNumber}
            className="animate-gangsing-pop text-[clamp(4rem,22vmin,9.5rem)] font-black leading-none tracking-tighter text-white [text-shadow:0_8px_0_rgba(6,4,28,0.75),0_0_65px_rgba(56,189,248,0.55)]"
          >
            {countdownNumber}
          </span>
        </div>
      ) : null}

      {/* GO! Flash Overlay */}
      {ui.phase === 'PLAYING' && ui.goFlash > 0 ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <span
            key="go"
            className="animate-gangsing-pop text-[clamp(3.5rem,19vmin,8.5rem)] font-black uppercase leading-none tracking-tight text-amber-300 [text-shadow:0_6px_0_rgba(6,4,28,0.75),0_0_70px_rgba(250,204,21,0.65)]"
          >
            GO!
          </span>
        </div>
      ) : null}

      {/* Pause Modal */}
      {ui.phase === 'PAUSED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#090624]/76 px-4 py-3 backdrop-blur-sm sm:py-6">
          <div className="w-full max-w-xs rounded-2xl border border-indigo-300/25 bg-[linear-gradient(160deg,rgba(30,22,84,0.98),rgba(14,10,44,0.99))] px-4 py-4 shadow-[0_28px_80px_rgba(0,0,0,0.8)] sm:px-5 sm:py-6">
            <h2 className="text-center text-2xl font-black uppercase tracking-tight text-white sm:text-3xl">
              Jeda
            </h2>
            <div className="mt-3 flex flex-col gap-2 sm:mt-4">
              <button
                type="button"
                onClick={handleResume}
                autoFocus
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 sm:py-3"
              >
                <Play size={14} fill="currentColor" />
                Lanjut
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.07] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-100 transition hover:bg-white/[0.14] sm:py-3"
              >
                <RotateCcw size={14} />
                Main Lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.07] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-100 transition hover:bg-white/[0.14] sm:py-3"
              >
                <MenuIcon size={14} />
                Menu
              </button>
            </div>

            <div className="mt-4 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-indigo-200/80">
                  <VolumeIcon size={14} className="text-amber-400" />
                  Volume
                </span>
                <span className="text-sm font-extrabold tabular-nums text-white">
                  {formatPercent(volume)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(volume * 100)}
                onChange={(event) =>
                  handleVolumeChange(Number(event.currentTarget.value) / 100)
                }
                aria-label="Volume"
                className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-amber-400"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Finished / Winner Overlay (Iconic Tilted Winner Stamp from Reference Image 3 + Action Controls!) */}
      {ui.phase === 'FINISHED' ? (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#080520]/62 px-4 backdrop-blur-[1.5px]">
          {/* Angled Neon Arcade Winner Stamp ("PEMAIN X" / "Pemenang") */}
          <div className="animate-winner-stamp pointer-events-none flex flex-col items-center select-none">
            <h2
              className="text-center text-[clamp(2.3rem,9vmin,4.4rem)] font-black uppercase leading-none tracking-tight text-white"
              style={{
                WebkitTextStroke: `2.5px ${winnerColor}`,
                textShadow: `0 0 24px ${winnerColor}, 0 6px 0 rgba(0,0,0,0.65)`,
              }}
            >
              {(winner?.name ?? 'PEMAIN 1').toUpperCase()}
            </h2>
            <div
              className="mt-1.5 rounded-md border-2 border-slate-950 px-7 py-1 shadow-[0_8px_24px_rgba(0,0,0,0.6)]"
              style={{
                backgroundColor: winnerColor,
                boxShadow: `0 0 26px ${winnerColor}99, 0 6px 18px rgba(0,0,0,0.65)`,
              }}
            >
              <span className="text-[clamp(1.1rem,4vmin,1.75rem)] font-black tracking-wide text-white [text-shadow:0_2px_0_rgba(0,0,0,0.75)]">
                Pemenang
              </span>
            </div>
          </div>

          {/* Replay & Menu Action Bar anchored cleanly at bottom */}
          <div
            className="animate-gangsing-pop absolute flex items-center gap-2.5"
            style={{ bottom: layout.safe.bottom + 20 }}
          >
            <button
              type="button"
              onClick={handleRestart}
              autoFocus
              className="flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-amber-400/30 transition hover:bg-amber-300 active:scale-95 sm:px-6 sm:py-3 sm:text-sm"
            >
              <RotateCcw size={15} />
              Main Lagi
            </button>
            <button
              type="button"
              onClick={handleMenu}
              className="flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-slate-950/80 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg backdrop-blur-md transition hover:bg-slate-900 active:scale-95 sm:px-6 sm:py-3 sm:text-sm"
            >
              <MenuIcon size={15} />
              Menu
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}

