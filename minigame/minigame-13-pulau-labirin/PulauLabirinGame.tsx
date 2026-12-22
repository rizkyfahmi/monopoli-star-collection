import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import pulauLabirinMapImg from '../../src/assets/pulau-labirin-map.jpg';
import LandscapeStage from '../../src/components/LandscapeStage';
import type { MiniGameProps } from '../../src/types';
import { WinPopup } from '../WinPopup';
import { PulauLabirinAudio } from './audio';
import { PULAU_LABIRIN_CONFIG } from './config';
import { createEmptyInputs, PulauLabirinEngine } from './engine';
import { buildMapMaskFromImage } from './mapMask';
import { MoveAnalog } from './MoveAnalog';
import { PulauLabirinRenderer } from './render';
import { PIRATE_VARIANTS } from './types';
import type { InputMap, PirateVariantId, PulauLabirinUiState } from './types';

function formatTime(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Minigame 13: Pulau Labirin Bajak Laut (2–4 Pemain).
 * - Map ditampilkan utuh penuh layar (tanpa zoom).
 * - Jumlah pemain & analog di sudut layar mengikuti jumlah pemain yang dipilih di menu utama.
 */
export default function PulauLabirinGame({ players }: MiniGameProps) {
  const activeCount = Math.max(2, Math.min(4, Math.round(players || 2)));
  const navigate = useNavigate();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapImgRef = useRef<HTMLImageElement | null>(null);
  const engineRef = useRef<PulauLabirinEngine | null>(null);
  const rendererRef = useRef<PulauLabirinRenderer | null>(null);
  const audioRef = useRef<PulauLabirinAudio | null>(null);

  const analogInputsRef = useRef<InputMap>(createEmptyInputs());
  const keysRef = useRef<Set<string>>(new Set());
  const debugMaskRef = useRef(false);
  const compassTapRef = useRef({ count: 0, lastAt: 0 });

  const [controlSize, setControlSize] = useState(108);
  const [ui, setUi] = useState<PulauLabirinUiState>({
    phase: 'PLAYING',
    playerCount: activeCount,
    keyHolders: [],
    keysOnGround: PULAU_LABIRIN_CONFIG.keyCount,
    winnerVariant: null,
    openedCount: 0,
    totalChests: PULAU_LABIRIN_CONFIG.chestCount,
    elapsedSeconds: 0,
    debugMask: false,
    aliveMap: { red: true, yellow: true, green: true, blue: true },
  });

  const syncUi = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    setUi(engine.getUiState(debugMaskRef.current));
  }, []);

  // Inisialisasi aset peta pulau-labirin-map.jpg, collision mask ketat, engine, renderer, dan audio
  useEffect(() => {
    const cfg = PULAU_LABIRIN_CONFIG;
    const engine = new PulauLabirinEngine(activeCount);
    const renderer = new PulauLabirinRenderer();
    const audio = new PulauLabirinAudio(0.75);

    engineRef.current = engine;
    rendererRef.current = renderer;
    audioRef.current = audio;

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      mapImgRef.current = img;
      const mask = buildMapMaskFromImage(img, cfg);
      engine.setMask(mask);
      syncUi();
    };
    img.src = pulauLabirinMapImg;

    return () => {
      cancelled = true;
      audio.dispose();
    };
  }, [activeCount, syncUi]);

  // Ukuran analog responsif mengikuti ukuran layar
  useEffect(() => {
    const updateSize = () => {
      const minSide = Math.min(window.innerWidth, window.innerHeight);
      setControlSize(Math.round(Math.max(84, Math.min(120, minSide * 0.21))));
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Auto-pause saat pengguna berpindah tab
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && engineRef.current?.state.phase === 'PLAYING') {
        engineRef.current.setPaused(true);
        syncUi();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [syncUi]);

  // Kontrol keyboard desktop (P1 WASD, P2 Panah, P3 IJKL, P4 TFGH, M debug mask, Esc jeda)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      if (k === 'm') {
        debugMaskRef.current = !debugMaskRef.current;
        syncUi();
        return;
      }
      if (k === 'escape') {
        const engine = engineRef.current;
        if (engine && (engine.state.phase === 'PLAYING' || engine.state.phase === 'PAUSED')) {
          engine.setPaused(engine.state.phase === 'PLAYING');
          syncUi();
        }
        return;
      }
      keysRef.current.add(k);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [syncUi]);

  // Loop 60 FPS: simulasi multi-pemain + render full-view map tanpa zoom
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

      const keys = keysRef.current;
      const a = analogInputsRef.current;
      const inputs: InputMap = {
        red: {
          x: a.red.x + (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0),
          y: a.red.y + (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0),
        },
        yellow: {
          x: a.yellow.x + (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0),
          y: a.yellow.y + (keys.has('arrowdown') ? 1 : 0) - (keys.has('arrowup') ? 1 : 0),
        },
        green: {
          x: a.green.x + (keys.has('l') ? 1 : 0) - (keys.has('j') ? 1 : 0),
          y: a.green.y + (keys.has('k') ? 1 : 0) - (keys.has('i') ? 1 : 0),
        },
        blue: {
          x: a.blue.x + (keys.has('h') ? 1 : 0) - (keys.has('f') ? 1 : 0),
          y: a.blue.y + (keys.has('g') ? 1 : 0) - (keys.has('t') ? 1 : 0),
        },
      };

      engine.step(dt, inputs);

      const audio = audioRef.current;
      const events = engine.drainEvents();
      const shouldSyncUi = events.length > 0;
      if (audio) {
        for (const ev of events) {
          if (ev.type === 'step') audio.playStep(ev.surface);
          else if (ev.type === 'pickup-key') audio.playKeyPickup();
          else if (ev.type === 'need-key') audio.playNeedKey();
          else if (ev.type === 'open-chest') audio.playChestOpen();
          else if (ev.type === 'explode') audio.playExplosion();
          else if (ev.type === 'win') audio.playWin();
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

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderer.render(
          ctx,
          vw,
          vh,
          mapImgRef.current,
          engine.getMask(),
          engine.config,
          engine.state,
          debugMaskRef.current,
        );
      }

      uiClock += dt;
      if (shouldSyncUi || uiClock >= 0.16) {
        uiClock = 0;
        syncUi();
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [syncUi]);

  const handleRestart = () => {
    void audioRef.current?.unlock();
    audioRef.current?.playUiClick();
    analogInputsRef.current = createEmptyInputs();
    engineRef.current?.restart(activeCount);
    syncUi();
  };

  const handleTogglePause = () => {
    void audioRef.current?.unlock();
    audioRef.current?.playUiClick();
    const engine = engineRef.current;
    if (!engine) return;
    engine.setPaused(engine.state.phase === 'PLAYING');
    syncUi();
  };

  /** Tombol debug tersembunyi: ketuk ikon kompas 3 kali cepat untuk overlay collision mask. */
  const handleCompassSecretTap = () => {
    const now = performance.now();
    if (now - compassTapRef.current.lastAt > 900) {
      compassTapRef.current.count = 1;
    } else {
      compassTapRef.current.count += 1;
    }
    compassTapRef.current.lastAt = now;

    if (compassTapRef.current.count >= 3) {
      compassTapRef.current.count = 0;
      debugMaskRef.current = !debugMaskRef.current;
      audioRef.current?.playUiClick();
      syncUi();
    }
  };

  const handleBackToMenu = () => {
    audioRef.current?.playUiClick();
    navigate('/games');
  };

  const activeVariants = PIRATE_VARIANTS.slice(0, activeCount);
  const holderLabels = ui.keyHolders
    .map((id) => PIRATE_VARIANTS.find((v) => v.id === id)?.labelId)
    .filter((label): label is string => Boolean(label));
  const firstHolderObj = ui.keyHolders[0]
    ? PIRATE_VARIANTS.find((v) => v.id === ui.keyHolders[0]) ?? null
    : null;
  const winnerObj = ui.winnerVariant
    ? PIRATE_VARIANTS.find((v) => v.id === ui.winnerVariant) ?? PIRATE_VARIANTS[0]
    : PIRATE_VARIANTS[0];

  return (
    <LandscapeStage>
      <div ref={stageRef} className="pulau-labirin">
        <canvas ref={canvasRef} className="pl-canvas" />

        {/* HUD Bar di Tengah Atas (tidak menutupi 4 analog sudut) */}
        <div className="pl-hud">
          <button
            type="button"
            onClick={handleCompassSecretTap}
            className="pl-compass-btn"
            title="Kompas Pulau"
            aria-label="Kompas Pulau"
          >
            🧭
          </button>
          <div
            className={`pl-hud-pill ${holderLabels.length > 0 ? 'pl-hud-pill--key-on' : ''}`}
            style={firstHolderObj ? { borderColor: firstHolderObj.coatColor } : undefined}
          >
            <span aria-hidden="true">🔑</span>
            <span>
              {holderLabels.length > 0
                ? `Kunci: ${holderLabels.join(' & ')}`
                : `Cari Kunci (${ui.keysOnGround})`}
            </span>
          </div>
          <div className="pl-hud-pill">
            <span aria-hidden="true">🧰</span>
            <span>
              {ui.openedCount}/{ui.totalChests}
            </span>
          </div>
          <div className="pl-hud-pill">
            <span aria-hidden="true">⏱️</span>
            <span>{formatTime(ui.elapsedSeconds)}</span>
          </div>
          <button
            type="button"
            onClick={handleTogglePause}
            className="pl-pause-btn"
            aria-label="Jeda permainan"
          >
            ⏸
          </button>
        </div>

        {/* Analog Sudut Layar sesuai jumlah pemain (2, 3, atau 4: Merah, Kuning, Hijau, Biru) */}
        {ui.phase === 'PLAYING' ? (
          <>
            {activeVariants.map((variant) => {
              const id: PirateVariantId = variant.id;
              const alive = ui.aliveMap[id];
              return (
                <div key={id} className={`pl-corner pl-corner--${variant.corner}`}>
                  <MoveAnalog
                    accentColor={variant.coatColor}
                    size={controlSize}
                    disabled={!alive}
                    ariaLabel={`Analog ${variant.name}`}
                    onChange={(vec) => {
                      if (Math.hypot(vec.x, vec.y) > 0.1) void audioRef.current?.unlock();
                      analogInputsRef.current[id] = vec;
                    }}
                  />
                </div>
              );
            })}
          </>
        ) : null}

        {/* Indikator Mode Debug Mask */}
        {ui.debugMask ? (
          <div className="pl-debug-badge">
            DEBUG MASK AKTIF (Hijau = Jalur Pasir/Dermaga, Merah = Semak) · Tekan M / 3× Kompas
          </div>
        ) : null}

        {/* Modal Jeda */}
        {ui.phase === 'PAUSED' ? (
          <div className="pl-pause-overlay" role="dialog" aria-modal="true" aria-label="Permainan Dijeda">
            <div className="pl-pause-card">
              <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 900 }}>Permainan Dijeda</h2>
              <button
                type="button"
                onClick={handleTogglePause}
                className="pl-pause-btn-item pl-pause-btn-item--primary"
              >
                ▶ Lanjutkan
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="pl-pause-btn-item"
              >
                🔄 Ulangi Permainan
              </button>
              <button
                type="button"
                onClick={handleBackToMenu}
                className="pl-pause-btn-item"
              >
                🗺️ Kembali ke Menu
              </button>
            </div>
          </div>
        ) : null}

        {/* Layar Kemenangan menggunakan bingkai pop-up-win.png */}
        {ui.phase === 'WON' ? (
          <WinPopup
            winnerName={winnerObj.winLabel}
            description={`Harta karun ditemukan dalam ${formatTime(ui.elapsedSeconds)}!`}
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
