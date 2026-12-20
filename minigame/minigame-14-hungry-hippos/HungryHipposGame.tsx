import {
  BatteryLow,
  Crown,
  Flame,
  Menu as MenuIcon,
  Pause,
  Play,
  RotateCcw,
  Snowflake,
  Trophy,
  Utensils,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { stageScale } from '../../src/utils/joystickLayout';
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
import { useBotDriver } from '../../src/bot/useBot';
import { ActionPad, PadPips } from '../ActionPad';
import { drawCinematic } from '../cinematic';
import { createQualityGovernor } from '../renderQuality';
import { StartCountdown } from '../StartCountdown';
import { usePlayerInput } from '../input';
import type { PlayerInputController, PlayerSlot } from '../input';

const VOLUME_STORAGE_KEY = 'star-collection:volume:hungry-hippos';

const HIPPO_SLOTS: Record<HippoId, PlayerSlot> = {
  'hippo-1': 'player-1',
  'hippo-2': 'player-2',
  'hippo-3': 'player-3',
  'hippo-4': 'player-4',
};

const SLOT_HIPPOS: Record<PlayerSlot, HippoId> = {
  'player-1': 'hippo-1',
  'player-2': 'hippo-2',
  'player-3': 'hippo-3',
  'player-4': 'hippo-4',
};

const HIPPO_ACTION_KEYS: Readonly<Record<string, PlayerSlot>> = {
  // P1
  KeyA: 'player-1',
  KeyW: 'player-1',
  Space: 'player-1',
  // P2
  ArrowLeft: 'player-2',
  ArrowUp: 'player-2',
  Enter: 'player-2',
  // P3
  KeyT: 'player-3',
  KeyF: 'player-3',
  // P4
  KeyI: 'player-4',
  KeyL: 'player-4',
  Slash: 'player-4',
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
  const grow = stageScale(width, height);
  // Ukuran tombol aksi sama dengan Tank Battle supaya semua game ketukan terasa seragam.
  const buttonSize = Math.round(clamp(shortEdge * 0.24, 78, 150) * grow);
  const gap = Math.round(14 * grow);

  return {
    width,
    height,
    buttonSize,
    safe,
    boardInsets: {
      top: safe.top + 38,
      bottom: safe.bottom + 4,
      left: safe.left + buttonSize + gap,
      right: safe.right + buttonSize + gap,
    },
  };
};

/**
 * Corner placement matching each active Hippo's physical diagonal seat around the stone oasis pond.
 */
const getHippoCorner = (hippo: Pick<HippoHudInfo, 'seatDirX' | 'seatDirY'>): CornerSlot => {
  if (hippo.seatDirY < 0) {
    return hippo.seatDirX < 0 ? 'top-left' : 'top-right';
  }
  return hippo.seatDirX < 0 ? 'bottom-left' : 'bottom-right';
};

const formatClock = (seconds: number): string => {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

const PAD_MARGIN = 8;

const cornerPositionStyle = (slot: CornerSlot, layout: ViewportLayout): CSSProperties => {
  switch (slot) {
    case 'top-left':
      return { left: layout.safe.left + PAD_MARGIN, top: layout.safe.top + PAD_MARGIN };
    case 'top-right':
      return { right: layout.safe.right + PAD_MARGIN, top: layout.safe.top + PAD_MARGIN };
    case 'bottom-left':
      return { left: layout.safe.left + PAD_MARGIN, bottom: layout.safe.bottom + PAD_MARGIN };
    case 'bottom-right':
      return { right: layout.safe.right + PAD_MARGIN, bottom: layout.safe.bottom + PAD_MARGIN };
  }
};

const formatPercent = (volume: number): string => `${Math.round(volume * 100)}%`;

export default function HungryHipposGame({ players: initialPlayers }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new HungryHipposEngine(initialPlayers));
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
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
  const controllerRef = useRef<PlayerInputController | null>(null);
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

  // Keyboard / tombol sentuh berbagi satu lapisan input (chomp non-repeat saat PLAYING).
  const input = usePlayerInput({
    enabled: ui.phase === 'PLAYING',
    playerCount: initialPlayers,
    actionKeys: HIPPO_ACTION_KEYS,
    onAction: (slot, down) => {
      const hippoId = SLOT_HIPPOS[slot];
      setPressedPads((prev) =>
        prev[hippoId] === down ? prev : { ...prev, [hippoId]: down },
      );
    },
    onActionPress: (slot) => {
      if (engine.state.phase !== 'PLAYING') return;
      engine.triggerChomp(SLOT_HIPPOS[slot]);
    },
    onActivity: unlockAudio,
  });
  controllerRef.current = input;

  // Escape untuk jeda / lanjut.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return;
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
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engine]);

  // Main 60 FPS Simulation & Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = mainRef.current;
    if (!canvas || !container) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const viewport = { width: 1, height: 1, dpr: 1 };

    const quality = createQualityGovernor();
    const resizeCanvas = () => {
      const stage = getStageSize();
      const rectW = container.clientWidth || stage.width;
      const rectH = container.clientHeight || stage.height;
      const dpr = quality.dpr(canvas.clientWidth, canvas.clientHeight);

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
      if (quality.tick(now)) resizeCanvas();
      const delta = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      if (botRef.current) {
        const taps: Record<string, { x: number; y: number }> = {};
        botRef.current(engine.state, taps, delta);
        for (const hippo of engine.state.hippos) if (taps[hippo.id]?.x) engine.triggerChomp(hippo.id);
      }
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
      if (quality.level === 0) drawCinematic(context, canvas);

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

  const isPlaying = ui.phase === 'PLAYING';
  const canInterrupt = ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN';
  const secondsLeft = Math.max(0, Math.ceil(ui.timeLeft));
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  // Order podium visually as [2nd, 1st] (2P) or [2nd, 1st, 3rd] (3-4P) for classic podium display!
  const podiumTop3 = useMemo(() => {
    const s = ui.standings;
    if (s.length === 2) return [s[1], s[0]];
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
        aria-label="Arena permainan Hippo Rakus"
      />

      {/* Top-Center Crest Logo + Digital Clock Badge + Pause Control (matching reference!) */}
      <div
        className="absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center"
        style={{ top: layout.safe.top + 2 }}
      >
        <div className="flex items-start gap-1.5">
          <div className="flex flex-col items-center">
            <span className="text-[9px] font-black uppercase leading-none tracking-[0.14em] text-sky-200 [text-shadow:0_2px_0_#082f49] sm:text-[10px]">
              Si Kuda Nil
            </span>
            <span className="text-lg font-black uppercase leading-[0.9] tracking-[-0.03em] text-orange-400 [text-shadow:0_2.5px_0_#7c2d12,0_0_12px_rgba(251,146,60,0.45)] sm:text-[22px]">
              RAKUS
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

      {/* Tombol aksi tiap hippo: desain bulat yang sama dengan Tank Battle (tap = makan). */}
      {ui.hippos.map((hippo: HippoHudInfo) => {
        const staminaPips = hippo.frozen || hippo.exhausted ? 0 : Math.ceil((hippo.stamina / hippo.maxStamina) * 5);
        // Beku = biru, lelah = abu-abu gelap: warna tombol berubah penuh, bukan memudar.
        const color = hippo.frozen ? '#38BDF8' : hippo.exhausted ? '#6B7280' : hippo.color;
        const deepColor = hippo.frozen ? '#0C4A6E' : hippo.exhausted ? '#374151' : hippo.deepColor;
        const outline = hippo.frozen ? '#E0F2FE' : hippo.exhausted ? '#E5E7EB' : hippo.lightColor;
        return (
          <div
            key={hippo.id}
            className="absolute z-20"
            style={cornerPositionStyle(getHippoCorner(hippo), layout)}
          >
            <ActionPad
              color={color}
              deepColor={deepColor}
              outline={outline}
              label={hippo.shortName}
              size={layout.buttonSize}
              disabled={!isPlaying}
              externalPressed={pressedPads[hippo.id]}
              onPress={() => controllerRef.current?.setAnalogAction(HIPPO_SLOTS[hippo.id], true)}
              onRelease={() => controllerRef.current?.setAnalogAction(HIPPO_SLOTS[hippo.id], false)}
              ariaLabel={`Tombol makan ${hippo.name}`}
              top={(m) => (
                <span
                  className="font-display font-extrabold leading-none tabular-nums"
                  style={{ fontSize: Math.max(12, Math.round(m.size * 0.2)), color: m.outline }}
                >
                  {hippo.score}
                </span>
              )}
              icon={(m) =>
                hippo.frozen ? (
                  <Snowflake size={m.iconSize} color={m.outline} strokeWidth={2.6} />
                ) : hippo.exhausted ? (
                  <BatteryLow size={m.iconSize} color={m.outline} strokeWidth={2.6} />
                ) : (
                  <Utensils size={m.iconSize} color={m.outline} strokeWidth={2.6} />
                )
              }
              bottom={(m) => <PadPips count={5} filled={staminaPips} metrics={m} />}
            />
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

      <StartCountdown
        phase={ui.phase}
        countdown={ui.countdown}
        goFlash={ui.goFlash}
        hint={
          <div className="flex flex-wrap items-center justify-center gap-2 px-4 text-[11px] font-bold uppercase tracking-[0.12em] text-[#f4e7d7]">
            <span className="flex items-center gap-1.5 border border-white/[0.18] bg-black/60 px-3 py-1.5">
              <Utensils size={13} className="text-amber-300" />
              Tap = makan
            </span>
          </div>
        }
      />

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




