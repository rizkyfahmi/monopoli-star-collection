import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Footprints } from 'lucide-react';
import type { MiniGameProps } from '../../src/types';
import { RematchBanner } from '../RematchBanner';
import { Hud } from './Hud';
import { VirtualJoystick } from './VirtualJoystick';
import { PauseMenu } from './PauseMenu';
import { WinBoard } from './WinBoard';
import type { GameEvent, MoveMap, PlayerId, UiState, Vec2 } from './types';
import { RunAudio } from './audio';
import { MUSIC_STORAGE_KEY, PLAYER_IDS, VOLUME_STORAGE_KEY } from './config';
import { RunEngine } from './engine';
import { RunRenderer, viewMetrics } from './render';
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

const readMusic = (): boolean => {
  try {
    return window.localStorage.getItem(MUSIC_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
};

/** Lari dari Raksasa: lari ke kanan, hindari rintangan, pemain terakhir yang bertahan menang. */
export default function LariMautGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new RunEngine(playerCount));
  const [renderer] = useState(() => new RunRenderer());
  const [ui, setUi] = useState<UiState>(() => engine.getUiState());
  const [layout, setLayout] = useState(computeLayout);
  const [volume, setVolume] = useState(readVolume);
  const [overlay, setOverlay] = useState<Overlay>('none');
  const [runKey, setRunKey] = useState(0);
  const [music, setMusic] = useState(readMusic);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<RunAudio | null>(null);
  const sticksRef = useRef<MoveMap>(zeroMoves());
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const keysRef = useRef(new Set<string>());
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // Menu = kembali ke daftar mini game.
  const openMenu = useCallback(() => navigate('/games'), [navigate]);

  useEffect(() => {
    const audio = new RunAudio(readVolume());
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

  useEffect(() => {
    audioRef.current?.setMusic(music);
    try {
      window.localStorage.setItem(MUSIC_STORAGE_KEY, music ? 'on' : 'off');
    } catch {
      // Penyimpanan bisa tidak tersedia.
    }
  }, [music]);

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
    let lastAlive = engine.state.players.length;

    const play = (event: GameEvent) => {
      const audio = audioRef.current;
      if (!audio) return;
      switch (event.type) {
        case 'countdown':
          audio.playCountdown(event.value);
          break;
        case 'go':
          audio.playGo();
          break;
        case 'step':
          audio.playStep(PLAYER_IDS.indexOf(event.id));
          break;
        case 'bump':
          audio.playBump();
          break;
        case 'monster-step':
          audio.playMonsterStep(event.proximity);
          break;
        case 'smash':
          audio.playSmash();
          break;
        case 'eliminate':
          audio.playEliminate(event.cause);
          break;
        case 'victory':
          audio.playVictory();
          break;
      }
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

    // Resolusi adaptif: bila frame sering lambat (HP/laptop lemah), kerapatan piksel canvas
    // diturunkan bertahap agar permainan tetap lancar dan tidak patah-patah.
    let quality = 1;
    let frameEma = 16;
    let lastAdjust = 0;

    const loop = (now: number) => {
      const rawMs = now - last;
      if (rawMs > 0 && rawMs < 250) frameEma = frameEma * 0.92 + rawMs * 0.08;
      if (frameEma > 24 && quality > 0.55 && now - lastAdjust > 1500) {
        quality = Math.max(0.55, quality - 0.15);
        lastAdjust = now;
        frameEma = 16;
      }
      const dt = Math.min(0.05, Math.max(0, rawMs / 1000));
      last = now;
      const activeLayout = layoutRef.current;

      // clientWidth/Height tidak terpengaruh rotasi stage.
      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      // Kerapatan piksel dibatasi 2x dan total piksel canvas sekitar 2 juta, lalu dikalikan skala adaptif.
      const baseDpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2_000_000 / (width * height)));
      const dpr = Math.max(0.5, baseDpr * quality);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      if (overlayRef.current === 'none' && !activeLayout.portrait) {
        const { viewW } = viewMetrics(width, height, activeLayout.boardInsets);
        botRef.current?.(engine.state, sticksRef.current, dt);
        for (const event of engine.update(dt, buildMoves(), viewW)) play(event);
        // Musik makin cepat seiring jarak tempuh.
        audioRef.current?.setIntensity(engine.state.cameraX / 200);
      }

      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.draw(context, engine.state, {
        width,
        height,
        time: now / 1000,
        insets: activeLayout.boardInsets,
        reducedMotion: motion.matches,
      });

      const alive = engine.state.players.filter((p) => p.alive).length;
      if (engine.state.phase !== lastPhase || alive !== lastAlive || now - lastUi > 100) {
        lastPhase = engine.state.phase;
        lastAlive = alive;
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
      className="lari-maut fixed inset-0 z-50 h-full w-full select-none overflow-hidden bg-[#0a0b14] text-ash-100"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-label="Jalur lari ke kanan dengan pengejar raksasa dari kiri"
      />

      <Hud
        top={layout.safe.top + 8}
        disabled={ui.phase === 'FINISHED'}
        onPause={() => openOverlay('pause')}
      />

      {/* Status: jarak tempuh dan pemain yang masih bertahan. */}
      <div
        className="pointer-events-none absolute left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/[0.1] bg-lava-950/55 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] text-ash-200 backdrop-blur-md"
        style={{ top: layout.safe.top + 56 }}
      >
        <Footprints size={12} className="text-ember-400" />
        <span className="tabular-nums">{ui.distance} m</span>
        <span className="h-3 w-px bg-white/20" />
        {ui.players.map((player) => (
          <span
            key={player.id}
            className="h-2.5 w-2.5 rounded-full border border-black/40"
            style={{ background: player.alive ? player.color : 'rgba(255,255,255,0.15)' }}
            title={player.name}
          />
        ))}
      </div>

      {ui.players.filter((player) => player.alive).map((player) => (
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
            ariaLabel={`Kontrol gerak ${player.name}`}
          />
        </div>
      ))}

      {ui.phase === 'COUNTDOWN' && ui.rematch ? <RematchBanner names={ui.rematch} /> : null}

      {ui.phase === 'COUNTDOWN' ? (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2">
          <span
            key={countdown}
            className="animate-countdown-pop font-display text-[9rem] font-extrabold leading-none tracking-[-0.06em] text-ash-100 [text-shadow:0_8px_0_rgba(0,0,0,0.35),0_0_70px_rgba(255,122,47,0.35)]"
          >
            {countdown}
          </span>
          <p className="rounded-full bg-black/45 px-4 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-ash-200">
            Lari ke kanan! Jangan sampai diterkam
          </p>
        </div>
      ) : null}

      {ui.phase === 'PLAYING' && ui.goFlash > 0 ? (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <span className="animate-countdown-pop font-display text-[7rem] font-extrabold uppercase leading-none text-ember-300 [text-shadow:0_8px_0_rgba(0,0,0,0.35)]">
            Lari!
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
          music={music}
          onToggleMusic={() => setMusic((value) => !value)}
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



