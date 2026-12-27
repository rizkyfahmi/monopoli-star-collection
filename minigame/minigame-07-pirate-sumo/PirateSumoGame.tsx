import { stickCornerOffset, stickSizeFor } from '../../src/utils/joystickLayout';
import {
  AlertCircle,
  Pause,
  Skull,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { getStageSize, toStageInsets } from '../../src/utils/orientation';
import { RematchBanner } from '../RematchBanner';
import { StartCountdown } from '../StartCountdown';
import { PiratePauseMenu } from '../PiratePauseMenu';
import { WinPopup, resolvePlayerColorLabel } from '../WinPopup';
import { PirateSumoAudio } from './audio';
import { PirateSumoEngine } from './engine';
import { PirateSumoRenderer } from './render';
import { SumoPad } from './SumoPad';
import type {
  AimPreview,
  CornerSlot,
  GameEvent,
  PirateSumoUiState,
  PlayerId,
  PushImpulse,
} from './types';

const VOLUME_STORAGE_KEY = 'pirate-sumo:volume';

/** Pemetaan keyboard di komputer mengikuti Panduan Pemain (WASD+F, Panah+Enter, IJKL+O, TFGH+Y). */
const KEY_BINDINGS: Record<PlayerId, { up: string; down: string; left: string; right: string }> = {
  p1: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
  p2: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
  p3: { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL' },
  p4: { up: 'KeyT', down: 'KeyG', left: 'KeyF', right: 'KeyH' },
};

interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface ViewportLayout {
  stickSize: number;
  cornerGap: number;
  compact: boolean;
  safe: SafeInsets;
}

const ZERO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

const readSafeArea = (): SafeInsets => {
  if (typeof document === 'undefined') return ZERO_INSETS;
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
  document.body.appendChild(probe);
  const style = window.getComputedStyle(probe);
  const parse = (val: string): number => {
    const n = Number.parseFloat(val);
    return Number.isFinite(n) ? n : 0;
  };
  const safe: SafeInsets = {
    top: parse(style.paddingTop),
    right: parse(style.paddingRight),
    bottom: parse(style.paddingBottom),
    left: parse(style.paddingLeft),
  };
  probe.remove();
  return safe;
};

const computeLayout = (): ViewportLayout => {
  const { width, height } = getStageSize();
  const safe = toStageInsets(readSafeArea());
  const shortSide = Math.min(width, height);
  const compact = shortSide <= 540;
  const stickSize = stickSizeFor(width, height);
  const cornerGap = stickCornerOffset(width, height, stickSize).x;
  return { stickSize, cornerGap, compact, safe };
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

const padCornerStyle = (corner: CornerSlot, layout: ViewportLayout): CSSProperties => {
  const { safe, cornerGap } = layout;
  switch (corner) {
    case 'top-left':
      return { left: safe.left + cornerGap, top: safe.top + cornerGap };
    case 'top-right':
      return { right: safe.right + cornerGap, top: safe.top + cornerGap };
    case 'bottom-left':
      return { left: safe.left + cornerGap, bottom: safe.bottom + cornerGap };
    case 'bottom-right':
      return { right: safe.right + cornerGap, bottom: safe.bottom + cornerGap };
  }
};

const scoreBadgeStyle = (corner: CornerSlot, layout: ViewportLayout): CSSProperties => {
  const { safe, cornerGap, stickSize } = layout;
  const sideOffset = cornerGap + stickSize + 10;
  switch (corner) {
    case 'top-left':
      return { left: safe.left + sideOffset, top: safe.top + cornerGap + 4 };
    case 'top-right':
      return { right: safe.right + sideOffset, top: safe.top + cornerGap + 4 };
    case 'bottom-left':
      return { left: safe.left + sideOffset, bottom: safe.bottom + cornerGap + 4 };
    case 'bottom-right':
      return { right: safe.right + sideOffset, bottom: safe.bottom + cornerGap + 4 };
  }
};

export default function PirateSumoGame({ players: playerCount }: MiniGameProps) {
  const navigate = useNavigate();
  const [engine] = useState(() => new PirateSumoEngine(playerCount));
  const [renderer] = useState(() => new PirateSumoRenderer());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<PirateSumoAudio | null>(null);
  const audioUnlockedRef = useRef(false);
  const keysDownRef = useRef<Set<string>>(new Set());

  const [ui, setUi] = useState<PirateSumoUiState>(() => engine.getUiState());
  const [layout, setLayout] = useState<ViewportLayout>(() => computeLayout());
  const [volume, setVolume] = useState<number>(() => readStoredVolume());
  const [runKey, setRunKey] = useState(0);

  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const unlockAudio = useCallback(() => {
    if (audioUnlockedRef.current) return;
    const audio = audioRef.current;
    if (!audio) return;
    void audio
      .unlock()
      .then(() => {
        audioUnlockedRef.current = true;
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const audio = new PirateSumoAudio(volumeRef.current);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      if (audioRef.current === audio) audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setVolume(volume);
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, volume.toFixed(2));
    } catch {
      // Abaikan jika storage penuh
    }
  }, [volume]);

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

  // Auto-pause saat tab disembunyikan
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && engine.state.phase === 'PLAYING') {
        engine.setPaused(true);
        setUi(engine.getUiState());
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [engine]);

  // Mode testing keyboard desktop: arahkan dengan tombol lalu dorong
  useEffect(() => {
    const getKeyVector = (id: PlayerId): { x: number; y: number } => {
      const bind = KEY_BINDINGS[id];
      const keys = keysDownRef.current;
      const x = (keys.has(bind.right) ? 1 : 0) - (keys.has(bind.left) ? 1 : 0);
      const y = (keys.has(bind.down) ? 1 : 0) - (keys.has(bind.up) ? 1 : 0);
      const m = Math.hypot(x, y);
      return m > 0 ? { x: x / m, y: y / m } : { x: 0, y: 0 };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      unlockAudio();
      if (e.code === 'Escape' && engine.state.phase !== 'FINISHED') {
        engine.setPaused(engine.state.phase !== 'PAUSED');
        setUi(engine.getUiState());
        return;
      }
      if (e.code.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return;
      keysDownRef.current.add(e.code);

      const actionMap: Record<string, PlayerId> = {
        Enter: 'p2',
        NumpadEnter: 'p2',
        KeyO: 'p3',
        KeyY: 'p4',
      };
      if (engine.playerCount < 4) actionMap.KeyF = 'p1';
      const actionPid = actionMap[e.code];
      if (actionPid) {
        if (e.code === 'Enter' || e.code === 'NumpadEnter') e.preventDefault();
        const fighter = engine.state.fighters.find((f) => f.id === actionPid);
        if (fighter && fighter.alive) {
          const vec = getKeyVector(actionPid);
          const dirX = vec.x !== 0 || vec.y !== 0 ? vec.x : Math.cos(fighter.facingAngle);
          const dirY = vec.x !== 0 || vec.y !== 0 ? vec.y : Math.sin(fighter.facingAngle);
          engine.applyPush(actionPid, { dirX, dirY, power: 0.82 });
          return;
        }
      }

      const ids: PlayerId[] = ['p1', 'p2', 'p3', 'p4'];
      for (const id of ids) {
        const bind = KEY_BINDINGS[id];
        if (
          e.code === bind.up ||
          e.code === bind.down ||
          e.code === bind.left ||
          e.code === bind.right
        ) {
          const vec = getKeyVector(id);
          if (vec.x !== 0 || vec.y !== 0) {
            engine.setAim(id, { active: true, dirX: vec.x, dirY: vec.y, power: 0.78 });
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const actionMap: Record<string, PlayerId> = {
        Enter: 'p2',
        NumpadEnter: 'p2',
        KeyO: 'p3',
        KeyY: 'p4',
      };
      if (engine.playerCount < 4) actionMap.KeyF = 'p1';
      const actionPid = actionMap[e.code];
      if (actionPid) {
        if (e.code === 'Enter' || e.code === 'NumpadEnter') e.preventDefault();
        const fighter = engine.state.fighters.find((f) => f.id === actionPid);
        if (fighter && fighter.alive) {
          const vec = getKeyVector(actionPid);
          const dirX = vec.x !== 0 || vec.y !== 0 ? vec.x : Math.cos(fighter.facingAngle);
          const dirY = vec.x !== 0 || vec.y !== 0 ? vec.y : Math.sin(fighter.facingAngle);
          engine.applyPush(actionPid, { dirX, dirY, power: 0.82 });
          return;
        }
      }

      const ids: PlayerId[] = ['p1', 'p2', 'p3', 'p4'];
      for (const id of ids) {
        const bind = KEY_BINDINGS[id];
        if (
          e.code === bind.up ||
          e.code === bind.down ||
          e.code === bind.left ||
          e.code === bind.right
        ) {
          const prevVec = getKeyVector(id);
          keysDownRef.current.delete(e.code);
          const nextVec = getKeyVector(id);
          if (nextVec.x === 0 && nextVec.y === 0 && (prevVec.x !== 0 || prevVec.y !== 0)) {
            engine.applyPush(id, { dirX: prevVec.x, dirY: prevVec.y, power: 0.78 });
          } else if (nextVec.x !== 0 || nextVec.y !== 0) {
            engine.setAim(id, { active: true, dirX: nextVec.x, dirY: nextVec.y, power: 0.78 });
          }
        }
      }
      keysDownRef.current.delete(e.code);
    };

    const onBlur = () => keysDownRef.current.clear();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [engine, unlockAudio]);

  const handlePause = useCallback(() => {
    if (engine.state.phase === 'FINISHED') return;
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.setPaused(true);
    setUi(engine.getUiState());
  }, [engine, unlockAudio]);

  const handleResume = useCallback(() => {
    unlockAudio();
    audioRef.current?.playUiClick();
    engine.setPaused(false);
    setUi(engine.getUiState());
  }, [engine, unlockAudio]);

  const handleRestart = useCallback(() => {
    unlockAudio();
    audioRef.current?.playUiClick();
    keysDownRef.current.clear();
    engine.restart();
    setRunKey((k) => k + 1);
    setUi(engine.getUiState());
  }, [engine, unlockAudio]);

  const handleMenu = useCallback(() => {
    audioRef.current?.playUiClick();
    navigate('/games');
  }, [navigate]);

  const padAimHandlers = useMemo<Record<PlayerId, (aim: AimPreview) => void>>(() => {
    const make = (id: PlayerId) => (aim: AimPreview) => {
      unlockAudio();
      engine.setAim(id, aim);
    };
    return { p1: make('p1'), p2: make('p2'), p3: make('p3'), p4: make('p4') };
  }, [engine, unlockAudio]);

  const padPushHandlers = useMemo<Record<PlayerId, (imp: PushImpulse) => void>>(() => {
    const make = (id: PlayerId) => (imp: PushImpulse) => {
      unlockAudio();
      engine.applyPush(id, imp);
    };
    return { p1: make('p1'), p2: make('p2'), p3: make('p3'), p4: make('p4') };
  }, [engine, unlockAudio]);

  // Loop utama 60 FPS + penskalaan DPR Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let stageW = 0;
    let stageH = 0;
    let dpr = 1;

    const resizeCanvas = () => {
      const size = getStageSize();
      stageW = Math.max(1, Math.round(size.width));
      stageH = Math.max(1, Math.round(size.height));
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(stageW * dpr);
      canvas.height = Math.round(stageH * dpr);
      canvas.style.width = `${stageW}px`;
      canvas.style.height = `${stageH}px`;
    };

    resizeCanvas();
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(canvas);
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', resizeCanvas);
    window.visualViewport?.addEventListener('resize', resizeCanvas);

    let rafId = 0;
    let lastTime = performance.now();
    let uiClock = 0;
    let lastPhase = engine.state.phase;
    let lastRound = engine.state.round;
    let lastAlive = engine.state.fighters.filter((f) => f.alive).length;

    const playEvents = (events: GameEvent[]) => {
      const audio = audioRef.current;
      if (!audio) return;
      for (const ev of events) {
        if (ev.type === 'countdown') audio.playCountdown(ev.value);
        else if (ev.type === 'go') audio.playGo();
        else if (ev.type === 'push') audio.playPush(ev.power);
        else if (ev.type === 'collide') audio.playCollide(ev.intensity);
        else if (ev.type === 'fall') audio.playSplash();
        else if (ev.type === 'powerup') audio.playPowerUp();
        else if (ev.type === 'round-end') audio.playRoundWin();
        else if (ev.type === 'victory') audio.playVictory();
      }
    };

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      engine.step(dt);
      playEvents(engine.drainEvents());

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderer.render(ctx, stageW, stageH, engine.config, engine.state);

      uiClock += dt;
      const aliveNow = engine.state.fighters.filter((f) => f.alive).length;
      if (
        uiClock >= 0.08 ||
        engine.state.phase !== lastPhase ||
        engine.state.round !== lastRound ||
        aliveNow !== lastAlive
      ) {
        uiClock = 0;
        lastPhase = engine.state.phase;
        lastRound = engine.state.round;
        lastAlive = aliveNow;
        setUi(engine.getUiState());
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', resizeCanvas);
      window.removeEventListener('orientationchange', resizeCanvas);
      window.visualViewport?.removeEventListener('resize', resizeCanvas);
    };
  }, [engine, renderer]);


  const finalWinnerLabel =
    ui.finalWinners.length > 1
      ? `${ui.finalWinners.map((w) => w.colorName.toUpperCase()).join(' & ')} SERI!`
      : ui.finalWinners[0]
        ? resolvePlayerColorLabel(ui.finalWinners[0].color, ui.finalWinners[0].colorName)
        : 'SERI!';

  return (
    <main
      className="pirate-sumo fixed inset-0 z-50 select-none overflow-hidden bg-[#0369A1] text-white"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        aria-label="Arena permainan Pirate Sumo"
      />

      {/* HUD Atas Tengah: Papan Kayu "X / N Pemain Tersisa" + Timer Besar + Ronde + Pause */}
      <div
        className="pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1"
        style={{ top: layout.safe.top + (layout.compact ? 3 : 6) }}
      >
        <div className={`flex items-center ${layout.compact ? 'gap-1' : 'gap-1.5'}`}>
          <div
            className={`sumo-wood-sign flex items-center ${
              layout.compact ? 'gap-1 rounded-full px-2 py-0.5' : 'gap-2 rounded-xl px-3 py-1'
            }`}
            style={layout.compact ? { borderWidth: 1.5 } : { borderWidth: 2 }}
          >
            <div
              className={`flex shrink-0 items-center justify-center rounded-full border border-[#2c1002] bg-[#fef3c7] text-[#1e1b4b] ${
                layout.compact ? 'size-4' : 'size-7'
              }`}
            >
              <Skull className={layout.compact ? 'size-2.5 stroke-[2.3]' : 'size-4 stroke-[2.3]'} aria-hidden />
            </div>
            <div className={layout.compact ? 'flex items-baseline gap-1 leading-none' : 'flex flex-col leading-tight'}>
              <span
                className={`text-center font-extrabold text-[#fffbeb] [text-shadow:0_1.5px_0_#2c1002] ${
                  layout.compact ? 'text-[10px]' : 'text-sm'
                }`}
              >
                {ui.aliveCount}/{ui.totalPlayers}
              </span>
              <span
                className={`font-bold tracking-wide text-[#fde68a] ${
                  layout.compact ? 'text-[8px]' : 'text-[10px]'
                }`}
              >
                Pemain Tersisa
              </span>
            </div>
            <div
              className={`border-l border-[#fef3c7]/25 leading-none ${
                layout.compact ? 'ml-0.5 flex items-baseline gap-1 pl-1.5' : 'ml-0.5 pl-2 text-center leading-tight'
              }`}
            >
              <span
                className={`font-bold uppercase text-[#fde68a] ${
                  layout.compact ? 'text-[8px]' : 'block text-[9px]'
                }`}
              >
                {ui.isTieBreaker ? 'Penentuan' : `Ronde ${ui.round}/${ui.totalRounds}`}
              </span>
              <span
                className={`font-black tabular-nums [text-shadow:0_1.5px_0_#2c1002] ${
                  layout.compact ? 'text-[11px]' : 'block text-base'
                } ${
                  ui.roundTimeLeft <= 5 && ui.phase === 'PLAYING'
                    ? 'text-[#fca5a5]'
                    : 'text-white'
                }`}
              >
                {ui.roundTimeLeft}d
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handlePause}
            disabled={ui.phase === 'FINISHED'}
            aria-label="Jeda permainan"
            className={`pointer-events-auto flex items-center justify-center rounded-full border-2 border-[#2c1002] bg-[#7c350d]/95 text-[#fef3c7] shadow-lg transition hover:brightness-110 active:scale-95 disabled:pointer-events-none disabled:opacity-35 ${
              layout.compact ? 'h-7 w-7' : 'h-9 w-9'
            }`}
          >
            <Pause size={layout.compact ? 12 : 15} />
          </button>
        </div>
      </div>

      {/* Pad Kontrol Sudut & Panel Skor + Avatar (diputar menghadap sisi pemain) */}
      {ui.phase !== 'FINISHED' &&
        ui.fighters.map((fighter) => (
          <div key={`${fighter.id}-${runKey}`}>
            {/* Pad Bulat Multi-Touch */}
            <div className="absolute z-20" style={padCornerStyle(fighter.corner, layout)}>
              <SumoPad
                color={fighter.color}
                deepColor={fighter.deepColor}
                outline={fighter.outline}
                size={layout.stickSize}
                deadZone={engine.config.deadZone}
                swipeSpeedBonus={engine.config.swipeSpeedBonus}
                disabled={!fighter.alive || ui.phase !== 'PLAYING'}
                ariaLabel={`Pad dorong Pemain ${fighter.colorName}`}
                onAimChange={padAimHandlers[fighter.id]}
                onPush={padPushHandlers[fighter.id]}
              />
            </div>

            {/* Panel Skor & Avatar Mini (diputar menghadap sisi pemain) */}
            <div
              className="pointer-events-none absolute z-20"
              style={scoreBadgeStyle(fighter.corner, layout)}
            >
              <div
                style={{
                  transform: `rotate(${fighter.uiRotationDeg}deg)`,
                  borderColor: fighter.color,
                }}
                className={`flex items-center rounded-xl border-2 bg-slate-950/75 shadow-md backdrop-blur-xs transition-opacity ${
                  layout.compact ? 'gap-1 px-1.5 py-0.5' : 'gap-1.5 px-2 py-1'
                } ${
                  fighter.alive ? 'opacity-100' : 'opacity-50 grayscale'
                }`}
              >
                <div
                  className={`flex shrink-0 items-center justify-center rounded-full border-2 border-[#2c1002] shadow-inner ${
                    layout.compact ? 'size-5' : 'size-8'
                  }`}
                  style={{ backgroundColor: fighter.color }}
                >
                  <Skull
                    className={`${layout.compact ? 'size-3' : 'size-4'} text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.6)]`}
                    aria-hidden
                  />
                </div>
                <div className="leading-none">
                  <span
                    className={`block font-extrabold uppercase tracking-wide ${
                      layout.compact ? 'text-[8px]' : 'text-[10px]'
                    }`}
                    style={{ color: fighter.outline }}
                  >
                    {fighter.colorName}
                  </span>
                  <span
                    className={`block font-black tabular-nums text-white ${
                      layout.compact ? 'text-xs' : 'text-base'
                    }`}
                  >
                    {fighter.score} pt
                  </span>
                </div>
              </div>
            </div>
          </div>
        ))}

      {/* Banner Instruksi Bawah (tampil ~5 detik di awal permainan lalu memudar hilang) */}
      <div
        className={`pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 px-3 transition-opacity duration-500 ${
          ui.showHint ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ bottom: layout.safe.bottom + 10 }}
      >
        <div
          className={`sumo-parchment flex items-center rounded-xl text-[#2c1002] ${
            layout.compact ? 'gap-1.5 px-2.5 py-1' : 'gap-2 px-4 py-1.5'
          }`}
        >
          <AlertCircle className={`${layout.compact ? 'size-3.5' : 'size-5'} shrink-0 text-[#dc2626]`} aria-hidden />
          <p className={`whitespace-nowrap font-extrabold ${layout.compact ? 'text-[10px]' : 'text-sm'}`}>
            Dorong lawan keluar dari arena!
          </p>
        </div>
      </div>

      {/* Pengumuman Ronde Penentuan (Rematch khusus pemain yang seri) */}
      {ui.phase === 'COUNTDOWN' && ui.rematchNames ? (
        <RematchBanner names={ui.rematchNames} />
      ) : null}

      {/* Hitungan Mundur 3, 2, 1, GO */}
      <StartCountdown phase={ui.phase} countdown={ui.countdown} goFlash={ui.goFlash} />

      {/* Banner Pemenang Ronde */}
      {ui.phase === 'ROUND_END' && ui.roundSummary ? (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-4">
          <div className="sumo-parchment animate-sumo-pop rounded-2xl px-6 py-4 text-center text-[#2c1002]">
            <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#92400e]">
              {ui.isTieBreaker
                ? 'Ronde Penentuan'
                : `Ronde ${ui.roundSummary.round} dari ${ui.totalRounds}`}
            </p>
            <h2 className="mt-1 text-2xl font-black uppercase tracking-tight sm:text-3xl">
              {ui.roundSummary.winnerColorName
                ? `Pemain ${ui.roundSummary.winnerColorName} Menang!`
                : 'Ronde Seri!'}
            </h2>
            <p className="mt-1 text-xs font-bold text-[#78350f] sm:text-sm">
              {ui.roundSummary.reason === 'closest-center'
                ? 'Waktu habis — paling dekat dengan pusat arena!'
                : ui.roundSummary.reason === 'draw'
                  ? 'Tidak ada poin yang diberikan pada ronde ini.'
                  : `+${engine.config.winPoints} poin kemenangan ronde`}
            </p>
            {ui.roundSummary.bonusWinnerName ? (
              <p className="mt-1 text-xs font-extrabold text-[#b45309]">
                Bonus KO Pertama (+{engine.config.earlyKoBonusPoints}): Pemain{' '}
                {ui.roundSummary.bonusWinnerName}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Modal Jeda */}
      {ui.phase === 'PAUSED' ? (
        <PiratePauseMenu
          volume={volume}
          onResume={handleResume}
          onMenu={handleMenu}
          onRestart={handleRestart}
          onVolumeChange={setVolume}
        />
      ) : null}

      {/* Layar Hasil Akhir */}
      {ui.phase === 'FINISHED' ? (
        <WinPopup
          winnerName={finalWinnerLabel}
          onMenu={handleMenu}
          onRestart={handleRestart}
        />
      ) : null}
    </main>
  );
}
