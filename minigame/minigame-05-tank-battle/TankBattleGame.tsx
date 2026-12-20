import {
  Clock,
  Crosshair,
  Flame,
  Menu as MenuIcon,
  MoveUp,
  Music,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { RematchBanner } from '../RematchBanner';
import { stageScale } from '../../src/utils/joystickLayout';
import { drawCinematic } from '../cinematic';
import { createQualityGovernor } from '../renderQuality';
import { StartCountdown } from '../StartCountdown';
import { ActionButton } from './ActionButton';
import { TankBattleAudio } from './audio';
import { TankBattleEngine, createDefaultInput } from './engine';
import { useBotDriver } from '../../src/bot/useBot';
import { TankBattleRenderer } from './render';
import type { GameEvent, GameInput, PlayerHudInfo, PlayerId, TankBattleUiState } from './types';
import { usePlayerInput } from '../input';
import type { PlayerInputController } from '../input';

const VOLUME_STORAGE_KEY = 'tank-battle:volume';
const MUSIC_STORAGE_KEY = 'tank-battle:music';
const PLAYER_IDS: readonly PlayerId[] = ['player-1', 'player-2', 'player-3', 'player-4'];

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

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

const readStoredMusic = (): boolean => {
  try {
    return window.localStorage.getItem(MUSIC_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
};

interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface ViewportLayout {
  buttonSize: number;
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
  // Tombol aksi dibuat besar supaya mudah dijangkau ibu jari di layar landscape.
  const buttonSize = Math.round(clamp(Math.min(width, height) * 0.24, 78, 150) * stageScale(width, height));
  const gap = Math.round(14 * stageScale(width, height));
  const boardInsets = portrait
    ? {
        top: safe.top + buttonSize + gap,
        right: safe.right,
        bottom: safe.bottom + buttonSize + gap,
        left: safe.left,
      }
    : {
        top: safe.top + Math.round(54 * stageScale(width, height)),
        right: safe.right + buttonSize + gap,
        bottom: safe.bottom + 10,
        left: safe.left + buttonSize + gap,
      };
  return { buttonSize, safe, boardInsets };
};

/** Pojok tiap pemain sama dengan pojok pangkalan tank-nya. */
const controlPosition = (playerId: PlayerId, layout: ViewportLayout, playerCount: number): CSSProperties => {
  const margin = 8;
  if (playerCount === 2 && playerId === 'player-2') {
    return { right: layout.safe.right + margin, bottom: layout.safe.bottom + margin };
  }
  if (playerId === 'player-1') return { left: layout.safe.left + margin, top: layout.safe.top + margin };
  if (playerId === 'player-2') return { right: layout.safe.right + margin, top: layout.safe.top + margin };
  if (playerId === 'player-3') return { left: layout.safe.left + margin, bottom: layout.safe.bottom + margin };
  return { right: layout.safe.right + margin, bottom: layout.safe.bottom + margin };
};

const formatPercent = (volume: number): string => `${Math.round(volume * 100)}%`;

const formatClock = (seconds: number): string => {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

export default function TankBattleGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();

  const engineRef = useRef<TankBattleEngine | null>(null);
  if (engineRef.current === null) {
    engineRef.current = new TankBattleEngine(playerCount);
  }
  const engine = engineRef.current;

  const rendererRef = useRef<TankBattleRenderer | null>(null);
  if (rendererRef.current === null) {
    rendererRef.current = new TankBattleRenderer();
  }
  const renderer = rendererRef.current;

  const [ui, setUi] = useState<TankBattleUiState>(() => engine.getUiState());
  const [volume, setVolume] = useState<number>(readStoredVolume);
  const [musicOn, setMusicOn] = useState<boolean>(readStoredMusic);
  const [layout, setLayout] = useState<ViewportLayout>(computeLayout);
  const [releaseToken, setReleaseToken] = useState(0);

  const audioRef = useRef<TankBattleAudio | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputRef = useRef<GameInput>(createDefaultInput());
  const controllerRef = useRef<PlayerInputController | null>(null);
  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>).
  const botRef = useBotDriver(() => import('./bot'));
  const botPadsRef = useRef<Record<string, { x: number; y: number }>>({});
  const audioUnlockedRef = useRef(false);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const musicOnRef = useRef(musicOn);
  musicOnRef.current = musicOn;

  useEffect(() => {
    const audio = new TankBattleAudio(volumeRef.current, musicOnRef.current);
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
      // Storage bisa tidak tersedia; sesi berjalan tetap bekerja.
    }
  }, [volume]);

  useEffect(() => {
    audioRef.current?.setMusicEnabled(musicOn);
    try {
      window.localStorage.setItem(MUSIC_STORAGE_KEY, musicOn ? 'on' : 'off');
    } catch {
      // Abaikan.
    }
  }, [musicOn]);

  // Musik hanya berjalan saat pertandingan hidup; berhenti saat pause dan papan kemenangan.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if ((ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN') && musicOn) audio.startMusic();
    else audio.stopMusic();
  }, [ui.phase, musicOn]);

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

  const resetInput = useCallback(() => {
    controllerRef.current?.reset();
    for (const id of PLAYER_IDS) inputRef.current.held[id] = false;
    setReleaseToken((token) => token + 1);
  }, []);

  const unlockAudio = useCallback(() => {
    if (audioUnlockedRef.current) return;
    audioUnlockedRef.current = true;
    void audioRef.current?.unlock();
  }, []);

  const handleActionDown = useCallback((playerId: PlayerId) => {
    inputRef.current.held[playerId] = true;
  }, []);

  const handleActionUp = useCallback((playerId: PlayerId) => {
    inputRef.current.held[playerId] = false;
  }, []);

  const handleActionPress = useCallback(
    (playerId: PlayerId) => {
      unlockAudio();
      inputRef.current.presses[playerId] += 1;
    },
    [unlockAudio],
  );

  // Keyboard (Spasi/Enter) dan tombol aksi sentuh berbagi satu lapisan input per pemain.
  // Tahan = maju (held), setiap tekanan baru = tembak (presses), termasuk saat sumber lain ditahan.
  const input = usePlayerInput({
    enabled: ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN',
    playerCount,
    onAction: (id, down) => {
      if (down) handleActionDown(id as PlayerId);
      else handleActionUp(id as PlayerId);
    },
    onActionPress: (id) => handleActionPress(id as PlayerId),
    onActivity: unlockAudio,
  });
  controllerRef.current = input;

  const beginMatch = useCallback(() => {
    engine.restart();
    resetInput();
    setUi(engine.getUiState());
  }, [engine, resetInput]);

  const handlePause = useCallback(() => {
    const phase = engine.state.phase;
    if (phase !== 'PLAYING' && phase !== 'COUNTDOWN') return;
    engine.pause();
    resetInput();
    audioRef.current?.playUiClick();
    setUi(engine.getUiState());
  }, [engine, resetInput]);

  const handleResume = useCallback(() => {
    engine.resume();
    audioRef.current?.playUiClick();
    setUi(engine.getUiState());
  }, [engine]);

  // Menu = kembali ke daftar mini game.
  const handleMenu = useCallback(() => {
    resetInput();
    navigate('/games');
  }, [navigate, resetInput]);

  // Game memakai layar penuh, jadi halaman di belakangnya tidak boleh ikut bergulir.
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
    if (clamped > 0) void audio.unlock();
  }, []);

  useEffect(() => {
    window.addEventListener('blur', resetInput);
    return () => window.removeEventListener('blur', resetInput);
  }, [resetInput]);

  useEffect(() => {
    const handleVisibility = () => {
      resetInput();
      const phase = engine.state.phase;
      if (document.hidden && (phase === 'PLAYING' || phase === 'COUNTDOWN')) {
        engine.pause();
        setUi(engine.getUiState());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [engine, resetInput]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    let animationFrame = 0;
    let previous = performance.now();
    let lastUiUpdate = previous;
    let lastUiPhase = engine.state.phase;
    let lastDriveSound = 0;
    let lastRicochetSound = 0;
    let lastCrumbleSound = 0;
    let viewport = { width: 0, height: 0, dpr: 1 };

    const quality = createQualityGovernor();
    const resizeCanvas = () => {
      const dpr = quality.dpr(canvas.clientWidth, canvas.clientHeight);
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

    const playEvent = (event: GameEvent, now: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      switch (event.type) {
        case 'countdown':
          audio.playCountdown(event.value);
          break;
        case 'go':
          audio.playGo();
          break;
        case 'shoot':
          audio.playShoot();
          audio.playRecoil();
          break;
        case 'dry':
          audio.playDry();
          break;
        case 'reload':
          audio.playReload();
          break;
        case 'drive':
          if (now - lastDriveSound > 110) {
            audio.playDrive();
            lastDriveSound = now;
          }
          break;
        case 'hit':
          audio.playHit();
          break;
        case 'ricochet':
          if (now - lastRicochetSound > 70) {
            audio.playRicochet();
            lastRicochetSound = now;
          }
          break;
        case 'explode':
          audio.playExplosion();
          break;
        case 'fall':
          audio.playFall();
          break;
        case 'sudden-death':
          audio.playSuddenDeath();
          break;
        case 'crumble':
          if (now - lastCrumbleSound > 350) {
            audio.playCrumble();
            lastCrumbleSound = now;
          }
          break;
        case 'victory':
          audio.playVictory();
          break;
        default:
          break;
      }
    };

    const frame = (now: number) => {
      if (quality.tick(now)) resizeCanvas();
      const delta = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      if (botRef.current) {
        // Kanal bot: x = tombol ditahan, y = ketukan baru (sama seperti menekan tombol aksi).
        botRef.current(engine.state, botPadsRef.current, delta);
        for (const id of PLAYER_IDS) {
          const pad = botPadsRef.current[id];
          if (!pad) continue;
          inputRef.current.held[id] = pad.x > 0.5;
          if (pad.y > 0.5) inputRef.current.presses[id] += 1;
        }
      }
      const events = engine.update(delta, inputRef.current);
      for (const event of events) playEvent(event, now);

      const activeLayout = layoutRef.current;
      renderer.draw(context, engine.state, {
        width: viewport.width,
        height: viewport.height,
        dpr: viewport.dpr,
        time: now / 1000,
        topInset: activeLayout.boardInsets.top,
        bottomInset: activeLayout.boardInsets.bottom,
        leftInset: activeLayout.boardInsets.left,
        rightInset: activeLayout.boardInsets.right,
      });
      if (quality.level === 0) drawCinematic(context, canvas);

      const phase = engine.state.phase;
      const isLive = phase === 'PLAYING' || phase === 'COUNTDOWN';
      if (phase !== lastUiPhase || (isLive && now - lastUiUpdate >= 80) || (events.length > 0 && isLive)) {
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

  const canInterrupt = ui.phase === 'PLAYING' || ui.phase === 'COUNTDOWN';
  const winner = ui.winnerId ? (ui.players.find((player) => player.id === ui.winnerId) ?? null) : null;
  const winnerColor = winner?.color ?? '#FFB13D';
  const winnerOutline = winner?.outline ?? '#FFE8C2';
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  const buttonFor = (player: PlayerHudInfo) => (
    <div key={player.id} className="absolute z-20" style={controlPosition(player.id, layout, playerCount)}>
      <ActionButton
        color={player.color}
        deepColor={player.deepColor}
        outline={player.outline}
        label={player.shortName}
        size={layout.buttonSize}
        hp={player.hp}
        maxHp={player.maxHp}
        ammo={player.ammo}
        maxAmmo={player.maxAmmo}
        eliminated={!player.alive}
        releaseToken={releaseToken}
        onPress={() => controllerRef.current?.setAnalogAction(player.id, true)}
        onRelease={() => controllerRef.current?.setAnalogAction(player.id, false)}
        ariaLabel={`Tombol tembak dan maju ${player.name}`}
      />
    </div>
  );

  return (
    <main
      className="tank-battle fixed inset-0 z-50 select-none overflow-hidden bg-lava-950 font-sans text-ash-100"
      onPointerDownCapture={unlockAudio}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" aria-label="Arena pertempuran tank" />

      <div className="absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-2" style={{ top: layout.safe.top + 8 }}>
        <button
          type="button"
          onClick={handlePause}
          disabled={!canInterrupt}
          aria-label="Jeda permainan"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.12] bg-lava-950/55 text-ash-200 backdrop-blur-md transition-colors hover:border-white/30 hover:text-ash-100 disabled:pointer-events-none disabled:opacity-25 sm:h-11 sm:w-11"
        >
          <Pause size={18} />
        </button>
        <div className="pointer-events-none flex h-10 items-center gap-1.5 rounded-full border border-white/[0.12] bg-lava-950/55 px-3 font-display text-sm font-extrabold tabular-nums text-ash-100 backdrop-blur-md sm:h-11">
          <Clock size={14} className="text-ember-400" />
          {formatClock(ui.elapsed)}
        </div>
        {ui.suddenDeath ? (
          <div className="pointer-events-none flex h-10 animate-pulse items-center gap-1.5 rounded-full border border-red-400/60 bg-red-950/80 px-3 text-[11px] font-extrabold uppercase tracking-[0.12em] text-red-200 sm:h-11">
            <Flame size={14} />
            Arena menyusut
          </div>
        ) : null}
      </div>

      {ui.players.map(buttonFor)}

      {ui.phase === 'COUNTDOWN' && ui.rematch ? <RematchBanner names={ui.rematch} /> : null}

      <StartCountdown
        phase={ui.phase}
        countdown={ui.countdown}
        goFlash={ui.goFlash}
        hint={
          <div className="flex flex-wrap items-center justify-center gap-2 px-4 text-[11px] font-bold uppercase tracking-[0.12em] text-ash-100">
            <span className="flex items-center gap-1.5 border border-white/[0.18] bg-lava-950/80 px-3 py-1.5">
              <Crosshair size={13} className="text-ember-400" />
              Tap = tembak
            </span>
            <span className="flex items-center gap-1.5 border border-white/[0.18] bg-lava-950/80 px-3 py-1.5">
              <MoveUp size={13} className="text-ember-400" />
              Tahan = maju
            </span>
          </div>
        }
      />

      {ui.phase === 'PAUSED' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/65 px-4 py-6 backdrop-blur-sm">
          <div className="w-full max-w-xs border border-white/[0.12] bg-[linear-gradient(160deg,rgba(44,25,21,0.98),rgba(15,8,7,0.99))] px-5 py-6 shadow-[0_28px_80px_rgba(0,0,0,0.7)]">
            <h2 className="text-center font-display text-3xl font-extrabold uppercase tracking-[-0.03em] text-ash-100">Jeda</h2>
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
                onClick={beginMatch}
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
                <span className="font-display text-sm font-bold tabular-nums text-ash-100">{formatPercent(volume)}</span>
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
              <button
                type="button"
                role="switch"
                aria-checked={musicOn}
                onClick={() => setMusicOn((value) => !value)}
                className="mt-4 flex w-full items-center justify-between gap-3 border border-white/[0.12] bg-white/[0.04] px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ash-300/80 transition-colors hover:border-white/[0.28]"
              >
                <span className="flex items-center gap-2">
                  <Music size={14} className="text-ember-400" />
                  Musik latar
                </span>
                <span
                  className={`font-display text-[11px] font-extrabold tracking-[0.1em] ${musicOn ? 'text-emerald-300' : 'text-red-300'}`}
                >
                  {musicOn ? 'Hidup' : 'Mati'}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {ui.phase === 'GAME_OVER' ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/70 px-4 py-6 backdrop-blur-sm">
          <div className="w-full max-w-md">
            <div
              className="animate-banner-in -rotate-3 border-y-[3px] bg-[linear-gradient(140deg,rgba(56,31,25,0.99),rgba(15,8,8,0.99))] px-5 py-6 text-center shadow-[0_30px_80px_rgba(0,0,0,0.7)] sm:px-8 sm:py-8"
              style={{
                borderColor: winnerColor,
                boxShadow: `inset 0 0 0 1px ${winnerColor}35, 0 30px 80px rgba(0,0,0,0.65), 0 0 60px ${winnerColor}22`,
              }}
            >
              <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border-2"
                style={{
                  borderColor: `${winnerOutline}66`,
                  background: `radial-gradient(circle at 35% 25%, ${winnerColor}44, rgba(10,5,5,0.6))`,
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

            {ui.standings.length > 0 ? (
              <ol className="mt-5 flex flex-col gap-1.5">
                {ui.standings.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center gap-3 border border-white/[0.12] bg-lava-950/80 px-3 py-2"
                    style={row.isWinner ? { borderColor: row.color } : undefined}
                  >
                    <span className="w-5 text-center font-display text-sm font-extrabold tabular-nums text-ash-300">{row.rank}</span>
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: row.color }} />
                    <span className="flex-1 font-display text-sm font-extrabold uppercase tracking-[0.04em] text-ash-100">{row.name}</span>
                    {row.isWinner ? (
                      <Trophy size={14} style={{ color: row.outline }} />
                    ) : row.cause === 'fell' ? (
                      <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ash-300">Jatuh</span>
                    ) : (
                      <Skull size={14} className="text-ash-300" />
                    )}
                    <span className="w-16 text-right font-display text-sm font-bold tabular-nums text-ash-100">
                      {row.survivedSeconds.toFixed(1)} dtk
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={beginMatch}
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




