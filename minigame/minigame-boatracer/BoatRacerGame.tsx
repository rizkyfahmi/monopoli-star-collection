/** Boat Racer — komponen game. Tap berulang untuk mendayung lebih cepat. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MiniGameProps } from '../../src/types';
import { MODE_CONFIG, RACER_DEFS } from './config';
import {
  applyTap,
  createInitialGame,
  getSortedStandings,
  startNewRace,
  updateSimulation,
} from './engine';
import { BoatRacerAudio } from './audio';
import { BoatRacerRenderer } from './renderer';
import { generateScenery, resizeCanvas } from './scenery';
import type { Game, Mode, Racer } from './types';
import { computeLayout, controlPosition } from './viewport';
import './BoatRacerGame.css';

const MODE_BY_PLAYERS: Record<number, Mode> = { 1: '1p', 2: '2p', 3: '3p', 4: '4p' };

export default function BoatRacerGame({ players }: MiniGameProps) {
  const navigate = useNavigate();
  const mode: Mode = MODE_BY_PLAYERS[Math.min(4, Math.max(1, players))] ?? '4p';

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game | null>(null);
  if (gameRef.current === null) gameRef.current = createInitialGame(mode);
  const audioRef = useRef<BoatRacerAudio | null>(null);
  const rendererRef = useRef<BoatRacerRenderer | null>(null);
  if (rendererRef.current === null) rendererRef.current = new BoatRacerRenderer();
  const phaseRef = useRef<Game['state']>('countdown');

  const [phase, setPhase] = useState<Game['state']>('countdown');
  const [countdown, setCountdown] = useState(3);
  const [standings, setStandings] = useState<Racer[]>(() => getSortedStandings(gameRef.current!));
  const [finishOrder, setFinishOrder] = useState<Racer[]>([]);
  const [layout, setLayout] = useState(computeLayout);
  const [muted, setMuted] = useState(false);
  const [runKey, setRunKey] = useState(0);

  phaseRef.current = phase;

  const openMenu = useCallback(() => navigate('/games'), [navigate]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const audio = new BoatRacerAudio();
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setVolume(muted ? 0 : 0.7);
  }, [muted]);

  const unlockAudio = useCallback(() => {
    void audioRef.current?.unlock();
  }, []);

  // Canvas mengisi layar; scenery diskalakan ulang setiap ukuran berubah.
  useEffect(() => {
    const canvas = canvasRef.current;
    const game = gameRef.current;
    if (!canvas || !game) return;
    const apply = () => {
      resizeCanvas(game.scenery, canvas);
      setLayout(computeLayout());
    };
    apply();
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    return () => {
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
    };
  }, []);

  const restart = useCallback(() => {
    const game = gameRef.current;
    const canvas = canvasRef.current;
    if (!game) return;
    startNewRace(game, mode);
    if (canvas) resizeCanvas(game.scenery, canvas);
    else generateScenery(game.scenery);
    setPhase('countdown');
    setCountdown(3);
    setStandings(getSortedStandings(game));
    setFinishOrder([]);
    setRunKey((key) => key + 1);
  }, [mode]);

  // Satu loop: simulasi + gambar + sinkron UI.
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    let frame = 0;
    let last = performance.now();
    let lastUi = 0;
    let lastCountdown = gameRef.current?.countdownStep ?? 3;

    const loop = (now: number) => {
      const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000));
      last = now;
      const game = gameRef.current;
      if (!game) return;
      const audio = audioRef.current;

      updateSimulation(game, dt, {
        finish: () => audio?.playFinish(),
        winFanfare: () => audio?.playWinFanfare(),
      });

      if (game.countdownStep !== lastCountdown) {
        lastCountdown = game.countdownStep;
        if (game.countdownStep > 0) audio?.playCountdown();
        else if (game.countdownStep === 0) audio?.playGo();
      }

      const width = Math.max(1, canvas.clientWidth);
      const height = Math.max(1, canvas.clientHeight);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        resizeCanvas(game.scenery, canvas);
      }
      context.setTransform(game.scenery.dpr, 0, 0, game.scenery.dpr, 0, 0);
      rendererRef.current?.draw(context, game, now / 1000);

      if (game.state !== phaseRef.current || now - lastUi > 80) {
        lastUi = now;
        setPhase(game.state);
        setCountdown(Math.max(0, game.countdownStep));
        setStandings(getSortedStandings(game));
        if (game.state === 'finished') setFinishOrder([...game.finishOrder]);
      }
      frame = requestAnimationFrame(loop);
    };

    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [runKey]);

  const tap = useCallback((laneIndex: number) => {
    unlockAudio();
    const game = gameRef.current;
    if (!game) return;
    applyTap(game, laneIndex, true, { tap: () => audioRef.current?.playTap() });
  }, [unlockAudio]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const lane = MODE_CONFIG[mode].keyMap[event.code];
      if (lane === undefined) return;
      event.preventDefault();
      tap(lane);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [mode, tap]);

  const humans = [...MODE_CONFIG[mode].humans];
  const keyLabels = MODE_CONFIG[mode].keyLabels;
  const winner = finishOrder[0] ?? null;
  const humanWon = winner?.isHuman ?? false;

  return (
    <main
      className="boat-racer-game"
      onPointerDownCapture={unlockAudio}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvasRef} className="game-canvas" aria-label="Lintasan balap perahu kayak" />

      {humans.map((laneIndex, order) => (
        <button
          key={`${laneIndex}-${runKey}`}
          type="button"
          className="tap-zone"
          style={{
            ...controlPosition(order, layout, humans.length),
            borderColor: RACER_DEFS[laneIndex].hull,
            color: RACER_DEFS[laneIndex].hull,
          }}
          onPointerDown={(event) => {
            event.preventDefault();
            tap(laneIndex);
          }}
          aria-label={`Dayung ${RACER_DEFS[laneIndex].name}`}
        >
          <span className="tap-label" style={{ color: RACER_DEFS[laneIndex].hullHighlight }}>
            {keyLabels[laneIndex] ?? 'TAP'}
          </span>
        </button>
      ))}

      <div className="hud">
        <ol className="standings">
          {standings.map((racer, rank) => (
            <li key={racer.index} style={{ color: racer.def.hull }}>
              <span>{rank + 1}</span>
              <span>{racer.displayName}</span>
              <span className="standing-bar">
                <span style={{ width: `${Math.min(100, racer.progress * 100)}%`, background: racer.def.hull }} />
              </span>
            </li>
          ))}
        </ol>
        <div className="hud-controls">
          <button type="button" className="btn-menu btn-small" onClick={openMenu}>Menu</button>
          <button type="button" className="btn-replay btn-small" onClick={restart}>Ulangi</button>
        </div>
        <button
          type="button"
          className="mute-toggle"
          onClick={() => setMuted((value) => !value)}
          aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
        >
          {muted ? '🔇' : '🔊'}
        </button>
      </div>

      {phase === 'countdown' ? (
        <div className="countdown-overlay" aria-live="assertive">
          <span key={countdown} className="countdown-number">{countdown > 0 ? countdown : 'GO!'}</span>
        </div>
      ) : null}

      {phase === 'finished' ? (
        <div className="finish-overlay">
          <h2 className={humanWon ? 'is-win' : 'is-lose'}>{humanWon ? 'MENANG!' : 'KALAH'}</h2>
          <ol className="results">
            {finishOrder.map((racer) => (
              <li key={racer.index} style={{ color: racer.def.hull }}>
                {racer.finishRank}. {racer.displayName}
                {racer.finishTime !== null ? ` — ${racer.finishTime.toFixed(2)} dtk` : ''}
              </li>
            ))}
          </ol>
          <button type="button" className="btn-replay" onClick={restart}>Main Lagi</button>
          <button type="button" className="btn-menu" onClick={openMenu}>Menu</button>
        </div>
      ) : null}

      {layout.portrait ? (
        <div className="portrait-lock">
          <p>Putar layar ke landscape</p>
          <button type="button" className="btn-menu" onClick={openMenu}>Menu</button>
        </div>
      ) : null}
    </main>
  );
}