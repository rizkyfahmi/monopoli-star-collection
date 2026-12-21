import type { UiState, PlayerId } from './types';

export interface HudProps {
  ui: UiState;
  onThrow: () => void;
  onPause: () => void;
  onSelectTarget: (id: PlayerId | null) => void;
  canThrow: boolean;
  selectedTargetId: PlayerId | null;
  selectableTargets: { id: PlayerId; name: string; color: string }[];
}

export function Hud({
  ui,
  onThrow,
  onPause,
  onSelectTarget,
  canThrow,
  selectedTargetId,
  selectableTargets,
}: HudProps) {
  const player = ui.fighters.find((f) => f.isHuman);
  const holder = ui.fighters.find((f) => f.id === ui.bombHolderId);

  const formatTime = (t: number | null): string => {
    if (t === null) return '—';
    return Math.max(0, t).toFixed(1);
  };

  return (
    <div className="hud">
      {ui.phase === 'COUNTDOWN' && (
        <div className="hud-row center countdown">
          {ui.countdown > 0 ? (
            <span className="big">{Math.ceil(ui.countdown)}</span>
          ) : (
            <span className="big go">GO!</span>
          )}
        </div>
      )}

      <div className="hud-row top">
        <div className="chip alive">
          <span className="label">Tersisa</span>
          <span className="value">{ui.aliveCount} / {ui.totalCount}</span>
        </div>

        {ui.phase === 'PLAYING' && ui.bombHolderId !== null && (
          <div className="chip bomb-info">
            <span className="label">Bom</span>
            <span className="timer">
              {formatTime(ui.bombTimeLeft)}
              {ui.bombFuseDuration !== null && ui.bombTimeLeft !== null
                ? ` / ${ui.bombFuseDuration.toFixed(0)}s`
                : ''}
            </span>
            {holder && (
              <span className={`holder-indicator ${holder.colorName.toLowerCase()}`}>
                {holder.shortName} memegang
              </span>
            )}
          </div>
        )}

        <button className="btn pause" onClick={onPause}>
          PAUSE
        </button>
      </div>

      {ui.phase === 'PLAYING' && canThrow && player && player.alive && (
        <div className="throw-wrap">
          <button className="btn throw" onClick={onThrow} disabled={!canThrow}>
            THROW
          </button>
          {selectableTargets.length > 0 && (
            <div className="target-picker">
              <span className="sub">Target:</span>
              {selectableTargets.map((t) => (
                <button
                  key={t.id}
                  className={`target-btn ${selectedTargetId === t.id ? 'active' : ''}`}
                  style={{ borderColor: t.color, color: t.color }}
                  onClick={() => onSelectTarget(t.id)}
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="hud-row status">
        {ui.phase === 'MENU' && (
          <span className="hint">Klik PLAY untuk memulai</span>
        )}
        {ui.phase === 'PLAYING' && canThrow && player && player.alive && (
          <span className="hint">
            Pilih target, lalu tekan THROW (atau tombol SPACE / T)
          </span>
        )}
        {ui.phase === 'PLAYING' && !canThrow && player && player.alive && (
          <span className="hint">
            Bom sedang terbang / tidak ada di tangan Anda
          </span>
        )}
        {ui.phase === 'PLAYING' && !player?.alive && (
          <span className="hint">Anda telah tereliminasi. Tunggu pemenang.</span>
        )}
        {ui.phase === 'FINISHED' && ui.result && (
          <span className="hint winner">
            Pemenang: {ui.result.winnerId}
          </span>
        )}
      </div>
    </div>
  );
}
