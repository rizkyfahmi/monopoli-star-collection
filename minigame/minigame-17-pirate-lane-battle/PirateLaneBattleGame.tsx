import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import LandscapeStage from '../../src/components/LandscapeStage';
import type { MiniGameProps } from '../../src/types';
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

  // Ukuran pad responsif
  useEffect(() => {
    const updateSize = () => {
      const minSide = Math.min(window.innerWidth, window.innerHeight);
      setPadSize(Math.round(Math.max(66, Math.min(92, minSide * 0.16))));
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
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

  // Keyboard fallback untuk testing desktop (konfigurasi di config.ts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const engine = engineRef.current;
      if (!engine) return;

      if (k === 'escape') {
        if (engine.state.phase === 'PLAYING' || engine.state.phase === 'PAUSED') {
          engine.setPaused(engine.state.phase === 'PLAYING');
          syncUi();
        }
        return;
      }

      if (engine.state.phase !== 'PLAYING') return;

      for (const pid of engine.getActivePlayerIds()) {
        const bind = engine.config.keyboardBindings[pid];
        if (!bind) continue;
        if (k === bind.aimPrev) {
          engine.cycleKeyboardAim(pid, -1);
          const tz = engine.getKeyboardTargetZone(pid);
          if (tz) aimPreviewsRef.current.set(pid, tz.id);
          syncUi();
          return;
        }
        if (k === bind.aimNext) {
          engine.cycleKeyboardAim(pid, 1);
          const tz = engine.getKeyboardTargetZone(pid);
          if (tz) aimPreviewsRef.current.set(pid, tz.id);
          syncUi();
          return;
        }
        let unitType: UnitType | null = null;
        if (k === bind.infantry) unitType = 'infantry';
        else if (k === bind.cavalry) unitType = 'cavalry';
        else if (k === bind.archer) unitType = 'archer';

        if (unitType) {
          void audioRef.current?.unlock();
          const tz = engine.getKeyboardTargetZone(pid);
          if (tz) {
            engine.dispatchTroops(pid, unitType, tz.id);
            aimPreviewsRef.current.delete(pid);
            syncUi();
          }
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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

  const activeMetas = ui
    ? PLAYER_META.filter((m) => ui.players[m.id].active)
    : PLAYER_META.slice(0, activeCount);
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
    <LandscapeStage>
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

                    <div className="plb-unit-strip">
                      {UNIT_TYPES.map((ut) => (
                        <button
                          key={ut}
                          type="button"
                          disabled={!p.fortressAlive}
                          onClick={() => {
                            if (engineRef.current && p.fortressAlive) {
                              engineRef.current.state.players[meta.id].selectedType = ut;
                              syncUi();
                            }
                          }}
                          className={`plb-unit-chip ${
                            p.selectedType === ut ? 'plb-unit-chip--active' : ''
                          }`}
                          aria-label={`${meta.label} pilih ${ut}`}
                        >
                          <img
                            src={getProceduralUnitIconUrl(meta.id, ut)}
                            alt=""
                            className="plb-unit-img"
                            draggable={false}
                          />
                        </button>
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
          <div className="plb-pause-overlay" role="dialog" aria-modal="true" aria-label="Permainan Dijeda">
            <div className="plb-pause-card">
              <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 900 }}>Permainan Dijeda</h2>
              <button
                type="button"
                onClick={handleTogglePause}
                className="plb-pause-btn-item plb-pause-btn-item--primary"
              >
                ▶ Lanjutkan
              </button>
              <button type="button" onClick={handleRestart} className="plb-pause-btn-item">
                🔄 Ulangi Pertandingan
              </button>
              <button type="button" onClick={handleBackToMenu} className="plb-pause-btn-item">
                🗺️ Kembali ke Menu
              </button>
            </div>
          </div>
        ) : null}

        {/* Hasil Akhir Pertandingan */}
        {ui?.phase === 'MATCH_END' ? (
          <WinPopup
            winnerName={`PLAYER ${matchWinnerMeta.colorName.toUpperCase()}`}
            description={
              ui.winReason === 'last-survivor'
                ? 'Menang otomatis sebagai satu-satunya benteng yang masih bertahan!'
                : `Menang dengan menguasai ${ui.players[matchWinnerMeta.id].zonesControlled} wilayah saat waktu habis!`
            }
            continueLabel="Main Lagi"
            onContinue={handleRestart}
            backLabel="Kembali ke Menu"
            onBack={handleBackToMenu}
          />
        ) : null}
      </div>
    </LandscapeStage>
  );
}
