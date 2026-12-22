import { Menu as MenuIcon, Smartphone, Coins, Timer } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { isStageRotated, useViewportValue } from '../../src/utils/orientation';
import { CoinCollectorAudio } from './audio';
import {
  MUTE_STORAGE_KEY,
  OVERTIME_SECONDS,
  TICK_FROM_SECONDS,
  VOLUME_STORAGE_KEY,
} from './config';
import { CoinCollectorEngine, createDefaultMoves } from './engine';
import { Hud } from './Hud';
import { PauseMenu } from './PauseMenu';
import { CoinCollectorRenderer } from './render';
import { StartLegend } from './StartOverlay';
import { drawCinematic } from '../cinematic';
import { createQualityGovernor } from '../renderQuality';
import { StartCountdown } from '../StartCountdown';
import { gateMoves } from '../startSequence';
import type { GameEvent, PlayerId, PlayerMoveMap, UiState, Vec2 } from './types';
import { computeLayout, controlPosition } from './viewport';
import type { ViewportLayout } from './viewport';
import { VirtualJoystick } from './VirtualJoystick';
import { WinBoard } from './WinBoard';
import { useBotDriver } from '../../src/bot/useBot';
import { KeyHints } from '../KeyHints';
import { usePlayerInput } from '../input';
import type { PlayerInputController } from '../input';

const DEFAULT_VOLUME = 0.72;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const readStoredVolume = (): number => {
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? clamp(parsed, 0, 1) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
};

const readStoredMuted = (): boolean => {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

/** Kunci ringkas isi UI; React hanya dirender ulang bila kunci ini berubah. */
const uiSignature = (ui: UiState): string =>
  [
    ui.phase,
    Math.ceil(ui.countdown),
    ui.goFlash > 0 ? 1 : 0,
    Math.ceil(ui.timeLeft),
    ui.overtimes,
    ui.timeUp ? 1 : 0,
    ui.banner?.join(',') ?? '-',
    ui.players.map((player) => player.score).join(','),
    ui.result ? 'r' : '-',
  ].join('|');

/**
 * Coin Collector — 1 perangkat, 4 pemain, 4 analog virtual (multi-touch).
 *
 * Game langsung berjalan tanpa lobby: COUNTDOWN -> PLAYING (90 dtk, bisa overtime
 * bila seri) -> papan kemenangan. Pemain mengumpulkan koin, menghindari bom, dan
 * yang koinnya paling banyak menang. Semua analog aktif bersamaan.
 */
export default function CoinCollectorGame({ players: playerCount, colors }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new CoinCollectorEngine(playerCount, colors));
  const [renderer] = useState(() => new CoinCollectorRenderer());
  const rotated = useViewportValue(isStageRotated);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const movesRef = useRef<PlayerMoveMap>(createDefaultMoves());
  const controllerRef = useRef<PlayerInputController | null>(null);
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const audioRef = useRef<CoinCollectorAudio | null>(null);
  const audioUnlockedRef = useRef(false);
  const pausedRef = useRef(false);
  const portraitRef = useRef(false);

  const [ui, setUi] = useState<UiState>(() => engine.getUiState());
  const [layout, setLayout] = useState<ViewportLayout>(computeLayout);
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [muted, setMuted] = useState<boolean>(readStoredMuted);
  const [paused, setPaused] = useState(false);
  const [runKey, setRunKey] = useState(0);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  pausedRef.current = paused;

  /** Satu penangan per analog; pointer tiap analog ditangkap sendiri-sendiri (multi-touch). */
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

  /* ------------------------------------------------------------ Audio */

  const startMusicIfAllowed = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audioUnlockedRef.current && !audio.isSilent) audio.startMusic();
  }, []);

  const unlockAudio = useCallback(() => {
    if (audioUnlockedRef.current) return;
    const audio = audioRef.current;
    if (!audio) return;
    void audio
      .unlock()
      .then(() => {
        audioUnlockedRef.current = true;
        if (audioRef.current === audio && !audio.isSilent) audio.startMusic();
      })
      .catch(() => undefined);
  }, []);

  /** AudioContext dibuat sekali dan dilepas bersama halaman. */

  // Keyboard (WASD/Panah/TFGH/IJKL) berdampingan dengan analog sentuh (last-input-wins per pemain).
  const input = usePlayerInput({
    enabled: !paused && !layout.portrait && ui.phase !== 'FINISHED',
    playerCount,
    onMove: (slot, vector) => {
      movesRef.current[slot as PlayerId] = vector;
    },
    onActivity: unlockAudio,
  });
  controllerRef.current = input;
  useEffect(() => {
    const audio = new CoinCollectorAudio(volumeRef.current, mutedRef.current);
    audioRef.current = audio;
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      audio.dispose();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, [unlockAudio]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.setVolume(volume);
      audio.setMuted(muted);
      startMusicIfAllowed();
    }
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, volume.toFixed(3));
      window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Penyimpanan bisa saja tidak tersedia; sesi berjalan tetap normal.
    }
  }, [volume, muted, startMusicIfAllowed]);

  /* ------------------------------------------------------------ Kontrol menu */

  const restart = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audioUnlockedRef.current) audio.playUiClick();
    resetMoves();
    engine.restart();
    pausedRef.current = false;
    setPaused(false);
    setRunKey((key) => key + 1);
    setUi(engine.getUiState());
    startMusicIfAllowed();
  }, [engine, resetMoves, startMusicIfAllowed]);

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

  /** "Menu" = kembali ke daftar mini game. */
  const handleOpenMenu = useCallback(() => {
    resetMoves();
    navigate('/games');
  }, [navigate, resetMoves]);

  const handleVolumeChange = useCallback((next: number) => {
    setVolume(clamp(next, 0, 1));
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((value) => !value);
  }, []);

  /* ------------------------------------------------------------ Siklus hidup */

  // Game memakai layar penuh, jadi halaman di belakangnya tidak boleh ikut bergulir.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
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

  // Tab disembunyikan: lepaskan semua analog dan jeda otomatis.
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

  /** Satu loop animasi memegang simulasi, gambar kanvas, dan sinkronisasi UI. */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    let frame = 0;
    let disposed = false;
    let last = performance.now();
    let viewWidth = 0;
    let viewHeight = 0;
    let signature = uiSignature(engine.getUiState());
    let lastCoinSound = 0;
    let lastSpawnSound = 0;
    let lastDespawnSound = 0;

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
      const audio = audioRef.current;
      if (!audio || !audioUnlockedRef.current) return;
      const stamp = performance.now();
      switch (event.type) {
        case 'countdown':
          audio.playCountdown(event.value);
          break;
        case 'go':
          audio.playGo();
          break;
        case 'collect':
          if (stamp - lastCoinSound > 35) {
            lastCoinSound = stamp;
            if (event.kind === 'gold') audio.playGold();
            else audio.playCoin();
          }
          break;
        case 'bomb':
          audio.playBomb();
          break;
        case 'spawn':
          if (stamp - lastSpawnSound > 140) {
            lastSpawnSound = stamp;
            audio.playSpawn();
          }
          break;
        case 'despawn':
          if (stamp - lastDespawnSound > 180) {
            lastDespawnSound = stamp;
            audio.playDespawn();
          }
          break;
        case 'tick':
          audio.playTick(event.secondsLeft);
          break;
        case 'overtime':
          audio.playOvertime();
          break;
        case 'time-up':
          audio.playTimeUp();
          audio.stopMusic();
          break;
        case 'victory':
          audio.playVictory();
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
          const events = engine.update(dt, gateMoves(engine.state.phase, 'locked', movesRef.current));
          for (const event of events) handleEvent(event);
          audioRef.current?.setTension(
            engine.state.phase === 'PLAYING' &&
              !engine.state.result &&
              engine.state.timeLeft <= TICK_FROM_SECONDS,
          );
        }

        renderer.draw(context, engine.state, {
          width: viewWidth,
          height: viewHeight,
          dt,
          time: now / 1000,
          insets: layoutRef.current.boardInsets,
          reducedMotion: motionQuery.matches,
        });
        if (quality.level === 0) drawCinematic(context, canvas);

        if (!pausedRef.current) {
          const next = engine.getUiState();
          const nextSignature = uiSignature(next);
          if (nextSignature !== signature) {
            signature = nextSignature;
            setUi(next);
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

  /* ------------------------------------------------------------ Tampilan */

  const topScore = Math.max(0, ...ui.players.map((player) => player.score));
  const leaders = ui.players.filter((player) => player.score === topScore);
  const leaderId = topScore > 0 && leaders.length === 1 ? leaders[0].id : null;
  const hudTop = layout.safe.top + 8;

  return (
    <main
      className={`coin-collector fixed inset-0 z-50 touch-none select-none overflow-hidden bg-lava-950 text-ash-100 ${
        rotated ? 'h-full w-full' : 'h-dvh w-screen'
      }`}
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-label="Papan permainan Rebut Harta"
      />

      <Hud
        top={hudTop}
        safeLeft={layout.safe.left}
        safeRight={layout.safe.right}
        players={ui.players}
        timeLeft={ui.timeLeft}
        overtime={ui.overtimes > 0}
        leaderId={leaderId}
        pauseDisabled={ui.phase === 'FINISHED' || ui.timeUp}
        onPause={handlePause}
      />

      {/* Semua analog aktif bersamaan; tiap analog menangkap pointer-nya sendiri. */}
      {ui.players.map((player) => (
        <div
          key={`${player.id}-${runKey}`}
          className="pointer-events-auto absolute z-20"
          style={controlPosition(player.id, layout, ui.players.length)}
        >
          <VirtualJoystick
            onChange={padHandlers[player.id]}
            color={player.color}
            accent={player.color}
            outline={player.outline}
            size={layout.stickSize}
            disabled={paused}
            ariaLabel={`Kontrol gerak ${player.name}`}
            slot={player.id}
          />
        </div>
      ))}

      <StartCountdown phase={ui.phase} countdown={ui.countdown} goFlash={ui.goFlash} hidden={layout.portrait} hint={<StartLegend />} />

      {ui.banner ? (
        <div className="pointer-events-none absolute inset-x-0 top-[22%] z-30 flex justify-center px-4">
          <div className="animate-time-up border-y-2 border-ember-400 bg-lava-950/85 px-6 py-2 text-center text-ash-100">
            <p className="font-display text-3xl font-extrabold uppercase leading-none text-ember-300">Seri!</p>
            <p className="mt-1 flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em]">
              <Timer size={13} aria-hidden />
              Overtime +{OVERTIME_SECONDS} dtk · {ui.banner.join(' vs ')}
            </p>
          </div>
        </div>
      ) : null}

      {ui.timeUp ? (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <span className="animate-time-up font-display text-[clamp(3rem,14vw,6.5rem)] font-extrabold uppercase leading-none tracking-[-0.04em] text-rose-300 [text-shadow:0_6px_0_rgba(0,0,0,0.4),0_0_60px_rgba(251,113,133,0.4)]">
            Waktu Habis!
          </span>
        </div>
      ) : null}

      {paused ? (
        <PauseMenu
          volume={volume}
          muted={muted}
          onResume={handleResume}
          onMenu={handleOpenMenu}
          onRestart={restart}
          onVolumeChange={handleVolumeChange}
          onToggleMute={handleToggleMute}
        />
      ) : null}

      {ui.phase === 'FINISHED' && ui.result ? (
        <WinBoard result={ui.result} onRestart={restart} onMenu={handleOpenMenu} />
      ) : null}

      {layout.portrait ? (
        <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-lava-950 p-6 text-center text-ash-100">
          <div className="rounded-3xl border-2 border-white/[0.12] bg-white/[0.04] p-4">
            <Smartphone size={54} className="rotate-90 text-ember-400" />
          </div>
          <h2 className="flex items-center gap-2 font-display text-3xl">
            <Coins size={22} className="text-ember-400" />
            Putar layar ke samping
          </h2>
          <p className="max-w-sm text-sm font-semibold leading-snug text-ash-300">
            Rebut Harta dirancang untuk landscape. Putar HP atau tablet agar papan dan keempat analog muat dalam
            satu layar.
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
      ) : null}
    <KeyHints playerCount={playerCount} colors={colors} inset={layout.safe} />
    </main>
  );
}






