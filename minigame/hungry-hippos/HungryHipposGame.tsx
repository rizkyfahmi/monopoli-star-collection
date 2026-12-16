import {
  Bot,
  Crown,
  Flame,
  Menu as MenuIcon,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  User,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { scaleStick, stickCornerOffset } from '../../src/utils/joystickLayout';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { HungryHipposAudio } from './audio';
import { HungryHipposEngine } from './engine';
import { HungryHipposRenderer } from './render';
import type {
  GameEvent,
  HippoHudInfo,
  HippoId,
  HungryHipposUiState,
} from './types';

const VOLUME_STORAGE_KEY = 'star-collection:volume:hungry-hippos';

const KEY_TO_HIPPO: Record<string, HippoId> = {
  // P1 (Left — Orange/Red)
  KeyA: 'hippo-1',
  KeyW: 'hippo-1',
  Space: 'hippo-1',
  // P2 (Right — Blue)
  ArrowLeft: 'hippo-2',
  ArrowUp: 'hippo-2',
  Enter: 'hippo-2',
  // P3 (Top — Yellow)
  KeyT: 'hippo-3',
  KeyF: 'hippo-3',
  // P4 (Bottom — Green)
  KeyI: 'hippo-4',
  KeyL: 'hippo-4',
  Slash: 'hippo-4',
};

const KEY_HINT_LABEL: Record<HippoId, string> = {
  'hippo-1': 'SPACE / TAP',
  'hippo-2': 'ENTER / TAP',
  'hippo-3': 'T / TAP',
  'hippo-4': 'I / TAP',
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
  buttonSize: number;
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
  const buttonSize = scaleStick(clamp(Math.round(shortEdge * 0.19), 74, 118));
  const corner = stickCornerOffset(width, height, buttonSize);

  return {
    width,
    height,
    buttonSize,
    cornerX: Math.min(18, Math.max(8, Math.round(corner.x * 0.4))),
    cornerY: Math.min(16, Math.max(8, Math.round(corner.y * 0.35))),
    safe,
    boardInsets: {
      top: safe.top + 38,
      bottom: safe.bottom + 4,
      left: safe.left + 8,
      right: safe.right + 8,
    },
  };
};

/**
 * Corner placement matching the 4 diagonal Hippos around the stone oasis pond:
 * - P1 Terracotta Orange : Bottom-Left
 * - P2 Golden Ochre      : Bottom-Right
 * - P3 Forest Green      : Top-Left
 * - P4 Rose Pink         : Top-Right
 */
const getHippoCorner = (id: HippoId): CornerSlot => {
  switch (id) {
    case 'hippo-1':
      return 'bottom-left';
    case 'hippo-2':
      return 'bottom-right';
    case 'hippo-3':
      return 'top-left';
    case 'hippo-4':
      return 'top-right';
  }
};

const formatClock = (seconds: number): string => {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

const cornerPositionStyle = (slot: CornerSlot, layout: ViewportLayout): CSSProperties => {
  switch (slot) {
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

export default function HungryHipposGame({ players: initialPlayers }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new HungryHipposEngine(initialPlayers, true));
  const [renderer] = useState(() => new HungryHipposRenderer());

  const [ui, setUi] = useState<HungryHipposUiState>(() => engine.getUiState());
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [layout, setLayout] = useState<ViewportLayout>(() => computeLayout());
  const [pressedPads, setPressedPads] = useState<Record<HippoId, boolean>>({
    'hippo-1': false,
    'hippo-2': false,
    'hippo-3': false,
    'hippo-4': false,
  });

  const mainRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HungryHipposAudio | null>(null);
  const audioUnlockedRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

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

  // Initialize Web Audio synthesizer & clean up on unmount
  useEffect(() => {
    const audio = new HungryHipposAudio(volumeRef.current);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Track prefers-reduced-motion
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

  // Auto-pause when tab/window is hidden
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && (engine.state.phase === 'PLAYING' || engine.state.phase === 'COUNTDOWN')) {
        engine.pause();
        audioRef.current?.stopMusic();
        setUi(engine.getUiState());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [engine]);

  // Desktop Keyboard Controls (non-repeating press -> triggers chomp!)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Escape') {
        if (engine.state.phase === 'PLAYING' || engine.state.phase === 'COUNTDOWN') {
          event.preventDefault();
          engine.pause();
          audioRef.current?.stopMusic();
          setUi(engine.getUiState());
        } else if (engine.state.phase === 'PAUSED') {
          event.preventDefault();
          engine.resume();
          const resumedUi = engine.getUiState();
          if (volumeRef.current > 0 && resumedUi.phase === 'PLAYING') {
            audioRef.current?.startMusic();
          }
          setUi(resumedUi);
        }
        return;
      }

      if (event.repeat) return;
      const hippoId = KEY_TO_HIPPO[event.code];
      if (!hippoId) return;
      if (engine.state.phase !== 'PLAYING') return;

      event.preventDefault();
      unlockAudio();
      engine.triggerChomp(hippoId);
      setPressedPads((prev) => ({ ...prev, [hippoId]: true }));
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const hippoId = KEY_TO_HIPPO[event.code];
      if (!hippoId) return;
      setPressedPads((prev) => (prev[hippoId] ? { ...prev, [hippoId]: false } : prev));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [engine, unlockAudio]);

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

    const playEvent = (event: GameEvent) => {
      if (!audioUnlockedRef.current) return;
      const audio = audioRef.current;
      if (!audio) return;
      switch (event.type) {
        case 'countdown':
          audio.playCountdown(event.value);
          break;
        case 'go':
          audio.setFrenzy(false);
          audio.playGo();
          if (volumeRef.current > 0) {
            audio.startMusic();
          }
          break;
        case 'lunge':
          audio.playLunge();
          break;
        case 'eat-normal':
          audio.playEatNormal();
          break;
        case 'eat-golden':
          audio.playEatGolden();
          break;
        case 'eat-bomb':
          audio.playEatBomb();
          break;
        case 'exhausted':
          audio.playExhausted();
          break;
        case 'frenzy':
          audio.playFrenzy();
          audio.setFrenzy(true);
          break;
        case 'sudden-death':
          audio.playSuddenDeath();
          audio.setFrenzy(true);
          break;
        case 'tick-urgent':
          audio.playUrgentTick();
          break;
        case 'finish':
          audio.playVictory();
          break;
        case 'launch-ball':
          break;
      }
    };

    const frame = (now: number) => {
      const delta = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      const events = engine.update(delta);
      for (const event of events) {
        playEvent(event);
      }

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
      const hasScoreOrStateEvent = events.some(
        (e) =>
          e.type === 'eat-normal' ||
          e.type === 'eat-golden' ||
          e.type === 'eat-bomb' ||
          e.type === 'exhausted' ||
          e.type === 'frenzy' ||
          e.type === 'sudden-death' ||
          e.type === 'finish',
      );
      const isLive = phase === 'PLAYING' || phase === 'COUNTDOWN';
      if (phase !== lastUiPhase || hasScoreOrStateEvent || (isLive && now - lastUiUpdate >= 95)) {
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

  const handleStartFromIntro = () => {
    unlockAudio();
    audioRef.current?.setFrenzy(false);
    engine.startMatch();
    audioRef.current?.playGo();
    if (volumeRef.current > 0) {
      audioRef.current?.startMusic();
    }
    setUi(engine.getUiState());
  };

  const handlePause = () => {
    unlockAudio();
    audioRef.current?.playUiClick();
    audioRef.current?.stopMusic();
    engine.pause();
    setUi(engine.getUiState());
  };

  const handleResume = () => {
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.resume();
    if (volume > 0 && engine.state.phase === 'PLAYING') {
      audioRef.current?.startMusic();
    }
    setUi(engine.getUiState());
  };

  const handleRestart = () => {
    unlockAudio();
    audioRef.current?.stopMusic();
    audioRef.current?.setFrenzy(false);
    engine.restart();
    audioRef.current?.playGo();
    if (volumeRef.current > 0) {
      audioRef.current?.startMusic();
    }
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
      // Ignore storage quota errors
    }
  };

  const makePadPointerDown =
    (hippoId: HippoId) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      unlockAudio();
      engine.triggerChomp(hippoId);
      setPressedPads((prev) => ({ ...prev, [hippoId]: true }));
    };

  const makePadPointerUp = (hippoId: HippoId) => () => {
    setPressedPads((prev) => (prev[hippoId] ? { ...prev, [hippoId]: false } : prev));
  };

  const isPlaying = ui.phase === 'PLAYING';
  const canInterrupt = ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN';
  const countdownNumber = Math.max(1, Math.ceil(ui.countdown));
  const secondsLeft = Math.max(0, Math.ceil(ui.timeLeft));
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  // Order podium visually as [2nd, 1st, 3rd] for classic podium display!
  const podiumTop3 = useMemo(() => {
    const s = ui.standings;
    if (s.length < 3) return s;
    return [s[1], s[0], s[2]];
  }, [ui.standings]);

  const fourthPlace = ui.standings[3] ?? null;
  const topWinner = ui.standings[0] ?? null;

  return (
    <main
      ref={mainRef}
      className="hungry-hippos fixed inset-0 z-50 select-none overflow-hidden bg-[#1B2E14] text-slate-50"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        aria-label="Arena permainan Hungry Hippos"
      />

      {/* Top-Center Crest Logo + Digital Clock Badge + Pause Control (matching reference!) */}
      <div
        className="absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center"
        style={{ top: layout.safe.top + 2 }}
      >
        <div className="flex items-start gap-1.5">
          <div className="flex flex-col items-center">
            <span className="text-[9px] font-black uppercase leading-none tracking-[0.14em] text-sky-200 [text-shadow:0_2px_0_#082f49] sm:text-[10px]">
              Hungry Hungry
            </span>
            <span className="text-lg font-black uppercase leading-[0.9] tracking-[-0.03em] text-orange-400 [text-shadow:0_2.5px_0_#7c2d12,0_0_12px_rgba(251,146,60,0.45)] sm:text-[22px]">
              HiPPOS
            </span>
            <div
              className={[
                '-mt-0.5 flex items-center gap-1 rounded-lg border-2 px-3 py-0.5 font-mono text-sm font-black tracking-wider shadow-[0_5px_14px_rgba(0,0,0,0.55)] sm:text-base',
                ui.suddenDeath
                  ? 'animate-frenzy-pulse border-yellow-300 bg-gradient-to-b from-rose-600 to-red-800 text-yellow-100'
                  : ui.frenzy
                    ? 'animate-frenzy-pulse border-amber-300 bg-gradient-to-b from-orange-500 to-red-700 text-white'
                    : 'border-sky-300/70 bg-gradient-to-b from-slate-800 to-slate-950 text-white',
              ].join(' ')}
            >
              {ui.suddenDeath ? (
                <>
                  <Zap size={13} className="text-yellow-200" fill="currentColor" />
                  <span className="font-sans text-[11px] font-black uppercase tracking-wider">
                    SUDDEN DEATH
                  </span>
                </>
              ) : (
                <>
                  {ui.frenzy ? <Flame size={13} className="text-yellow-200" /> : null}
                  <span>{formatClock(secondsLeft)}</span>
                </>
              )}
            </div>
            {ui.frenzy && !ui.suddenDeath ? (
              <span className="mt-0.5 rounded bg-gradient-to-r from-amber-700/90 via-orange-600/95 to-amber-700/90 px-2 py-0.5 text-[8px] font-extrabold uppercase tracking-[0.12em] text-amber-100 shadow">
                Frenzy Mode 2x
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handlePause}
            disabled={!canInterrupt}
            aria-label="Jeda permainan"
            className="mt-1 flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-slate-950/75 text-slate-100 shadow-lg backdrop-blur-sm transition hover:border-amber-300/70 hover:text-white disabled:pointer-events-none disabled:opacity-30"
          >
            <Pause size={14} />
          </button>
        </div>
      </div>

      {/* 4 Corner Player/Bot HUD Cards (with Avatar, Score, Stamina Bar & Direct Tap-to-Chomp for Humans!) */}
      {ui.hippos.map((hippo: HippoHudInfo) => {
        const corner = getHippoCorner(hippo.id);
        const isRight = corner === 'top-right' || corner === 'bottom-right';
        const pressed = pressedPads[hippo.id];
        const staminaPct = Math.round((hippo.stamina / hippo.maxStamina) * 100);
        const isInteractive = !hippo.isBot && isPlaying;
        const barColor = hippo.frozen
          ? '#38BDF8'
          : hippo.exhausted
            ? '#EF4444'
            : hippo.color;

        const AvatarIcon = hippo.isBot ? Bot : User;

        const cardBody = (
          <div
            className={[
              'relative flex items-center gap-2 rounded-2xl border-2 px-2 py-1.5 backdrop-blur-md transition-transform duration-75 sm:gap-2.5 sm:px-2.5 sm:py-2',
              isRight ? 'flex-row-reverse text-right' : 'flex-row text-left',
              pressed ? 'translate-y-0.5 scale-[0.97]' : '',
            ].join(' ')}
            style={{
              minWidth: 'min(42vw, 198px)',
              borderColor: hippo.frozen ? '#7DD3FC' : hippo.lightColor,
              background: `linear-gradient(${isRight ? '270deg' : '90deg'}, ${hippo.deepColor}E8, rgba(10, 22, 18, 0.9))`,
              boxShadow: pressed
                ? `0 2px 0 ${hippo.deepColor}, 0 0 22px ${hippo.color}AA`
                : `0 6px 18px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.28)`,
            }}
          >
            {/* Avatar Ring Badge */}
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-white/85 shadow-inner sm:h-11 sm:w-11"
              style={{
                background: `radial-gradient(circle at 32% 28%, ${hippo.lightColor}, ${hippo.color} 60%, ${hippo.deepColor})`,
              }}
            >
              <AvatarIcon size={20} className="text-white drop-shadow" />
              {hippo.isBot ? (
                <span className="absolute -bottom-1.5 rounded bg-slate-950/95 px-1 py-px text-[7px] font-black uppercase tracking-wider text-white ring-1 ring-white/40">
                  BOT
                </span>
              ) : null}
            </div>

            {/* Name, Score & Glowing Stamina Meter */}
            <div className="min-w-0 flex-1">
              <div
                className={[
                  'flex items-baseline justify-between gap-2',
                  isRight ? 'flex-row-reverse' : 'flex-row',
                ].join(' ')}
              >
                <span className="truncate text-[10px] font-extrabold uppercase tracking-wider text-white/95 sm:text-[11px]">
                  {hippo.shortName} {hippo.isBot ? `(${hippo.name.toUpperCase()})` : '(YOU)'}
                </span>
                <span className="font-mono text-lg font-black leading-none text-white tabular-nums [text-shadow:0_2px_4px_rgba(0,0,0,0.65)] sm:text-xl">
                  {hippo.score}
                </span>
              </div>

              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-black/55 ring-1 ring-white/15">
                <div
                  className="h-full rounded-full transition-[width] duration-75"
                  style={{
                    width: `${staminaPct}%`,
                    background: `linear-gradient(90deg, ${barColor}, ${hippo.lightColor})`,
                    boxShadow: `0 0 8px ${barColor}`,
                  }}
                />
              </div>

              {!hippo.isBot ? (
                <div
                  className={[
                    'mt-0.5 flex items-center text-[8px] font-extrabold uppercase tracking-wider text-amber-100/90',
                    isRight ? 'justify-start' : 'justify-end',
                  ].join(' ')}
                >
                  {hippo.frozen
                    ? '❄️ BEKU 1,5D'
                    : hippo.exhausted
                      ? '💫 LELAH 1,5D'
                      : `[${KEY_HINT_LABEL[hippo.id]}]`}
                </div>
              ) : null}
            </div>
          </div>
        );

        return (
          <div
            key={hippo.id}
            className="absolute z-20"
            style={cornerPositionStyle(corner, layout)}
          >
            {hippo.isBot ? (
              cardBody
            ) : (
              <button
                type="button"
                onPointerDown={makePadPointerDown(hippo.id)}
                onPointerUp={makePadPointerUp(hippo.id)}
                onPointerCancel={makePadPointerUp(hippo.id)}
                onPointerLeave={makePadPointerUp(hippo.id)}
                disabled={!isInteractive}
                aria-label={`Tombol makan ${hippo.name}`}
                className={[
                  'block touch-none rounded-2xl text-left focus:outline-none',
                  !isPlaying ? 'pointer-events-none opacity-85' : 'cursor-pointer',
                ].join(' ')}
              >
                {cardBody}
              </button>
            )}
          </div>
        );
      })}

      {/* Sudden Death Overtime Splash Banner */}
      {ui.phase === 'PLAYING' && ui.suddenDeathFlash > 0 ? (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-3">
          <div className="animate-hippo-pop flex items-center gap-2 rounded-2xl border-2 border-yellow-300 bg-gradient-to-r from-rose-600/95 via-red-600/95 to-amber-500/95 px-4 py-2 text-center shadow-[0_12px_45px_rgba(225,29,72,0.65)] sm:px-5">
            <Zap size={20} className="shrink-0 text-yellow-200" fill="currentColor" />
            <span className="text-sm font-black uppercase tracking-wider text-white sm:text-lg">
              SKOR IMBANG — SUDDEN DEATH! POIN UNGGUL PERTAMA MENANG!
            </span>
          </div>
        </div>
      ) : null}

      {/* Frenzy Mode Splash Banner */}
      {ui.phase === 'PLAYING' && !ui.suddenDeath && ui.frenzyFlash > 0 ? (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center">
          <div className="animate-hippo-pop flex items-center gap-2 rounded-2xl border-2 border-yellow-300 bg-gradient-to-r from-red-600/95 via-orange-500/95 to-amber-500/95 px-5 py-2 text-center shadow-[0_12px_40px_rgba(249,115,22,0.6)]">
            <Flame size={20} className="text-yellow-200" />
            <span className="text-base font-black uppercase tracking-wider text-white sm:text-xl">
              FRENZY MODE! BOLA 2X LEBIH CEPAT!
            </span>
          </div>
        </div>
      ) : null}

      {/* 3.. 2.. 1.. Countdown Overlay */}
      {ui.phase === 'COUNTDOWN' ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(5,24,34,0.48),transparent_64%)]">
          <span
            key={countdownNumber}
            className="animate-hippo-pop text-[clamp(4rem,22vmin,9.5rem)] font-black leading-none tracking-tighter text-white [text-shadow:0_8px_0_rgba(4,16,28,0.7),0_0_60px_rgba(34,211,238,0.55)]"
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
            className="animate-hippo-pop text-[clamp(3.6rem,20vmin,9rem)] font-black uppercase leading-none tracking-tight text-emerald-300 [text-shadow:0_8px_0_rgba(4,24,18,0.75),0_0_70px_rgba(52,211,153,0.7)]"
          >
            GO!
          </span>
        </div>
      ) : null}

      {/* Center Round Green "MULAI" Button before game starts */}
      {ui.phase === 'INTRO' ? (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/30">
          <button
            type="button"
            onClick={handleStartFromIntro}
            autoFocus
            aria-label="Mulai permainan"
            className="animate-hippo-pop flex h-28 w-28 flex-col items-center justify-center gap-1 rounded-full border-4 border-emerald-200 bg-[radial-gradient(circle_at_32%_26%,#86efac,#22c55e_55%,#15803d)] text-white shadow-[0_10px_0_#14532d,0_20px_45px_rgba(0,0,0,0.55),0_0_40px_rgba(34,197,94,0.55),inset_0_3px_6px_rgba(255,255,255,0.6)] transition-transform hover:brightness-105 active:translate-y-1.5 active:scale-95 sm:h-36 sm:w-36"
          >
            <Play size={34} fill="currentColor" className="ml-1 drop-shadow" />
            <span className="text-base font-black uppercase tracking-wider drop-shadow sm:text-xl">
              MULAI
            </span>
          </button>
        </div>
      ) : null}

      {/* Pause Modal */}
      {ui.phase === 'PAUSED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/76 px-4 py-3 backdrop-blur-sm sm:py-6">
          <div className="w-full max-w-xs rounded-2xl border border-cyan-300/25 bg-[linear-gradient(160deg,rgba(14,44,62,0.98),rgba(6,20,30,0.99))] px-4 py-4 shadow-[0_28px_80px_rgba(0,0,0,0.78)] sm:px-5 sm:py-6">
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
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-100 transition hover:bg-white/[0.12] sm:py-3"
              >
                <RotateCcw size={14} />
                Main Lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-100 transition hover:bg-white/[0.12] sm:py-3"
              >
                <MenuIcon size={14} />
                Kembali ke Menu
              </button>
            </div>

            <div className="mt-4 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-300">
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

      {/* End-of-Round Winner Podium Screen */}
      {ui.phase === 'FINISHED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/82 px-3 py-2.5 backdrop-blur-sm sm:px-6 sm:py-5">
          <div className="animate-hippo-pop w-full max-w-lg rounded-3xl border-2 border-amber-400/50 bg-[linear-gradient(155deg,rgba(15,48,66,0.98),rgba(6,19,30,0.99))] p-3.5 text-center shadow-[0_30px_90px_rgba(0,0,0,0.8)] sm:p-6">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full border-2 border-amber-300/80 bg-amber-400/20 sm:h-12 sm:w-12">
              <Trophy size={22} className="text-amber-300" />
            </div>

            <h2 className="mt-1.5 text-2xl font-black uppercase leading-tight tracking-tight text-white sm:mt-2 sm:text-3xl">
              <span style={{ color: topWinner?.color ?? '#FACC15' }}>
                {topWinner?.name ?? 'Pemain 1'}
              </span>{' '}
              Menang!
            </h2>
            {ui.suddenDeath ? (
              <p className="mt-0.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                ⚡ Menang penentuan Sudden Death!
              </p>
            ) : null}

            {/* 3-Step Visual Winner Podium */}
            <div className="mt-3 flex items-end justify-center gap-2 sm:mt-4 sm:gap-3">
              {podiumTop3.map((entry) => {
                const isFirst = entry.rank === 1;
                const isSecond = entry.rank === 2;
                const stepHeight = isFirst
                  ? 'h-24 sm:h-28'
                  : isSecond
                    ? 'h-18 sm:h-22'
                    : 'h-14 sm:h-18';
                const medalLabel = isFirst ? '🥇 #1' : isSecond ? '🥈 #2' : '🥉 #3';

                return (
                  <div key={entry.id} className="flex flex-1 max-w-[9.5rem] flex-col items-center">
                    <div className="mb-1 flex flex-col items-center">
                      {isFirst ? <Crown size={16} className="text-amber-300" /> : null}
                      <span className="truncate max-w-[7.5rem] text-xs font-extrabold text-white sm:text-sm">
                        {entry.name}
                      </span>
                      <span className="text-[10px] font-semibold text-cyan-200/80">
                        🌟{entry.goldenEaten} · 💣{entry.bombsEaten}
                      </span>
                    </div>

                    <div
                      className={`flex w-full flex-col items-center justify-between rounded-t-2xl border-x-2 border-t-2 px-2 py-2 ${stepHeight}`}
                      style={{
                        borderColor: entry.color,
                        background: `linear-gradient(180deg, ${entry.color}44, ${entry.deepColor}88)`,
                      }}
                    >
                      <span className="rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-extrabold text-white">
                        {medalLabel}
                      </span>
                      <span className="text-lg font-black tabular-nums text-white sm:text-2xl">
                        {entry.score}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 4th Place Compact Row */}
            {fourthPlace ? (
              <div className="mt-2 inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-slate-200">
                <span
                  className="inline-block size-2.5 rounded-full"
                  style={{ backgroundColor: fourthPlace.color }}
                />
                <span>#4 {fourthPlace.name}</span>
                <span className="font-black text-white">{fourthPlace.score} poin</span>
                <span className="text-[10px] text-slate-400">
                  (🌟{fourthPlace.goldenEaten} · 💣{fourthPlace.bombsEaten})
                </span>
              </div>
            ) : null}

            {/* Action Buttons: Main Lagi & Kembali ke Menu */}
            <div className="mt-3.5 flex flex-row gap-2 sm:mt-5">
              <button
                type="button"
                onClick={handleRestart}
                autoFocus
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 sm:py-3"
              >
                <RotateCcw size={15} />
                Main Lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.07] px-4 py-2.5 text-xs font-black uppercase tracking-wider text-slate-100 transition hover:bg-white/[0.14] sm:py-3"
              >
                <MenuIcon size={15} />
                Kembali ke Menu
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
