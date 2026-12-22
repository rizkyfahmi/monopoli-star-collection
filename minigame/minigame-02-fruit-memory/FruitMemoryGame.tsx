import {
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
import { RematchBanner } from '../RematchBanner';
import { WinPopup } from '../WinPopup';
import { createQualityGovernor } from '../renderQuality';
import { StartCountdown } from '../StartCountdown';
import { VirtualJoystick } from './VirtualJoystick';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { stickCornerOffset, stickSizeFor } from '../../src/utils/joystickLayout';
import type {
  GameEvent,
  MemoryArenaUiState,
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
import { BOT } from '../../src/bot/bridge';
import { useBotDriver } from '../../src/bot/useBot';
import { KeyHints } from '../KeyHints';
import { usePlayerInput } from '../input';
import type { PlayerInputController } from '../input';

const VOLUME_STORAGE_KEY = 'fruit-memory-arena:volume';
/** Langkah simulasi tetap; frame lambat dikejar maksimal MAX_STEPS langkah. */
const STEP = 1 / 60;
const MAX_STEPS = 5;
const PLAYER_IDS: readonly PlayerId[] = ['player-1', 'player-2', 'player-3', 'player-4'];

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
  arenaInsets: SafeInsets;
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
  const stickSize = stickSizeFor(width, height);
  const corner = stickCornerOffset(width, height, stickSize);
  const side = Math.round(stickSize + corner.x + 6);
  const arenaInsets = {
    top: safe.top + 4,
    right: safe.right + side,
    bottom: safe.bottom + 4,
    left: safe.left + side,
  };
  return { stickSize, cornerX: corner.x, cornerY: corner.y, safe, arenaInsets, portrait };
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

const formatPercent = (volume: number): string => `${Math.round(volume * 100)}%`;

/**
 * Buah di Lautan: satu perangkat, sampai empat pemain, empat analog di pojok.
 * Tim kiri (P1 & P3) lawan tim kanan (P2 & P4), masing-masing di dek sendiri.
 * Ronde: COUNTDOWN → ROUND_INTRO → MEMORIZE (15 dtk) → ANNOUNCE (1 dtk) → CHOOSE (8 dtk) → REVEAL.
 * Ketuk analog = ambil/taruh/tukar box.
 */
export default function FruitMemoryGame({ players: playerCount, colors }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new MemoryArenaEngine(playerCount, colors));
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

  /** Jari masih menempel di analog: vektor nol di tengah bukan berarti dilepas. */
  const touchHeld = useRef(new Set<PlayerId>());
  /** Analog/tombol sedang mendorong, dipakai untuk mendeteksi "lepas". */
  const pushing = useRef(new Set<PlayerId>());

  const padHandlers = useMemo(() => {
    const make = (id: PlayerId) => ({
      move: (vector: Vec2) => {
        if (vector.x !== 0 || vector.y !== 0) touchHeld.current.add(id);
        controllerRef.current?.setAnalog(id, vector);
      },
      release: () => {
        touchHeld.current.delete(id);
        pushing.current.delete(id);
        if (!pausedRef.current) engine.release(id);
      },
    });
    return {
      'player-1': make('player-1'),
      'player-2': make('player-2'),
      'player-3': make('player-3'),
      'player-4': make('player-4'),
    };
  }, [engine]);

  const resetMoves = useCallback(() => {
    touchHeld.current.clear();
    pushing.current.clear();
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
    enabled: !paused,
    playerCount,
    onMove: (slot, vector) => {
      const id = slot as PlayerId;
      movesRef.current[id] = vector;
      if (vector.x !== 0 || vector.y !== 0) {
        pushing.current.add(id);
      } else pushing.current.delete(id);
    },
    onActivity: unlockAudio,
  });
  controllerRef.current = input;
  useEffect(() => {
    const keys: Record<string, PlayerId> = {
      Space: 'player-1', Enter: 'player-2', NumpadEnter: 'player-2', KeyR: 'player-3', KeyO: 'player-4',
    };
    const onKey = (event: KeyboardEvent): void => {
      const id = keys[event.code];
      if (!id || event.repeat || pausedRef.current) return;
      event.preventDefault();
      engine.release(id); // aksi ambil/taruh
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine]);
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
    let accumulator = 0;
    let uiKey = -1;
    let locked = false;
    let lastPeekSound = 0;
    let viewWidth = 0;
    let viewHeight = 0;
    const botPushing = new Set<PlayerId>();
    const options = { width: 0, height: 0, time: 0, alpha: 0, top: 0, right: 0, bottom: 0, left: 0, reducedMotion: false };

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    const quality = createQualityGovernor();
    const resize = (): void => {
        const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      // HD tetap: penurunan kualitas adaptif tidak boleh di bawah 1,5x agar gambar tidak buram.
      const device = window.devicePixelRatio || 1;
      const dpr = Math.max(Math.min(device, 2), Math.min(2.5, quality.dpr(width, height)));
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
      switch (event.type) {
        case 'countdown': audio.playCountdown(event.value); break;
        case 'round-intro': audio.playUiClick(); break;
        case 'memorize-start': audio.playReveal(); break;
        case 'announce-start': audio.playMatch(); break;
        case 'choose-start': audio.playGo(); break;
        case 'peek': {
          const stamp = performance.now();
          if (stamp - lastPeekSound > 95) {
            lastPeekSound = stamp;
            audio.playReveal();
          }
          break;
        }
        case 'pickup': audio.playUiClick(); break;
        case 'place': if (event.submitted) audio.playMatch(); else audio.playBump(); break;
        case 'tick': audio.playTick(event.secondsLeft); break;
        case 'break': audio.playReveal(); break;
        case 'sink': audio.playWrong(); break;
        case 'round-clear': audio.playWaveClear(); break;
        case 'victory': audio.playVictory(); break;
      }
    };

    const loop = (now: number): void => {
      if (disposed) return;
      frame = requestAnimationFrame(loop);
      if (quality.tick(now)) resize();
      const elapsed = clamp((now - last) / 1000, 0, STEP * MAX_STEPS);
      last = now;
      if (portraitRef.current || viewWidth <= 0 || viewHeight <= 0) return;

      if (!pausedRef.current) {
        accumulator += elapsed;
        while (accumulator >= STEP) {
          accumulator -= STEP;
          if (BOT.on && botRef.current) {
            botRef.current(engine.state, movesRef.current, STEP);
            for (const id of PLAYER_IDS) {
              const move = movesRef.current[id];
              if (move.x !== 0 || move.y !== 0) botPushing.add(id);
              else if (botPushing.delete(id)) engine.release(id);
            }
          }
          for (const event of engine.update(STEP, movesRef.current)) handleEvent(event);
        }
      }

      const insets = layoutRef.current.arenaInsets;
      options.width = viewWidth;
      options.height = viewHeight;
      options.time = now / 1000;
      options.alpha = accumulator / STEP;
      options.top = insets.top;
      options.right = insets.right;
      options.bottom = insets.bottom;
      options.left = insets.left;
      options.reducedMotion = motionQuery.matches;
      renderer.draw(context, engine, options);

      // React hanya dirender ulang saat sesuatu yang tampil di DOM berubah.
      const state = engine.state;
      const key =
        state.round * 100000 +
        ['COUNTDOWN', 'ROUND_INTRO', 'MEMORIZE', 'ANNOUNCE', 'CHOOSE', 'REVEAL', 'FINISHED'].indexOf(state.phase) * 1000 +
        Math.ceil(state.countdown) * 100 +
        (state.goFlash > 0 ? 50 : 0);
      if (key !== uiKey) {
        uiKey = key;
        const nowLocked = state.phase === 'REVEAL';
        if (nowLocked && !locked) resetMoves(); // waktu habis: kunci semua input
        locked = nowLocked;
        setUi(engine.getUiState());
      }
    };

    frame = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
    };
  }, [engine, renderer, botRef, resetMoves]);

  const winnerLabel = ui.winner ? engine.teamLabel(ui.winner) : '';
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  return (
    <main
      className="fruit-memory fixed inset-0 z-50 select-none overflow-hidden bg-sky-800 text-ash-100"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-label="Arena Buah di Lautan"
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
          className="flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.12] bg-lava-950/55 text-ash-200 transition-colors hover:border-white/30 hover:text-ash-100 disabled:pointer-events-none disabled:opacity-25"
        >
          <Pause size={18} />
        </button>
      </div>

      {ui.phase !== 'FINISHED' &&
        ui.players.map((player) => (
          <div
            key={`${player.id}-${runKey}`}
            className="pointer-events-auto absolute z-20"
            style={controlPosition(player.id, layout, ui.players.length)}
          >
            <VirtualJoystick
              onChange={padHandlers[player.id].move}
              onRelease={padHandlers[player.id].release}
              color={player.color}
              accent={player.color}
              outline={player.outline}
              size={layout.stickSize}
              disabled={paused || ui.phase === 'REVEAL'}
              ariaLabel={`Kontrol gerak ${player.shortName}`}
              slot={player.id}
            />
          </div>
        ))}

      {ui.phase === 'ROUND_INTRO' && ui.rematch ? <RematchBanner names={ui.rematch} /> : null}

      <StartCountdown phase={ui.phase} countdown={ui.countdown} goFlash={ui.goFlash} />

      {paused ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/65 px-4 py-6">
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

      {ui.phase === 'FINISHED' && ui.winner ? (
        <WinPopup winnerName={winnerLabel} onContinue={handleOpenMenu} />
      ) : null}
    <KeyHints playerCount={playerCount} colors={colors} inset={layout.safe} />
    </main>
  );
}


