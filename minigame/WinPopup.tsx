import popUpWin from '../src/assets/pop-up-win.png';
import './WinPopup.css';

interface WinPopupProps {
  winnerName: string;
  description?: string;
  onContinue: () => void;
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

/** Pop-up kemenangan bergaya bajak laut, dipakai bersama oleh semua minigame. */
export function WinPopup({
  winnerName,
  description = 'Kamu Berhasil Memenangkan permainan!',
  onContinue,
}: WinPopupProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Selamat, ${winnerName}`}
      className="win-popup-overlay absolute inset-0 z-40 flex items-center justify-center bg-black/50 p-3 sm:p-5"
    >
      <div className="win-popup-card">
        <img
          src={popUpWin}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="win-popup-img"
        />

        <div className="win-popup-content">
          <h2 className="win-popup-player">{winnerName}</h2>
          <p className="win-popup-desc">{description}</p>
        </div>

        <button
          type="button"
          onClick={onContinue}
          autoFocus
          aria-label="Lanjutkan"
          className="win-popup-btn"
        >
          <span className="win-popup-btn-label">Lanjutkan</span>
        </button>
      </div>
    </div>
  );
}

