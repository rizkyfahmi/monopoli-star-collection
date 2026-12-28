import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { getStageSize } from '../../src/utils/orientation';
import { stickSizeFor } from '../../src/utils/joystickLayout';
import { seatFor } from '../../src/utils/playerSetup';
import { PiratePauseMenu } from '../PiratePauseMenu';
import { StartCountdown } from '../StartCountdown';
import { WinPopup } from '../WinPopup';
import { PirateLaneAudio } from './audio';
import { PLAYER_META } from './config';
import { PirateLaneEngine } from './engine';
import { getProceduralUnitIconUrl } from './proceduralAssets';
import { RadialPad } from './RadialPad';
import { PirateLaneRenderer } from './render';
import type { AimPreview } from './render';
import type { PirateLaneUiState, PlayerId, UnitType } from './types';
import { getZoneById, selectTargetZoneByDirection } from './zones';

const PORTRAIT_ICONS: Record<PlayerId, string> = {
  p1: '🏴‍☠️',
  p2: '⚓',
  p3: '🧭',
  p4: '👑',
};

const UNIT_TYPES: readonly UnitType[] = ['infantry', 'cavalry', 'archer'];

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Minigame 17: Pirate Lane Battle (2–4 Pemain, Local Split-Screen Touch-First + Keyboard Fallback).
 */
export default function PirateLaneBattleGame({ players }: MiniGameProps) {
  const activeCount = Math.max(2, Math.min(4, Math.round(players || 4)));
  const navigate = useNavigate();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PirateLaneEngine | null>(null);
  const rendererRef = useRef<PirateLaneRenderer | null>(null);
  const audioRef = useRef<PirateLaneAudio | null>(null);
  const aimPreviewsRef = useRef<Map<PlayerId, string>>(new Map());

  const [padSize, setPadSize] = useState(82);
  const [ui, setUi] = useState<PirateLaneUiState | null>(null);

  const syncUi = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setUi(engine.getUiState());
  }, []);

  // Inisialisasi engine, renderer, dan audio
  useEffect(() => {
    const engine = new PirateLaneEngine(activeCount);
    const renderer = new PirateLaneRenderer();
    const audio = new PirateLaneAudio(0.65);

    engineRef.current = engine;
    rendererRef.current = renderer;
    audioRef.current = audio;
    aimPreviewsRef.current.clear();
    setUi(engine.getUiState());

    return () => {
      audio.dispose();
    };
  }, [activeCount]);

  // Ukuran pad responsif untuk semua HP, tablet/iPad, dan komputer agar kotak HUD tetap di atas analog
  useEffect(() => {
    const updateSize = () => {
      const { width, height } = getStageSize();
      const shortSide = Math.min(width, height);
      if (shortSide < 540) {
        // Di HP, dua pemain atas & bawah berbagi sisi pendek sehingga analog proporsional agar tidak bertabrakan
        setPadSize(Math.round(Math.max(60, Math.min(104, shortSide * 0.215))));
      } else {
        setPadSize(Math.min(144, stickSizeFor(width, height)));
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    window.visualViewport?.addEventListener('resize', updateSize);
    return () => {
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
      window.visualViewport?.removeEventListener('resize', updateSize);
    };
  }, []);

  // Auto-pause saat tab disembunyikan
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && engineRef.current?.state.phase === 'PLAYING') {
        engineRef.current.setPaused(true);
        syncUi();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [syncUi]);

  // Kontrol keyboard komputer mengikuti Panduan Pemain (WASD+F, Panah+Enter, IJKL+O, TFGH+Y)
  useEffect(() => {
    const keysDown = new Set<string>();
    const moveBinds: Record<PlayerId, { up: string; down: string; left: string; right: string }> = {
      p1: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
      p2: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
      p3: { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL' },
      p4: { up: 'KeyT', down: 'KeyG', left: 'KeyF', right: 'KeyH' },
    };

    const getDir = (pid: PlayerId): { x: number; y: number } => {
      const b = moveBinds[pid];
      return {
        x: (keysDown.has(b.right) ? 1 : 0) - (keysDown.has(b.left) ? 1 : 0),
        y: (keysDown.has(b.down) ? 1 : 0) - (keysDown.has(b.up) ? 1 : 0),
      };
    };

    const updateAimPreview = (engine: PirateLaneEngine, pid: PlayerId) => {
      const dir = getDir(pid);
      if (dir.x === 0 && dir.y === 0) {
        aimPreviewsRef.current.delete(pid);
        return;
      }
      const fort = getZoneById(engine.state.zones, `fort-${pid}`);
      const ox = fort?.cx ?? engine.config.worldWidth * 0.5;
      const oy = fort?.cy ?? engine.config.worldHeight * 0.5;
      const tz = selectTargetZoneByDirection(engine.state.zones, pid, ox, oy, dir.x, dir.y);
      if (tz) aimPreviewsRef.current.set(pid, tz.id);
      else aimPreviewsRef.current.delete(pid);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;

      if (e.code === 'Escape') {
        if (engine.state.phase === 'PLAYING' || engine.state.phase === 'PAUSED') {
          engine.setPaused(engine.state.phase === 'PLAYING');
          syncUi();
        }
        return;
      }

      if (e.code.startsWith('Arrow')) e.preventDefault();
      if (engine.state.phase !== 'PLAYING' || e.repeat) return;

      const activeIds = engine.getActivePlayerIds();
      const actionMap: Record<string, PlayerId> = {
        Enter: 'p2',
        NumpadEnter: 'p2',
        KeyO: 'p3',
        KeyY: 'p4',
      };
      if (activeIds.length < 4) actionMap.KeyF = 'p1';
      else actionMap.Space = 'p1';

      const actionPid = actionMap[e.code];
      if (actionPid && activeIds.includes(actionPid)) {
        if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
          e.preventDefault();
        }
        void audioRef.current?.unlock();
        const player = engine.state.players[actionPid];
        const fort = getZoneById(engine.state.zones, `fort-${actionPid}`);
        const dir = getDir(actionPid);
        const dx =
          dir.x !== 0 || dir.y !== 0
            ? dir.x
            : (engine.config.worldWidth * 0.5 - (fort?.cx ?? engine.config.worldWidth * 0.5));
        const dy =
          dir.x !== 0 || dir.y !== 0
            ? dir.y
            : (engine.config.worldHeight * 0.5 - (fort?.cy ?? engine.config.worldHeight * 0.5));
        engine.dispatchByDirection(actionPid, player.selectedType, dx, dy);
        aimPreviewsRef.current.delete(actionPid);
        syncUi();
        return;
      }

      keysDown.add(e.code);
      for (const pid of activeIds) {
        const b = moveBinds[pid];
        if (e.code === b.up || e.code === b.down || e.code === b.left || e.code === b.right) {
          updateAimPreview(engine, pid);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
      const engine = engineRef.current;
      if (!engine || engine.state.phase !== 'PLAYING') return;
      for (const pid of engine.getActivePlayerIds()) {
        const b = moveBinds[pid];
        if (e.code === b.up || e.code === b.down || e.code === b.left || e.code === b.right) {
          updateAimPreview(engine, pid);
        }
      }
    };

    const onBlur = () => {
      keysDown.clear();
      aimPreviewsRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [syncUi]);

  // Loop 60 FPS
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let uiClock = 0;

    const frame = (ts: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      const engine = engineRef.current;
      const renderer = rendererRef.current;
      const canvas = canvasRef.current;
      const stage = stageRef.current;
      if (!engine || !renderer || !canvas || !stage) return;

      engine.step(dt);

      const audio = audioRef.current;
      const events = engine.drainEvents();
      if (audio) {
        for (const ev of events) {
          if (ev.type === 'dispatch') audio.playDispatch();
          else if (ev.type === 'clash') audio.playClash();
          else if (ev.type === 'fortress-hit' || ev.type === 'fortress-destroyed') {
            audio.playFortressHit();
          } else if (ev.type === 'zone-captured') audio.playZoneCapture();
          else if (ev.type === 'tie-breaker' || ev.type === 'match-end') audio.playRoundWin();
        }
      }

      const vw = Math.max(320, stage.clientWidth);
      const vh = Math.max(240, stage.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(vw * dpr);
      const targetH = Math.round(vh * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const previews: AimPreview[] = [];
      for (const [playerId, targetZoneId] of aimPreviewsRef.current.entries()) {
        previews.push({ playerId, targetZoneId });
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderer.render(ctx, vw, vh, engine.config, engine.state, previews);
      }

      uiClock += dt;
      if (events.length > 0 || uiClock >= 0.12) {
        uiClock = 0;
        syncUi();
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [syncUi]);

  const handleAimChange = useCallback(
    (playerId: PlayerId, unitType: UnitType | null, dirX: number, dirY: number) => {
      const engine = engineRef.current;
      if (!engine || !unitType) {
        aimPreviewsRef.current.delete(playerId);
        return;
      }
      const fort = getZoneById(engine.state.zones, `fort-${playerId}`);
      const ox = fort?.cx ?? engine.config.worldWidth * 0.5;
      const oy = fort?.cy ?? engine.config.worldHeight * 0.5;
      const target = selectTargetZoneByDirection(engine.state.zones, playerId, ox, oy, dirX, dirY);
      if (target) {
        aimPreviewsRef.current.set(playerId, target.id);
      } else {
        aimPreviewsRef.current.delete(playerId);
      }
    },
    [],
  );

  const handleCycleUnit = useCallback(
    (playerId: PlayerId) => {
      void audioRef.current?.unlock();
      const engine = engineRef.current;
      if (!engine) return;
      const p = engine.state.players[playerId];
      if (!p || !p.fortressAlive) return;
      const currentIdx = UNIT_TYPES.indexOf(p.selectedType);
      const nextIdx = (currentIdx + 1) % UNIT_TYPES.length;
      p.selectedType = UNIT_TYPES[nextIdx];
      syncUi();
    },
    [syncUi],
  );

  const handleDispatch = useCallback(
    (playerId: PlayerId, unitType: UnitType, dirX: number, dirY: number) => {
      void audioRef.current?.unlock();
      aimPreviewsRef.current.delete(playerId);
      engineRef.current?.dispatchByDirection(playerId, unitType, dirX, dirY);
      syncUi();
    },
    [syncUi],
  );

  const handleRestart = () => {
    void audioRef.current?.unlock();
    aimPreviewsRef.current.clear();
    engineRef.current?.restartMatch(activeCount);
    syncUi();
  };

  const handleTogglePause = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setPaused(engine.state.phase === 'PLAYING');
    syncUi();
  };

  const handleBackToMenu = () => {
    navigate('/games');
  };

  const activeMetas = (ui
    ? PLAYER_META.filter((m) => ui.players[m.id].active)
    : PLAYER_META.slice(0, activeCount)
  ).map((m) => {
    const slotNum = Number(m.id.slice(1));
    const corner = seatFor(`player-${slotNum}`, activeCount) ?? m.corner;
    const hudRotationDeg = corner.startsWith('top') ? 180 : 0;
    return { ...m, corner, hudRotationDeg };
  });
  const matchWinnerMeta = ui?.matchWinnerId
    ? PLAYER_META.find((m) => m.id === ui.matchWinnerId) ?? PLAYER_META[0]
    : PLAYER_META[0];
  const tiedLabels = ui
    ? ui.tieBreakerPlayers
        .map((id) => PLAYER_META.find((m) => m.id === id))
        .filter((m): m is (typeof PLAYER_META)[number] => Boolean(m))
        .map((m) => `${m.label} (${m.colorName})`)
        .join(' vs ')
    : '';

  return (
      <div ref={stageRef} className="pirate-lane-battle">
        <canvas ref={canvasRef} className="plb-canvas" />

        {/* Timer Tengah Atas (tanpa nomor ronde, hanya tampilkan badge jika masuk Babak Penentuan) */}
        {ui ? (
          <div className="plb-timer-bar">
            {ui.isTieBreaker ? (
              <span className="plb-round-chip">⚔️ Babak Penentuan</span>
            ) : null}
            <span className="plb-timer-clock" aria-live="off">
              ⏱ {formatClock(ui.roundTimeLeft)}
            </span>
            <button
              type="button"
              onClick={handleTogglePause}
              className="plb-pause-btn"
              aria-label="Jeda permainan"
            >
              ⏸
            </button>
          </div>
        ) : null}

        {/* Sudut HUD & Pad untuk pemain aktif (dirotasi agar tiap pemain membaca dari sisinya) */}
        {ui
          ? activeMetas.map((meta) => {
              const p = ui.players[meta.id];
              const padActive = ui.phase === 'PLAYING' && p.fortressAlive;
              const cdRatio = p.maxCooldown > 0 ? p.cooldown / p.maxCooldown : 0;

              return (
                <div
                  key={meta.id}
                  className={`plb-corner plb-corner--${meta.corner}`}
                  style={{ transform: `rotate(${meta.hudRotationDeg}deg)` }}
                >
                  <div
                    className="plb-hud-card"
                    style={{
                      borderColor: p.fortressAlive ? meta.color : '#64748B',
                      opacity: p.fortressAlive ? 1 : 0.65,
                    }}
                  >
                    <div className="plb-hud-head">
                      <div
                        className="plb-portrait"
                        style={{ backgroundColor: meta.deepColor }}
                        aria-hidden="true"
                      >
                        {PORTRAIT_ICONS[meta.id]}
                      </div>
                      <span
                        className="plb-player-badge"
                        style={{ backgroundColor: p.fortressAlive ? meta.color : '#475569' }}
                      >
                        {meta.label}
                      </span>
                      <span className="plb-score-mini" title="Wilayah Dikuasai">
                        {p.fortressAlive ? `🏴 ${p.zonesControlled}` : 'MATI'}
                      </span>
                    </div>

                    <div className="plb-unit-strip" aria-label={`Jenis pasukan ${meta.label}`}>
                      {UNIT_TYPES.map((ut) => (
                        <div
                          key={ut}
                          className={`plb-unit-chip ${
                            p.selectedType === ut ? 'plb-unit-chip--active' : ''
                          }`}
                        >
                          <img
                            src={getProceduralUnitIconUrl(meta.id, ut)}
                            alt={ut}
                            className="plb-unit-img"
                            draggable={false}
                          />
                        </div>
                      ))}
                    </div>

                    <div className="plb-stats-line">
                      <span>Wilayah: {p.zonesControlled}</span>
                      <span>HP: {p.fortressAlive ? Math.ceil(p.fortressHp) : '0'}</span>
                    </div>
                  </div>

                  <RadialPad
                    meta={meta}
                    selectedType={p.selectedType}
                    size={padSize}
                    disabled={!padActive}
                    cooldownRatio={cdRatio}
                    cooldownSecondsLeft={p.cooldown}
                    reserve={Math.floor(p.reserve)}
                    onCycleUnit={() => handleCycleUnit(meta.id)}
                    onAimChange={(ut, dx, dy) => handleAimChange(meta.id, ut, dx, dy)}
                    onDispatch={(ut, dx, dy) => handleDispatch(meta.id, ut, dx, dy)}
                  />
                </div>
              );
            })
          : null}

        {ui ? (
          <StartCountdown
            phase={ui.phase}
            countdown={ui.countdown}
            goFlash={ui.goFlash}
          />
        ) : null}

        {/* Banner Pengumuman Seri -> Tambah 1 Ronde Penentuan */}
        {ui?.phase === 'TIE_BREAKER_BANNER' ? (
          <div className="plb-banner-overlay" role="status">
            <div className="plb-banner-card">
              <h2 className="plb-banner-title">Wilayah Seri!</h2>
              <p className="plb-banner-sub">
                Tambahan 1 ronde penentuan untuk {tiedLabels}!
              </p>
            </div>
          </div>
        ) : null}

        {/* Modal Jeda */}
        {ui?.phase === 'PAUSED' ? (
          <PiratePauseMenu
            onResume={handleTogglePause}
            onRestart={handleRestart}
            onMenu={handleBackToMenu}
          />
        ) : null}

        {/* Hasil Akhir Pertandingan */}
        {ui?.phase === 'MATCH_END' ? (
          <WinPopup
            winnerName={`PLAYER ${matchWinnerMeta.colorName.toUpperCase()}`}
            onMenu={handleBackToMenu}
            onRestart={handleRestart}
          />
        ) : null}
      </div>
  );
}
