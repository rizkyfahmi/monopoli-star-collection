/**
 * Mode input perangkat (satu sumber kebenaran untuk semua minigame).
 *
 *  - `data-touch="1"` di <html>: perangkat punya layar sentuh (HP, tablet, laptop / monitor touchscreen).
 *     Analog virtual tampil dan berfungsi penuh (multi-touch tiap pemain).
 *  - `data-touch="0"`: tidak ada layar sentuh. Analog disembunyikan dan petunjuk tombol keyboard tampil.
 *  - `data-input="touch" | "keyboard" | "mouse"`: perangkat masukan yang terakhir dipakai (untuk gaya saja).
 *
 * Analog dan keyboard SELALU sama-sama aktif; yang berubah hanya apa yang ditampilkan. Pemain di laptop
 * touchscreen bebas memakai jari atau keyboard, bahkan bergantian.
 */

export const hasTouchSupport = (): boolean => {
  if (typeof window === 'undefined') return false
  if (navigator.maxTouchPoints > 0) return true
  if ('ontouchstart' in window) return true
  return window.matchMedia?.('(any-pointer: coarse)').matches ?? false
}

/** Memasang pendeteksi mode input. Mengembalikan fungsi pembersih. */
export function installInputMode(): () => void {
  const root = document.documentElement
  const setTouch = (on: boolean) => {
    root.dataset.touch = on ? '1' : '0'
  }
  setTouch(hasTouchSupport())
  root.dataset.input = root.dataset.touch === '1' ? 'touch' : 'keyboard'

  // Sentuhan pertama membuktikan layar sentuh ada, walau browser tidak melaporkannya di awal
  // (sebagian browser TV / Linux). Analog langsung muncul.
  const onPointer = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || event.pointerType === 'pen') {
      setTouch(true)
      root.dataset.input = 'touch'
    } else {
      root.dataset.input = 'mouse'
    }
  }
  const onKey = () => {
    root.dataset.input = 'keyboard'
  }
  window.addEventListener('pointerdown', onPointer, true)
  window.addEventListener('keydown', onKey, true)
  return () => {
    window.removeEventListener('pointerdown', onPointer, true)
    window.removeEventListener('keydown', onKey, true)
    delete root.dataset.touch
    delete root.dataset.input
  }
}

