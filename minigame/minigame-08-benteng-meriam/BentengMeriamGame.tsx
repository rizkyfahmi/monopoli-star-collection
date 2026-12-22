import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { useBotDriver } from '../../src/bot/useBot';
import { usePlayerInput } from '../input';
import type { PlayerInputController } from '../input';
import { StartCountdown, StartHint } from '../StartCountdown';
import { controlsActive } from '../startSequence';
import { BentengMeriamAudio } from './audio';
import { MUSIC_STORAGE_KEY, VOLUME_STORAGE_KEY } from './config';
import { BentengMeriamEngine } from './engine';
import { Hud } from './Hud';
import { PauseMenu } from './PauseMenu';
import { BentengMeriamRenderer } from './render';
import type { GameEvent, PlayerId, PlayerMoveMap, UiState, Vec2 } from './types';
import { VirtualJoystick } from './VirtualJoystick';
import { computeLayout, controlPosition } from './viewport';
import { WinBoard } from './WinBoard';

const PLAYER_IDS: readonly PlayerId[] = ['player-1', 'player-2', 'player-3', 'player-4'];

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

const zeroMoves = (): PlayerMoveMap => ({
  'player-1': { x: 0, y: 0 },
  'player-2': { x: 0, y: 0 },
  'player-3': { x: 0, y: 0 },
  'player-4': { x: 0, y: 0 },
});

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
 * Benteng Meriam: tiap pemain memegang satu benteng dengan meriam. Tahan dan geser analog untuk
 * membidik, lepas untuk menembak. Skor tertinggi saat waktu habis (atau semua benteng hancur) menang.
 */
export default function BentengMeriamGame({ players: playerCount, colors }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new BentengMeriamEngine(playerCount, colors));
  const [renderer] = useState(() => new BentengMeriamRenderer());
  const [ui, setUi] = useState<UiState>(() => engine.getUiState());
  const [layout, setLayout] = useState(computeLayout);
  const [volume, setVolume] = useState(readVolume);
  const [musicOn, setMusicOn] = useState(readMusic);
  const [runKey, setRunKey] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<BentengMeriamAudio | null>(null);
  const inputRef = useRef<PlayerInputController | null>(null);
  const movesRef = useRef<PlayerMoveMap>(zeroMoves());
  const heldRef = useRef<Record<PlayerId, boolean>>({
    'player-1': false,
    'player-2': false,
    'player-3': false,
    'player-4': false,
  });
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const reducedMotionRef = useRef(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const musicRef = useRef(musicOn);
  musicRef.current = musicOn;
  const castleXs = useMemo(() => engine.state.castles.map((castle) => castle.x), [engine]);

  // ------------------------------------------------------------- audio

  const playEvents = useCallback((events: readonly GameEvent[]) => {
    const audio = audioRef.current;
    if (!audio) return;
    for (const event of events) {
      switch (event.type) {
        case 'countdown':
          audio.playCountdown(event.value);
          break;
        case 'go':
          audio.playGo();
          break;
        case 'aim-tick':
          audio.playAimTick(event.player);
          break;
        case 'shot':
          audio.playShot();
          break;
        case 'hit':
          audio.playHit(event.special);
          break;
        case 'kill':
          audio.playMonsterDie();
          break;
        case 'kill-special':
          audio.playSpecialDie();
          break;
        case 'castle-hit':
          audio.playCastleHit();
          break;
        case 'castle-destroyed':
          audio.playCastleDestroyed();
          break;
        case 'victory':
          audio.setMusicActive(false);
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
    const audio = new BentengMeriamAudio(volumeRef.current, musicRef.current);
    audio.setMusicActive(true);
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

  /**
   * Satu pintu untuk analog, keyboard, dan bot: vektor tidak nol = membidik, kembali ke nol = melepas
   * (menembak). Vektor ditahan terus selama analog digerakkan.
   */
  const applyAim = useCallback(
    (slot: PlayerId, vector: Vec2) => {
      const index = PLAYER_IDS.indexOf(slot);
      if (index < 0 || index >= engine.state.castles.length) return;
      if (Math.hypot(vector.x, vector.y) >= 0.05) {
        heldRef.current[slot] = true;
        engine.aim(index, vector);
      } else if (heldRef.current[slot]) {
        heldRef.current[slot] = false;
        engine.release(index);
        playEvents(engine.drainPendingEvents());
      }
    },
    [engine, playEvents],
  );

  const input = usePlayerInput({
    enabled: controlsActive(ui.phase) && !ui.finishing,
    playerCount,
    onMove: (slot, vector) => {
      movesRef.current[slot as PlayerId] = vector;
      applyAim(slot as PlayerId, vector);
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
    movesRef.current = zeroMoves();
    heldRef.current = { 'player-1': false, 'player-2': false, 'player-3': false, 'player-4': false };
  }, []);

  // ------------------------------------------------------- jeda / ulang

  const handlePause = useCallback(() => {
    if (engine.state.phase !== 'PLAYING' && engine.state.phase !== 'COUNTDOWN') return;
    audioRef.current?.playUiClick();
    // Urutan penting: batalkan bidikan dulu agar pelepasan analog saat jeda tidak menembak.
    engine.pause();
    resetInput();
    audioRef.current?.setPaused(true);
    setUi(engine.getUiState());
  }, [engine, resetInput]);

  const handleResume = useCallback(() => {
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.resume();
    audioRef.current?.setPaused(false);
    setUi(engine.getUiState());
  }, [engine, unlockAudio]);

  const handleRestart = useCallback(() => {
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.restart();
    resetInput();
    const audio = audioRef.current;
    audio?.setPaused(false);
    audio?.setMusicActive(true);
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

  // ------------------------------------------------------------ main loop

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    let frame = 0;
    let previous = performance.now();
    let lastUi = previous;
    let lastPhase = engine.state.phase;

    const loop = (now: number) => {
      const dt = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      // Bot (opsional): mengisi vektor bidik tiap frame; analog/keyboard memakai jalur onMove.
      if (botRef.current) {
        const driven = movesRef.current;
        botRef.current(engine.state, driven, dt);
        for (const id of PLAYER_IDS) applyAim(id, driven[id]);
      }

      playEvents(engine.drainPendingEvents());
      const events = engine.update(dt);
      playEvents(events);
      // Jari yang sudah menahan analog sejak hitung mundur langsung mulai membidik saat GO.
      if (events.some((event) => event.type === 'go')) {
        for (const id of PLAYER_IDS) {
          const vector = movesRef.current[id];
          if (Math.hypot(vector.x, vector.y) >= 0.05) applyAim(id, vector);
        }
      }

      const info = {
        cssW: Math.max(1, canvas.clientWidth),
        cssH: Math.max(1, canvas.clientHeight),
        dpr: window.devicePixelRatio || 1,
        time: now / 1000,
        reducedMotion: reducedMotionRef.current,
        castleXs,
      };
      const size = renderer.pixelSize(info);
      if (canvas.width !== size.width || canvas.height !== size.height) {
        canvas.width = size.width;
        canvas.height = size.height;
      }
      renderer.draw(context, engine.state, info);

      const phase = engine.state.phase;
      const live = phase === 'PLAYING' || phase === 'COUNTDOWN';
      if (phase !== lastPhase || (live && now - lastUi >= 90)) {
        setUi(engine.getUiState());
        lastUi = now;
        lastPhase = phase;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [engine, renderer, playEvents, applyAim, botRef, castleXs]);

  // ------------------------------------------------------------- render

  const canPause = (ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN') && !ui.finishing;

  return (
    <main
      className="benteng-meriam fixed inset-0 z-50 select-none overflow-hidden bg-lava-950 font-sans text-ash-100"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" aria-label="Arena Benteng Meriam" />

      <Hud
        top={layout.safe.top + 8}
        disabled={!canPause}
        timeLeft={ui.timeLeft}
        players={ui.players}
        specialsActive={ui.specialsActive}
        onPause={handlePause}
      />

      {ui.players.map((player) => (
        <div
          key={`${player.id}-${runKey}`}
          className="absolute z-20"
          style={controlPosition(player.id, layout, playerCount)}
        >
          <VirtualJoystick
            onChange={padHandlers[player.id]}
            color={player.color}
            accent={player.deep}
            outline={player.outline}
            size={layout.stickSize}
            disabled={!controlsActive(ui.phase) || !player.alive || Boolean(ui.finishing)}
            ariaLabel={`Analog bidik ${player.name}`}
            slot={player.id}
          />
        </div>
      ))}

      <StartCountdown
        phase={ui.phase}
        countdown={ui.countdown}
        goFlash={ui.goFlash}
        hint={
          <div className="flex flex-col items-center gap-1.5">
            <StartHint>Tahan &amp; geser analog untuk membidik · lepas untuk menembak</StartHint>
            <StartHint>Raksasa 12 HP yang lewat memberi +5 poin</StartHint>
          </div>
        }
      />

      {ui.phase === 'PLAYING' && ui.finishing ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <span className="animate-toast-in border-y-[3px] border-ember-500 bg-lava-950 px-8 py-2 font-display text-[clamp(1.4rem,6vw,2.6rem)] font-extrabold uppercase tracking-[-0.02em] text-ash-100">
            {ui.finishing === 'time'
              ? 'Waktu habis!'
              : ui.finishing === 'survivor'
                ? 'Benteng terakhir bertahan!'
                : 'Semua benteng hancur!'}
          </span>
        </div>
      ) : null}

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

      {ui.phase === 'FINISHED' && ui.result ? (
        <WinBoard result={ui.result} onRestart={handleRestart} onMenu={handleMenu} />
      ) : null}
    </main>
  );
}


