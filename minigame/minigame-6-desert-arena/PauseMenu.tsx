import { Home, Music, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';

interface PauseMenuProps {
  volume: number;
  music: boolean;
  onResume: () => void;
  onMenu: () => void;
  onRestart: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMusic: () => void;
}

/**
 * Purple angled comic pause menu inspired directly by the reference video (00:00-00:02):
 * yellow RESUME, cyan MENU, and violet PLAY AGAIN buttons with bold left icon badges.
 */
export default function PauseMenu({
  volume,
  music,
  onResume,
  onMenu,
  onRestart,
  onVolumeChange,
  onToggleMusic,
}: PauseMenuProps) {
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#23103D]/68 px-4 py-4 backdrop-blur-[3px]">
      <div className="desert-comic-card desert-pop-in relative w-full max-w-[300px] px-6 py-6 sm:max-w-[320px]">
        <h2 className="desert-comic-stroke mb-4 text-center font-display text-3xl font-extrabold uppercase tracking-[0.04em] text-[#FFE23B]">
          PAUSED
        </h2>

        <div className="flex flex-col gap-3">
          {/* Yellow RESUME button */}
          <button
            type="button"
            onClick={onResume}
            autoFocus
            className="desert-comic-btn bg-[#FFD814] text-white"
          >
            <span className="desert-btn-icon text-[#2B1708]">
              <Play size={18} fill="currentColor" strokeWidth={2.5} />
            </span>
            <span className="desert-comic-stroke-sm flex-1 text-left font-display text-xl font-extrabold uppercase tracking-[0.03em]">
              RESUME
            </span>
          </button>

          {/* Cyan MENU button */}
          <button
            type="button"
            onClick={onMenu}
            className="desert-comic-btn bg-[#19C3FF] text-white"
          >
            <span className="desert-btn-icon text-[#0C3552]">
              <Home size={18} strokeWidth={2.6} />
            </span>
            <span className="desert-comic-stroke-sm flex-1 text-left font-display text-xl font-extrabold uppercase tracking-[0.03em]">
              MENU
            </span>
          </button>

          {/* Violet PLAY AGAIN button */}
          <button
            type="button"
            onClick={onRestart}
            className="desert-comic-btn bg-[#9B3BFF] text-white"
          >
            <span className="desert-btn-icon text-[#2D1052]">
              <RotateCcw size={18} strokeWidth={2.8} />
            </span>
            <span className="desert-comic-stroke-sm flex-1 text-left font-display text-xl font-extrabold uppercase tracking-[0.03em]">
              PLAY AGAIN
            </span>
          </button>
        </div>

        {/* Compact audio settings footer */}
        <div className="mt-5 rounded-lg border-2 border-[#2C1052]/60 bg-[#3B1775]/75 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onToggleMusic}
              aria-pressed={music}
              className="flex items-center gap-1.5 rounded-md border-2 border-[#240B45] bg-[#6229C4] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.08em] text-white transition-colors hover:bg-[#7336DB]"
            >
              <Music size={13} />
              Musik: {music ? 'ON' : 'OFF'}
            </button>
            <span className="flex items-center gap-1 text-xs font-extrabold tabular-nums text-[#FFE97F]">
              <VolumeIcon size={14} />
              {Math.round(volume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(event) => onVolumeChange(Number(event.currentTarget.value) / 100)}
            aria-label="Volume suara"
            className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full bg-[#240B45]/80"
          />
        </div>
      </div>
    </div>
  );
}
