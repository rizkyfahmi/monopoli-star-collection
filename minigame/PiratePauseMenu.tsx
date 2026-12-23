import { useState } from 'react';
import { Menu as MenuIcon, Music, Play, RotateCcw } from 'lucide-react';
import pauseFrameUrl from '../src/assets/pause-frame.png';
import { bgm } from '../src/audio/bgm';
import './PiratePauseMenu.css';

export interface PiratePauseMenuProps {
  onResume: () => void;
  onMenu: () => void;
  onRestart: () => void;
  volume?: number;
  onVolumeChange?: (volume: number) => void;
  music?: boolean;
  onToggleMusic?: () => void;
}

/**
 * Pop-up jeda bergaya papan kayu bajak laut, dipakai bersama oleh seluruh minigame.
 * Selalu menampilkan 4 tombol (Lanjut, Menu, Main Lagi, Musik Latar) dan slider Volume
 * yang otomatis terhubung ke BGM pusat bila minigame tidak mengirim handler khusus.
 */
export function PiratePauseMenu({
  onResume,
  onMenu,
  onRestart,
  volume,
  onVolumeChange,
  music,
  onToggleMusic,
}: PiratePauseMenuProps) {
  const [localMusic, setLocalMusic] = useState<boolean>(() => bgm.state.enabled);
  const [localVolume, setLocalVolume] = useState<number>(() => bgm.state.volume);

  const hasCustomMusic = typeof music === 'boolean' && typeof onToggleMusic === 'function';
  const musicOn = hasCustomMusic ? music : localMusic;

  const hasCustomVolume = typeof volume === 'number' && typeof onVolumeChange === 'function';
  const currentVolume = hasCustomVolume ? volume : localVolume;
  const pct = Math.round(Math.min(100, Math.max(0, currentVolume * 100)));

  const handleToggleMusic = () => {
    if (hasCustomMusic) {
      onToggleMusic();
    } else {
      const next = !localMusic;
      setLocalMusic(next);
      bgm.setMusicEnabled(next);
    }
  };

  const handleVolumeChange = (next: number) => {
    const clamped = Math.min(1, Math.max(0, next));
    setLocalVolume(clamped);
    bgm.setVolume(clamped);
    onVolumeChange?.(clamped);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Jeda permainan"
      style={{ containerType: 'size' }}
      className="pirate-pause-overlay absolute inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm"
    >
      <div className="pirate-pause-frame @container relative aspect-square w-[min(82cqmin,410px)] select-none">
        <img
          src={pauseFrameUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain drop-shadow-[0_22px_40px_rgba(0,0,0,0.75)]"
        />

        {/* Judul JEDA di papan kayu atas */}
        <h2 className="pirate-pause-title pointer-events-none absolute inset-x-[28%] top-[10.5%] flex h-[11%] items-center justify-center text-center uppercase">
          Jeda
        </h2>

        {/* Daftar 4 tombol utama dengan ruang aman agar tidak menabrak bingkai */}
        <div className="absolute inset-x-[15.5%] top-[25.8%] bottom-[31.8%] flex flex-col justify-between">
          <div className="relative flex h-[27.5%] w-full items-center">
            <span className="pirate-pause-spark pirate-pause-spark--left" aria-hidden="true" />
            <button
              type="button"
              onClick={onResume}
              autoFocus
              className="pirate-pause-btn pirate-pause-btn--primary h-full"
            >
              <Play className="pirate-pause-play-icon" fill="currentColor" strokeWidth={2.4} />
              <span>Lanjut</span>
            </button>
            <span className="pirate-pause-spark pirate-pause-spark--right" aria-hidden="true" />
          </div>

          <button
            type="button"
            onClick={onMenu}
            className="pirate-pause-btn pirate-pause-btn--wood h-[20.5%]"
          >
            <MenuIcon className="pirate-pause-icon" strokeWidth={3} />
            <span>Menu</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="pirate-pause-btn pirate-pause-btn--wood h-[20.5%]"
          >
            <RotateCcw className="pirate-pause-icon" strokeWidth={2.8} />
            <span>Main Lagi</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMusic}
            aria-pressed={musicOn}
            className="pirate-pause-btn pirate-pause-btn--wood h-[20.5%]"
          >
            <Music className="pirate-pause-icon" strokeWidth={2.6} />
            <span>Musik Latar: {musicOn ? 'Nyala' : 'Mati'}</span>
          </button>
        </div>

        {/* Persentase Volume (sejajar dengan label VOLUME bawaan gambar) */}
        <span className="pirate-pause-vol-pct pointer-events-none absolute right-[12%] top-[75.2%] tabular-nums">
          {pct}%
        </span>

        {/* Slider Volume Emas di bagian bawah */}
        <div className="absolute inset-x-[11.8%] bottom-[13.5%] flex h-[6.5%] items-center">
          <div className="pirate-pause-slider-track relative h-[52%] w-full rounded-full">
            <div
              className="pirate-pause-slider-fill h-full rounded-full"
              style={{ width: `${pct}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={pct}
            onChange={(event) => handleVolumeChange(Number(event.currentTarget.value) / 100)}
            aria-label="Volume"
            className="pirate-pause-range absolute inset-0 h-full w-full cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
}
