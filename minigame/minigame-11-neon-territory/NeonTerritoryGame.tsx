import {
  Clock,
  Menu as MenuIcon,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Snowflake,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { stickCornerOffset, stickSizeFor } from '../../src/utils/joystickLayout';
import { NeonTerritoryAudio } from './audio';
import { createDefaultMoves, NeonTerritoryEngine } from './engine';
import { NeonTerritoryRenderer } from './render';
import type {
  GameEvent,
  NeonTerritoryUiState,
  PlayerHudInfo,
  PlayerId,
  PlayerMoveMap,
  Vec2,
} from './types';
import { VirtualJoystick } from './VirtualJoystick';
import { useBotDriver } from '../../src/bot/useBot';

const VOLUME_STORAGE_KEY = 'star-collection:volume:neon-territory';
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
  stickSize: number;
  /** Jarak analog dari pojok (px), ke samping dan ke atas/bawah. */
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

const computeLayout = (): ViewportLayout => {
  const { width, height } = getStageSize();
  const safe = toStageInsets(readSafeArea());
  const portrait = height >= width;
  // Ukuran lama: hanya dipakai untuk menghitung papan agar ukuran papan tetap seperti semula.
  const baseStick = Math.round(clamp(Math.min(width, height) * 0.2, 68, 124));
  const stickSize = stickSizeFor(width, height);
  const corner = stickCornerOffset(width, height, stickSize);
  const stickGap = 14;
  const boardInsets = portrait
    ? {
        top: safe.top + baseStick + stickGap + 30,
        right: safe.right + 8,
        bottom: safe.bottom + baseStick + stickGap + 30,
        left: safe.left + 8,
      }
    : {
        top: safe.top + 18,
        right: safe.right + baseStick + stickGap,
        bottom: safe.bottom + 18,
        left: safe.left + baseStick + stickGap,
      };
  return { stickSize, cornerX: corner.x, cornerY: corner.y, safe, boardInsets };
};

const getPlayerCorner = (playerId: PlayerId, playerCount: number): CornerSlot => {
  // 2 pemain: diagonal berseberangan (P1 kiri atas, P2 kanan bawah)
  if (playerCount === 2 && playerId === 'player-2') {
    return 'bottom-right';
  }
  if (playerId === 'player-1') return 'top-left';
  if (playerId === 'player-2') return 'top-right';
  if (playerId === 'player-3') return 'bottom-left';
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

const formatSeconds = (seconds: number): string => String(Math.max(0, Math.ceil(seconds)));
const formatAreaPercent = (pct: number): string => `${pct.toFixed(1)}%`;
const formatVolumePercent = (volume: number): string => `${Math.round(volume * 100)}%`;

function PlayerScoreChip({ player }: { player: PlayerHudInfo }) {
  if (player.eliminated) {
    return (
      <div
        className="flex h-7 min-w-[5rem] -skew-x-6 items-center justify-center gap-1 border-2 border-slate-600/70 bg-slate-950/90 px-2 text-slate-400 opacity-75 sm:h-8"
        style={{ borderColor: `${player.color}66` }}
      >
        <Skull size={11} className="shrink-0 skew-x-6 text-slate-400" aria-hidden />
        <span className="skew-x-6 font-display text-[10px] font-extrabold uppercase tracking-wider sm:text-[11px]">
          ELIMINASI
        </span>
      </div>
    );
  }

  return (
    <div
      className={`flex h-7 min-w-[4.4rem] -skew-x-6 items-center justify-center gap-1 border-2 bg-[#0d1026]/92 px-2 shadow-md transition-transform duration-150 sm:h-8 sm:min-w-[4.9rem] ${
        player.captureFlash > 0 ? 'scale-110' : 'scale-100'
      } ${player.respawning ? 'opacity-45' : 'opacity-100'}`}
      style={{
        borderColor: player.color,
        boxShadow:
          player.captureFlash > 0
            ? `0 0 16px ${player.color}AA`
            : `inset 0 0 10px ${player.color}28`,
      }}
    >
      {player.frozen ? (
        <Snowflake size={12} className="shrink-0 skew-x-6 text-sky-300" aria-hidden />
      ) : player.boosted ? (
        <Zap size={12} className="shrink-0 skew-x-6 text-amber-300" aria-hidden />
      ) : null}
      <span className="skew-x-6 font-display text-xs font-extrabold tabular-nums tracking-tight text-white sm:text-sm">
        {formatAreaPercent(player.percentage)}
      </span>
    </div>
  );
}

function TimerChip({ seconds, urgent }: { seconds: number; urgent: boolean }) {
  return (
    <div
      className={`flex h-7 -skew-x-6 items-center gap-1 border border-white/15 px-2.5 font-display text-sm font-extrabold tabular-nums shadow-md sm:h-8 sm:px-3 sm:text-base ${
        urgent
          ? 'border-pink-400/80 bg-rose-950/90 text-amber-300'
          : 'bg-[#0b0e22]/95 text-white'
      }`}
    >
      <Clock
        size={13}
        className={`skew-x-6 ${urgent ? 'text-amber-300' : 'text-slate-200'}`}
        aria-hidden
      />
      <span className="skew-x-6">{formatSeconds(seconds)}</span>
    </div>
  );
}

export default function NeonTerritoryGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new NeonTerritoryEngine(playerCount));
  const [renderer] = useState(() => new NeonTerritoryRenderer());

  const [ui, setUi] = useState<NeonTerritoryUiState>(() => engine.getUiState());
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [layout, setLayout] = useState<ViewportLayout>(computeLayout);
  const [runKey, setRunKey] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<NeonTerritoryAudio | null>(null);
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
    const audio = new NeonTerritoryAudio(volumeRef.current);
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
      // Storage may be unavailable in private mode; session volume still works.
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
    const updateLayout = () => setLayout(computeLayout());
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
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Desktop keyboard fallback (WASD for P1, Arrow keys for P2)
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
        case 'capture':
          audio.playCapture(event.cellsGained);
          break;
        case 'death':
          audio.playDeath();
          break;
        case 'perm-eliminate':
          audio.playPermanentEliminate();
          break;
        case 'powerup-freeze':
          audio.playFreeze();
          break;
        case 'powerup-boost':
          audio.playBoost();
          break;
        case 'respawn':
          audio.playRespawn();
          break;
        case 'tick':
          audio.playTick(event.secondsLeft);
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
      const hasImportantEvent = events.some(
        (e) =>
          e.type === 'capture' ||
          e.type === 'death' ||
          e.type === 'perm-eliminate' ||
          e.type === 'respawn' ||
          e.type === 'powerup-freeze' ||
          e.type === 'powerup-boost',
      );
      const isLive = phase === 'PLAYING' || phase === 'COUNTDOWN';
      if (phase !== lastUiPhase || hasImportantEvent || (isLive && now - lastUiUpdate >= 100)) {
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
  const urgentTime = isPlaying && ui.timeLeft <= 10;
  const winner = ui.winnerId
    ? ui.players.find((player) => player.id === ui.winnerId) ?? null
    : null;
  const winnerColor = winner?.color ?? '#FF2E88';
  const winnerOutline = winner?.outline ?? '#FCE7F3';
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  const topLeftPlayer = ui.players.find(
    (p) => getPlayerCorner(p.id, ui.players.length) === 'top-left',
  );
  const topRightPlayer = ui.players.find(
    (p) => getPlayerCorner(p.id, ui.players.length) === 'top-right',
  );
  const bottomLeftPlayer = ui.players.find(
    (p) => getPlayerCorner(p.id, ui.players.length) === 'bottom-left',
  );
  const bottomRightPlayer = ui.players.find(
    (p) => getPlayerCorner(p.id, ui.players.length) === 'bottom-right',
  );

  // Hide joysticks for players who have been permanently eliminated (0% territory)
  const activeJoystickPlayers = ui.players.filter((player) => !player.eliminated);

  return (
    <main
      className="neon-territory fixed inset-0 z-50 select-none overflow-hidden bg-[#120A32] text-slate-50"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        aria-label="Arena permainan Perang Neon"
      />

      {/* TOP TABLETOP HUD: Pause button + 180-degree rotated percentages & timer */}
      <div
        className="absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-2"
        style={{ top: layout.safe.top + 6 }}
      >
        <button
          type="button"
          onClick={handlePause}
          disabled={!canInterrupt}
          aria-label="Jeda permainan"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-pink-400/35 bg-slate-950/75 text-pink-100 shadow-lg backdrop-blur-md transition-colors hover:border-pink-300 hover:text-white disabled:pointer-events-none disabled:opacity-30 sm:h-10 sm:w-10"
        >
          <Pause size={17} />
        </button>

        <div className="pointer-events-none flex rotate-180 items-center gap-1.5">
          {topRightPlayer ? <PlayerScoreChip player={topRightPlayer} /> : null}
          <TimerChip seconds={ui.timeLeft} urgent={urgentTime} />
          {topLeftPlayer ? <PlayerScoreChip player={topLeftPlayer} /> : null}
        </div>
      </div>

      {/* BOTTOM TABLETOP HUD: Upright percentages & timer */}
      <div
        className="pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5"
        style={{ bottom: layout.safe.bottom + 6 }}
      >
        {bottomLeftPlayer ? <PlayerScoreChip player={bottomLeftPlayer} /> : null}
        <TimerChip seconds={ui.timeLeft} urgent={urgentTime} />
        {bottomRightPlayer ? <PlayerScoreChip player={bottomRightPlayer} /> : null}
      </div>

      {/* Corner Multi-Touch Virtual Joysticks (hidden automatically on permanent elimination) */}
      {activeJoystickPlayers.map((player) => {
        const corner = getPlayerCorner(player.id, ui.players.length);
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
              disabled={!isPlaying || player.respawning}
              ariaLabel={`Kontrol gerak ${player.name}`}
            />
          </div>
        );
      })}

      {/* 3.. 2.. 1.. Countdown Overlay */}
      {ui.phase === 'COUNTDOWN' ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(14,6,42,0.45),transparent_62%)]">
          <span
            key={countdownNumber}
            className="animate-countdown-pop font-display text-[clamp(5.5rem,24vw,11rem)] font-extrabold leading-none tracking-[-0.06em] text-white [text-shadow:0_8px_0_rgba(12,4,36,0.65),0_0_70px_rgba(255,46,136,0.65)]"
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
            className="animate-countdown-pop font-display text-[clamp(4.5rem,20vw,9rem)] font-extrabold uppercase leading-none tracking-[-0.04em] text-lime-300 [text-shadow:0_6px_0_rgba(12,32,8,0.65),0_0_70px_rgba(163,230,53,0.6)]"
          >
            GO!
          </span>
        </div>
      ) : null}

      {/* Pause Modal */}
      {ui.phase === 'PAUSED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/75 px-4 py-6 backdrop-blur-sm">
          <div className="w-full max-w-xs rounded-2xl border border-pink-400/25 bg-[linear-gradient(160deg,rgba(32,16,74,0.98),rgba(10,5,28,0.99))] px-5 py-6 shadow-[0_28px_80px_rgba(0,0,0,0.75)]">
            <h2 className="text-center font-display text-3xl font-extrabold uppercase tracking-[-0.03em] text-white">
              Jeda
            </h2>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleResume}
                autoFocus
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-4 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-white transition-colors hover:bg-pink-400"
              >
                <Play size={14} fill="currentColor" />
                Lanjut
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-pink-100 transition-colors hover:border-white/30 hover:bg-white/[0.1]"
              >
                <RotateCcw size={14} />
                Main lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-pink-100 transition-colors hover:border-white/30 hover:bg-white/[0.1]"
              >
                <MenuIcon size={14} />
                Menu
              </button>
            </div>

            <div className="mt-5 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-pink-200/75">
                  <VolumeIcon size={14} className="text-pink-400" />
                  Volume
                </span>
                <span className="font-display text-sm font-bold tabular-nums text-white">
                  {formatVolumePercent(volume)}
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
                className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-pink-500"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Finished / Winner Banner */}
      {ui.phase === 'FINISHED' && winner ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/75 px-4 py-8 backdrop-blur-sm">
          <div className="w-full max-w-md">
            <div
              className="animate-banner-in -rotate-2 rounded-2xl border-y-[3px] bg-[linear-gradient(145deg,rgba(36,18,82,0.98),rgba(10,5,28,0.99))] px-5 py-6 text-center shadow-[0_30px_80px_rgba(0,0,0,0.75)] sm:px-8 sm:py-8"
              style={{
                borderColor: winnerColor,
                boxShadow: `inset 0 0 0 1px ${winnerColor}40, 0 30px 80px rgba(0,0,0,0.7), 0 0 60px ${winnerColor}30`,
              }}
            >
              <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border-2"
                style={{
                  borderColor: `${winnerOutline}80`,
                  background: `radial-gradient(circle at 35% 25%, ${winnerColor}55, rgba(10,5,28,0.8))`,
                }}
              >
                <Trophy size={22} style={{ color: winnerOutline }} />
              </div>

              <h2 className="mt-3 font-display text-[clamp(2rem,8.5vw,3.4rem)] font-extrabold uppercase leading-[0.94] tracking-[-0.04em] text-white [text-shadow:0_5px_0_rgba(0,0,0,0.35)]">
                <span style={{ color: winnerColor }}>{winner.name}</span>
                <br />
                Winner!
              </h2>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {ui.standings.map((row) => (
                  <div
                    key={row.id}
                    className={`flex items-center gap-1.5 rounded-lg border bg-white/[0.06] px-2.5 py-1 text-xs font-semibold ${
                      row.eliminated ? 'opacity-65' : ''
                    }`}
                    style={{
                      borderColor: row.isWinner ? row.color : 'rgba(255,255,255,0.14)',
                    }}
                  >
                    <span className="text-[10px] font-bold text-slate-400">
                      #{row.rank}
                    </span>
                    <span
                      className="inline-block size-2.5 rounded-full"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="text-pink-100">{row.shortName}</span>
                    <span className="font-display font-extrabold tabular-nums text-white">
                      {row.eliminated ? 'ELIMINASI' : formatAreaPercent(row.percentage)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleRestart}
                autoFocus
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-pink-500 px-5 py-3.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-white transition-colors hover:bg-pink-400"
              >
                <RotateCcw size={15} />
                Main lagi
              </button>
              <button
                type="button"
                onClick={handleMenu}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-5 py-3.5 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-pink-100 transition-colors hover:border-white/30 hover:bg-white/[0.1]"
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

