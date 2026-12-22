import { Menu as MenuIcon, Music, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { formatPercent } from './format';

interface PauseMenuProps {
  volume: number;
  onResume: () => void;
  onMenu: () => void;
  onRestart: () => void;
  onVolumeChange: (volume: number) => void;
  music: boolean;
  onToggleMusic: () => void;
}

const SECONDARY =
  'flex w-full items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]';

export function PauseMenu({ volume, onResume, onMenu, onRestart, onVolumeChange, music, onToggleMusic }: PauseMenuProps) {
  const VolumeIcon = volume <= 0 ? VolumeX : Volume2;
  return (
    <div className="absolute inset-0 z-40 flex overflow-y-auto bg-black/65 px-4 py-3 backdrop-blur-sm">
      <div className="m-auto w-full max-w-xs border border-white/[0.12] bg-[linear-gradient(160deg,rgba(44,25,21,0.98),rgba(15,8,7,0.99))] px-5 py-3 shadow-[0_28px_80px_rgba(0,0,0,0.7)]">
        <h2 className="text-center font-display text-3xl font-extrabold uppercase tracking-[-0.03em] text-ash-100">
          Jeda
        </h2>
        <div className="mt-3 flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            autoFocus
            className="flex w-full items-center justify-center gap-2 bg-ember-500 px-4 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-lava-950 transition-colors hover:bg-ember-400"
          >
            <Play size={14} fill="currentColor" />
            Lanjut
          </button>
          <button type="button" onClick={onMenu} className={SECONDARY}>
            <MenuIcon size={14} />
            Menu
          </button>
          <button type="button" onClick={onRestart} className={SECONDARY}>
            <RotateCcw size={14} />
            Main lagi
          </button>
          <button type="button" onClick={onToggleMusic} aria-pressed={music} className={SECONDARY}>
            <Music size={14} />
            Musik latar: {music ? 'Nyala' : 'Mati'}
          </button>
        </div>
        <div className="mt-3 border-t border-white/[0.08] pt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ash-300/70">
              <VolumeIcon size={14} className="text-ember-400" />
              Volume
            </span>
            <span className="font-display text-sm font-bold tabular-nums text-ash-100">
              {formatPercent(volume)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(event) => onVolumeChange(Number(event.currentTarget.value) / 100)}
            aria-label="Volume"
            className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/[0.12] accent-ember-500"
          />
        </div>
      </div>
    </div>
  );
}






