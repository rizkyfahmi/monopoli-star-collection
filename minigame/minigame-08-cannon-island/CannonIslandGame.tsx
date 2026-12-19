import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { RematchBanner } from '../RematchBanner';
import { Hud } from './Hud';
import { VirtualJoystick } from './VirtualJoystick';
import { PauseMenu } from './PauseMenu';
import { WinBoard } from './WinBoard';
import type { GameEvent, MoveMap, PlayerId, UiState, Vec2 } from './types';
import { CannonAudio } from './audio';
import { PLAYER_IDS, VOLUME_STORAGE_KEY } from './config';
import { CannonEngine } from './engine';
import { CannonRenderer } from './render';
import { formatClock } from './format';
import { computeLayout, controlPosition } from './viewport';
import { useBotDriver } from '../../src/bot/useBot';

type Overlay = 'none' | 'pause';

/** Cadangan keyboard untuk uji di komputer: WASD, panah, TFGH, IJKL. */
const KEYS: Readonly<Record<string, [PlayerId, number, number]>> = {
  KeyW: ['player-1', 0, -1], KeyA: ['player-1', -1, 0], KeyS: ['player-1', 0, 1], KeyD: ['player-1', 1, 0],
  ArrowUp: ['player-2', 0, -1], ArrowLeft: ['player-2', -1, 0], ArrowDown: ['player-2', 0, 1], ArrowRight: ['player-2', 1, 0],
  KeyT: ['player-3', 0, -1], KeyF: ['player-3', -1, 0], KeyG: ['player-3', 0, 1], KeyH: ['player-3', 1, 0],
  KeyI: ['player-4', 0, -1], KeyJ: ['player-4', -1, 0], KeyK: ['player-4', 0, 1], KeyL: ['player-4', 1, 0],
};

const zeroMoves = (): MoveMap => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});

const readVolume = (): number => {
  try {
    const value = Number.parseFloat(window.localStorage.getItem(VOLUME_STORAGE_KEY) ?? '');
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.72;
  } catch {
    return 0.72;
  }
};

/** Ruang Kuis Maut: jawab soal dengan berdiri di petak yang benar. */
export default function CannonIslandGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new CannonEngine(playerCount));
  const [renderer] = useState(() => new CannonRenderer());
  const [ui, setUi] = useState<UiState>(() => engine.getUiState());
  const [layout, setLayout] = useState(computeLayout);
  const [volume, setVolume] = useState(readVolume);
  const [overlay, setOverlay] = useState<Overlay>('none');
  const [runKey, setRunKey] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<CannonAudio | null>(null);
  const sticksRef = useRef<MoveMap>(zeroMoves());
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const keysRef = useRef(new Set<string>());
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // Game memakai layar penuh, jadi halaman di belakangnya tidak boleh ikut bergulir.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Menu = kembali ke daftar mini game.
  const openMenu = useCallback(() => navigate('/games'), [navigate]);

  useEffect(() => {
    const audio = new CannonAudio(readVolume());
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setVolume(volume);
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(volume));
    } catch {
      // Penyimpanan bisa tidak tersedia; sesi ini tetap berjalan.
    }
  }, [volume]);

  const unlockAudio = useCallback(() => {
    void audioRef.current?.unlock();
  }, []);

  const clearInputs = useCallback(() => {
    sticksRef.current = zeroMoves();
    keysRef.current.clear();
  }, []);

  const openOverlay = useCallback(
    (next: Overlay) => {
      audioRef.current?.playUiClick();
      clearInputs();
      overlayRef.current = next;
      setOverlay(next);
    },
    [clearInputs],
  );

  const restart = useCallback(() => {
    openOverlay('none');
    engine.restart();
    setRunKey((key) => key + 1);
    setUi(engine.getUiState());
  }, [engine, openOverlay]);

  useEffect(() => {
    const update = () => setLayout(computeLayout());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code === 'Escape' && engine.state.phase !== 'FINISHED') {
        if (overlayRef.current === 'none') openOverlay('pause');
        else if (overlayRef.current === 'pause') openOverlay('none');
      } else if (KEYS[event.code] && overlayRef.current === 'none') {
        event.preventDefault();
        unlockAudio();
        keysRef.current.add(event.code);
      }
    };
    const up = (event: KeyboardEvent) => keysRef.current.delete(event.code);
    const hide = () => {
      clearInputs();
      if (document.hidden && overlayRef.current === 'none' && engine.state.phase !== 'FINISHED') {
        openOverlay('pause');
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [engine, openOverlay, clearInputs, unlockAudio]);

  /* Satu loop untuk simulasi, gambar, dan sinkronisasi UI. */
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = performance.now();
    let lastUi = 0;
    let lastPhase = engine.state.phase;

    const play = (event: GameEvent) => {
      const audio = audioRef.current;
      if (!audio) return;
      if (event.type === 'countdown') audio.playCountdown(event.value);
      else if (event.type === 'go') audio.playGo();
      else if (event.type === 'shoot') audio.playFire();
      else if (event.type === 'monster-hit') audio.playMonsterHit();
      else if (event.type === 'monster-kill') audio.playMonsterKill();
      else if (event.type === 'player-hit') audio.playPlayerHit(false);
      else if (event.type === 'eliminated') audio.playPlayerHit(true);
      else if (event.type === 'tick') audio.playTick(event.value);
      else audio.playVictory();
    };

    const buildMoves = (): MoveMap => {
      const keys = zeroMoves();
      for (const code of keysRef.current) {
        const [id, x, y] = KEYS[code];
        keys[id].x += x;
        keys[id].y += y;
      }
      for (const id of PLAYER_IDS) {
        const stick: Vec2 = sticksRef.current[id];
        if (stick.x || stick.y) keys[id] = stick;
      }
      return keys;
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const activeLayout = layoutRef.current;

      // clientWidth/Height tidak terpengaruh rotasi stage.
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      if (overlayRef.current === 'none' && !activeLayout.portrait) {
        const moves = buildMoves();
        botRef.current?.(engine.state, moves, dt);
        for (const event of engine.update(dt, moves)) play(event);
      }

      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.draw(context, engine.state, {
        width,
        height,
        time: now / 1000,
        insets: activeLayout.boardInsets,
        reducedMotion: motion.matches,
      });

      if (engine.state.phase !== lastPhase || now - lastUi > 80) {
        lastPhase = engine.state.phase;
        lastUi = now;
        setUi(engine.getUiState());
      }
      frame = requestAnimationFrame(loop);
    };

    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [engine, renderer]);

  const countdown = Math.max(1, Math.ceil(ui.countdown));

  return (
    <main
      className="cannon-island fixed inset-0 z-50 h-full w-full select-none overflow-hidden bg-[#07080f] text-ash-100"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-label="Benteng Meriam: pulau pasir dan meriam"
      />

      <Hud
        top={layout.safe.top + 8}
        disabled={ui.phase === 'FINISHED'}
        onPause={() => openOverlay('pause')}
      />

      <div
        className="pointer-events-none absolute left-1/2 z-30 ml-8 flex h-10 items-center rounded-full border border-white/[0.12] bg-lava-950/55 px-3 font-display text-sm font-extrabold tabular-nums text-ash-100 backdrop-blur-md"
        style={{ top: layout.safe.top + 8, color: ui.timeLeft <= 10 ? '#fde047' : undefined }}
      >
        {formatClock(ui.timeLeft)}
      </div>

      {ui.players.map((player) => (
        <div
          key={`${player.id}-${runKey}`}
          className="absolute z-20"
          style={controlPosition(player.id, layout, playerCount)}
        >
          <VirtualJoystick
            onChange={(vector) => {
              sticksRef.current[player.id] = vector;
            }}
            color={player.color}
            accent={player.color}
            outline={player.outline}
            size={layout.stickSize}
            disabled={overlay !== 'none' || ui.phase === 'FINISHED'}
            ariaLabel={`Kontrol gerak ${player.name}`}
          />
        </div>
      ))}

      {ui.phase === 'COUNTDOWN' && ui.rematch ? <RematchBanner names={ui.rematch} /> : null}

      {ui.phase === 'COUNTDOWN' ? (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <span
            key={countdown}
            className="animate-countdown-pop font-display text-[9rem] font-extrabold leading-none tracking-[-0.06em] text-ash-100 [text-shadow:0_8px_0_rgba(0,0,0,0.35),0_0_70px_rgba(255,122,47,0.35)]"
          >
            {countdown}
          </span>
        </div>
      ) : null}

      {overlay === 'pause' ? (
        <PauseMenu
          volume={volume}
          onResume={() => openOverlay('none')}
          onMenu={openMenu}
          onRestart={restart}
          onVolumeChange={setVolume}
        />
      ) : null}

      {overlay === 'none' && ui.phase === 'FINISHED' && ui.result ? (
        <WinBoard result={ui.result} onRestart={restart} onMenu={openMenu} />
      ) : null}

      {layout.portrait ? (
        <div className="absolute inset-0 z-[70] flex items-center justify-center bg-lava-950 p-6 text-center font-display text-2xl font-extrabold uppercase">
          <div className="flex flex-col items-center gap-4">
            Lebarkan jendela agar landscape
            <button type="button" onClick={openMenu} className="border border-white/20 px-5 py-2 text-sm">
              Menu
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}

