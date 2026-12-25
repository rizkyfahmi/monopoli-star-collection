import { Pause, RotateCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { stickCornerOffset, stickSizeFor } from '../../src/utils/joystickLayout';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { seatFor } from '../../src/utils/playerSetup';
import { RematchBanner } from '../RematchBanner';
import { PiratePauseMenu } from '../PiratePauseMenu';
import { WinPopup, resolvePlayerColorLabel } from '../WinPopup';
import { drawCinematic } from '../cinematic';
import { createQualityGovernor } from '../renderQuality';
import { StartCountdown } from '../StartCountdown';
import { gateMoves, controlsActive } from '../startSequence';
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
import { KeyHints } from '../KeyHints';
import { usePlayerInput } from '../input';
import type { PlayerInputController } from '../input';

const VOLUME_STORAGE_KEY = 'star-collection:volume:gangsing-arena';


/**
 * Desktop Keyboard Controls:
 * - P1 Merah  : WASD
 * - P2 Biru   : Arrow Keys
 * - P3 Kuning : TFGH
 * - P4 Hijau  : IJKL
 */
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
  const stickSize = stickSizeFor(width, height);
  const corner = stickCornerOffset(width, height, stickSize);

  const sideReserve =
    width >= height * 1.38
      ? Math.max(24, Math.round(stickSize * 0.86))
      : Math.max(10, Math.round(stickSize * 0.24));

  return {
    width,
    height,
    stickSize,
    cornerX: corner.x,
    cornerY: corner.y,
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
const getPlayerCorner = (id: PlayerId, playerCount: number): CornerSlot => {
  const seat = seatFor(id, playerCount);
  if (seat) return seat;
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
      return { left: layout.safe.left + layout.cornerX, top: layout.safe.top + layout.cornerY };
    case 'top-right':
      return { right: layout.safe.right + layout.cornerX, top: layout.safe.top + layout.cornerY };
    case 'bottom-left':
      return { left: layout.safe.left + layout.cornerX, bottom: layout.safe.bottom + layout.cornerY };
    case 'bottom-right':
      return { right: layout.safe.right + layout.cornerX, bottom: layout.safe.bottom + layout.cornerY };
  }
};

const heartPanelPosition = (slot: CornerSlot, layout: ViewportLayout): CSSProperties => {
  const sideOffset = layout.cornerX + layout.stickSize + 8;
  switch (slot) {
    case 'top-left':
      return { left: layout.safe.left + sideOffset, top: layout.safe.top + layout.cornerY + 2 };
    case 'top-right':
      return { right: layout.safe.right + sideOffset, top: layout.safe.top + layout.cornerY + 2 };
    case 'bottom-left':
      return { left: layout.safe.left + sideOffset, bottom: layout.safe.bottom + layout.cornerY + 2 };
    case 'bottom-right':
      return { right: layout.safe.right + sideOffset, bottom: layout.safe.bottom + layout.cornerY + 2 };
  }
};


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
  const movesRef = useRef<PlayerMoveMap>(createDefaultMoves());
  const inputRef = useRef<PlayerInputController | null>(null);
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const reducedMotionRef = useRef(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const resetMoves = useCallback(() => {
    inputRef.current?.reset();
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
      inputRef.current?.setAnalog(id, vector);
    };
    return {
      'player-1': makeHandler('player-1'),
      'player-2': makeHandler('player-2'),
      'player-3': makeHandler('player-3'),
      'player-4': makeHandler('player-4'),
    };
  }, [unlockAudio]);

  // Keyboard (WASD/Panah/TFGH/IJKL) berdampingan dengan analog sentuh (last-input-wins per pemain).
  const input = usePlayerInput({
    enabled: controlsActive(ui.phase),
    playerCount,
    onMove: (slot, vector) => {
      movesRef.current[slot as PlayerId] = vector;
    },
    onActivity: unlockAudio,
  });
  inputRef.current = input;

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

  // Escape untuk jeda/lanjut (keyboard gerak ditangani lapisan input bersama).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return;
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
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engine, resetMoves]);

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
        case 'water-splash':
          audio.playSpikeWarning();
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

    const frame = (now: number) => {
      if (quality.tick(now)) resizeCanvas();
      const delta = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      const driven = movesRef.current;
      botRef.current?.(engine.state, driven, delta);
      const events = engine.update(delta, { moves: gateMoves(engine.state.phase, 'locked', driven) });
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
      if (quality.level === 0) drawCinematic(context, canvas);

      const phase = engine.state.phase;
      const hasImportantEvent = events.some(
        (e) =>
          e.type === 'water-splash' ||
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

  const canInterrupt = ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN';
  const winner = ui.winnerId
    ? ui.players.find((p) => p.id === ui.winnerId) ?? null
    : null;
  const winnerLabel = resolvePlayerColorLabel(winner?.color, winner?.name);

  return (
    <main
      ref={mainRef}
      className="gangsing-arena fixed inset-0 z-50 select-none overflow-hidden bg-[#0c4a6e] text-slate-50"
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
        <div className="hidden items-center gap-1 pt-1.5 pr-2 md:flex" aria-hidden="true">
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
          className="group relative flex h-[clamp(30px,7.2cqmin,44px)] w-[clamp(48px,11cqmin,80px)] items-center justify-center transition disabled:pointer-events-none disabled:opacity-30"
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
            className="relative z-10 size-[clamp(13px,3.2cqmin,16px)] text-sky-300 drop-shadow-[0_0_8px_rgba(56,189,248,0.9)] transition group-hover:text-white"
            strokeWidth={2.8}
          />
        </button>

        {/* Right cyan telemetry chevrons */}
        <div className="hidden items-center gap-1 pt-1.5 pl-2 md:flex" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="h-2.5 w-1.5 skew-x-[28deg] rounded-[1px] bg-sky-400/85 shadow-[0_0_6px_rgba(56,189,248,0.7)]"
            />
          ))}
        </div>
      </div>

      {/* 4 Panel Kekuatan Putaran 100% di 4 Sudut */}
      {ui.players.map((player: PlayerHudInfo) => {
        const corner = getPlayerCorner(player.id, ui.players.length);
        const pct = Math.round(clamp((player.spinPower / player.maxSpinPower) * 100, 0, 100));
        const dimmed = !player.alive || ui.phase === 'FINISHED';

        return (
          <div
            key={player.id}
            className={[
              'pointer-events-none absolute z-20 flex items-center gap-[clamp(4px,1.2cqmin,8px)] rounded-full border-2 bg-slate-950/80 px-[clamp(7px,1.8cqmin,14px)] py-[clamp(3px,0.9cqmin,6px)] shadow-lg backdrop-blur-sm transition-opacity',
              dimmed && pct <= 0 ? 'opacity-35' : 'opacity-100',
            ].join(' ')}
            style={{
              ...heartPanelPosition(corner, layout),
              borderColor: player.inWater ? '#38BDF8' : player.color,
              boxShadow: player.inWater
                ? '0 0 14px rgba(56, 189, 248, 0.75)'
                : `0 4px 12px rgba(0, 0, 0, 0.35), 0 0 8px ${player.color}55`,
            }}
            aria-label={`${player.name}: kekuatan putaran ${pct}%`}
          >
            <RotateCw
              strokeWidth={2.6}
              className={`size-[clamp(11px,2.8cqmin,15px)] ${player.alive ? 'animate-spin' : ''}`}
              style={{
                color: player.inWater ? '#7DD3FC' : player.lightColor,
                animationDuration: `${Math.max(0.45, 2.2 - (pct / 100) * 1.6)}s`,
              }}
            />
            <div className="h-[clamp(6px,1.7cqmin,10px)] w-[clamp(46px,11cqw,96px)] overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full transition-[width] duration-75"
                style={{
                  width: `${pct}%`,
                  background: player.inWater
                    ? 'linear-gradient(90deg, #38BDF8, #BAE6FD)'
                    : `linear-gradient(90deg, ${player.deepColor}, ${player.color}, ${player.lightColor})`,
                }}
              />
            </div>
            <span
              className="min-w-[2.9ch] text-right text-[clamp(10px,2.4cqmin,14px)] font-black tabular-nums"
              style={{ color: player.inWater ? '#BAE6FD' : '#FFFFFF' }}
            >
              {pct}%
            </span>
          </div>
        );
      })}

      {/* Corner Neon Concentric Sci-Fi Joysticks for Active Players */}
      {ui.players.map((player: PlayerHudInfo) => {
        const corner = getPlayerCorner(player.id, ui.players.length);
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
              disabled={!controlsActive(ui.phase) || !player.alive}
              ariaLabel={`Kontrol gangsing ${player.name}`}
              slot={player.id}
            />
          </div>
        );
      })}

      {/* Shared RematchBanner on simultaneous double-KO */}
      {ui.phase === 'COUNTDOWN' && ui.rematch ? (
        <RematchBanner names={ui.rematch} />
      ) : null}

      <StartCountdown phase={ui.phase} countdown={ui.countdown} goFlash={ui.goFlash} />

      {/* Pause Modal */}
      {ui.phase === 'PAUSED' ? (
        <PiratePauseMenu
          volume={volume}
          onResume={handleResume}
          onMenu={handleMenu}
          onRestart={handleRestart}
          onVolumeChange={handleVolumeChange}
        />
      ) : null}

      {/* Finished / Winner Overlay */}
      {ui.phase === 'FINISHED' ? (
        <WinPopup winnerName={winnerLabel} onMenu={handleMenu} onRestart={handleRestart} />
      ) : null}
    <KeyHints playerCount={playerCount} inset={layout.safe} />
    </main>
  );
}




