import {
  KeyRound,
  Menu as MenuIcon,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { stickCornerOffset, scaleStick } from '../../src/utils/joystickLayout';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { RematchBanner } from '../RematchBanner';
import { PrisonEscapeAudio } from './audio';
import { createDefaultMoves, PrisonEscapeEngine } from './engine';
import { PrisonEscapeRenderer } from './render';
import type {
  GameEvent,
  PlayerHudInfo,
  PlayerId,
  PlayerMoveMap,
  PrisonEscapeUiState,
  Vec2,
} from './types';
import { VirtualJoystick } from './VirtualJoystick';
import { useBotDriver } from '../../src/bot/useBot';

const VOLUME_STORAGE_KEY = 'star-collection:volume:prison-escape';
const PLAYER_IDS: readonly PlayerId[] = [
  'player-1',
  'player-2',
  'player-3',
  'player-4',
];
const ZERO_VECTOR: Vec2 = { x: 0, y: 0 };

/** Keyboard fallback for desktop testing: WASD (P1), Arrows (P2), TFGH (P3), IJKL (P4). */
const KEY_BINDINGS: Readonly<Record<string, readonly [PlayerId, number, number]>> = {
  KeyW: ['player-1', 0, -1],
  KeyA: ['player-1', -1, 0],
  KeyS: ['player-1', 0, 1],
  KeyD: ['player-1', 1, 0],
  ArrowUp: ['player-2', 0, -1],
  ArrowLeft: ['player-2', -1, 0],
  ArrowDown: ['player-2', 0, 1],
  ArrowRight: ['player-2', 1, 0],
  KeyT: ['player-3', 0, -1],
  KeyF: ['player-3', -1, 0],
  KeyG: ['player-3', 0, 1],
  KeyH: ['player-3', 1, 0],
  KeyI: ['player-4', 0, -1],
  KeyJ: ['player-4', -1, 0],
  KeyK: ['player-4', 0, 1],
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
  const portrait = height > width;
  const shortSide = Math.min(width, height);

  const stickSize = scaleStick(Math.round(clamp(shortSide * 0.21, 70, 128)));
  const corner = stickCornerOffset(width, height, stickSize);

  const boardInsets: SafeInsets = portrait
    ? {
        top: safe.top + corner.y + stickSize + 14,
        right: safe.right + 6,
        bottom: safe.bottom + corner.y + stickSize + 14,
        left: safe.left + 6,
      }
    : {
        top: safe.top + 4,
        right: safe.right + Math.max(8, corner.x + stickSize - 6),
        bottom: safe.bottom + 4,
        left: safe.left + Math.max(8, corner.x + stickSize - 6),
      };

  return {
    width,
    height,
    stickSize,
    cornerX: corner.x,
    cornerY: corner.y,
    safe,
    boardInsets,
  };
};

/**
 * Each prisoner's joystick corner matches their exit gate quadrant:
 * - P1 Merah  : bottom-left (diagonal from P2 Biru in 2-player mode!)
 * - P2 Biru   : top-right
 * - P3 Kuning : top-left
 * - P4 Hijau  : bottom-right
 */
const getPlayerCorner = (playerId: PlayerId): CornerSlot => {
  if (playerId === 'player-1') return 'bottom-left';
  if (playerId === 'player-2') return 'top-right';
  if (playerId === 'player-3') return 'top-left';
  return 'bottom-right';
};

const controlPosition = (corner: CornerSlot, layout: ViewportLayout): CSSProperties => {
  switch (corner) {
    case 'top-left':
      return { left: layout.safe.left + layout.cornerX, top: layout.safe.top + layout.cornerY };
    case 'top-right':
      return { right: layout.safe.right + layout.cornerX, top: layout.safe.top + layout.cornerY };
    case 'bottom-left':
      return { left: layout.safe.left + layout.cornerX, bottom: layout.safe.bottom + layout.cornerY };
    case 'bottom-right':
      return { right: layout.safe.right + layout.cornerX, bottom: layout.safe.bottom + layout.cornerY };
  }
};

const formatPercent = (volume: number): string => `${Math.round(volume * 100)}%`;

export default function PrisonEscapeGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new PrisonEscapeEngine(playerCount));
  const [renderer] = useState(() => new PrisonEscapeRenderer());

  const [ui, setUi] = useState<PrisonEscapeUiState>(() => engine.getUiState());
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [layout, setLayout] = useState<ViewportLayout>(() => computeLayout());
  const [runKey, setRunKey] = useState(0);

  const mainRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<PrisonEscapeAudio | null>(null);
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
    const audio = new PrisonEscapeAudio(volumeRef.current);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      if (audioRef.current === audio) {
        audioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    volumeRef.current = volume;
    const audio = audioRef.current;
    if (audio) {
      audio.setVolume(volume);
      if (volume > 0 && audioUnlockedRef.current && engine.state.phase === 'PLAYING') {
        audio.startMusic();
      }
    }
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, volume.toFixed(3));
    } catch {
      // Storage may be unavailable in private browsing mode.
    }
  }, [engine, volume]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      reducedMotionRef.current = media.matches;
    };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    let rafId = 0;
    const updateLayout = () => {
      const el = mainRef.current;
      setLayout(computeLayout(el?.clientWidth, el?.clientHeight));
    };
    const scheduleUpdate = () => {
      updateLayout();
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateLayout);
    };

    const observer =
      typeof ResizeObserver !== 'undefined' && mainRef.current
        ? new ResizeObserver(scheduleUpdate)
        : null;
    if (observer && mainRef.current) {
      observer.observe(mainRef.current);
    }

    scheduleUpdate();
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('orientationchange', scheduleUpdate);
    window.screen.orientation?.addEventListener('change', scheduleUpdate);
    window.visualViewport?.addEventListener('resize', scheduleUpdate);
    return () => {
      cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('orientationchange', scheduleUpdate);
      window.screen.orientation?.removeEventListener('change', scheduleUpdate);
      window.visualViewport?.removeEventListener('resize', scheduleUpdate);
    };
  }, []);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Desktop keyboard fallback for human-controlled slots
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (KEY_BINDINGS[event.code]) {
        keysPressedRef.current.add(event.code);
        unlockAudio();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keysPressedRef.current.delete(event.code);
    };
    const onBlur = () => resetMoves();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [resetMoves, unlockAudio]);

  const handlePause = useCallback(() => {
    const phase = engine.state.phase;
    if (phase !== 'PLAYING' && phase !== 'COUNTDOWN') return;
    audioRef.current?.playUiClick();
    audioRef.current?.stopMusic();
    engine.pause();
    resetMoves();
    setUi(engine.getUiState());
  }, [engine, resetMoves]);

  const handleResume = useCallback(() => {
    audioRef.current?.playUiClick();
    engine.resume();
    resetMoves();
    if (engine.state.phase === 'PLAYING' && volumeRef.current > 0 && audioUnlockedRef.current) {
      audioRef.current?.startMusic();
    }
    setUi(engine.getUiState());
  }, [engine, resetMoves]);

  const handleRestart = useCallback(() => {
    audioRef.current?.playUiClick();
    audioRef.current?.stopMusic();
    resetMoves();
    engine.restart(null);
    setRunKey((k) => k + 1);
    setUi(engine.getUiState());
  }, [engine, resetMoves]);

  const handleMenu = useCallback(() => {
    audioRef.current?.stopMusic();
    resetMoves();
    navigate('/games');
  }, [navigate, resetMoves]);

  const handleVolumeChange = useCallback(
    (nextVolume: number) => {
      const clamped = clamp(nextVolume, 0, 1);
      setVolume(clamped);
      if (clamped > 0) {
        unlockAudio();
      }
    },
    [unlockAudio],
  );

  // Auto-pause when tab/app becomes hidden
  useEffect(() => {
    const handleVisibility = () => {
      resetMoves();
      const phase = engine.state.phase;
      if (document.hidden && (phase === 'PLAYING' || phase === 'COUNTDOWN')) {
        audioRef.current?.stopMusic();
        engine.pause();
        setUi(engine.getUiState());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [engine, resetMoves]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    let animationFrame = 0;
    let previous = performance.now();
    let lastUiUpdate = previous;
    let lastUiPhase = engine.state.phase;
    let viewport = { width: 0, height: 0, dpr: 1 };

    const resizeCanvas = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      viewport = { width, height, dpr };
    };

    const resizeObserver = new ResizeObserver(resizeCanvas);
    resizeObserver.observe(canvas);
    window.addEventListener('resize', resizeCanvas);
    window.visualViewport?.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    const buildCombinedMoves = (): PlayerMoveMap => {
      const keys = keysPressedRef.current;
      const combined: PlayerMoveMap = {
        'player-1': { ...stickMovesRef.current['player-1'] },
        'player-2': { ...stickMovesRef.current['player-2'] },
        'player-3': { ...stickMovesRef.current['player-3'] },
        'player-4': { ...stickMovesRef.current['player-4'] },
      };

      if (keys.size > 0) {
        const keySums: Record<PlayerId, Vec2> = {
          'player-1': { x: 0, y: 0 },
          'player-2': { x: 0, y: 0 },
          'player-3': { x: 0, y: 0 },
          'player-4': { x: 0, y: 0 },
        };
        for (const code of keys) {
          const bind = KEY_BINDINGS[code];
          if (!bind) continue;
          const [pid, dx, dy] = bind;
          keySums[pid].x += dx;
          keySums[pid].y += dy;
        }
        for (const pid of PLAYER_IDS) {
          if (combined[pid].x === 0 && combined[pid].y === 0) {
            const mag = Math.hypot(keySums[pid].x, keySums[pid].y);
            if (mag > 0) {
              combined[pid] = {
                x: keySums[pid].x / mag,
                y: keySums[pid].y / mag,
              };
            }
          }
        }
      }

      return combined;
    };

    const playEvent = (event: GameEvent) => {
      if (!audioUnlockedRef.current) return;
      const audio = audioRef.current;
      if (!audio) return;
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
        case 'key-pickup':
          audio.playKeyPickup();
          break;
        case 'key-drop':
          audio.playKeyDrop();
          break;
        case 'key-unlock':
          audio.playKeyUnlock();
          break;
        case 'gate-open':
          audio.playGateOpen();
          break;
        case 'guard-alert':
          audio.playGuardAlert();
          break;
        case 'warden-roar':
          audio.playWardenRoar();
          break;
        case 'caught':
          audio.playCaught();
          break;
        case 'laser-zap':
          audio.playLaserZap();
          break;
        case 'rematch':
          audio.stopMusic();
          audio.playGuardAlert();
          break;
        case 'finish':
          audio.playVictory();
          break;
      }
    };

    const frame = (now: number) => {
      const delta = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      const driven = buildCombinedMoves();
      botRef.current?.(engine.state, driven, delta);
      const events = engine.update(delta, { moves: driven });
      for (const event of events) {
        playEvent(event);
      }

      const activeLayout = layoutRef.current;
      context.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
      context.clearRect(0, 0, viewport.width, viewport.height);
      renderer.draw(context, engine.state, {
        width: viewport.width,
        height: viewport.height,
        dt: delta,
        time: now / 1000,
        topInset: activeLayout.boardInsets.top,
        bottomInset: activeLayout.boardInsets.bottom,
        leftInset: activeLayout.boardInsets.left,
        rightInset: activeLayout.boardInsets.right,
        reducedMotion: reducedMotionRef.current,
      });

      const phase = engine.state.phase;
      const hasStateEvent = events.some(
        (e) =>
          e.type === 'key-pickup' ||
          e.type === 'key-drop' ||
          e.type === 'key-unlock' ||
          e.type === 'gate-open' ||
          e.type === 'caught' ||
          e.type === 'laser-zap' ||
          e.type === 'rematch' ||
          e.type === 'finish',
      );
      const isLive = phase === 'PLAYING' || phase === 'COUNTDOWN';
      if (phase !== lastUiPhase || hasStateEvent || (isLive && now - lastUiUpdate >= 110)) {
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
  }, [engine, renderer]);

  const isPlaying = ui.phase === 'PLAYING';
  const canInterrupt = ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN';
  const countdownNumber = Math.max(1, Math.ceil(ui.countdown));
  const winner = ui.winnerId
    ? ui.players.find((player) => player.id === ui.winnerId) ?? null
    : null;
  const winnerColor = winner?.color ?? '#FACC15';
  const winnerOutline = winner?.outline ?? '#FEF08A';
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  return (
    <main
      ref={mainRef}
      className="prison-escape fixed inset-0 z-50 select-none overflow-hidden bg-[#061311] text-slate-50"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        aria-label="Arena permainan Kabur Sel Maut"
      />

      {/* Top-Center Wooden-Framed Digital Escape Timer ("00" format) & Pause Control */}
      <div
        className="absolute left-1/2 z-30 flex -translate-x-1/2 items-center"
        style={{ top: layout.safe.top + 3 }}
      >
        <button
          type="button"
          onClick={handlePause}
          disabled={!canInterrupt}
          aria-label="Timer dan Jeda permainan"
          title="Jeda permainan"
          className="group relative flex h-8 min-w-[3.6rem] items-center justify-center gap-1.5 rounded-xl border-[2.5px] border-[#8A5A32] bg-[linear-gradient(180deg,#232E2B,#111816)] px-2.5 text-slate-100 shadow-[0_6px_16px_rgba(0,0,0,0.7),0_0_0_1px_rgba(38,22,10,0.9),inset_0_1px_2px_rgba(255,255,255,0.16)] transition-colors hover:border-amber-400/80 disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:min-w-[4.2rem] sm:px-3"
        >
          <span className="font-mono text-[15px] font-bold leading-none tracking-[0.12em] text-emerald-50 tabular-nums [text-shadow:0_0_10px_rgba(255,255,255,0.35)] sm:text-[17px]">
            {String(Math.min(99, ui.elapsedSeconds)).padStart(2, '0')}
          </span>
          <Pause
            size={12}
            className="text-amber-200/70 transition-opacity group-hover:text-amber-200"
          />
        </button>
      </div>

      {/* Multi-Touch Virtual Joysticks for Active Players */}
      {ui.players.map((player: PlayerHudInfo) => {
        const corner = getPlayerCorner(player.id);
        return (
          <div
            key={`${player.id}-${runKey}`}
            className="absolute z-20"
            style={controlPosition(corner, layout)}
          >
            <VirtualJoystick
              onChange={padHandlers[player.id]}
              color={player.color}
              accent={player.deepColor}
              outline={player.outline}
              size={layout.stickSize}
              disabled={!isPlaying}
              ariaLabel={`Kontrol gerak ${player.name}`}
            />
          </div>
        );
      })}

      {/* Shared RematchBanner on simultaneous tie */}
      {ui.phase === 'COUNTDOWN' && ui.rematch ? (
        <RematchBanner names={ui.rematch} />
      ) : null}

      {/* 3.. 2.. 1.. Countdown Overlay */}
      {ui.phase === 'COUNTDOWN' ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(5,12,26,0.42),transparent_62%)]">
          <span
            key={countdownNumber}
            className="animate-countdown-pop font-display text-[clamp(4rem,22vmin,10rem)] font-extrabold leading-none tracking-[-0.06em] text-white [text-shadow:0_8px_0_rgba(4,10,24,0.65),0_0_70px_rgba(250,204,21,0.45)]"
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
            className="animate-countdown-pop font-display text-[clamp(3.4rem,18vmin,8.5rem)] font-extrabold uppercase leading-none tracking-[-0.04em] text-amber-300 [text-shadow:0_6px_0_rgba(4,10,24,0.65),0_0_70px_rgba(251,191,36,0.55)]"
          >
            GO!
          </span>
        </div>
      ) : null}

      {/* Pause Modal */}
      {ui.phase === 'PAUSED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/72 px-4 py-3 backdrop-blur-sm sm:py-6">
          <div className="w-full max-w-xs rounded-2xl border-2 border-[#6E5032]/70 bg-[linear-gradient(160deg,rgba(26,45,38,0.98),rgba(10,20,17,0.99))] px-4 py-4 shadow-[0_28px_80px_rgba(0,0,0,0.78)] sm:px-5 sm:py-6">
            <h2 className="text-center font-display text-2xl font-extrabold uppercase tracking-[-0.03em] text-white sm:text-3xl">
              Jeda
            </h2>
            <div className="mt-3 flex flex-col gap-2 sm:mt-5">
              <button
                type="button"
                onClick={handleResume}
                autoFocus
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-slate-950 transition-colors hover:bg-amber-300 sm:py-3"
              >
                <Play size={14} fill="currentColor" />
                Lanjut
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-100 transition-colors hover:border-white/30 hover:bg-white/[0.1] sm:py-3"
              >
                <RotateCcw size={14} />
                Main lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-100 transition-colors hover:border-white/30 hover:bg-white/[0.1] sm:py-3"
              >
                <MenuIcon size={14} />
                Menu
              </button>
            </div>

            <div className="mt-4 border-t border-white/10 pt-3 sm:mt-5 sm:pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-300/80">
                  <VolumeIcon size={14} className="text-amber-400" />
                  Volume
                </span>
                <span className="font-display text-sm font-bold tabular-nums text-white">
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
                className="mt-2.5 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-amber-400 sm:mt-3"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Finished / Escape Winner Overlay */}
      {ui.phase === 'FINISHED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/78 px-4 py-3 backdrop-blur-sm sm:py-6">
          <div className="w-full max-w-md">
            <div
              className="animate-banner-in -rotate-2 rounded-2xl border-y-[3px] bg-[linear-gradient(145deg,rgba(26,46,38,0.98),rgba(9,19,16,0.99))] px-4 py-4 text-center shadow-[0_30px_80px_rgba(0,0,0,0.75)] sm:px-8 sm:py-7"
              style={{
                borderColor: winnerColor,
                boxShadow: `inset 0 0 0 1px ${winnerColor}40, 0 30px 80px rgba(0,0,0,0.68), 0 0 60px ${winnerColor}28`,
              }}
            >
              <div
                className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border-2 sm:h-12 sm:w-12"
                style={{
                  borderColor: `${winnerOutline}80`,
                  background: `radial-gradient(circle at 35% 25%, ${winnerColor}55, rgba(8,14,26,0.8))`,
                }}
              >
                <Trophy size={20} style={{ color: winnerOutline }} />
              </div>

              <h2 className="mt-2 font-display text-[clamp(1.6rem,7vmin,3.1rem)] font-extrabold uppercase leading-[0.95] tracking-[-0.04em] text-white [text-shadow:0_5px_0_rgba(0,0,0,0.35)] sm:mt-3">
                <span style={{ color: winnerColor }}>
                  {winner?.name ?? 'Pemain 1'}
                </span>
                <br />
                Menang!
              </h2>

              <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-300">
                Berhasil membuka gerbang 2 kunci &amp; kabur keluar!
              </p>

              {/* Match Summary Standings */}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:mt-4 sm:gap-2">
                {ui.standings.map((row) => (
                  <div
                    key={row.id}
                    className="flex items-center gap-1.5 rounded-lg border bg-white/[0.05] px-2 py-1 text-[11px] font-semibold sm:px-2.5 sm:text-xs"
                    style={{
                      borderColor: row.isWinner ? row.color : 'rgba(255,255,255,0.14)',
                    }}
                  >
                    <span
                      className="inline-block size-2.5 rounded-full"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="text-slate-100">{row.name}</span>
                    {row.isWinner ? (
                      <span className="inline-flex items-center gap-0.5 font-display font-extrabold text-amber-300">
                        <KeyRound size={11} />
                        {row.keysDelivered}/{row.requiredKeys} · Lolos
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        {row.keysDelivered}/{row.requiredKeys} kunci · {row.caughtCount}x tertangkap
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 flex flex-row gap-2 sm:mt-4">
              <button
                type="button"
                onClick={handleRestart}
                autoFocus
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-slate-950 transition-colors hover:bg-amber-300 sm:py-3.5"
              >
                <RotateCcw size={15} />
                Main lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-slate-100 transition-colors hover:border-white/30 hover:bg-white/[0.1] sm:py-3.5"
              >
                <MenuIcon size={15} />
                Menu
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}

