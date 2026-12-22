import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BOT } from '../../src/bot/bridge';
import { useBotDriver } from '../../src/bot/useBot';
import type { MiniGameProps } from '../../src/types';
import { drawCinematic } from '../cinematic';
import { usePlayerInput } from '../input';
import type { PlayerInputController } from '../input';
import { KeyHints } from '../KeyHints';
import { RematchBanner } from '../RematchBanner';
import { createQualityGovernor } from '../renderQuality';
import { StartCountdown, StartHint } from '../StartCountdown';
import { controlsActive } from '../startSequence';
import { LaneSwitchAudio } from './audio';
import { MUSIC_STORAGE_KEY, VOLUME_STORAGE_KEY, clamp } from './config';
import { createDefaultInput, LaneSwitchEngine } from './engine';
import { Hud } from './Hud';
import { PauseMenu } from './PauseMenu';
import { LaneSwitchRenderer } from './render';
import type { GameEvent, LaneSwitchUiState, MoveMap, PlayerId, Vec2 } from './types';
import { VirtualJoystick } from './VirtualJoystick';
import { computeLayout, controlPosition } from './viewport';
import { WinBoard } from './WinBoard';

/** Jeda singkat menampilkan "Seri!" sebelum rematch otomatis (hanya pemain yang seri). */
const REMATCH_DELAY_MS = 1600;

const readVolume = (): number => {
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    const parsed = raw === null ? 0.72 : Number.parseFloat(raw);
    return Number.isFinite(parsed) ? clamp(parsed, 0, 1) : 0.72;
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

/**
 * Lane Switch: jalan bergulir terus, mobil bergerak BEBAS 360 derajat mengikuti analog (tanpa kunci jalur).
 * Hindari rintangan yang makin banyak dan rapat; tabrakan dengan rintangan mengurangi nyawa (3 nyawa),
 * sedangkan saling dorong antar-mobil tidak mengurangi nyawa: yang analognya lebih lemah terdorong lebih jauh.
 * Pemain terakhir yang bertahan menang.
 *
 * Kontrol (analog sentuh DAN keyboard, bergabung lewat usePlayerInput):
 *   P1 WASD, P2 panah, P3 TFGH, P4 IJKL; arah analog = arah hadap + arah gerak mobil.
 */
export default function LaneSwitchGame({ players: playerCount, colors }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new LaneSwitchEngine(playerCount, BOT.on ? BOT.seed : undefined, colors));
  const [renderer] = useState(() => new LaneSwitchRenderer());
  const [ui, setUi] = useState<LaneSwitchUiState>(() => engine.getUiState());
  const [layout, setLayout] = useState(computeLayout);
  const [volume, setVolume] = useState(readVolume);
  const [musicOn, setMusicOn] = useState(readMusic);
  const [runKey, setRunKey] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<LaneSwitchAudio | null>(null);
  const inputRef = useRef<PlayerInputController | null>(null);
  const movesRef = useRef<MoveMap>(createDefaultInput());
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const musicRef = useRef(musicOn);
  musicRef.current = musicOn;

  // ------------------------------------------------------------- audio

  const playEvents = useCallback((events: readonly GameEvent[]) => {
    const audio = audioRef.current;
    if (!audio) return;
    for (const event of events) {
      switch (event.type) {
        case 'countdown':
          audio.playCountdown(event.value ?? 0);
          break;
        case 'go':
          audio.playGo();
          break;
        case 'bump':
          // Adu dorong antar-mobil (tanpa kurangi HP): bunyi benturan ringan, sudah dibatasi cooldown di engine.
          audio.playLaneSwitch();
          break;
        case 'crash':
          audio.playCrash();
          break;
        case 'overtake':
          audio.playOvertake();
          break;
        case 'victory':
          audio.playVictory();
          break;
        default:
          break;
      }
    }
  }, []);

  const unlockAudio = useCallback(() => {
    void audioRef.current?.unlock();
  }, []);

  useEffect(() => {
    const audio = new LaneSwitchAudio(volumeRef.current, musicRef.current);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setVolume(volume);
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, volume.toFixed(3));
    } catch {
      // Penyimpanan bisa tidak tersedia.
    }
  }, [volume]);

  useEffect(() => {
    audioRef.current?.setMusicEnabled(musicOn);
    try {
      window.localStorage.setItem(MUSIC_STORAGE_KEY, musicOn ? 'on' : 'off');
    } catch {
      // Penyimpanan bisa tidak tersedia.
    }
  }, [musicOn]);

  const reducedMotionRef = useRef(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedMotionRef.current = media.matches;
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // ------------------------------------------------------------- input

  const input = usePlayerInput({
    enabled: controlsActive(ui.phase) && !layout.portrait,
    playerCount,
    onMove: (slot, vector) => {
      movesRef.current[slot as PlayerId] = vector;
    },
    onActivity: unlockAudio,
  });
  inputRef.current = input;

  const padHandlers = useMemo<Record<PlayerId, (vector: Vec2) => void>>(() => {
    const make = (id: PlayerId) => (vector: Vec2) => {
      inputRef.current?.setAnalog(id, vector);
    };
    return {
      'player-1': make('player-1'),
      'player-2': make('player-2'),
      'player-3': make('player-3'),
      'player-4': make('player-4'),
    };
  }, []);

  const resetInput = useCallback(() => {
    inputRef.current?.reset();
    movesRef.current = createDefaultInput();
  }, []);

  // ------------------------------------------------------- jeda / ulang

  const handlePause = useCallback(() => {
    const phase = engine.state.phase;
    if (phase !== 'PLAYING' && phase !== 'COUNTDOWN') return;
    audioRef.current?.playUiClick();
    engine.pause();
    resetInput();
    setUi(engine.getUiState());
  }, [engine, resetInput]);

  const handleResume = useCallback(() => {
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.resume();
    setUi(engine.getUiState());
  }, [engine, unlockAudio]);

  const handleRestart = useCallback(() => {
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.restart();
    resetInput();
    setRunKey((key) => key + 1);
    setUi(engine.getUiState());
  }, [engine, resetInput, unlockAudio]);

  const handleMenu = useCallback(() => navigate('/games'), [navigate]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) handlePause();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape') return;
      event.preventDefault();
      if (engine.state.phase === 'PAUSED') handleResume();
      else handlePause();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [engine, handlePause, handleResume]);

  useEffect(() => {
    const update = () => setLayout(computeLayout());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  // Seri: hanya pemain yang seri main ulang (otomatis setelah banner singkat).
  useEffect(() => {
    if (ui.phase !== 'GAME_OVER' || !ui.rematch) return undefined;
    const timer = window.setTimeout(() => {
      const tied = engine.state.rematch;
      if (!tied) return;
      engine.restart(tied);
      resetInput();
      setRunKey((key) => key + 1);
      setUi(engine.getUiState());
    }, REMATCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [ui.phase, ui.rematch, engine, resetInput]);

  // ------------------------------------------------------------ main loop

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return undefined;

    const quality = createQualityGovernor();
    let frame = 0;
    let previous = performance.now();
    let lastUi = previous;
    let lastPhase = engine.state.phase;

    const loop = (now: number) => {
      quality.tick(now);
      // Clamp dt: setelah tab tersembunyi / hitch panjang, simulasi tidak melompat jauh.
      const rawDt = Math.max(0, (now - previous) / 1000);
      const dt = Math.min(rawDt, 0.05);
      previous = now;
      const activeLayout = layoutRef.current;

      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      // DPR dibatasi 2 (dan tetap mengikuti governor kualitas adaptif) agar HD tapi tidak berat.
      const dprCap = Math.min(window.devicePixelRatio || 1, 2);
      const dpr = Math.min(quality.dpr(canvas.clientWidth, canvas.clientHeight), dprCap);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      if (!activeLayout.portrait && engine.state.phase !== 'PAUSED') {
        botRef.current?.(engine.state, movesRef.current, dt);
        playEvents(engine.update(dt, movesRef.current));
      }

      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.draw(context, engine.state, {
        width,
        height,
        time: now / 1000,
        insets: activeLayout.boardInsets,
        reducedMotion: reducedMotionRef.current,
      });
      if (quality.level === 0) drawCinematic(context, canvas);

      const phase = engine.state.phase;
      const live = phase === 'PLAYING' || phase === 'COUNTDOWN';
      if (phase !== lastPhase || (live && now - lastUi >= 80)) {
        setUi(engine.getUiState());
        lastUi = now;
        lastPhase = phase;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [engine, renderer, playEvents, botRef]);

  // ------------------------------------------------------------- render

  const canPause = ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN';
  const rematchNames = ui.rematch ? ui.rematch.map((id) => ui.players.find((p) => p.id === id)?.name ?? id) : null;

  return (
    <main
      className="lane-switch fixed inset-0 z-50 select-none overflow-hidden bg-lava-950 font-sans text-ash-100"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" aria-label="Jalan raya, mobil bergerak bebas" />

      <Hud top={layout.safe.top + 8} disabled={!canPause} distance={ui.distance} players={ui.players} onPause={handlePause} />

      {ui.players.map((player) => (
        <div
          key={`${player.id}-${runKey}`}
          className="absolute z-20"
          style={controlPosition(player.id, layout, playerCount)}
        >
          <VirtualJoystick
            onChange={padHandlers[player.id]}
            color={player.color}
            accent={player.deepColor}
            outline={player.outline}
            size={layout.stickSize}
            disabled={!controlsActive(ui.phase) || !player.alive}
            ariaLabel={`Analog mobil ${player.name}`}
            slot={player.id}
          />
        </div>
      ))}

      {ui.phase === 'COUNTDOWN' && rematchNames ? <RematchBanner names={rematchNames} /> : null}
      {ui.phase === 'GAME_OVER' && rematchNames ? <RematchBanner names={rematchNames} /> : null}

      <StartCountdown
        phase={ui.phase}
        countdown={ui.countdown}
        goFlash={ui.goFlash}
        hint={
          <div className="flex flex-col items-center gap-1.5">
            <StartHint>Geser analog ke segala arah · mobil mengikuti arah analog</StartHint>
            <StartHint>Hindari rintangan, dorong lawan, pemain terakhir yang bertahan menang</StartHint>
          </div>
        }
      />

      {ui.phase === 'PAUSED' ? (
        <PauseMenu
          volume={volume}
          onResume={handleResume}
          onMenu={handleMenu}
          onRestart={handleRestart}
          onVolumeChange={(next) => {
            setVolume(clamp(next, 0, 1));
            unlockAudio();
          }}
          music={musicOn}
          onToggleMusic={() => setMusicOn((on) => !on)}
        />
      ) : null}

      {ui.phase === 'GAME_OVER' && !ui.rematch ? (
        <WinBoard players={ui.players} winnerId={ui.winnerId} onRestart={handleRestart} onMenu={handleMenu} />
      ) : null}

      <KeyHints playerCount={playerCount} colors={colors} inset={layout.safe} />

      {layout.portrait ? (
        <div className="absolute inset-0 z-[70] flex items-center justify-center bg-lava-950 p-6 text-center font-display text-2xl font-extrabold uppercase">
          <div className="flex flex-col items-center gap-4">
            Lebarkan jendela agar landscape
            <button type="button" onClick={handleMenu} className="border border-white/20 px-5 py-2 text-sm">
              Menu
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}


