import { useRef, useCallback, useEffect, useState } from 'react';
import type { GameEvent, PlayerId, Vec2 } from './types';
import {
  newGameState, resetGame, startGame, applyPlayerInput, executeThrow,
  getUiState, selectTarget, toggleTarget, aiUpdate, advanceTimers,
} from './engine';
import { GameRenderer } from './render';
import { initAudio, playSFX } from './audio';
import VirtualJoystick from './VirtualJoystick';
import PauseMenu from './PauseMenu';
import WinBoard from './WinBoard';

export function DesertArenaGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [volume, setVolume] = useState(0.6);
  const [music, setMusic] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [joystickVx, setJoystickVx] = useState(0);
  const [joystickVy, setJoystickVy] = useState(0);
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [selectedTargetId, setSelectedTargetId] = useState<PlayerId | null>(null);

  const stateRef = useRef(newGameState());
  const rendererRef = useRef<GameRenderer | null>(null);
  const rafRef = useRef<number>(0);
  const audioReadyRef = useRef(false);
  const pendingThrowRef = useRef<boolean>(false);

  const state = stateRef.current;

  useEffect(() => {
    initAudio({ volume, musicEnabled: music });
    audioReadyRef.current = true;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new GameRenderer(canvas);
    rendererRef.current = renderer;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isPaused) return;
      if (e.code === 'Escape') { setIsPaused(true); return; }
      setKeys((prev) => new Set([...prev, e.code]));
      if ((e.code === 'Space' || e.code === 'KeyT') && canThrowBomb()) {
        pendingThrowRef.current = true;
      }
      if (e.code === 'KeyQ' || e.code === 'Tab') {
        e.preventDefault();
        toggleTarget(state);
        const ui = getUiState(state);
        setSelectedTargetId(ui.selectedTarget);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      setKeys((prev) => {
        const next = new Set(prev);
        next.delete(e.code);
        return next;
      });
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        const touch = e.touches[0];
        const rect = canvas.getBoundingClientRect();
        const mx = (touch.clientX - rect.left) / (rect.width / 16);
        const my = (touch.clientY - rect.top) / (rect.height / 9);
        if (mx > 7.5 && my > 6.5) {
          pendingThrowRef.current = true;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    canvas.addEventListener('touchstart', handleTouchStart, { passive: false });

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      canvas.removeEventListener('touchstart', handleTouchStart);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [volume, music, isPaused]);

  const canThrowBomb = useCallback(() => {
    const b = state.bomb;
    return !!b && !b.flying && !!b.holderId && b.holderId === 'player-1';
  }, [state]);

  const handleThrow = useCallback(() => {
    if (!canThrowBomb()) return;
    pendingThrowRef.current = true;
  }, [canThrowBomb]);

  useEffect(() => {
    let last = performance.now();

    function loop(now: number): void {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      if (isPaused) {
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      if (pendingThrowRef.current) {
        pendingThrowRef.current = false;
        const evts = executeThrow(state);
        if (evts) {
          for (const e of evts) handleEvent(e);
        }
      }

      const aiEvts = aiUpdate(state, dt);
      for (const e of aiEvts) handleEvent(e);

      const timers = advanceTimers(state, dt);
      for (const e of timers) handleEvent(e);

      applyPlayerInput(state, dt, joystickVx, joystickVy, keys);

      const ui = getUiState(state);
      if (ui.selectedTarget !== selectedTargetId) {
        setSelectedTargetId(ui.selectedTarget);
      }

      const renderer = rendererRef.current;
      if (renderer && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        renderer.resize(rect.width, rect.height);
        renderer.render(state);
      }

      rafRef.current = requestAnimationFrame(loop);
    }

    rafRef.current = requestAnimationFrame(loop);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [isPaused, joystickVx, joystickVy, keys, selectedTargetId]);

  function handleEvent(e: GameEvent): void {
    const kind: Record<string, string> = {
      throw: 'bomb-throw',
      catch: 'bomb-catch',
      explode: 'bomb-explode',
      eliminated: 'eliminated',
      victory: 'victory',
      countdown: 'countdown',
      go: 'countdown',
    };
    const k = kind[e.type];
    if (k) playSFX(k as any);
  }

  const handleStartGame = useCallback(() => {
    resetGame(state);
    startGame(state);
    setIsPaused(false);
    setSelectedTargetId(null);
  }, [state]);

  const handleResume = useCallback(() => {
    setIsPaused(false);
  }, []);

  const handleRestart = useCallback(() => {
    resetGame(state);
    startGame(state);
    setIsPaused(false);
    setSelectedTargetId(null);
  }, [state]);

  const handleMenu = useCallback(() => {
    resetGame(state);
    setIsPaused(false);
    setSelectedTargetId(null);
  }, [state]);

  const ui = getUiState(state);

  const getSelectableTargets = (): PlayerId[] => {
    return state.fighters.filter((f) => f.alive && f.id !== 'player-1').map((f) => f.id);
  };

  return (
    <div className="desert-arena-game">
      <div className="game-wrap">
        <canvas ref={canvasRef} className="game-canvas" />
        <div className="game-overlay">
          {ui.phase === 'MENU' && (
            <div className="menu-board">
              <h1>Desert Bomb Arena</h1>
              <p>Oper-operan bom di arena gurun. Pelempar bom yang tersisa sebagai pemenang terakhir.</p>
              <button className="btn btn-primary" onClick={handleStartGame}>PLAY</button>
            </div>
          )}
          {(ui.phase === 'COUNTDOWN' || ui.goFlash > 0) && (
            <div className="countdown-board">
              {ui.countdown > 0 ? (
                <div className="big-number">{Math.max(0, Math.ceil(ui.countdown))}</div>
              ) : (
                <div className="go-flash">GO!</div>
              )}
            </div>
          )}
          {(ui.phase === 'PLAYING' || ui.phase === 'EXPLODING') && (
            <div className="hud">
              <div className="hud-left">
                <div className="chip">Hidup: {ui.aliveCount} / {ui.totalCount}</div>
                {ui.bombTimeLeft != null && (
                  <div className="chip timer">
                    Bom: {ui.bombTimeLeft.toFixed(1)}s
                  </div>
                )}
                {ui.bombHolderId && (
                  <div className="chip holder-indicator">
                    Pegang bom: {ui.bombHolderId.replace('player-', '')}
                  </div>
                )}
              </div>
              <div className="hud-right">
                <button className="btn btn-secondary" onClick={() => setIsPaused(true)}>PAUSE</button>
                <div className="throw-wrap">
                  <button
                    className={`btn btn-throw ${!canThrowBomb() ? 'disabled' : ''}`}
                    onClick={handleThrow}
                    disabled={!canThrowBomb()}
                  >
                    THROW
                  </button>
                  <div className="target-picker">
                    {getSelectableTargets().map((id) => {
                      const f = state.fighters.find((x) => x.id === id);
                      return (
                        <button
                          key={id}
                          className={`target-btn ${id === selectedTargetId ? 'selected' : ''}`}
                          onClick={() => {
                            selectTarget(state, id);
                            setSelectedTargetId(id);
                          }}
                          disabled={!canThrowBomb()}
                        >
                          {f?.shortName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
          {isPaused && (
            <PauseMenu
              volume={volume}
              music={music}
              onResume={handleResume}
              onMenu={handleMenu}
              onRestart={handleRestart}
              onVolumeChange={setVolume}
              onToggleMusic={() => setMusic((m) => !m)}
            />
          )}
          {ui.phase === 'FINISHED' && ui.result && (
            <WinBoard
              result={ui.result}
              onRestart={handleRestart}
              onMenu={handleMenu}
            />
          )}
        </div>
        <VirtualJoystick
          size={140}
          onChange={(v: Vec2) => { setJoystickVx(v.x); setJoystickVy(v.y); }}
        />
      </div>
    </div>
  );
}
export default DesertArenaGame;
