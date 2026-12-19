import {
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
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { stickCornerOffset, stickSizeFor } from '../../src/utils/joystickLayout';
import { IceDriftAudio } from './audio';
import { createDefaultMoves, IceDriftEngine } from './engine';
import { IceDriftRenderer } from './render';
import type {
  GameEvent,
  IceDriftUiState,
  PlayerHudInfo,
  PlayerId,
  PlayerMoveMap,
  Vec2,
} from './types';
import { VirtualJoystick } from './VirtualJoystick';
import { useBotDriver } from '../../src/bot/useBot';

const VOLUME_STORAGE_KEY = 'star-collection:volume:ice-drift';
const PLAYER_IDS: readonly PlayerId[] = [
  'player-1',
  'player-2',
  'player-3',
  'player-4',
];
const ZERO_VECTOR: Vec2 = { x: 0, y: 0 };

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
  margin: number;
  /** Jarak analog dari pojok (px), ke samping dan ke atas/bawah. */
  cornerX: number;
  cornerY: number;
  compact: boolean;
  portrait: boolean;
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
  const longSide = Math.max(width, height);
  const isTouch =
    typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const compact = shortSide <= 500;
  const isPhone =
    !portrait &&
    (shortSide <= 520 ||
      (isTouch && shortSide <= 560 && longSide / Math.max(1, shortSide) >= 1.5));

  // Ukuran lama: hanya dipakai untuk menghitung sirkuit agar ukuran sirkuit tetap seperti semula.
  const baseStick = isPhone
    ? Math.round(clamp(shortSide * 0.3, 102, 134))
    : Math.round(clamp(shortSide * 0.22, 128, 176));
  const stickSize = stickSizeFor(width, height);
  const margin = compact ? 6 : 10;
  const corner = stickCornerOffset(width, height, stickSize);

  let boardInsets: SafeInsets;
  if (portrait) {
    const controlReserve = margin + baseStick + 36;
    boardInsets = {
      top: safe.top + controlReserve,
      right: safe.right + 8,
      bottom: safe.bottom + controlReserve,
      left: safe.left + 8,
    };
  } else if (isPhone) {
    // Expand the circuit outward until its outer edges slightly touch the corner analog rings.
    const touchOverlap = Math.round(baseStick * 0.24);
    const sideInset = Math.max(4, margin + baseStick - touchOverlap);
    boardInsets = {
      top: safe.top + 5,
      right: safe.right + sideInset,
      bottom: safe.bottom + 5,
      left: safe.left + sideInset,
    };
  } else {
    const vertPad = Math.round(clamp(height * 0.014, 8, 14));
    const sideInset = Math.round((margin + baseStick) * 0.82);
    boardInsets = {
      top: safe.top + vertPad,
      right: safe.right + sideInset,
      bottom: safe.bottom + vertPad,
      left: safe.left + sideInset,
    };
  }

  return { width, height, stickSize, margin, cornerX: corner.x, cornerY: corner.y, compact, portrait, safe, boardInsets };
};

const getPlayerCorner = (playerId: PlayerId, playerCount: number): CornerSlot => {
  // 2 pemain: ditempatkan diagonal berseberangan (P1 kiri atas, P2 kanan bawah) agar ergonomis.
  if (playerCount === 2 && playerId === 'player-2') {
    return 'bottom-right';
  }
  if (playerId === 'player-1') return 'top-left';
  if (playerId === 'player-2') return 'top-right';
  if (playerId === 'player-3') return 'bottom-left';
  return 'bottom-right';
};

const controlPosition = (corner: CornerSlot, layout: ViewportLayout): CSSProperties => {
  const { cornerX, cornerY } = layout;
  switch (corner) {
    case 'top-left':
      return { left: layout.safe.left + cornerX, top: layout.safe.top + cornerY };
    case 'top-right':
      return { right: layout.safe.right + cornerX, top: layout.safe.top + cornerY };
    case 'bottom-left':
      return { left: layout.safe.left + cornerX, bottom: layout.safe.bottom + cornerY };
    case 'bottom-right':
      return { right: layout.safe.right + cornerX, bottom: layout.safe.bottom + cornerY };
  }
};

const scoreBadgePosition = (corner: CornerSlot, layout: ViewportLayout): CSSProperties => {
  const { cornerX, cornerY, stickSize, compact, safe } = layout;
  const offset = cornerY + stickSize + (compact ? 4 : 8);
  switch (corner) {
    case 'top-left':
      return { left: safe.left + cornerX, top: safe.top + offset };
    case 'top-right':
      return { right: safe.right + cornerX, top: safe.top + offset };
    case 'bottom-left':
      return { left: safe.left + cornerX, bottom: safe.bottom + offset };
    case 'bottom-right':
      return { right: safe.right + cornerX, bottom: safe.bottom + offset };
  }
};

const formatPercent = (volume: number): string => `${Math.round(volume * 100)}%`;

export default function IceDriftGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new IceDriftEngine(playerCount));
  const [renderer] = useState(() => new IceDriftRenderer());

  const [ui, setUi] = useState<IceDriftUiState>(() => engine.getUiState());
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [layout, setLayout] = useState<ViewportLayout>(() => computeLayout());
  const [runKey, setRunKey] = useState(0);

  const mainRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<IceDriftAudio | null>(null);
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
    if (!audioUnlockedRef.current) {
      audioUnlockedRef.current = true;
    }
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
    const audio = new IceDriftAudio(volumeRef.current);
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
      // Storage may be blocked in private mode; session state still works.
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
      const next = computeLayout(el?.clientWidth, el?.clientHeight);
      setLayout(next);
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

  // Prevent background scrolling while full-screen stage is mounted.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Optional keyboard fallback on desktop/laptop (WASD for P1, Arrow keys for P2).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      keysPressedRef.current.add(e.key.toLowerCase());
      unlockAudio();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.key.toLowerCase());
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
    engine.restart();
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

  // Auto-pause when tab becomes hidden.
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
        if (combined['player-1'].x === 0 && combined['player-1'].y === 0) {
          const kx = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
          const ky = (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0);
          const mag = Math.hypot(kx, ky);
          if (mag > 0) combined['player-1'] = { x: kx / mag, y: ky / mag };
        }
        if (combined['player-2'].x === 0 && combined['player-2'].y === 0) {
          const kx = (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0);
          const ky = (keys.has('arrowdown') ? 1 : 0) - (keys.has('arrowup') ? 1 : 0);
          const mag = Math.hypot(kx, ky);
          if (mag > 0) combined['player-2'] = { x: kx / mag, y: ky / mag };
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
        case 'drift':
          audio.playDrift(event.intensity);
          break;
        case 'bump':
          audio.playBump(event.intensity);
          break;
        case 'splash':
          audio.playSplash();
          break;
        case 'respawn':
          audio.playRespawn();
          break;
        case 'lap':
          audio.playLap(event.laps);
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
      const hasLapEvent = events.some((e) => e.type === 'lap' || e.type === 'splash' || e.type === 'respawn');
      const isLive = phase === 'PLAYING' || phase === 'COUNTDOWN';
      if (phase !== lastUiPhase || hasLapEvent || (isLive && now - lastUiUpdate >= 95)) {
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
  const winnerColor = winner?.color ?? '#38BDF8';
  const winnerOutline = winner?.outline ?? '#E0F2FE';
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  return (
    <main
      ref={mainRef}
      className="ice-drift fixed inset-0 z-50 select-none overflow-hidden bg-[#0349C8] text-slate-50"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        aria-label="Arena balapan Balap Es Beku"
      />

      {/* Pause Button: tucked into open ocean bay in landscape so it never overlaps top hairpin */}
      <div
        className="absolute z-30 flex -translate-x-1/2 items-center"
        style={{
          left: layout.portrait ? '50%' : '66%',
          top: layout.safe.top + (layout.compact ? 6 : 10),
        }}
      >
        <button
          type="button"
          onClick={handlePause}
          disabled={!canInterrupt}
          aria-label="Jeda permainan"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-slate-950/60 text-sky-100 shadow-lg backdrop-blur-md transition-colors hover:border-white/40 hover:text-white disabled:pointer-events-none disabled:opacity-30 sm:h-10 sm:w-10"
        >
          <Pause size={17} />
        </button>
      </div>

      {/* Corner Virtual Joysticks & Per-Player Lap Counters */}
      {ui.players.map((player: PlayerHudInfo) => {
        const corner = getPlayerCorner(player.id, ui.players.length);
        const isTopSide = corner === 'top-left' || corner === 'top-right';
        return (
          <div key={`${player.id}-${runKey}`}>
            <div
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

            {/* Corner Lap Score Badge (compact shrink-wrapped pill; rotated 180deg on top corners) */}
            <div
              className={`pointer-events-none absolute z-20 flex items-center justify-center rounded-lg border bg-slate-950/75 shadow-md backdrop-blur-md transition-transform duration-200 ${
                layout.compact ? 'gap-1 px-1.5 py-0.5' : 'gap-1.5 px-2 py-0.5'
              } ${isTopSide ? 'rotate-180' : ''} ${
                player.lapFlash > 0 ? 'scale-110' : 'scale-100'
              }`}
              style={{
                ...scoreBadgePosition(corner, layout),
                borderColor: player.color,
                boxShadow:
                  player.lapFlash > 0
                    ? `0 0 16px ${player.color}AA, 0 4px 12px rgba(0,0,0,0.38)`
                    : '0 4px 12px rgba(0,0,0,0.32)',
              }}
            >
              <span
                className={`inline-flex items-center justify-center rounded font-extrabold text-slate-950 ${
                  layout.compact ? 'h-3.5 min-w-4 px-1 text-[9px]' : 'h-4 min-w-5 px-1 text-[10px]'
                }`}
                style={{ backgroundColor: player.color }}
              >
                {player.shortName}
              </span>
              <div className="flex items-baseline gap-0.5">
                <span
                  className={`font-display font-extrabold leading-none tabular-nums text-white ${
                    layout.compact ? 'text-xs' : 'text-sm'
                  }`}
                >
                  {player.laps}/{ui.targetLaps}
                </span>
                {!layout.compact ? (
                  <span className="text-[9px] font-semibold uppercase tracking-wider text-sky-200/80">
                    Lap
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        );
      })}

      {/* 3.. 2.. 1.. Countdown Overlay */}
      {ui.phase === 'COUNTDOWN' ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(2,18,54,0.38),transparent_62%)]">
          <span
            key={countdownNumber}
            className="animate-countdown-pop font-display text-[clamp(4rem,22vmin,10rem)] font-extrabold leading-none tracking-[-0.06em] text-white [text-shadow:0_8px_0_rgba(2,20,64,0.55),0_0_70px_rgba(56,189,248,0.55)]"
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
            className="animate-countdown-pop font-display text-[clamp(3.4rem,18vmin,8.5rem)] font-extrabold uppercase leading-none tracking-[-0.04em] text-amber-300 [text-shadow:0_6px_0_rgba(2,20,64,0.55),0_0_70px_rgba(251,191,36,0.55)]"
          >
            GO!
          </span>
        </div>
      ) : null}

      {/* Pause Modal */}
      {ui.phase === 'PAUSED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/70 px-4 py-3 backdrop-blur-sm sm:py-6">
          <div className="w-full max-w-xs rounded-2xl border border-sky-200/20 bg-[linear-gradient(160deg,rgba(12,35,78,0.98),rgba(4,15,38,0.99))] px-4 py-4 shadow-[0_28px_80px_rgba(0,0,0,0.7)] sm:px-5 sm:py-6">
            <h2 className="text-center font-display text-2xl font-extrabold uppercase tracking-[-0.03em] text-white sm:text-3xl">
              Jeda
            </h2>
            <div className="mt-3 flex flex-col gap-2 sm:mt-5">
              <button
                type="button"
                onClick={handleResume}
                autoFocus
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-slate-950 transition-colors hover:bg-sky-300 sm:py-3"
              >
                <Play size={14} fill="currentColor" />
                Lanjut
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-sky-100 transition-colors hover:border-white/30 hover:bg-white/[0.1] sm:py-3"
              >
                <RotateCcw size={14} />
                Main lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-sky-100 transition-colors hover:border-white/30 hover:bg-white/[0.1] sm:py-3"
              >
                <MenuIcon size={14} />
                Menu
              </button>
            </div>

            <div className="mt-4 border-t border-white/10 pt-3 sm:mt-5 sm:pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-200/75">
                  <VolumeIcon size={14} className="text-sky-400" />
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
                className="mt-2.5 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-sky-400 sm:mt-3"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Finished / Winner Banner */}
      {ui.phase === 'FINISHED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/75 px-4 py-3 backdrop-blur-sm sm:py-6">
          <div className="w-full max-w-md">
            <div
              className="animate-banner-in -rotate-1 rounded-2xl border-y-[3px] bg-[linear-gradient(145deg,rgba(14,42,92,0.98),rgba(4,14,36,0.99))] px-4 py-4 text-center shadow-[0_30px_80px_rgba(0,0,0,0.7)] sm:-rotate-2 sm:px-8 sm:py-7"
              style={{
                borderColor: winnerColor,
                boxShadow: `inset 0 0 0 1px ${winnerColor}40, 0 30px 80px rgba(0,0,0,0.68), 0 0 60px ${winnerColor}28`,
              }}
            >
              <div
                className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border-2 sm:h-12 sm:w-12"
                style={{
                  borderColor: `${winnerOutline}80`,
                  background: `radial-gradient(circle at 35% 25%, ${winnerColor}55, rgba(4,15,38,0.75))`,
                }}
              >
                <Trophy size={20} style={{ color: winnerOutline }} />
              </div>

              <h2 className="mt-2 font-display text-[clamp(1.6rem,7vmin,3.2rem)] font-extrabold uppercase leading-[0.94] tracking-[-0.04em] text-white [text-shadow:0_5px_0_rgba(0,0,0,0.32)] sm:mt-3">
                <span style={{ color: winnerColor }}>
                  {winner?.name ?? 'Pemain'}
                </span>
                <br />
                Winner!
              </h2>

              {/* Final Lap Standings Summary */}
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
                    <span className="text-sky-100">{row.shortName}</span>
                    <span className="font-display font-extrabold tabular-nums text-white">
                      {row.laps}/{ui.targetLaps} Lap
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-3 flex flex-row gap-2 sm:mt-4">
              <button
                type="button"
                onClick={handleRestart}
                autoFocus
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-slate-950 transition-colors hover:bg-sky-300 sm:py-3.5"
              >
                <RotateCcw size={15} />
                Main lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-sky-100 transition-colors hover:border-white/30 hover:bg-white/[0.1] sm:py-3.5"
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

