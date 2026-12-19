import {
  Menu as MenuIcon,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { RematchBanner } from '../RematchBanner';
import { VirtualJoystick } from './VirtualJoystick';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { stickCornerOffset, stickSizeFor } from '../../src/utils/joystickLayout';
import type { GameInput, PlayerHudInfo, PlayerId, PlayerMoveMap, SnowballUiState, Vec2 } from './types';
import { SnowballAudio } from './audio';
import { SnowballArenaEngine } from './engine';
import { SnowballArenaRenderer } from './render';
import { useBotDriver } from '../../src/bot/useBot';

const VOLUME_STORAGE_KEY = 'snowball-arena:volume';
const PLAYER_IDS: readonly PlayerId[] = ['player-1', 'player-2', 'player-3', 'player-4'];
const ZERO_VECTOR: Vec2 = { x: 0, y: 0 };

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const createZeroMoves = (): PlayerMoveMap => ({
  'player-1': { ...ZERO_VECTOR },
  'player-2': { ...ZERO_VECTOR },
  'player-3': { ...ZERO_VECTOR },
  'player-4': { ...ZERO_VECTOR },
});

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
}

const ZERO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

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
  const baseStick = Math.round(clamp(Math.min(width, height) * 0.2, 68, 132));
  const stickSize = stickSizeFor(width, height);
  const corner = stickCornerOffset(width, height, stickSize);
  const stickGap = 20;
  const boardInsets = portrait
    ? {
        top: safe.top + baseStick + stickGap,
        right: safe.right,
        bottom: safe.bottom + baseStick + stickGap,
        left: safe.left,
      }
    : {
        top: safe.top + 54,
        right: safe.right + baseStick + stickGap,
        bottom: safe.bottom + 10,
        left: safe.left + baseStick + stickGap,
      };
  return { stickSize, cornerX: corner.x, cornerY: corner.y, safe, boardInsets };
};

const controlPosition = (
  playerId: PlayerId,
  layout: ViewportLayout,
  playerCount: number,
): CSSProperties => {
  // 2-player mode: P2 moves to bottom-right, matching its arena side.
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
  return { right: layout.safe.right + layout.cornerX, bottom: layout.safe.bottom + layout.cornerY };
};

const joystickAccent = (player: PlayerHudInfo): string => player.color;
const formatPercent = (volume: number): string => `${Math.round(volume * 100)}%`;

export default function SnowballArenaGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const engineRef = useRef<SnowballArenaEngine | null>(null);
  if (engineRef.current === null) {
    const engine = new SnowballArenaEngine(playerCount);
    engine.startRound();
    engineRef.current = engine;
  }
  const engine = engineRef.current;

  const rendererRef = useRef<SnowballArenaRenderer | null>(null);
  if (rendererRef.current === null) {
    rendererRef.current = new SnowballArenaRenderer();
  }
  const renderer = rendererRef.current;

  const [ui, setUi] = useState<SnowballUiState>(() => engine.getUiState());
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [layout, setLayout] = useState<ViewportLayout>(computeLayout);

  const audioRef = useRef<SnowballAudio | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const movesRef = useRef<PlayerMoveMap>(createZeroMoves());
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const audioUnlockedRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  useEffect(() => {
    const audio = new SnowballAudio(volumeRef.current);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setVolume(volume);
    audioRef.current?.setMusicEnabled(volume > 0);
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, volume.toFixed(3));
    } catch {
      // Storage can be unavailable; the current session still works.
    }
  }, [volume]);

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

  const resetMoves = useCallback(() => {
    for (const id of PLAYER_IDS) {
      movesRef.current[id] = { ...ZERO_VECTOR };
    }
  }, []);

  const unlockAudio = useCallback(() => {
    if (audioUnlockedRef.current) {
      // Still ensure music starts if enabled.
      if (volumeRef.current > 0) audioRef.current?.startMusic();
      return;
    }
    audioUnlockedRef.current = true;
    void audioRef.current?.unlock().then(() => {
      if (volumeRef.current > 0) audioRef.current?.startMusic();
    });
  }, []);

  const handleJoystick = useCallback(
    (playerId: PlayerId, vector: Vec2) => {
      movesRef.current[playerId] = vector;
      if (vector.x !== 0 || vector.y !== 0) {
        unlockAudio();
      }
    },
    [unlockAudio],
  );

  const beginRound = useCallback(() => {
    engine.startRound();
    resetMoves();
    setUi(engine.getUiState());
  }, [engine, resetMoves]);

  const handlePause = useCallback(() => {
    const phase = engine.state.phase;
    if (phase !== 'PLAYING' && phase !== 'COUNTDOWN') return;
    engine.pause();
    resetMoves();
    setUi(engine.getUiState());
  }, [engine, resetMoves]);

  const handleResume = useCallback(() => {
    engine.resume();
    setUi(engine.getUiState());
  }, [engine]);

  // Menu = back to minigame list.
  const handleMenu = useCallback(() => {
    resetMoves();
    navigate('/games');
  }, [navigate, resetMoves]);

  // The game takes over the full screen, so the page behind must not scroll.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const handleVolumeChange = useCallback((nextVolume: number) => {
    const clamped = clamp(nextVolume, 0, 1);
    setVolume(clamped);
    const audio = audioRef.current;
    if (!audio) return;
    audio.setVolume(clamped);
    audio.setMusicEnabled(clamped > 0);
    if (clamped > 0) {
      void audio.unlock().then(() => audio.startMusic());
    }
  }, []);

  useEffect(() => {
    const clearMoves = () => {
      resetMoves();
    };
    window.addEventListener('blur', clearMoves);
    return () => window.removeEventListener('blur', clearMoves);
  }, [resetMoves]);

  useEffect(() => {
    const handleVisibility = () => {
      resetMoves();
      const phase = engine.state.phase;
      if (document.hidden && (phase === 'PLAYING' || phase === 'COUNTDOWN')) {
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

    const playEvent = (event: ReturnType<typeof engine.update>[number]) => {
      const audio = audioRef.current;
      if (!audio) return;
      switch (event.type) {
        case 'countdown':
          audio.playCountdown(event.value);
          break;
        case 'go':
          audio.playGo();
          break;
        case 'roll-start':
          audio.playRollTick(0.3);
          break;
        case 'throw':
          audio.playThrow();
          break;
        case 'snowball-break':
          audio.playSnowballBreak();
          break;
        case 'stun':
          audio.playStun();
          break;
        case 'knockback':
          audio.playKnockback(event.sizeRatio);
          break;
        case 'fall':
          audio.playFall();
          break;
        case 'victory':
          audio.playVictory();
          break;
        default:
          break;
      }
    };

    const frame = (now: number) => {
      const delta = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      const input: GameInput = { moves: movesRef.current };
      botRef.current?.(engine.state, movesRef.current, delta);
      const events = engine.update(delta, input);
      for (const event of events) {
        playEvent(event);
      }

      // Continuous rolling sound when any active player is moving with a ball.
      const movingWithBall = engine.state.players.some(
        (p) => p.alive && p.stunTimer <= 0 && p.snowballSize > 0.05 && (Math.abs(p.vx) > 0.1 || Math.abs(p.vy) > 0.1),
      );
      if (movingWithBall && engine.state.phase === 'PLAYING') {
        const maxSize = Math.max(0, ...engine.state.players.map((p) => (p.alive ? p.snowballSize : 0)));
        audioRef.current?.playRollTick(maxSize);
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
        dpr: viewport.dpr,
      });

      const phase = engine.state.phase;
      const isLive = phase === 'PLAYING' || phase === 'COUNTDOWN';
      if (phase !== lastUiPhase || (isLive && now - lastUiUpdate >= 90)) {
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
  const alivePlayers = ui.players.filter((player) => player.alive);
  const winner = ui.winnerId ? ui.players.find((player) => player.id === ui.winnerId) ?? null : null;
  const winnerColor = winner?.color ?? '#FFB13D';
  const winnerOutline = winner?.outline ?? '#FFE8C2';
  const winnerAccent = winner ? joystickAccent(winner) : '#FFB13D';
  const countdownNumber = Math.max(1, Math.ceil(ui.countdown));
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  return (
    <main
      className="snowball-arena fixed inset-0 z-50 h-full w-full select-none overflow-hidden bg-[#0B3D66] font-sans text-ash-100"
      onPointerDownCapture={unlockAudio}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        aria-label="Arena Snowball Showdown"
      />

      <div
        className="absolute left-1/2 z-30 flex -translate-x-1/2 items-center"
        style={{ top: layout.safe.top + 8 }}
      >
        <button
          type="button"
          onClick={handlePause}
          disabled={!canInterrupt}
          aria-label="Jeda permainan"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.12] bg-lava-950/55 text-ash-200 backdrop-blur-md transition-colors hover:border-white/30 hover:text-ash-100 disabled:pointer-events-none disabled:opacity-25 sm:h-11 sm:w-11"
        >
          <Pause size={18} />
        </button>
      </div>

      {alivePlayers.map((player) => (
        <div
          key={player.id}
          className="absolute z-20"
          style={controlPosition(player.id, layout, playerCount)}
        >
          <VirtualJoystick
            onChange={(vector) => handleJoystick(player.id, vector)}
            color={player.color}
            accent={joystickAccent(player)}
            outline={player.outline}
            size={layout.stickSize}
            disabled={!isPlaying}
            ariaLabel={`Kontrol gerak ${player.name}`}
          />
        </div>
      ))}

      {ui.phase === 'COUNTDOWN' && ui.rematch ? <RematchBanner names={ui.rematch} /> : null}

      {ui.phase === 'COUNTDOWN' ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.20),transparent_62%)]">
          <span
            key={countdownNumber}
            className="animate-countdown-pop font-display text-[clamp(5.5rem,24vw,11rem)] font-extrabold leading-none tracking-[-0.06em] text-ash-100 [text-shadow:0_8px_0_rgba(0,0,0,0.35),0_0_70px_rgba(120,210,255,0.35)]"
          >
            {countdownNumber}
          </span>
        </div>
      ) : null}

      {ui.phase === 'PLAYING' && ui.goFlash > 0 ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <span
            key="go"
            className="animate-countdown-pop font-display text-[clamp(4.5rem,20vw,9rem)] font-extrabold uppercase leading-none tracking-[-0.04em] text-sky-200 [text-shadow:0_6px_0_rgba(0,0,0,0.35),0_0_70px_rgba(125,211,252,0.45)]"
          >
            GO!
          </span>
        </div>
      ) : null}

      {ui.phase === 'PAUSED' ? (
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
                onClick={handleMenu}
                className="flex w-full items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]"
              >
                <MenuIcon size={14} />
                Menu
              </button>
              <button
                type="button"
                onClick={beginRound}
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

      {ui.phase === 'GAME_OVER' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/70 px-4 py-10 backdrop-blur-sm">
          <div className="w-full max-w-md">
            <div
              className="animate-banner-in -rotate-3 border-y-[3px] bg-[linear-gradient(140deg,rgba(56,31,25,0.99),rgba(15,8,8,0.99))] px-5 py-7 text-center shadow-[0_30px_80px_rgba(0,0,0,0.7)] sm:px-8 sm:py-9"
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
                <span style={{ color: winnerColor }}>{winner?.name ?? 'Player'}</span>
                <br />
                Winner!
              </h2>
            </div>

            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={beginRound}
                autoFocus
                className="flex w-full items-center justify-center gap-2 bg-ember-500 px-5 py-3.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-lava-950 transition-colors hover:bg-ember-400"
              >
                <RotateCcw size={15} />
                Main lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex w-full items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-5 py-3.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]"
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


