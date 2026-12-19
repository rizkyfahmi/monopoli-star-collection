import {
  Menu as MenuIcon,
  Pause,
  Play,
  RotateCcw,
  Smartphone,
  Trophy,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { RematchBanner } from '../RematchBanner';
import { drawCinematic } from '../cinematic';
import { createQualityGovernor } from '../renderQuality';
import { StartCountdown } from '../StartCountdown';
import { gateMoves } from '../startSequence';
import { VirtualJoystick } from './VirtualJoystick';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { stickCornerOffset, stickSizeFor, stageScale } from '../../src/utils/joystickLayout';
import type {
  GameEvent,
  MemoryArenaUiState,
  PlayerHudInfo,
  PlayerId,
  PlayerMoveMap,
  Vec2,
} from './types';
import { MemoryArenaAudio } from './audio';
import {
  createDefaultMoves,
  MemoryArenaEngine,
} from './engine';
import { MemoryArenaRenderer } from './render';
import { useBotDriver } from '../../src/bot/useBot';
import { KeyHints } from '../KeyHints';
import { usePlayerInput } from '../input';
import type { PlayerInputController } from '../input';

const VOLUME_STORAGE_KEY = 'fruit-memory-arena:volume';
const HUD_TOP_INSET = 56;

interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface ViewportLayout {
  stickSize: number;
  /** Jarak analog dari pojok (px), ke samping dan ke atas/bawah. */
  cornerX: number;
  cornerY: number;
  safe: SafeInsets;
  boardInsets: SafeInsets;
  portrait: boolean;
}

const ZERO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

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

const computeLayout = (): ViewportLayout => {
  const { width, height } = getStageSize();
  const safe = toStageInsets(readSafeArea());
  const portrait = height >= width;
  // Ukuran lama: hanya dipakai untuk menghitung papan agar ukuran papan tetap seperti semula.
  const baseStick = Math.round(clamp(Math.min(width, height) * 0.2, 68, 132) * stageScale(width, height));
  const stickSize = stickSizeFor(width, height);
  const corner = stickCornerOffset(width, height, stickSize);
  const stickGap = Math.round(20 * stageScale(width, height));
  const boardInsets = portrait
    ? {
        top: safe.top + baseStick + stickGap,
        right: safe.right,
        bottom: safe.bottom + baseStick + stickGap,
        left: safe.left,
      }
    : {
        top: safe.top + HUD_TOP_INSET,
        // Never narrower than a flying TV needs on either side of the floor.
        right: safe.right + Math.max(baseStick + stickGap, Math.round(height * 0.24)),
        bottom: safe.bottom + 10,
        left: safe.left + Math.max(baseStick + stickGap, Math.round(height * 0.24)),
      };
  return { stickSize, cornerX: corner.x, cornerY: corner.y, safe, boardInsets, portrait };
};

const controlPosition = (
  playerId: PlayerId,
  layout: ViewportLayout,
  playerCount: number,
): CSSProperties => {
  // Mode 2 pemain: joystick P2 di pojok kanan bawah, mengikuti karakternya.
  if (playerCount === 2 && playerId === 'player-2') {
    return { right: layout.safe.right + layout.cornerX, bottom: layout.safe.bottom + layout.cornerY };
  }
  if (playerId === 'player-1') {
    return { left: layout.safe.left + layout.cornerX, top: layout.safe.top + layout.cornerY };
  }
  if (playerId === 'player-2') {
    return { right: layout.safe.right + layout.cornerX, top: layout.safe.top + layout.cornerY };
  }
  if (playerId === 'player-3') {
    return { left: layout.safe.left + layout.cornerX, bottom: layout.safe.bottom + layout.cornerY };
  }
  return {
    right: layout.safe.right + layout.cornerX,
    bottom: layout.safe.bottom + layout.cornerY,
  };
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

const joystickAccent = (player: PlayerHudInfo): string => player.color;

const formatPercent = (volume: number): string => `${Math.round(volume * 100)}%`;

/**
 * Fruit Memory Arena — one device, four players, four corner analog sticks.
 *
 * The game starts immediately (no lobby). A round follows:
 * COUNTDOWN → ROUND_INTRO → MEMORIZE (15s) → ANNOUNCE (1s) → CHOOSE (3s) → REVEAL.
 * The safe fruits are hidden while the tiles are being memorized, then revealed
 * on the announcement board. Eliminated players lose their analog stick.
 */
export default function FruitMemoryGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new MemoryArenaEngine(playerCount));
  const [renderer] = useState(() => new MemoryArenaRenderer());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const movesRef = useRef<PlayerMoveMap>(createDefaultMoves());
  const controllerRef = useRef<PlayerInputController | null>(null);
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const audioRef = useRef<MemoryArenaAudio | null>(null);
  const audioUnlockedRef = useRef(false);
  const pausedRef = useRef(false);
  const portraitRef = useRef(false);

  const [ui, setUi] = useState<MemoryArenaUiState>(() => engine.getUiState());
  const [layout, setLayout] = useState<ViewportLayout>(computeLayout);
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [paused, setPaused] = useState(false);
  const [runKey, setRunKey] = useState(0);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const pausedRefValue = useRef(paused);
  pausedRefValue.current = paused;
  pausedRef.current = paused;

  const padHandlers = useMemo<Record<PlayerId, (vector: Vec2) => void>>(() => {
    const make = (id: PlayerId) => (vector: Vec2) => {
      controllerRef.current?.setAnalog(id, vector);
    };
    return {
      'player-1': make('player-1'),
      'player-2': make('player-2'),
      'player-3': make('player-3'),
      'player-4': make('player-4'),
    };
  }, []);

  const resetMoves = useCallback(() => {
    controllerRef.current?.reset();
  }, []);

  const unlockAudio = useCallback(() => {
    if (audioUnlockedRef.current) return;
    const audio = audioRef.current;
    if (!audio) return;
    void audio
      .unlock()
      .then(() => {
        audioUnlockedRef.current = true;
        if (volumeRef.current > 0 && audioRef.current === audio) {
          audio.startMusic();
        }
      })
      .catch(() => undefined);
  }, []);


  // Keyboard (WASD/Panah/TFGH/IJKL) berdampingan dengan analog sentuh (last-input-wins per pemain).
  const input = usePlayerInput({
    enabled: !paused && !layout.portrait,
    playerCount,
    onMove: (slot, vector) => {
      movesRef.current[slot as PlayerId] = vector;
    },
    onActivity: unlockAudio,
  });
  controllerRef.current = input;
  const restart = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audioUnlockedRef.current) audio.playUiClick();
    resetMoves();
    engine.restart();
    pausedRef.current = false;
    setPaused(false);
    setRunKey((key) => key + 1);
    setUi(engine.getUiState());
  }, [engine, resetMoves]);

  const handlePause = useCallback(() => {
    if (engine.state.phase === 'FINISHED') return;
    const audio = audioRef.current;
    if (audio && audioUnlockedRef.current) audio.playUiClick();
    pausedRef.current = true;
    setPaused(true);
    resetMoves();
  }, [engine, resetMoves]);

  const handleResume = useCallback(() => {
    pausedRef.current = false;
    setPaused(false);
    resetMoves();
  }, [resetMoves]);

  // Menu = kembali ke daftar mini game.
  const handleOpenMenu = useCallback(() => {
    resetMoves();
    navigate('/games');
  }, [navigate, resetMoves]);

  // Game memakai layar penuh, jadi halaman di belakangnya tidak boleh ikut bergulir.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const handleVolumeChange = useCallback(
    (nextVolume: number) => {
      const clamped = clamp(nextVolume, 0, 1);
      setVolume(clamped);
      const audio = audioRef.current;
      if (!audio) return;
      audio.setVolume(clamped);
      if (clamped > 0) {
        unlockAudio();
      }
    },
    [unlockAudio],
  );

  /* Audio is created once and disposed with the page. */
  useEffect(() => {
    const audio = new MemoryArenaAudio(
      volumeRef.current,
      volumeRef.current > 0,
      volumeRef.current > 0,
    );
    audioRef.current = audio;

    const unlock = (): void => {
      if (audioUnlockedRef.current) return;
      void audio
        .unlock()
        .then(() => {
          audioUnlockedRef.current = true;
          if (volumeRef.current > 0 && audioRef.current === audio) {
            audio.startMusic();
          }
        })
        .catch(() => undefined);
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      audio.dispose();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    volumeRef.current = volume;
    const audio = audioRef.current;
    if (!audio) return;
    const enabled = volume > 0;
    audio.setVolume(volume);
    audio.setMusicEnabled(enabled);
    audio.setSfxEnabled(enabled);
    if (enabled && audioUnlockedRef.current) audio.startMusic();
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, volume.toFixed(3));
    } catch {
      // Storage can be unavailable; the current session still works.
    }
  }, [volume]);

  useEffect(() => {
    const updateLayout = () => {
      setLayout(computeLayout());
    };
    window.addEventListener('resize', updateLayout);
    window.addEventListener('orientationchange', updateLayout);
    window.visualViewport?.addEventListener('resize', updateLayout);
    return () => {
      window.removeEventListener('resize', updateLayout);
      window.removeEventListener('orientationchange', updateLayout);
      window.visualViewport?.removeEventListener('resize', updateLayout);
    };
  }, []);

  useEffect(() => {
    const handleVisibility = () => {
      resetMoves();
      if (document.hidden && engine.state.phase !== 'FINISHED') {
        pausedRef.current = true;
        setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [engine, resetMoves]);

  /* Single animation loop owns simulation updates, canvas painting and UI sync. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    let frame = 0;
    let disposed = false;
    let last = performance.now();
    let uiClock = 0;
    let lastPhase = engine.state.phase;
    let lastRound = engine.state.round;
    let lastRevealSound = 0;
    let lastImpactSound = 0;
    let lastBumpSound = 0;
    let viewWidth = 0;
    let viewHeight = 0;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    const quality = createQualityGovernor();
    const resize = (): void => {
        const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const dpr = quality.dpr(canvas.clientWidth, canvas.clientHeight);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);

      viewWidth = width;
      viewHeight = height;
      portraitRef.current = height > width;

      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.globalAlpha = 1;
      context.setLineDash([]);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);

    const handleEvent = (event: GameEvent): void => {
      if (!audioUnlockedRef.current) return;
      const audio = audioRef.current;
      if (!audio) return;
      const stamp = performance.now();

      switch (event.type) {
        case 'countdown':
          audio.playCountdown(event.value);
          break;
        case 'round-intro':
          audio.playUiClick();
          break;
        case 'memorize-start':
          audio.playReveal();
          break;
        case 'announce-start':
          audio.playMatch();
          break;
        case 'choose-start':
          audio.playGo();
          break;
        case 'tile-open':
          if (stamp - lastRevealSound > 95) {
            lastRevealSound = stamp;
            audio.playReveal();
          }
          break;
        case 'evaluate':
          audio.playReveal();
          break;
        case 'safe':
          if (stamp - lastImpactSound > 110) {
            lastImpactSound = stamp;
            audio.playMatch();
          }
          break;
        case 'fall':
          if (stamp - lastImpactSound > 90) {
            lastImpactSound = stamp;
            audio.playWrong();
          }
          break;
        case 'round-clear':
          audio.playWaveClear();
          break;
        case 'tick':
          audio.playTick(event.secondsLeft);
          break;
        case 'victory':
          audio.playVictory();
          break;
        case 'bump':
          if (stamp - lastBumpSound > 240) {
            lastBumpSound = stamp;
            audio.playBump();
          }
          break;
        default:
          break;
      }
    };

    const loop = (now: number): void => {
      if (quality.tick(now)) resize();
      if (disposed) return;
      const dt = clamp((now - last) / 1000, 0, 0.05);
      last = now;

      if (!portraitRef.current && viewWidth > 0 && viewHeight > 0) {
        if (!pausedRef.current) {
          botRef.current?.(engine.state, movesRef.current, dt);
          const events = engine.update(dt, { moves: gateMoves(engine.state.phase, 'locked', movesRef.current) });
          for (const event of events) handleEvent(event);
        }

        const activeLayout = layoutRef.current;
        renderer.draw(context, engine.state, {
          width: viewWidth,
          height: viewHeight,
          dt,
          time: now / 1000,
          topInset: activeLayout.boardInsets.top,
          bottomInset: activeLayout.boardInsets.bottom,
          leftInset: activeLayout.boardInsets.left,
          rightInset: activeLayout.boardInsets.right,
          reducedMotion: motionQuery.matches,
        });
        if (quality.level === 0) drawCinematic(context, canvas);

        if (!pausedRef.current) {
          uiClock += dt;
          if (
            uiClock >= 0.08 ||
            engine.state.phase !== lastPhase ||
            engine.state.round !== lastRound
          ) {
            lastPhase = engine.state.phase;
            lastRound = engine.state.round;
            uiClock = 0;
            setUi(engine.getUiState());
          }
        }
      }

      frame = requestAnimationFrame(loop);
    };

    frame = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
    };
  }, [engine, renderer]);

  const alivePlayers = ui.players.filter((player) => player.alive);
  const winner =
    ui.result?.standings.find((row) => row.isWinner) ??
    ui.players.find((player) => player.id === ui.winnerId) ??
    null;
  const winnerColor = winner?.color ?? '#ffb13d';
  const winnerOutline = winner?.outline ?? '#ffe8c2';
  const winnerAccent = winner?.color ?? '#ffb13d';
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  return (
    <main
      className="fruit-memory fixed inset-0 z-50 select-none overflow-hidden bg-sky-600 text-ash-100"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-label="Buah di Awan board"
      />

      <div
        className="absolute left-1/2 z-30 flex -translate-x-1/2 items-center"
        style={{ top: layout.safe.top + 8 }}
      >
        <button
          type="button"
          onClick={handlePause}
          disabled={ui.phase === 'FINISHED'}
          aria-label="Jeda permainan"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.12] bg-lava-950/55 text-ash-200 backdrop-blur-md transition-colors hover:border-white/30 hover:text-ash-100 disabled:pointer-events-none disabled:opacity-25 sm:h-11 sm:w-11"
        >
          <Pause size={18} />
        </button>
      </div>

      {alivePlayers.map((player) => (
        <div
          key={`${player.id}-${runKey}`}
          className="pointer-events-auto absolute z-20"
          style={controlPosition(player.id, layout, ui.players.length)}
        >
          <VirtualJoystick
            onChange={padHandlers[player.id]}
            color={player.color}
            accent={joystickAccent(player)}
            outline={player.outline}
            size={layout.stickSize}
            disabled={paused}
            ariaLabel={`Kontrol gerak ${player.name}`}
            slot={player.id}
          />
        </div>
      ))}

      {ui.phase === 'ROUND_INTRO' && ui.rematch ? <RematchBanner names={ui.rematch} /> : null}

      <StartCountdown phase={ui.phase} countdown={ui.countdown} goFlash={ui.goFlash} hidden={layout.portrait} />

      {paused ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/65 px-4 py-6 backdrop-blur-sm">
          <div className="w-full max-w-xs border border-white/[0.12] bg-[linear-gradient(160deg,rgba(44,25,21,0.98),rgba(15,8,7,0.99))] px-5 py-6 shadow-[0_28px_80px_rgba(0,0,0,0.7)]">
            <h2 className="text-center font-display text-3xl font-extrabold uppercase tracking-[-0.03em] text-ash-100">
              Jeda
            </h2>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleResume}
                autoFocus
                className="flex w-full items-center justify-center gap-2 bg-ember-500 px-4 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-lava-950 transition-colors hover:bg-ember-400"
              >
                <Play size={14} fill="currentColor" />
                Lanjut
              </button>
              <button
                type="button"
                onClick={handleOpenMenu}
                className="flex w-full items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]"
              >
                <MenuIcon size={14} />
                Menu
              </button>
              <button
                type="button"
                onClick={restart}
                className="flex w-full items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]"
              >
                <RotateCcw size={14} />
                Main lagi
              </button>
            </div>

            <div className="mt-5 border-t border-white/[0.08] pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ash-300/70">
                  <VolumeIcon size={14} className="text-ember-400" />
                  Volume
                </span>
                <span className="font-display text-sm font-bold tabular-nums text-ash-100">
                  {formatPercent(volume)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(volume * 100)}
                onChange={(event) => handleVolumeChange(Number(event.currentTarget.value) / 100)}
                aria-label="Volume"
                className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/[0.12] accent-ember-500"
              />
            </div>
          </div>
        </div>
      ) : null}

      {ui.phase === 'FINISHED' && winner ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/70 px-4 py-10 backdrop-blur-sm">
          <div className="w-full max-w-md">
            <div className="animate-banner-in -rotate-3 border-y-[3px] bg-[linear-gradient(140deg,rgba(56,31,25,0.99),rgba(15,8,8,0.99))] px-5 py-7 text-center shadow-[0_30px_80px_rgba(0,0,0,0.7)] sm:px-8 sm:py-9"
              style={{
                borderColor: winnerColor,
                boxShadow: `inset 0 0 0 1px ${winnerColor}35, 0 30px 80px rgba(0,0,0,0.65), 0 0 60px ${winnerColor}22`,
              }}
            >
              <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border-2"
                style={{
                  borderColor: `${winnerOutline}66`,
                  background: `radial-gradient(circle at 35% 25%, ${winnerAccent}44, rgba(10,5,5,0.6))`,
                }}
              >
                <Trophy size={23} style={{ color: winnerOutline }} />
              </div>
              <h2 className="mt-3 font-display text-[clamp(2.2rem,9vw,3.6rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em] text-ash-100 [text-shadow:0_5px_0_rgba(0,0,0,0.28)]">
                <span style={{ color: winnerColor }}>{winner.name}</span>
                <br />
                Winner!
              </h2>
            </div>

            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={restart}
                autoFocus
                className="flex w-full items-center justify-center gap-2 bg-ember-500 px-5 py-3.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-lava-950 transition-colors hover:bg-ember-400"
              >
                <RotateCcw size={15} />
                Main lagi
              </button>
              <button
                type="button"
                onClick={handleOpenMenu}
                className="flex w-full items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-5 py-3.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]"
              >
                <MenuIcon size={15} />
                Menu
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {layout.portrait && (
        <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-lava-950 p-6 text-center text-ash-100">
          <div className="rounded-3xl border-2 border-white/[0.12] bg-white/[0.04] p-4">
            <Smartphone size={54} className="rotate-90 text-ember-400" />
          </div>
          <h2 className="flex items-center gap-2 font-display text-3xl">
            <Waves size={22} className="text-ember-400" />
            Turn it sideways
          </h2>
          <p className="max-w-sm text-sm font-semibold leading-snug text-ash-300">
            Buah di Awan is built for landscape. Rotate your phone or
            tablet so the board and all four analog sticks fit on one screen.
          </p>
          <button
            type="button"
            onClick={handleOpenMenu}
            className="mt-2 flex items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-ash-200"
          >
            <MenuIcon size={14} />
            Menu
          </button>
        </div>
      )}
    <KeyHints playerCount={playerCount} inset={layout.safe} />
    </main>
  );
}




