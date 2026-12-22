import { Menu as MenuIcon, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';

interface PauseMenuProps {
  volume: number;
  muted: boolean;
  onResume: () => void;
  onMenu: () => void;
  onRestart: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
}

const secondaryButton =
  'flex w-full items-center justify-center gap-2 border border-white/[0.12] bg-white/[0.04] px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-ash-200 transition-colors hover:border-white/[0.28] hover:bg-white/[0.07]';

/** Isi menu jeda sama dengan minigame 1 & 2, ditambah tombol bisu untuk musik dan SFX. */
export function PauseMenu({
  volume,
  muted,
  onResume,
  onMenu,
  onRestart,
  onVolumeChange,
  onToggleMute,
}: PauseMenuProps) {
  const silent = muted || volume <= 0;
  const VolumeIcon = silent ? VolumeX : Volume2;

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/65 px-4 py-6 backdrop-blur-sm">
      <div className="w-full max-w-xs border border-white/[0.12] bg-[linear-gradient(160deg,rgba(44,25,21,0.98),rgba(15,8,7,0.99))] px-5 py-6 shadow-[0_28px_80px_rgba(0,0,0,0.7)]">
        <h2 className="text-center font-display text-3xl font-extrabold uppercase tracking-[-0.03em] text-ash-100">
          Jeda
        </h2>
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            autoFocus
            className="flex w-full items-center justify-center gap-2 bg-ember-500 px-4 py-3 font-display text-[12px] font-extrabold uppercase tracking-[0.1em] text-lava-950 transition-colors hover:bg-ember-400"
          >
            <Play size={14} fill="currentColor" />
            Lanjut
          </button>
          <button type="button" onClick={onMenu} className={secondaryButton}>
            <MenuIcon size={14} />
            Menu
          </button>
          <button type="button" onClick={onRestart} className={secondaryButton}>
            <RotateCcw size={14} />
            Main lagi
          </button>
        </div>

        <div className="mt-5 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ash-300/70">
              <VolumeIcon size={14} className="text-ember-400" />
              Suara
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={muted}
              className={`rounded-full border px-3 py-1 font-display text-[10px] font-extrabold uppercase tracking-[0.12em] transition-colors ${
                muted
                  ? 'border-rose-400/60 bg-rose-500/15 text-rose-300'
                  : 'border-emerald-400/50 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {muted ? 'Mati' : 'Nyala'}
            </button>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(volume * 100)}
            disabled={muted}
            onChange={(event) => onVolumeChange(Number(event.currentTarget.value) / 100)}
            aria-label="Volume"
            className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/[0.12] accent-ember-500 disabled:cursor-not-allowed disabled:opacity-40"
          />
          <p className="mt-2 text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-ash-300/60">
            {muted ? 'Musik & efek dibisukan' : `Volume ${Math.round(volume * 100)}%`}
          </p>
        </div>
      </div>
    </div>
  );
}


