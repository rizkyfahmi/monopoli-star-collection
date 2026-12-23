import winPopupUrl from '../src/assets/win-popup.png';

export interface WinPopupProps {
  winnerName: string;
  description?: string;
  /** Handler tombol biru kiri ("Kembali ke Menu"). */
  onMenu?: () => void;
  /** Handler tombol kuning-oranye kanan ("Main Ulang"). */
  onRestart?: () => void;
  /** Kompatibilitas lama. */
  continueLabel?: string;
  onContinue?: () => void;
  backLabel?: string;
  onBack?: () => void;
}

/**
 * Memetakan warna hex pemain ke label warna standar ("PLAYER MERAH", "PLAYER KUNING",
 * "PLAYER BIRU", "PLAYER HIJAU") secara dinamis tanpa bergantung pada urutan slot.
 */
export function resolvePlayerColorLabel(
  color?: string | null,
  fallbackName?: string | null,
): string {
  if (color) {
    const hex = color.trim().replace('#', '');
    if (/^[0-9a-fA-F]{6}$/.test(hex)) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);

      if (r > 180 && g > 140 && b < 120) return 'PLAYER KUNING';
      if (r > 180 && g < 120 && b < 130) return 'PLAYER MERAH';
      if (b > 170 && r < 140) return 'PLAYER BIRU';
      if (g > 150 && r < 130 && b < 150) return 'PLAYER HIJAU';
      if (r > 180 && b > 140 && g < 130) return 'PLAYER PINK';
    }
  }
  return (fallbackName?.trim() || 'PEMAIN 1').toUpperCase();
}

/** Pop-up kemenangan bergaya papan kayu bajak laut, dipakai seragam oleh seluruh minigame. */
export function WinPopup({
  winnerName,
  description = 'Kamu Berhasil Memenangkan permainan!',
  onMenu,
  onRestart,
  onContinue,
  onBack,
}: WinPopupProps) {
  const handleMenu = onMenu ?? onBack ?? onContinue;
  const handleRestart = onRestart ?? onContinue ?? onMenu;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Selamat, ${winnerName}`}
      style={{ containerType: 'size' }}
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-5"
    >
      <div
        className="@container relative w-[min(80cqw,calc(74cqh*1.5823),620px)] select-none"
        style={{ aspectRatio: '2000 / 1264' }}
      >
        <img
          src={winPopupUrl}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain drop-shadow-[0_22px_40px_rgba(0,0,0,0.75)]"
        />

        {/* Teks pemenang di area perkamen tengah */}
        <div className="pointer-events-none absolute inset-x-[18%] top-[54%] bottom-[26%] flex flex-col items-center justify-center text-center">
          <h2 className="font-display text-[clamp(0.95rem,5.2cqw,2.2rem)] font-black uppercase leading-tight tracking-tight text-[#111111]">
            {winnerName}
          </h2>
          <p className="mt-[1%] font-sans text-[clamp(0.55rem,2.3cqw,0.98rem)] font-bold leading-snug text-[#1a140f]">
            {description}
          </p>
        </div>

        {/* Tombol Kembali ke Menu (pil biru kiri pada gambar) */}
        <button
          type="button"
          onClick={handleMenu}
          aria-label="Kembali ke Menu"
          className="absolute left-[26.6%] top-[77.2%] h-[15.6%] w-[23.2%] cursor-pointer rounded-full bg-transparent transition hover:bg-white/15 active:scale-[0.97] active:bg-black/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        />

        {/* Tombol Main Ulang (pil kuning-oranye kanan pada gambar) */}
        <button
          type="button"
          onClick={handleRestart}
          autoFocus
          aria-label="Main Ulang"
          className="absolute left-[50.8%] top-[77.2%] h-[15.6%] w-[23.5%] cursor-pointer rounded-full bg-transparent transition hover:bg-white/15 active:scale-[0.97] active:bg-black/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        />
      </div>
    </div>
  );
}
